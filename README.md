# FolkPaw · 民俗灵宠

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Tauri 2](https://img.shields.io/badge/Tauri-2.x-24C8DB)](https://tauri.app/)
[![PIXI.js v8](https://img.shields.io/badge/PIXI.js-v8-E72264)](https://pixijs.com/)
[![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178C6)](tsconfig.json)
[![Platform](https://img.shields.io/badge/platform-Windows%20x64-0078D6)](#运行)

> 全球民俗怪谈 × 可配置行为规划桌面宠物。透明置顶、本地优先、不联网也能玩；支持写实半身立绘、3D VRM/GLB 与 Live2D 三种渲染后端。

![14 只民俗角色三姿态总览](docs/demo-sheet.png)

## 亮点

- **14 只全球民俗怪谈角色 + 3 个模型示例**：幽灵船长、雪女、僵尸、鬼怪、鬼妻、尸灵、镇尼、吸血鬼、北欧家精、温迪戈、阿南西、邦伊普水怪、财神爷、齐天大圣；每只有独立写实暗黑半身立绘（待机 / 开心 / 生气三姿态）、专属技能与时段行为。
- **行为规划引擎（YAML 规则 DSL）**：按时间、农历、深夜 / 血月、空闲、前台工作软件、电量、宠物情绪与互动事件触发；`priority + weight` 竞争、冷却、概率、soft / hard 抢占；保存后 1.5 秒热重载，解析失败保留上一版。例如财神爷在工作时段检测到 IDE / 终端且你在活跃，就会摇钱树撒钱。
- **三种渲染后端**：PIXI v8 精灵/分层（程序化果冻动画 + 20 个程序化特效）、Three.js + three-vrm（GLB 动画片段 / VRM 人形、表情、视线、弹簧骨骼）、Live2D Cubism 4（动作、表情、眨眼物理、视线跟随）。
- **桌面级互动**：透明无边框置顶窗口、拖拽跟手、抛掷与落地挤压回弹、捏脸径向形变、摸头爱心、双击 / 长按 / 满能量技能、多屏边界保护、系统托盘、宠物右键菜单、智能点击穿透、全屏应用时自动隐藏。
- **内容分级与防吓模式**：默认暗黑原味（`gore_level = 1`），可一键切到防吓模式（0）、恐怖猎奇（2）、反差萌；猎奇特效只在 `gore_level >= 2` 且 `gothic_gore` 时启用。
- **本地优先、隐私友好**：默认不联网、LLM 关闭；系统探针受 manifest `permissions` 白名单门控；设置与亲密度只写本地文件，无数据库、无登录、无云服务。
- **社区二创**：标准 `manifest.json` + 8 个固定换装槽位 + 捏脸 `morph` 参数 + 规则 YAML；新增角色只需加一个目录并写进 `packages/index.json`，无需改代码。

## 首发 14 只角色（试水版）

| ID | 角色 | 地区 / 民俗出处 | 特色时段行为 | 技能（双击 / 长按 / 满能量） |
| --- | --- | --- | --- | --- |
| `ghost_captain` | 幽灵船船长 | 欧洲 · 飞翔的荷兰人 | 23:00–05:00 血月航行；低电量鬼船警报 | 鬼火提灯 / 海雾弥漫 / 血月航行 |
| `yuki_onna` | 雪女 | 日本 · 雪女 | 22:00–05:00 活跃；午后犯困 | 呵气成霜 / 冰晶结界 / 雪夜寒月 |
| `jiangshi` | 僵尸 | 中国 · 湘西赶尸、镇尸符 | 白天整点巡逻；久坐弹棺材板 | 符纸飘落 / 尸气弥漫 / 血月巡逻 |
| `dokkaebi` | 鬼怪 | 韩国 · Dokkaebi | 21:00–04:00 恶作剧；连摸 3 次变乖 | 鬼火棒 / 裂口面具 / 恶作剧之夜 |
| `pontianak` | 鬼妻 | 东南亚 · Pontianak | 22:00–04:00 低语；连摸 2 次害羞 | 长发低语 / 纸伞夜行 / 血月白裙 |
| `vetala` | 尸灵 | 印度 · 维塔拉二十五故事 | 22:00–05:00 倒挂出谜语 | 谜语古卷 / 枯藤倒挂 / 古咒油灯 |
| `jinn` | 镇尼 | 中东 · 一千零一夜 | 20:00–04:00 活跃；白天懒散 | 黑烟缠身 / 沙暴边缘 / 扭曲愿望 |
| `vampire` | 吸血鬼 | 欧洲 · 罗马尼亚民俗 | 20:00–04:00 活跃；低电量吸血警告 | 斗篷化蝠 / 古堡血月 / 血雾警告 |
| `tomte` | 北欧家宅小精灵 | 北欧 · Tomte / Nisse | 22:00–05:00 守夜；连摸 3 次供粥 | 雪尘抖落 / 斧头敲墙 / 炉火黑烟 |
| `wendigo` | 温迪戈 | 北美 · 阿尔冈昆传说（需尊重标注） | 23:00–05:00 极寒低语 | 冰霜鹿角 / 森林黑影 / 极寒领域 |
| `anansi` | 阿南西 | 西非 · 阿坎族蜘蛛故事神 | 21:00–04:00 织网讲寓言 | 暗影蛛网 / 多眼闪烁 / 故事陷阱 |
| `bunyip` | 邦伊普水怪 | 澳大利亚 · 内陆水域传说 | 20:00–05:00 沼泽低吼；久坐提醒 | 水花四溅 / 沼泽雾 / 巨口低吼 |
| `caishen` | 财神爷 | 中国 · 公版文财神 | **09:00–18:00 检测到工作软件 + 活跃 → 撒钱**；正月初五摇钱树；22:30 后劝睡 | 撒钱 / 聚宝盆 / 摇钱树 |
| `qitian_dasheng` | 齐天大圣 | 中国 · 《西游记》 | 09:00–18:00 工作时段金箍棒助威；晌午蟠桃；深夜守夜 | 如意金箍棒 / 筋斗云 / 大闹天宫 |

另外附带 3 个**模型渲染示例包**（仅用于演示 3D / Live2D 管线，不占 14 只角色名额）：

| ID | 示例 | 渲染方式 | 说明 |
| --- | --- | --- | --- |
| `demo_live2d` | Hiyori（Live2D 示例） | Live2D Cubism 4 | 待机 / 点击动作、眨眼、视线跟随光标 |
| `demo_3d_glb` | 小机器人（GLB 示例） | Three.js GLTF | 内置骨骼动画片段：待机 / 跳跃 / 出拳 / 跳舞 / 坐下 |
| `demo_3d_vrm` | VRM 人形（VRM 示例） | Three.js + three-vrm | 人形骨骼程序化动作、表情、视线跟随、弹簧骨骼 |

## 内容分级与防吓说明（重要）

默认是 **暗黑怪谈（gore_level = 1）**，不是全员萌化；但桌面默认提供一键“防吓模式”，避免误吓。

- **右键宠物 → 内容分级 / 风格**（或托盘右键）可随时切换：
  - **防吓模式（温和）**：`gore_level = 0`，技能优先使用 `gentleSay` 温和台词，画面柔化提亮，不播放猎奇特效。
  - **暗黑原味（默认）**：`gore_level = 1`，保留各文化民俗原本的阴冷、哥特、怪谈气质，技能使用 `fx` 常规特效。
  - **恐怖猎奇（拉满）**：`gore_level = 2` + `style_mode = gothic_gore`，画面更浓烈偏暗，解锁 `goreFx`（如血雾、血月染裙等）。
  - **反差萌皮肤**：`style_mode = cute_counter`，画面提亮增饱和，关闭猎奇特效。
- 每个 `manifest.json` 都声明了 `gore_level`、`style_variants`、`content_warning`；每个技能的 `goreFx` 只在 `gore_level >= 2` 且 `style_mode = gothic_gore` 时才会被使用。
- **全屏静默（可选，默认关闭）**：在右键菜单里勾选「全屏应用时自动隐藏」后，检测到前台全屏应用（游戏 / 全屏视频）时窗口自动隐藏，退出全屏后恢复；默认关闭以免在 IDE、浏览器全屏时宠物消失。
- 隐私：默认不联网、LLM 关闭；`privacy.sendsWindowTitle = false`、`sendsUserText = false`；系统探针只在 manifest 的 `permissions` 白名单内读取（`window.foreground` / `system.idle` / `system.battery`）。
- 文化尊重：所有角色只借用公版民俗概念，造型与文案原创；`wendigo` 等角色已在 `content_warning` 标注“需尊重原住民文化，不做种族/食人写实煽动”，不做现实仇恨或宗教亵渎。

## 截图

| 14 只角色 × 3 姿态 | 3D / Live2D 模型示例 |
| --- | --- |
| ![精灵预览](docs/sprites-preview.png) | ![模型示例](docs/model-demo-sheet.png) |

## 运行

要求：Node 18+、pnpm、Rust 稳定版工具链（MSVC）、Windows 10/11（WebView2，Win11 自带）。

```bash
pnpm install
pnpm tauri dev        # 开发：透明窗口 + 托盘
pnpm typecheck        # TypeScript strict 检查
pnpm build            # 仅前端构建
pnpm tauri build      # 打包 Windows 安装包（NSIS，产物在 src-tauri/target/release/bundle/）
cargo check --manifest-path src-tauri/Cargo.toml
```

首次启动后默认显示上一次选择的角色（初始为 `ghost_captain` 幽灵船长）；右键宠物或托盘图标即可切换 14 只角色与 3 个模型示例。

## 文档导航

- [CONTRIBUTING.md](CONTRIBUTING.md)：开发环境、做一个新角色的最小步骤、内容与版权红线、PR 流程
- [CHANGELOG.md](CHANGELOG.md)：版本更新记录
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)：第三方依赖、模型素材与许可
- [SECURITY.md](SECURITY.md)：漏洞报告与隐私 / 权限模型
- [docs/PROPOSAL.md](docs/PROPOSAL.md)：最初的产品与架构提案（部分内容已演进，以本 README 为准）
- [examples/](examples/)：当前格式的 `manifest.json` 与规则 YAML 样例

## 交互方式

- **点头部**：摸头 → 眯眼、冒爱心、happy 动画。
- **按住脸颊**：捏脸 → 局部径向形变、松手弹性回弹；20 秒内捏 3 次触发角色专属生气规则。
- **悬停头部**：光标热区移动 → 眯眼 + 爱心粒子。
- **拖拽身体**：窗口跟手，松手带惯性抛掷、落地 squash 回弹。
- **双击**：释放主动技能（消耗能量，有冷却）。
- **长按 520ms**：释放第二主动技能。
- **能量蓄满**：自动释放大招。
- **宠物右键**：弹出菜单 —— 显示 / 隐藏、窗口置顶、完全点击穿透、全屏应用时自动隐藏、切换角色（14 只角色 + 3 个模型示例）、内容分级 / 风格、退出。
- **完全点击穿透**：开启后鼠标会直接穿过宠物、宠物不再响应任何点击（宠物会提示一句）；恢复方式是右键托盘图标取消勾选「完全点击穿透」。
- **托盘左键**：显示 / 隐藏（Windows 11 的托盘图标可能折叠在任务栏 `^` 里）；**托盘右键**：同一套菜单。

## 行为规则 DSL（`rules/*.rules.yaml`）

- 条件原子：`time`、`date`、`lunar`（农历）、`weather`、`user.idle_minutes`、`window.process_in`、`window.title_regex`、`pet.state`、`pet.affinity`、`pet.mood.*`、`system.on_battery`、`system.fullscreen`
- 逻辑：`all` / `any` / `not`；事件：`on: { event, count, within }`（`pinch` / `pat` / `double_click` / `long_press`）
- 动作：`anim`、`morph`、`say`、`fx`、`move`、`mood`、`skill`、`llm.story`、`llm.qa`
- 调度：`priority` + `weight` 竞争、`cooldown`、`chance`、`interrupt`（soft / hard）、`intent`
- 修改保存后 1.5 秒内自动热重载；YAML 解析或校验失败会**保留上一版规则**并在控制台提示。

## 角色美术（精灵模式 · 写实暗黑风）

- 每只角色有**独立的写实暗黑风原创立绘**，不再是卡通模板：`packages/<id>/sprites/` 下三张姿态 —— `idle.png`（待机）、`happy.png`（开心 / 技能动作）、`angry.png`（生气 / 被捏），透明底、400×480（逻辑 200×240 的 2 倍）。
- **半身像构图**：角色头肩与上身占满 200×240 窗口宽度（约 150–188 逻辑像素宽），底边贴窗口下沿，不再是全身细长像根棍子；细节、表情和道具在桌面尺寸下也能看清。
- `manifest.json` 里有 `sprites` 字段时，渲染器走**整图精灵模式**：不再叠加槽位图层，动画是程序化果冻手感（蓄力压扁 → 弹射拉伸 → 落地压扁 → 回弹）；`idle` 呼吸 + 轻微摇摆，`sleep` 歪头慢呼吸，`happy` / `skill` 用 `happy` 姿态并起跳，`annoyed` 用 `angry` 姿态并鼓气摇晃。
- 原始出图放在 `scripts/art_raw_real/<id>_<pose>.jpg`（半身像，白底出图），由 `python scripts/build_sprites.py` 统一抠图、裁剪、对齐，并按立绘位置重算 `hotspots`（摸头 / 捏脸 / 拖拽）。抠图优先用 U2Net（`onnxruntime`，推理前四周补灰边避免满幅角色被误判成背景），模型放在 `%TEMP%\folkpaw_models\u2net.onnx` 或用环境变量 `FOLKPAW_MATTE_MODEL` 指定；没有模型时退回纯泛洪抠图（白衣、雾化身体会被抠掉）。
- 槽位分层 PNG（`base/`、`face/` 等）与 `anim/*.json` 仍保留，作为没有 `sprites` 时的分层模式备用；`python scripts/gen_all_pets.py` 可重新生成它们。`docs/sprites-preview.png` 是 14 只 × 3 姿态的总览拼图。

## 模型模式（3D / Live2D）

渲染器按 `manifest.json` 自动选择后端，交互（摸头 / 捏脸 / 拖拽 / 双击 / 长按）、技能、规则引擎、气泡与粒子对三种后端完全一致：

1. **Live2D（`manifest.live2d`）**：`{ "model": "live2d/xxx.model3.json", "motions": { "idle": "Idle", "happy": "TapBody" }, "expressions": { ... } }`。运行时先加载本地 `packages/_lib/live2dcubismcore.min.js`（Cubism Core），再用 PIXI v6 + `pixi-live2d-display` 渲染；支持动作组、表情、眨眼物理与光标视线跟随（`model.focus`）。
2. **3D GLB（`manifest.model3d.format = "glb"`）**：`{ "file": "model/xxx.glb", "animations": { "idle": "Idle", "happy": "Jump", "annoyed": "Punch", "skill": "Dance", "sleep": "Sitting" } }`。用 Three.js `GLTFLoader` + `AnimationMixer` 播放模型内置动画片段；没写映射时按片段名自动猜（Idle / Jump / Punch / Dance / Sitting 等）。
3. **3D VRM（`manifest.model3d.format = "vrm"`）**：`{ "file": "model/xxx.vrm" }`。用 `@pixiv/three-vrm` 加载 VRM 0.x / 1.0：表情（happy / angry / relaxed / blink）、视线跟随光标、弹簧骨骼，没有内置动画时走程序化人形骨骼动作（双臂下垂 / 举手 / 点头 / 摇头）。

- 三种模式都有程序化果冻手感：蓄力压扁 → 弹射拉伸 → 落地压扁 → 回弹；`playSquash` / `setTilt` / 捏脸微形变 / 摸头眯眼（`eyeOpen`）都会作用到模型上。
- 气泡、摸头爱心、技能粒子（20 个预设名）由 `src/render/overlay2d.ts` 的 Canvas2D 叠加层绘制，坐标与 hotspots 一致。
- 新增角色包想用模型：把模型文件放进包目录，在 manifest 里加 `live2d` 或 `model3d` 字段即可（`slots` 可以留空）；不需要改任何代码。
- 模型示例的素材来源与许可见各包 `CREDITS.md`（`demo_live2d` 用 Live2D 官方示例模型 Hiyori，`demo_3d_glb` 用 three.js 示例 RobotExpressive（CC0），`demo_3d_vrm` 用 pixiv/three-vrm 示例 VRM）。`docs/model-demo-sheet.png` 是三个示例在 Tauri 实机里的 idle / happy / skill 截图。

## 做一个新角色（最小步骤）

1. 复制任一 `packages/<id>/` 目录，改 `manifest.json` 的 `id`、`name`、`persona`、`canvas`（默认 200×240）、`hotspots`、`skills`、`energy`。
2. 准备美术（三选一）：
   - **精灵立绘**：把出图放到 `scripts/art_raw_real/<id>_idle.jpg`、`<id>_happy.jpg`、`<id>_angry.jpg`，跑 `python scripts/build_sprites.py` 生成 `sprites/` 并写好 `hotspots`；
   - **3D / Live2D 模型**：把 `.glb` / `.vrm` / `.model3.json` 放进包目录，在 manifest 里加 `model3d` 或 `live2d` 字段（见上一节）；
   - **分层 PNG**：透明底 400×480，放进 `base/`、`face/`、`hair/`、`hat/`、`top/`、`prop/`、`fx/`，槽位名固定为 `body, face, hair, hat, top, bottom, prop, fx`。
3. 写 `rules/<id>.rules.yaml`，并把 id 加进 `packages/index.json`。
4. 保留 `LICENSE` 与 `CREDITS.md`；只使用公版民俗或原创设计，禁止商业 IP 形象。

## 目录结构

```
folkpaw/
├── src-tauri/          # Tauri 2（Rust）：透明窗口、托盘、物理、智能穿透、系统探针
├── src/
│   ├── core/           # manifest / rules / behavior / skills / mood / interact / bridge
│   ├── render/         # 统一渲染接口 api.ts；PIXI v8 精灵/分层、Three.js VRM/GLB（model3d.ts）、Live2D（live2d.ts）、2D 叠加层（overlay2d.ts）
│   └── main.ts
├── packages/           # 14 个角色包 + 3 个模型示例包 + _lib（Live2D Cubism Core）+ index.json
├── scripts/            # art_raw_real 写实原始立绘、build_sprites.py 精灵构建、gen_demo_packages.py 模型示例包、gen_all_pets.py 分层占位生成
├── examples/           # 当前格式的 manifest 与规则样例
├── docs/               # PROPOSAL.md 设计文档、精灵与模型示例截图
├── .github/            # CI（前端类型/构建 + Windows Rust 检查）、Issue / PR 模板
├── LICENSE             # MIT（源代码）
├── THIRD_PARTY_NOTICES.md
├── CONTRIBUTING.md
├── CHANGELOG.md
└── README.md
```

## 许可与合规

- **源代码**：以 [MIT License](LICENSE) 发布。
- **角色包**：`packages/` 下 14 个民俗角色包以 `CC-BY-4.0` 发布（各自目录下有 `LICENSE` 与 `CREDITS.md`）。
- 全部角色仅取材公版民俗 / 古典文学，造型、文案、特效为 FolkPaw 原创；不包含任何受版权保护的游戏 / 动漫 / 商业 IP 形象。
- 财神爷的“撒钱 / 聚宝盆 / 摇钱树”为纯视觉吉祥动画，不含金融理财、交易或诱导付费内容。
- 模型示例的第三方素材（详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)）：`demo_3d_glb` 的 RobotExpressive 为 CC0 1.0；`demo_3d_vrm` 的 VRM 示例允许再分发与修改；`demo_live2d` 的 Hiyori 为 Live2D 官方示例模型（Live2D Free Material License），`packages/_lib/live2dcubismcore.min.js` 为 Live2D Inc. 的 Cubism Core（Live2D Proprietary Software License），仅按官方允许方式随应用加载。商用发布前请确认 Live2D 许可条款，或替换为自有 / 已授权模型。
- 欢迎参与贡献：先读 [CONTRIBUTING.md](CONTRIBUTING.md)；提交 Issue 前请确认角色提案只取材公版民俗或原创设计。
