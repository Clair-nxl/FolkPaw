# 第三方组件与素材声明

FolkPaw 源代码（`src/`、`src-tauri/`、`scripts/` 等）以 [MIT License](LICENSE) 发布。`packages/` 下的角色包与模型示例包含第三方素材或单独许可，`packages/_lib/live2dcubismcore.min.js` 为 Live2D Inc. 的专有软件（Live2D Proprietary Software License），不适用 MIT 许可。以下列出随项目分发的第三方依赖、模型与素材及其许可。

## 运行时依赖

| 组件 | 用途 | 许可 |
| --- | --- | --- |
| [Tauri 2](https://tauri.app/) | 桌面外壳（窗口 / 托盘 / IPC） | MIT OR Apache-2.0 |
| [PIXI.js v8](https://pixijs.com/) | 2D 精灵与分层渲染 | MIT |
| [PIXI.js v6](https://pixijs.com/)（`pixi6` 别名）及 `@pixi/*` 6.5.10 | Live2D 渲染宿主 | MIT |
| [pixi-live2d-display](https://github.com/guansss/pixi-live2d-display) | Live2D Cubism 4 插件 | MIT |
| [Live2D Cubism Core](https://www.live2d.com/)（`packages/_lib/live2dcubismcore.min.js`） | Live2D 模型运行时核心 | Live2D Proprietary Software License（版权归 Live2D Inc.） |
| [three.js](https://threejs.org/) | 3D 渲染 | MIT |
| [@pixiv/three-vrm](https://github.com/pixiv/three-vrm) | VRM 人形 / 表情 / 弹簧骨骼 | MIT |
| [lunar-javascript](https://github.com/6tail/lunar-javascript) | 农历日期计算 | MIT |
| [yaml](https://github.com/eemeli/yaml) | 规则 YAML 解析 | ISC |
| [serde](https://serde.rs/) / [serde_json](https://github.com/serde-rs/json) | Rust 序列化 | MIT OR Apache-2.0 |
| [windows](https://github.com/microsoft/windows-rs) | Windows 系统探针 | MIT OR Apache-2.0 |

## 开发依赖

| 组件 | 许可 |
| --- | --- |
| [Vite](https://vitejs.dev/) | MIT |
| [TypeScript](https://www.typescriptlang.org/) | Apache-2.0 |
| [@tauri-apps/cli](https://tauri.app/) | MIT OR Apache-2.0 |
| [@types/three](https://github.com/DefinitelyTyped/DefinitelyTyped) | MIT |

## 演示包中的模型素材

| 包 | 素材 | 来源 | 许可 |
| --- | --- | --- | --- |
| `demo_3d_glb` | `model/robot.glb`（RobotExpressive） | [three.js examples](https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf/RobotExpressive)，作者 Tomás Laulhé，Don McCurdy 修改 | CC0 1.0（公有领域） |
| `demo_3d_vrm` | `model/sample.vrm`（VRM1_Constraint_Twist_Sample） | [pixiv/three-vrm](https://github.com/pixiv/three-vrm/tree/dev/packages/three-vrm/examples/models) | VRM 1.0 许可：允许再分发与修改、允许商用、无需署名 |
| `demo_live2d` | `live2d/Hiyori.*` | [Live2D/CubismWebSamples](https://github.com/Live2D/CubismWebSamples/tree/develop/Samples/Resources/Hiyori) | Live2D Free Material License（个人及年收入 1000 万日元以下小规模事业者可免费使用） |

> 商用发布前请确认 Live2D 的许可条款（Cubism Core 为专有软件，Hiyori 为官方免费示例素材）；如不符合你的使用场景，请替换为自有或已授权模型。

## 角色包素材

`packages/` 下 14 个民俗角色包（`ghost_captain`、`yuki_onna`、`jiangshi`、`dokkaebi`、`pontianak`、`vetala`、`jinn`、`vampire`、`tomte`、`wendigo`、`anansi`、`bunyip`、`caishen`、`qitian_dasheng`）的立绘、文案、特效与规则为 FolkPaw 原创内容，角色概念仅取材公版民俗、神话与古典文学，以 CC-BY-4.0 发布（见各包 `LICENSE` 与 `CREDITS.md`）。不包含任何受版权保护的游戏、动漫或商业 IP 形象。
