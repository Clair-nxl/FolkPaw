//! 平台抽象层：所有和操作系统相关的查询都收敛在这里。
//! 目前只实现 Windows；其他平台走降级实现（返回 None），
//! 以后接 macOS 只需新增一个模块并在这里 re-export。

#[cfg(target_os = "windows")]
pub mod win;

#[cfg(target_os = "windows")]
pub use win::*;

/// 非 Windows 平台的降级实现：保证代码能编译，上层按"能力不可用"处理
#[cfg(not(target_os = "windows"))]
mod unsupported {
    use serde::Serialize;

    /// 矩形区域（物理像素），用于描述显示器工作区
    #[derive(Clone, Copy, Debug, Serialize)]
    pub struct Rect {
        pub x: i32,
        pub y: i32,
        pub width: i32,
        pub height: i32,
    }

    pub fn cursor_pos() -> Option<(i32, i32)> {
        None
    }

    pub fn work_area_at(_x: i32, _y: i32) -> Option<Rect> {
        None
    }

    pub fn primary_work_area() -> Option<Rect> {
        None
    }

    pub fn foreground_info() -> (Option<String>, Option<String>) {
        (None, None)
    }

    pub fn idle_minutes() -> Option<f64> {
        None
    }

    pub fn foreground_fullscreen(_our_hwnd: isize) -> bool {
        false
    }

    pub fn power_status() -> (Option<bool>, Option<f64>) {
        (None, None)
    }
}

#[cfg(not(target_os = "windows"))]
pub use unsupported::*;
