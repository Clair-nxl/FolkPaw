# 参与贡献 FolkPaw

欢迎提交新角色包、行为规则、渲染改进、Bug 修复和文档修正。FolkPaw 是一个本地优先的桌面宠物平台，代码以 MIT 发布，角色包以 CC-BY-4.0 发布。

## 开发环境

- Windows 10/11（当前主线；macOS 的平台接口已在 `src-tauri/src/platform/` 预留）
- Node.js 18+ 与 pnpm
- Rust 稳定版工具链（MSVC）+ WebView2（Win11 自带）
- Python 3.10+（仅重新生成精灵 / 宠物包时需要：`pillow`、`numpy`、`opencv-python`、`onnxruntime`；抠图模型 `u2net.onnx` 放到 `%TEMP%\folkpaw_models\u2net.onnx` 或用环境变量 `FOLKPAW_MATTE_MODEL` 指定）

```bash
pnpm install
pnpm tauri dev        # 开发：透明窗口 + 托盘
pnpm typecheck        # TypeScript strict 检查
pnpm build            # 前端构建（tsc + vite build）
cargo check --manifest-path src-tauri/Cargo.toml
```

## 目录速览

- `src/core/`：manifest 校验、规则 DSL、行为引擎、技能、情绪、交互、Tauri 桥接
- `src/render/`：渲染统一接口（`api.ts`）、PIXI v8 精灵/分层、Three.js VRM/GLB（`model3d.ts`）、Live2D（`live2d.ts`）、2D 叠加层（`overlay2d.ts`）
- `src-tauri/`：透明置顶窗口、托盘菜单、拖拽物理、智能点击穿透、全屏隐藏、系统探针（权限白名单）
- `packages/`：14 个民俗角色包 + 3 个模型示例包 + `index.json`
- `scripts/`：素材生成脚本（`gen_all_pets.py`、`build_sprites.py`、`gen_demo_packages.py`）
- `examples/`：当前格式的 manifest 与规则样例

## 做一个新角色（最小可行包）

1. 复制任一角色包，例如 `packages/ghost_captain/` → `packages/<你的 id>/`。
2. 修改 `manifest.json`：
   - `id` 必须与目录名一致，并加入 `packages/index.json`；
   - 填好 `name`、`region`、`persona`、`folklore_origin`、`content_warning`、`gore_level`（0/1/2）、`style_variants`、`skin_slots`；
   - `canvas` 固定 `200×240`、`anchor: [0.5, 1.0]`；`hotspots` 定义摸头（`pat`）/ 捏脸（`pinch`）/ 拖拽（`drag`）区域；
   - `skills` 至少包含双击、长按、满能量大招三个技能（id 约定 `<id>_double_click` / `<id>_long_press` / `<id>_energy_full`）；
   - `behaviors.file` 指向 `rules/<id>.rules.yaml`；`permissions` 只声明真正需要的探针权限。
3. 准备美术（三选一）：
   - **写实半身立绘**：把三张白底半身图放到 `scripts/art_raw_real/<id>_{idle,happy,angry}.jpg`，运行 `pnpm gen:sprites`（或 `python scripts/build_sprites.py`），脚本会抠图、对齐、生成 `sprites/` 并重算 `hotspots`；
   - **3D / Live2D 模型**：把 `.glb` / `.vrm` / `.model3.json` 放进包目录，在 manifest 里加 `model3d` 或 `live2d` 字段（`slots` 可留空，详见 README「模型模式」）；
   - **分层 PNG**：透明底 400×480，按固定槽位 `body, face, hair, hat, top, bottom, prop, fx` 放入对应目录。
4. 写 `rules/<id>.rules.yaml`：至少 3 条规则（例如时段行为、互动反应、被连续捏脸生气），语法见 README 与 `examples/rules.example.yaml`。
5. 写 `story/offline-1.md`（离线兜底话术）、`LICENSE`（CC-BY-4.0）与 `CREDITS.md`（素材来源与许可）。
6. 自测：`pnpm typecheck`、`pnpm build`，启动 `pnpm tauri dev` 后在右键菜单或托盘里切到新角色，确认加载无报错、技能可释放、规则热重载生效。

## 内容与版权红线

- **只用公版民俗 / 神话 / 古典文学或原创设计**；禁止任何受版权保护的游戏、动漫、影视、商业 IP 的名称、形象或明显近似造型。
- 涉及原住民或少数族裔传说的角色（如 `wendigo`）必须在 `content_warning` 中注明文化尊重说明，不做种族或食人写实煽动。
- 恐怖猎奇表现只能作为可选分级（`gore_level` 2 + `style_mode = gothic_gore`），默认保持暗黑原味（1），并保证「防吓模式」（0）下台词温和、无猎奇特效。
- 不得加入任何真实金融理财、交易或诱导付费内容（财神爷撒钱等仅为纯视觉吉祥动画）。
- 提交的模型或素材必须是你原创或拥有可再分发许可，并在 `CREDITS.md` 写清来源与许可。

## 提交 PR

- 一个 PR 只做一件事（新角色包 / 一个 Bug / 一个功能），描述里说明改了什么、如何验证。
- 代码保持 TypeScript strict，不使用 `any` 兜底；Rust 端不要 panic 到用户界面。
- 不提交 `node_modules/`、`dist/`、`src-tauri/target/`、`src-tauri/gen/`、临时日志或本地绝对路径。
- 默认不联网、不引入需要登录或云服务的依赖；LLM 相关功能必须默认关闭并提供离线兜底。
- 提交信息建议使用 `feat:` / `fix:` / `docs:` / `chore:` / `refactor:` 前缀（中英文均可）。
- 提交即表示你同意以 MIT（代码）与 CC-BY-4.0（角色包素材）发布你的贡献。

## 报告问题

- Bug 请附：系统版本、WebView2 版本、复现步骤、控制台报错（`pnpm tauri dev` 终端输出或 DevTools）。
- 新角色 / 新功能建议请先开 Issue 说明民俗出处与内容分级，再提交 PR。
