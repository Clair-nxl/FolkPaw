# 更新日志

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 与语义化版本。

## [0.1.0] - 2026-12-18

首个公开版本。

### 新增

- **桌面外壳（Tauri 2 + Rust）**：200×240 透明无边框置顶窗口、系统托盘、宠物右键菜单（显示/隐藏、置顶、完全点击穿透、全屏应用时自动隐藏、切换角色、内容分级/风格、退出）。
- **物理互动**：拖拽跟手与边缘吸附、抛掷抛物线、落地挤压回弹、捏脸径向形变、摸头爱心、双击 360ms / 长按 520ms 手势。
- **14 只全球民俗角色**：`ghost_captain`、`yuki_onna`、`jiangshi`、`dokkaebi`、`pontianak`、`vetala`、`jinn`、`vampire`、`tomte`、`wendigo`、`anansi`、`bunyip`、`caishen`、`qitian_dasheng`，每只拥有独立写实暗黑半身立绘（待机 / 开心 / 生气三姿态）、专属技能（双击 / 长按 / 满能量大招）、时段与事件规则、离线话术与内容分级。
- **内容分级与防吓模式**：防吓模式（`gore_level = 0`）、暗黑原味（1，默认）、恐怖猎奇（2 + `gothic_gore`）、反差萌（`cute_counter`），托盘与右键菜单随时切换。
- **行为规则引擎**：YAML DSL 支持时间、农历、空闲、前台进程、电量、全屏、宠物状态与情绪等条件，`all` / `any` / `not`、事件计数窗口、`priority + weight` 竞争、冷却、概率与 soft/hard 抢占；保存后 1.5 秒热重载，解析失败回滚上一版。
- **渲染后端**：PIXI v8 精灵/分层模式（程序化果冻动画、捏脸滤镜、20 个程序化特效、对话气泡）；Three.js + three-vrm 3D 模式（GLB 内置动画片段、VRM 人形/表情/视线跟随/弹簧骨骼）；Live2D Cubism 4 模式（动作组、表情、眨眼物理、视线跟随）；气泡 / 爱心 / 技能粒子由 Canvas2D 叠加层统一绘制。
- **3 个模型示例包**：`demo_live2d`（Hiyori）、`demo_3d_glb`（RobotExpressive，CC0）、`demo_3d_vrm`（pixiv/three-vrm 示例）。
- **系统探针与权限白名单**：Windows 前台进程/标题、空闲时间、全屏检测、电量状态；未在 manifest 声明的权限字段返回 `null`。
- **文档与脚本**：README、PROPOSAL、CONTRIBUTING、THIRD_PARTY_NOTICES、示例 manifest/规则，以及素材生成脚本（`gen_all_pets.py`、`build_sprites.py`、`gen_demo_packages.py`）。

### 修复

- 修复切换角色 / 页面重载时点击穿透线程与主线程互相等待导致的卡死问题（不再持有热区锁跨窗口 API 调用）。
- 修复满幅角色贴边时 U2Net 抠图返回空蒙版的问题（推理前补灰边）。
