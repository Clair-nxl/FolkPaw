//! FolkPaw 的 Tauri 主进程：
//! - 创建透明无边框置顶窗口（配置在 tauri.conf.json）
//! - 系统托盘：显示/隐藏、置顶开关、完全点击穿透开关、退出
//! - 窗口物理：拖拽跟手、松手抛掷、落地回弹、边缘防飞出屏幕
//! - 智能点击穿透：光标不在宠物热区时整窗穿透，进入热区恢复可交互

mod platform;

use std::collections::{HashSet, VecDeque};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::menu::{CheckMenuItem, ContextMenu, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, State, WebviewWindow};

/// 窗口标签，与 tauri.conf.json 里的 label 保持一致
const PET_WINDOW: &str = "pet";
/// 托盘图标 id
const TRAY_ID: &str = "folkpaw-tray";
/// 重力加速度（物理像素 / 秒²）
const GRAVITY: f64 = 2600.0;
/// 落地回弹系数（落地反弹保留的速度比例）
const FLOOR_RESTITUTION: f64 = 0.42;
/// 侧壁/顶部回弹系数
const WALL_RESTITUTION: f64 = 0.5;
/// 竖直速度低于该值就判定为"落地停稳"
const SETTLE_SPEED: f64 = 150.0;
/// 物理线程步长（约 125Hz）
const PHYSICS_STEP_MS: u64 = 8;
/// 智能穿透轮询间隔（约 100Hz，GetCursorPos 很便宜）
const CLICK_THROUGH_POLL_MS: u64 = 10;
/// 抛掷速度上限（防止甩得太夸张）
const MAX_THROW_SPEED: f64 = 3800.0;
/// 判定"这是拖动而不是点击"的位移阈值（物理像素）
const DRAG_MOVE_THRESHOLD: f64 = 4.0;

/// 前端上报的宠物热区（物理像素，相对窗口左上角）
#[derive(Clone, Copy, Debug, Serialize, serde::Deserialize)]
pub struct HitRegion {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// 发给前端的运行时状态
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct RuntimeState {
    visible: bool,
    always_on_top: bool,
    manual_click_through: bool,
    scale_factor: f64,
}

/// 抛掷开始事件负载
#[derive(Clone, Serialize)]
struct ThrowPayload {
    vx: f64,
    vy: f64,
}

/// 飞行中事件负载（前端据此做身体倾斜）
#[derive(Clone, Serialize)]
struct FlightPayload {
    vx: f64,
    vy: f64,
}

/// 落地/回弹事件负载
#[derive(Clone, Serialize)]
struct LandPayload {
    /// 落地冲击强度，0.15–1.3，前端换算成 squash 幅度
    strength: f64,
    /// true = 弹起，false = 最终停稳
    bounce: bool,
}

/// drag_end 的返回值：前端据此区分"点击"和"拖动"
#[derive(Clone, Serialize)]
struct DragEndResult {
    moved: bool,
    vx: f64,
    vy: f64,
}

/// 全局运行时状态：托盘、命令、物理线程共享
pub struct AppState {
    /// 托盘里的"完全点击穿透"开关（开启后整窗不接收鼠标）
    manual_click_through: AtomicBool,
    /// 前端上报的宠物热区（物理像素，窗口内坐标）
    hit_region: Mutex<Option<HitRegion>>,
    /// 是否正在拖拽
    dragging: AtomicBool,
    /// 是否处于抛掷/下落状态
    flying: AtomicBool,
    /// 抓取偏移：光标相对窗口左上角的距离（物理像素）
    grab_offset: Mutex<(f64, f64)>,
    /// 拖拽开始时的窗口位置，用于判断"点击"还是"拖动"
    drag_start_pos: Mutex<(f64, f64)>,
    /// 拖拽过程中的光标采样 (时间, x, y)，用于松手时算速度
    samples: Mutex<VecDeque<(Instant, f64, f64)>>,
    /// 飞行中的速度（物理像素/秒）
    velocity: Mutex<(f64, f64)>,
    /// 窗口是否可见
    visible: AtomicBool,
    /// 窗口是否置顶
    always_on_top: AtomicBool,
    /// 托盘菜单项句柄，用于同步勾选状态
    tray_top_item: Mutex<Option<CheckMenuItem<tauri::Wry>>>,
    tray_click_item: Mutex<Option<CheckMenuItem<tauri::Wry>>>,
    tray_autohide_item: Mutex<Option<CheckMenuItem<tauri::Wry>>>,
    /// 全屏应用覆盖时是否自动隐藏（默认关闭，避免在 IDE/浏览器全屏时宠物消失）
    auto_hide_fullscreen: AtomicBool,
    /// 当前是否因全屏自动隐藏（不改变用户手动的 visible 状态）
    auto_hidden: AtomicBool,
    /// manifest 声明的权限白名单（未声明的探针字段一律返回 null）
    permissions: Mutex<HashSet<String>>,
    /// 托盘角色列表 (id, 显示名)
    pet_list: Mutex<Vec<(String, String)>>,
    /// 当前角色 id
    current_pet: Mutex<String>,
}

impl AppState {
    fn new() -> Self {
        Self {
            manual_click_through: AtomicBool::new(false),
            hit_region: Mutex::new(None),
            dragging: AtomicBool::new(false),
            flying: AtomicBool::new(false),
            grab_offset: Mutex::new((0.0, 0.0)),
            drag_start_pos: Mutex::new((0.0, 0.0)),
            samples: Mutex::new(VecDeque::new()),
            velocity: Mutex::new((0.0, 0.0)),
            visible: AtomicBool::new(true),
            always_on_top: AtomicBool::new(true),
            tray_top_item: Mutex::new(None),
            tray_click_item: Mutex::new(None),
            tray_autohide_item: Mutex::new(None),
            auto_hide_fullscreen: AtomicBool::new(false),
            auto_hidden: AtomicBool::new(false),
            permissions: Mutex::new(HashSet::new()),
            pet_list: Mutex::new(Vec::new()),
            current_pet: Mutex::new(String::new()),
        }
    }
}

/// 安全取锁：即使锁被毒化也取出内部值，绝不 panic
fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// 读取窗口尺寸（物理像素），失败时用 200×240 兜底
fn window_size(window: &WebviewWindow) -> (f64, f64) {
    match window.outer_size() {
        Ok(size) => (size.width as f64, size.height as f64),
        Err(_) => (200.0, 240.0),
    }
}

/// 把窗口左上角 (x, y) 夹到所在显示器的工作区内，保证不飞出屏幕
fn clamp_to_work_area(
    window: &WebviewWindow,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
) -> (f64, f64) {
    // 以窗口中心点决定落在哪块屏幕（多屏场景）
    let cx = (x + w / 2.0) as i32;
    let cy = (y + h / 2.0) as i32;
    let area = platform::work_area_at(cx, cy).or_else(platform::primary_work_area);
    let Some(area) = area else {
        // 拿不到工作区时只限制在正坐标内
        let _ = window;
        return (x.max(0.0), y.max(0.0));
    };
    // 工作区右/下边界
    let right = (area.x + area.width) as f64;
    let bottom = (area.y + area.height) as f64;
    // 先夹边界，再处理窗口比工作区还大的极端情况
    let min_x = area.x as f64;
    let min_y = area.y as f64;
    let max_x = (right - w).max(min_x);
    let max_y = (bottom - h).max(min_y);
    (x.clamp(min_x, max_x), y.clamp(min_y, max_y))
}

/// 向前端广播当前状态（托盘开关变化时调用）
fn emit_state(app: &AppHandle) {
    let state = app.state::<AppState>();
    let payload = RuntimeState {
        visible: state.visible.load(Ordering::Relaxed),
        always_on_top: state.always_on_top.load(Ordering::Relaxed),
        manual_click_through: state.manual_click_through.load(Ordering::Relaxed),
        scale_factor: app
            .get_webview_window(PET_WINDOW)
            .and_then(|w| w.scale_factor().ok())
            .unwrap_or(1.0),
    };
    // 前端可能还没加载完，emit 失败可以忽略
    let _ = app.emit("pet://state", payload);
}

/// 应用"显示/隐藏"并同步状态
fn apply_visible(app: &AppHandle, visible: bool) {
    let state = app.state::<AppState>();
    state.visible.store(visible, Ordering::Relaxed);
    if let Some(window) = app.get_webview_window(PET_WINDOW) {
        if visible && !state.auto_hidden.load(Ordering::Relaxed) {
            let _ = window.show();
            // 重新显示时补一次置顶，防止被别的置顶窗口压住
            if state.always_on_top.load(Ordering::Relaxed) {
                let _ = window.set_always_on_top(true);
            }
        } else {
            let _ = window.hide();
        }
    }
    emit_state(app);
}

/// 应用"置顶"开关并同步托盘勾选状态
fn apply_always_on_top(app: &AppHandle, enabled: bool) {
    let state = app.state::<AppState>();
    state.always_on_top.store(enabled, Ordering::Relaxed);
    if let Some(window) = app.get_webview_window(PET_WINDOW) {
        let _ = window.set_always_on_top(enabled);
    }
    if let Some(item) = lock(&state.tray_top_item).as_ref() {
        let _ = item.set_checked(enabled);
    }
    emit_state(app);
}

/// 应用"完全点击穿透"开关并同步托盘勾选状态
fn apply_manual_click_through(app: &AppHandle, enabled: bool) {
    let state = app.state::<AppState>();
    state.manual_click_through.store(enabled, Ordering::Relaxed);
    if let Some(item) = lock(&state.tray_click_item).as_ref() {
        let _ = item.set_checked(enabled);
    }
    emit_state(app);
}

/// 构建菜单（托盘与宠物右键共用）：显示/隐藏、置顶、穿透、全屏自动隐藏、切换角色、内容分级、退出
fn build_menu(
    app: &AppHandle,
    pets: &[(String, String)],
    current: &str,
    autohide: bool,
) -> tauri::Result<(
    Menu<tauri::Wry>,
    CheckMenuItem<tauri::Wry>,
    CheckMenuItem<tauri::Wry>,
    CheckMenuItem<tauri::Wry>,
)> {
    let toggle_item = MenuItem::with_id(app, "toggle_visible", "显示 / 隐藏", true, None::<&str>)?;
    let top_item = CheckMenuItem::with_id(app, "always_on_top", "窗口置顶", true, true, None::<&str>)?;
    let click_item =
        CheckMenuItem::with_id(app, "click_through", "完全点击穿透", true, false, None::<&str>)?;
    let autohide_item = CheckMenuItem::with_id(
        app,
        "auto_hide",
        "全屏应用时自动隐藏",
        true,
        autohide,
        None::<&str>,
    )?;

    // “切换角色”子菜单：每只宠物一个勾选项
    let mut pet_items: Vec<CheckMenuItem<tauri::Wry>> = Vec::new();
    for (id, name) in pets {
        let item_id = format!("pet_switch:{}", id);
        let checked = id == current;
        pet_items.push(CheckMenuItem::with_id(app, item_id, name, true, checked, None::<&str>)?);
    }
    let placeholder;
    let pet_refs: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> = if pet_items.is_empty() {
        placeholder = MenuItem::with_id(app, "pet_none", "（角色加载中）", false, None::<&str>)?;
        vec![&placeholder]
    } else {
        pet_items.iter().map(|i| i as &dyn tauri::menu::IsMenuItem<tauri::Wry>).collect()
    };
    let pet_sub = Submenu::with_items(app, "切换角色", true, &pet_refs)?;

    // “内容分级 / 风格”子菜单：防吓模式 / 暗黑原味 / 恐怖猎奇 / 反差萌
    let style_safe = MenuItem::with_id(app, "style:safe", "防吓模式（温和）", true, None::<&str>)?;
    let style_dark = MenuItem::with_id(app, "style:dark", "暗黑原味（默认）", true, None::<&str>)?;
    let style_gore = MenuItem::with_id(app, "style:gore", "恐怖猎奇（拉满）", true, None::<&str>)?;
    let style_cute = MenuItem::with_id(app, "style:cute", "反差萌皮肤", true, None::<&str>)?;
    let style_sub = Submenu::with_items(
        app,
        "内容分级 / 风格",
        true,
        &[&style_safe, &style_dark, &style_gore, &style_cute],
    )?;

    let sep = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", "退出 FolkPaw", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &toggle_item,
            &top_item,
            &click_item,
            &autohide_item,
            &pet_sub,
            &style_sub,
            &sep,
            &quit_item,
        ],
    )?;
    Ok((menu, top_item, click_item, autohide_item))
}

/// 统一处理托盘菜单与宠物右键菜单的事件（Builder::on_menu_event 会收到全部菜单事件）
fn handle_menu_event(app: &AppHandle, id: &str) {
    let state = app.state::<AppState>();
    match id {
        "toggle_visible" => {
            let next = !state.visible.load(Ordering::Relaxed);
            apply_visible(app, next);
        }
        "always_on_top" => {
            let next = !state.always_on_top.load(Ordering::Relaxed);
            apply_always_on_top(app, next);
        }
        "click_through" => {
            let next = !state.manual_click_through.load(Ordering::Relaxed);
            apply_manual_click_through(app, next);
            // 开启后宠物就点不到了，通知前端气泡提示怎么恢复
            let _ = app.emit("pet://click-through", next);
        }
        "auto_hide" => {
            let next = !state.auto_hide_fullscreen.load(Ordering::Relaxed);
            state.auto_hide_fullscreen.store(next, Ordering::Relaxed);
            if let Some(item) = lock(&state.tray_autohide_item).as_ref() {
                let _ = item.set_checked(next);
            }
            // 关闭该选项时，如果宠物正因全屏被藏着，立刻召唤回来
            if !next && state.auto_hidden.swap(false, Ordering::Relaxed) {
                if let Some(window) = app.get_webview_window(PET_WINDOW) {
                    if state.visible.load(Ordering::Relaxed) {
                        let _ = window.show();
                        if state.always_on_top.load(Ordering::Relaxed) {
                            let _ = window.set_always_on_top(true);
                        }
                    }
                }
                let _ = app.emit("pet://fullscreen", false);
            }
        }
        "quit" => {
            app.exit(0);
        }
        other if other.starts_with("pet_switch:") => {
            let pet_id = other.trim_start_matches("pet_switch:").to_string();
            *lock(&state.current_pet) = pet_id.clone();
            let _ = app.emit("pet://switch-pet", pet_id);
        }
        other if other.starts_with("style:") => {
            let mode = other.trim_start_matches("style:").to_string();
            let _ = app.emit("pet://style", mode);
        }
        _ => {}
    }
}

/// 在宠物身上点右键：弹出与托盘一致的菜单（切换角色 / 内容分级 / 显示隐藏等）
#[tauri::command]
fn show_context_menu(app: AppHandle) {
    let state = app.state::<AppState>();
    let pets = lock(&state.pet_list).clone();
    let current = lock(&state.current_pet).clone();
    let autohide = state.auto_hide_fullscreen.load(Ordering::Relaxed);
    let Ok((menu, top_item, click_item, autohide_item)) =
        build_menu(&app, &pets, &current, autohide)
    else {
        return;
    };
    // 右键菜单与托盘共用勾选句柄，状态保持一致
    *lock(&state.tray_top_item) = Some(top_item);
    *lock(&state.tray_click_item) = Some(click_item);
    *lock(&state.tray_autohide_item) = Some(autohide_item);
    let Some(wv) = app.get_webview_window(PET_WINDOW) else {
        return;
    };
    // WebviewWindow → 底层 Window，用于在光标处弹出原生菜单
    let window: tauri::Window<tauri::Wry> = wv.as_ref().window();
    let _ = menu.popup(window);
}

/// 构建系统托盘：显示/隐藏、置顶、穿透、切换角色、分级风格、退出
fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let state = app.state::<AppState>();
    let pets = lock(&state.pet_list).clone();
    let current = lock(&state.current_pet).clone();
    let autohide = state.auto_hide_fullscreen.load(Ordering::Relaxed);
    let (menu, top_item, click_item, autohide_item) = build_menu(app, &pets, &current, autohide)?;

    // 把勾选项句柄存进全局状态，方便命令/线程里同步勾选
    *lock(&state.tray_top_item) = Some(top_item);
    *lock(&state.tray_click_item) = Some(click_item);
    *lock(&state.tray_autohide_item) = Some(autohide_item);

    // 托盘构建器（菜单事件统一由 Builder::on_menu_event 处理）
    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        // 左键单击不弹菜单，而是切换显示/隐藏；右键才弹菜单
        .show_menu_on_left_click(false)
        .tooltip("FolkPaw · 民俗灵宠（左键显示/隐藏，右键菜单）")
        .on_tray_icon_event(|tray, event| {
            // 左键抬起：切换显示/隐藏
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                let state = app.state::<AppState>();
                let next = !state.visible.load(Ordering::Relaxed);
                apply_visible(app, next);
            }
        });

    // 用应用图标作为托盘图标
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

/// 物理线程：负责拖拽跟手 + 抛掷/下落/回弹/停稳
fn spawn_physics_thread(app: AppHandle) {
    std::thread::spawn(move || {
        let state = app.state::<AppState>();
        // 上一次发射飞行事件的时间，用于限频到约 30Hz
        let mut last_flight_emit = Instant::now();
        loop {
            // 固定步长休眠，约 125Hz
            std::thread::sleep(Duration::from_millis(PHYSICS_STEP_MS));
            // 窗口还没创建好时跳过这一拍
            let Some(window) = app.get_webview_window(PET_WINDOW) else {
                continue;
            };

            if state.dragging.load(Ordering::Relaxed) {
                // —— 拖拽模式：窗口左上角 = 光标 - 抓取偏移 ——
                let Some((cx, cy)) = platform::cursor_pos() else {
                    continue;
                };
                let (ox, oy) = *lock(&state.grab_offset);
                let (w, h) = window_size(&window);
                // 目标位置再夹到工作区内（拖到屏幕边不越界）
                let (tx, ty) = clamp_to_work_area(&window, cx as f64 - ox, cy as f64 - oy, w, h);
                let _ = window.set_position(PhysicalPosition::new(
                    tx.round() as i32,
                    ty.round() as i32,
                ));
                // 记录采样点，松手时用来算抛掷速度
                let mut samples = lock(&state.samples);
                samples.push_back((Instant::now(), cx as f64, cy as f64));
                // 只保留最近 12 个采样（约 100ms）
                while samples.len() > 12 {
                    samples.pop_front();
                }
            } else if state.flying.load(Ordering::Relaxed) {
                // —— 飞行模式：重力积分 + 边界反弹 + 落地判定 ——
                let Ok(pos) = window.outer_position() else {
                    continue;
                };
                let dt = PHYSICS_STEP_MS as f64 / 1000.0;
                let (mut vx, mut vy) = *lock(&state.velocity);
                // 重力加速 + 轻微空气阻力
                vy += GRAVITY * dt;
                vx *= 0.999;
                vy *= 0.999;
                let (w, h) = window_size(&window);
                let mut x = pos.x as f64 + vx * dt;
                let mut y = pos.y as f64 + vy * dt;
                // 本拍发生的落地事件（最多一次）
                let mut landed: Option<(f64, bool)> = None;

                // 取窗口中心所在显示器的工作区
                let area = platform::work_area_at((x + w / 2.0) as i32, (y + h / 2.0) as i32)
                    .or_else(platform::primary_work_area);
                if let Some(area) = area {
                    let left = area.x as f64;
                    let top = area.y as f64;
                    let right = (area.x + area.width) as f64;
                    let bottom = (area.y + area.height) as f64;

                    // 左边界
                    if x < left {
                        x = left;
                        vx = vx.abs() * WALL_RESTITUTION;
                    }
                    // 右边界
                    if x + w > right {
                        x = right - w;
                        vx = -vx.abs() * WALL_RESTITUTION;
                    }
                    // 上边界
                    if y < top {
                        y = top;
                        vy = vy.abs() * WALL_RESTITUTION;
                    }
                    // 下边界（地面 = 任务栏上沿）
                    if y + h > bottom {
                        y = bottom - h;
                        if vy > SETTLE_SPEED {
                            // 还弹得起来：反弹并通知前端做 squash
                            let impact = vy;
                            vy = -vy * FLOOR_RESTITUTION;
                            vx *= 0.82;
                            landed = Some(((impact / 1500.0).clamp(0.15, 1.3), true));
                        } else {
                            // 竖直速度已经很小：贴地摩擦直到停稳
                            vy = 0.0;
                            vx *= 0.86;
                            if vx.abs() < 25.0 {
                                vx = 0.0;
                                state.flying.store(false, Ordering::Relaxed);
                                landed = Some((0.28, false));
                            }
                        }
                    }
                }

                // 写回速度并移动窗口
                *lock(&state.velocity) = (vx, vy);
                let _ = window.set_position(PhysicalPosition::new(
                    x.round() as i32,
                    y.round() as i32,
                ));

                // 有落地就通知前端（squash 动画）
                if let Some((strength, bounce)) = landed {
                    let _ = app.emit("pet://land", LandPayload { strength, bounce });
                }
                // 限频广播飞行速度，前端用来做倾斜
                if last_flight_emit.elapsed() >= Duration::from_millis(33) {
                    last_flight_emit = Instant::now();
                    let _ = app.emit("pet://flight", FlightPayload { vx, vy });
                }
            }
            // 空闲时不做事，等下一拍
        }
    });
}

/// 智能点击穿透线程：
/// 光标在宠物热区外 → 整窗忽略鼠标事件（真正穿透到桌面）；
/// 光标进入热区 → 恢复可交互；拖拽/飞行/手动穿透有更高优先级。
fn spawn_click_through_thread(app: AppHandle) {
    std::thread::spawn(move || {
        let state = app.state::<AppState>();
        // 最近一次生效的穿透状态，只在变化时调用系统 API
        let mut last_ignore = false;
        loop {
            std::thread::sleep(Duration::from_millis(CLICK_THROUGH_POLL_MS));
            let Some(window) = app.get_webview_window(PET_WINDOW) else {
                continue;
            };
            // 窗口隐藏时不需要处理
            if !state.visible.load(Ordering::Relaxed) {
                continue;
            }
            // 拖拽/飞行中必须保持可交互
            let busy =
                state.dragging.load(Ordering::Relaxed) || state.flying.load(Ordering::Relaxed);
            let desired = if busy {
                false
            } else if state.manual_click_through.load(Ordering::Relaxed) {
                // 托盘手动开启"完全穿透"：无条件穿透
                true
            } else {
                // 智能模式：光标在热区内才可交互
                // 注意：先拷贝热区再调用窗口 API，绝不持有 MutexGuard 跨主线程调用，
                // 否则页面重载时前端 set_hit_region 与本线程会互相等待造成死锁
                let region = *lock(&state.hit_region);
                let pos = window.inner_position().ok();
                match (platform::cursor_pos(), region, pos) {
                    (Some((cx, cy)), Some(hr), Some(pos)) => {
                        // 光标换算到窗口内坐标（物理像素）
                        let rx = cx as f64 - pos.x as f64;
                        let ry = cy as f64 - pos.y as f64;
                        let inside =
                            rx >= hr.x && rx <= hr.x + hr.w && ry >= hr.y && ry <= hr.y + hr.h;
                        !inside
                    }
                    // 信息不全时保持可交互，避免宠物"点不到"
                    _ => false,
                }
            };
            if desired != last_ignore {
                let _ = window.set_ignore_cursor_events(desired);
                last_ignore = desired;
            }
        }
    });
}

/// 全屏检测线程：前台应用全屏覆盖时自动隐藏宠物，退出全屏后恢复
fn spawn_fullscreen_thread(app: AppHandle) {
    std::thread::spawn(move || {
        let state = app.state::<AppState>();
        let mut last_hidden = false;
        loop {
            std::thread::sleep(Duration::from_millis(500));
            let Some(window) = app.get_webview_window(PET_WINDOW) else {
                continue;
            };
            let our_hwnd = window.hwnd().map(|h| h.0 as isize).unwrap_or(0);
            // 只有用户显式开启“全屏应用时自动隐藏”才生效
            let enabled = state.auto_hide_fullscreen.load(Ordering::Relaxed);
            let hidden = enabled && platform::foreground_fullscreen(our_hwnd);
            if hidden != last_hidden {
                last_hidden = hidden;
                state.auto_hidden.store(hidden, Ordering::Relaxed);
                if hidden {
                    let _ = window.hide();
                } else if state.visible.load(Ordering::Relaxed) {
                    let _ = window.show();
                    if state.always_on_top.load(Ordering::Relaxed) {
                        let _ = window.set_always_on_top(true);
                    }
                }
                let _ = app.emit("pet://fullscreen", hidden);
            }
        }
    });
}

/// 系统探针返回值（未授权字段为 null）
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProbeResult {
    foreground_process: Option<String>,
    window_title: Option<String>,
    idle_minutes: Option<f64>,
    fullscreen: Option<bool>,
    on_battery: Option<bool>,
    battery_percent: Option<f64>,
}

/// 托盘角色列表项
#[derive(Clone, Deserialize)]
struct PetInfo {
    id: String,
    name: String,
}

/// 上报 manifest 权限白名单
#[tauri::command]
fn set_permissions(state: State<'_, AppState>, permissions: Vec<String>) {
    let mut set = lock(&state.permissions);
    set.clear();
    for p in permissions {
        set.insert(p);
    }
}

/// 前端把角色列表交过来：列表变化时才重建托盘“切换角色”子菜单
/// （切换角色会整页重载，每次重载都重建托盘菜单容易在 Windows 上触发菜单/主线程竞争）
#[tauri::command]
fn set_pet_list(app: AppHandle, state: State<'_, AppState>, pets: Vec<PetInfo>, current: String) {
    let new_list: Vec<(String, String)> = pets.into_iter().map(|p| (p.id, p.name)).collect();
    let list_changed = {
        let mut list = lock(&state.pet_list);
        let changed = *list != new_list;
        if changed {
            *list = new_list.clone();
        }
        changed
    };
    *lock(&state.current_pet) = current.clone();
    if !list_changed {
        return;
    }
    let autohide = state.auto_hide_fullscreen.load(Ordering::Relaxed);
    if let Ok((menu, top_item, click_item, autohide_item)) =
        build_menu(&app, &new_list, &current, autohide)
    {
        *lock(&state.tray_top_item) = Some(top_item);
        *lock(&state.tray_click_item) = Some(click_item);
        *lock(&state.tray_autohide_item) = Some(autohide_item);
        if let Some(tray) = app.tray_by_id(TRAY_ID) {
            let _ = tray.set_menu(Some(menu));
        }
    }
}

/// 读取系统探针：按 manifest 声明的权限逐项放行
#[tauri::command]
fn probe_system(app: AppHandle, state: State<'_, AppState>) -> ProbeResult {
    let allowed = lock(&state.permissions);
    let has_fg = allowed.contains("window.foreground");
    let has_idle = allowed.contains("system.idle");
    let has_battery = allowed.contains("system.battery");
    drop(allowed);

    let (fg_process, fg_title, fullscreen) = if has_fg {
        let (p, t) = platform::foreground_info();
        let fg_hwnd = app
            .get_webview_window(PET_WINDOW)
            .and_then(|w| w.hwnd().ok())
            .map(|h| h.0 as isize)
            .unwrap_or(0);
        (p, t, Some(platform::foreground_fullscreen(fg_hwnd)))
    } else {
        (None, None, None)
    };
    let idle = if has_idle { platform::idle_minutes() } else { None };
    let (on_battery, battery_percent) = if has_battery {
        platform::power_status()
    } else {
        (None, None)
    };
    ProbeResult {
        foreground_process: fg_process,
        window_title: fg_title,
        idle_minutes: idle,
        fullscreen,
        on_battery,
        battery_percent,
    }
}

/// 把窗口平滑移动到屏幕锚点
#[tauri::command]
fn move_to_anchor(window: WebviewWindow, anchor: String, tween_ms: Option<u64>) {
    let Ok(pos) = window.outer_position() else {
        return;
    };
    let (w, h) = window_size(&window);
    let area = platform::work_area_at(
        (pos.x as f64 + w / 2.0) as i32,
        (pos.y as f64 + h / 2.0) as i32,
    )
    .or_else(platform::primary_work_area);
    let Some(area) = area else {
        return;
    };
    let margin = 16.0;
    let left = area.x as f64 + margin;
    let right = (area.x + area.width) as f64 - w - margin;
    let top = area.y as f64 + margin;
    let bottom = (area.y + area.height) as f64 - h;
    let (tx, ty) = match anchor.as_str() {
        "bottom-left" => (left, bottom),
        "top-right" => (right, top),
        "top-left" => (left, top),
        "center" => ((area.x as f64 + (area.width as f64 - w) / 2.0), (area.y as f64 + (area.height as f64 - h) / 2.0)),
        _ => (right, bottom),
    };
    let (sx, sy) = (pos.x as f64, pos.y as f64);
    let ms = tween_ms.unwrap_or(800).clamp(0, 5000);
    std::thread::spawn(move || {
        let steps = (ms / 16).max(1);
        for i in 1..=steps {
            let k = i as f64 / steps as f64;
            let e = k * k * (3.0 - 2.0 * k);
            let x = sx + (tx - sx) * e;
            let y = sy + (ty - sy) * e;
            let _ = window.set_position(PhysicalPosition::new(x.round() as i32, y.round() as i32));
            std::thread::sleep(Duration::from_millis(16));
        }
    });
}

/// 读取当前运行时状态
#[tauri::command]
fn get_state(window: WebviewWindow, state: State<'_, AppState>) -> RuntimeState {
    RuntimeState {
        visible: state.visible.load(Ordering::Relaxed),
        always_on_top: state.always_on_top.load(Ordering::Relaxed),
        manual_click_through: state.manual_click_through.load(Ordering::Relaxed),
        scale_factor: window.scale_factor().unwrap_or(1.0),
    }
}

/// 前端上报宠物热区（物理像素，窗口内坐标）
#[tauri::command]
fn set_hit_region(state: State<'_, AppState>, region: HitRegion) {
    *lock(&state.hit_region) = Some(region);
}

/// 开始拖拽：记录抓取偏移和起始窗口位置
#[tauri::command]
fn drag_start(window: WebviewWindow, state: State<'_, AppState>) -> Result<(), String> {
    // 光标位置拿不到时直接返回错误（例如锁屏瞬间）
    let (cx, cy) = platform::cursor_pos().ok_or_else(|| "无法读取光标位置".to_string())?;
    // 窗口当前外框位置
    let pos = window.outer_position().map_err(|e| e.to_string())?;
    // 抓取偏移 = 光标 - 窗口左上角，保证拖拽时"抓哪儿是哪儿"
    *lock(&state.grab_offset) = (cx as f64 - pos.x as f64, cy as f64 - pos.y as f64);
    // 记录起始位置，用来区分点击与拖动
    *lock(&state.drag_start_pos) = (pos.x as f64, pos.y as f64);
    // 清空上一次的采样
    lock(&state.samples).clear();
    // 如果在飞行中被抓住，立刻停下
    state.flying.store(false, Ordering::Relaxed);
    *lock(&state.velocity) = (0.0, 0.0);
    // 标记进入拖拽模式，物理线程下一拍开始跟手
    state.dragging.store(true, Ordering::Relaxed);
    Ok(())
}

/// 结束拖拽：根据最近 100ms 的光标采样计算速度，决定是否抛掷
#[tauri::command]
fn drag_end(window: WebviewWindow, state: State<'_, AppState>) -> Result<DragEndResult, String> {
    // 先退出拖拽模式
    state.dragging.store(false, Ordering::Relaxed);
    // 计算位移，判断是点击还是拖动
    let pos = window.outer_position().map_err(|e| e.to_string())?;
    let (sx, sy) = *lock(&state.drag_start_pos);
    let moved = ((pos.x as f64 - sx).powi(2) + (pos.y as f64 - sy).powi(2)).sqrt()
        > DRAG_MOVE_THRESHOLD;

    // 只取最近 100ms 的采样算速度
    let (mut vx, mut vy) = (0.0_f64, 0.0_f64);
    {
        let samples = lock(&state.samples);
        let now = Instant::now();
        let recent: Vec<(Instant, f64, f64)> = samples
            .iter()
            .filter(|(t, _, _)| now.duration_since(*t) <= Duration::from_millis(100))
            .copied()
            .collect();
        if recent.len() >= 2 {
            // 首尾两点求平均速度
            if let (Some(first), Some(last)) = (recent.first(), recent.last()) {
                let dt = last.0.duration_since(first.0).as_secs_f64();
                if dt > 0.004 {
                    vx = (last.1 - first.1) / dt;
                    vy = (last.2 - first.2) / dt;
                }
            }
        }
    }
    // 限制最大速度，防止"甩飞"
    let speed = (vx * vx + vy * vy).sqrt();
    if speed > MAX_THROW_SPEED {
        let k = MAX_THROW_SPEED / speed;
        vx *= k;
        vy *= k;
    }

    if moved {
        // 真正的拖动：交给物理线程做抛掷/下落
        *lock(&state.velocity) = (vx, vy);
        state.flying.store(true, Ordering::Relaxed);
        let _ = window.emit("pet://throw", ThrowPayload { vx, vy });
    } else {
        // 只是点了一下：不抛掷
        *lock(&state.velocity) = (0.0, 0.0);
    }
    Ok(DragEndResult { moved, vx, vy })
}

/// 手动切换"完全点击穿透"（前端调试或将来设置面板可用）
#[tauri::command]
fn set_manual_click_through(app: AppHandle, enabled: bool) {
    apply_manual_click_through(&app, enabled);
}

/// 手动切换"窗口置顶"
#[tauri::command]
fn set_always_on_top(app: AppHandle, enabled: bool) {
    apply_always_on_top(&app, enabled);
}

/// 应用入口
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // 全局状态必须在 setup 之前注册，托盘/命令/线程都要用
        .manage(AppState::new())
        // 托盘菜单、宠物右键弹出菜单的事件都走这里
        .on_menu_event(|app, event| handle_menu_event(app, event.id().as_ref()))
        .invoke_handler(tauri::generate_handler![
            get_state,
            set_hit_region,
            drag_start,
            drag_end,
            set_manual_click_through,
            set_always_on_top,
            set_permissions,
            set_pet_list,
            probe_system,
            move_to_anchor,
            show_context_menu
        ])
        .setup(|app| {
            let handle = app.handle().clone();

            // 1) 把窗口摆到主屏右下角（任务栏上方），再显示，避免默认位置闪一下
            if let Some(window) = app.get_webview_window(PET_WINDOW) {
                let (w, h) = window_size(&window);
                if let Some(area) = platform::primary_work_area() {
                    let x = (area.x + area.width) as f64 - w - 24.0;
                    let y = (area.y + area.height) as f64 - h;
                    let _ = window.set_position(PhysicalPosition::new(
                        x.round() as i32,
                        y.round() as i32,
                    ));
                }
                let _ = window.show();
                let _ = window.set_always_on_top(true);
            }

            // 2) 系统托盘
            build_tray(&handle)?;

            // 3) 物理线程 + 智能点击穿透线程 + 全屏检测线程
            spawn_physics_thread(handle.clone());
            spawn_click_through_thread(handle.clone());
            spawn_fullscreen_thread(handle);

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("启动 FolkPaw 失败");
}
