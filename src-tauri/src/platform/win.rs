//! Windows 平台探针：
//! - 光标位置 / 显示器工作区（阶段 1–3）
//! - 前台窗口进程名与标题、用户空闲分钟、全屏检测、电量状态（阶段 4）
//! 全部是只读 Win32 API，不需要管理员权限，也不装全局钩子。

use serde::Serialize;
use windows::Win32::Foundation::{CloseHandle, POINT, RECT};
use windows::Win32::Graphics::Gdi::{
    GetMonitorInfoW, MonitorFromPoint, MonitorFromWindow, HMONITOR, MONITORINFO,
    MONITOR_DEFAULTTONEAREST, MONITOR_DEFAULTTOPRIMARY,
};
use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
use windows::Win32::System::SystemInformation::GetTickCount;
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_FORMAT, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
use windows::Win32::UI::WindowsAndMessaging::{
    GetClassNameW, GetForegroundWindow, GetWindowRect, GetWindowTextLengthW, GetWindowTextW,
    GetWindowThreadProcessId, IsIconic, IsWindowVisible,
};
use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

/// 矩形区域（物理像素）
#[derive(Clone, Copy, Debug, Serialize)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

/// 读取当前光标在屏幕上的物理像素坐标。
/// 锁屏/安全桌面等场景会失败，返回 None 让上层降级，不 panic。
pub fn cursor_pos() -> Option<(i32, i32)> {
    let mut pt = POINT::default();
    unsafe { GetCursorPos(&mut pt) }.ok()?;
    Some((pt.x, pt.y))
}

/// 把 HMONITOR 转成工作区矩形（rcWork 已排除任务栏）
fn monitor_work_area(hmon: HMONITOR) -> Option<Rect> {
    if hmon.0.is_null() {
        return None;
    }
    let mut info = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    let ok = unsafe { GetMonitorInfoW(hmon, &mut info) }.as_bool();
    if !ok {
        return None;
    }
    let r: RECT = info.rcWork;
    Some(Rect {
        x: r.left,
        y: r.top,
        width: r.right - r.left,
        height: r.bottom - r.top,
    })
}

/// 获取屏幕坐标 (x, y) 所在显示器的工作区（多屏时按坐标落到对应屏）
pub fn work_area_at(x: i32, y: i32) -> Option<Rect> {
    let pt = POINT { x, y };
    let hmon = unsafe { MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST) };
    monitor_work_area(hmon)
}

/// 获取主显示器的工作区
pub fn primary_work_area() -> Option<Rect> {
    let pt = POINT { x: 0, y: 0 };
    let hmon = unsafe { MonitorFromPoint(pt, MONITOR_DEFAULTTOPRIMARY) };
    monitor_work_area(hmon)
}

/// 前台窗口的进程名（如 Code.exe）与窗口标题；失败字段返回 None
pub fn foreground_info() -> (Option<String>, Option<String>) {
    let hwnd = unsafe { GetForegroundWindow() };
    if hwnd.0.is_null() {
        return (None, None);
    }
    // 进程名
    let mut pid = 0u32;
    unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
    let mut process = None;
    if pid != 0 {
        if let Ok(handle) = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) } {
            let mut buf = [0u16; 512];
            let mut len = buf.len() as u32;
            let ok = unsafe {
                QueryFullProcessImageNameW(handle, PROCESS_NAME_FORMAT(0), windows::core::PWSTR(buf.as_mut_ptr()), &mut len)
            }
            .is_ok();
            if ok && len > 0 {
                let full = String::from_utf16_lossy(&buf[..len as usize]);
                process = full.rsplit(['\\', '/']).next().map(|s| s.to_string());
            }
            let _ = unsafe { CloseHandle(handle) };
        }
    }
    // 窗口标题
    let title_len = unsafe { GetWindowTextLengthW(hwnd) };
    let mut title = None;
    if title_len > 0 {
        let mut buf = vec![0u16; (title_len as usize + 1).min(1024)];
        let n = unsafe { GetWindowTextW(hwnd, &mut buf) };
        if n > 0 {
            title = Some(String::from_utf16_lossy(&buf[..n as usize]));
        }
    }
    (process, title)
}

/// 用户空闲分钟数（距离最后一次键鼠输入）
pub fn idle_minutes() -> Option<f64> {
    let mut info = LASTINPUTINFO {
        cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
        dwTime: 0,
    };
    if unsafe { GetLastInputInfo(&mut info) }.as_bool() {
        let now = unsafe { GetTickCount() };
        // wrapping_sub 处理 32 位计数回绕
        let elapsed_ms = now.wrapping_sub(info.dwTime);
        Some(elapsed_ms as f64 / 60000.0)
    } else {
        None
    }
}

/// 前台窗口是否全屏覆盖了它所在的显示器（排除桌面壳层）
pub fn foreground_fullscreen(our_hwnd: isize) -> bool {
    let hwnd = unsafe { GetForegroundWindow() };
    if hwnd.0.is_null() || hwnd.0 as isize == our_hwnd {
        return false;
    }
    if !unsafe { IsWindowVisible(hwnd) }.as_bool() || unsafe { IsIconic(hwnd) }.as_bool() {
        return false;
    }
    // 排除桌面与任务栏
    let mut cls = [0u16; 64];
    let n = unsafe { GetClassNameW(hwnd, &mut cls) };
    if n > 0 {
        let name = String::from_utf16_lossy(&cls[..n as usize]);
        if matches!(name.as_str(), "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd") {
            return false;
        }
    }
    let mut rect = RECT::default();
    if unsafe { GetWindowRect(hwnd, &mut rect) }.is_err() {
        return false;
    }
    let hmon = unsafe { MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST) };
    if hmon.0.is_null() {
        return false;
    }
    let mut info = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    if !unsafe { GetMonitorInfoW(hmon, &mut info) }.as_bool() {
        return false;
    }
    let mon = info.rcMonitor;
    rect.left <= mon.left + 2
        && rect.top <= mon.top + 2
        && rect.right >= mon.right - 2
        && rect.bottom >= mon.bottom - 2
}

/// 电源状态：(是否在用电池, 电量百分比)
pub fn power_status() -> (Option<bool>, Option<f64>) {
    let mut st = SYSTEM_POWER_STATUS::default();
    if unsafe { GetSystemPowerStatus(&mut st) }.is_ok() {
        let on_battery = match st.ACLineStatus {
            0 => Some(true),
            1 => Some(false),
            _ => None,
        };
        let pct = if st.BatteryLifePercent <= 100 {
            Some(st.BatteryLifePercent as f64)
        } else {
            None
        };
        (on_battery, pct)
    } else {
        (None, None)
    }
}
