// 发布构建时隐藏控制台窗口（Windows 子系统），避免双击 exe 弹出黑框
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

// 程序入口：真正的逻辑都在 lib.rs 的 run() 里
fn main() {
    folkpaw_lib::run();
}
