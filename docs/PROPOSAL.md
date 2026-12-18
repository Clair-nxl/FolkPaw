# FolkPaw · 民俗灵宠 — 开源项目提案

> 一句话定位：**把全世界的民俗怪谈变成住在你桌面上的邻居 —— 它们有自己的作息和脾气，会陪你熬夜、换装、讲睡前故事，而且默认不上传你的任何数据。**

> **说明**：本文档是最初的产品与架构提案，部分内容已随实现演进（例如首发角色从灶王爷扩展为 14 只全球民俗角色、渲染新增 3D VRM/GLB 与 Live2D 模型模式、立绘改为半身像构图）。当前实际功能、数据契约与运行方式以根目录 [README.md](../README.md) 为准。

---

## 1. 定位与 README 第一屏钩子

### 1.1 项目定位（三种表述，按场景选用）

| 场景 | 表述 |
| --- | --- |
| GitHub About | 民俗怪谈 IP × Agent 行为规划的桌面宠物平台。本地优先、可换装、可二创、可接大模型。 |
| 一句话电梯稿 | 这不是桌宠，是会按地区作息生活的桌面邻居。 |
| 对外传播短句 | `一只相信世界有鬼的桌宠。` |

### 1.2 README 第一屏（钩子结构，严格 5 屏内讲完价值）

```markdown
# FolkPaw · 民俗灵宠

> 一只相信世界有鬼的桌宠 —— 来自 12 个地区的民俗邻居，住在你的桌面。

![hero gif: 河童在雨夜敲键盘旁边打哈欠, 22:47]

[![License](...)][![Stars](...)][![Downloads](...)]

**它和别的桌宠不一样的地方：**
- 🕰 **有作息**：凌晨 2 点它会困到贴屏幕边缘打盹，早上 8 点是它一天里最精神的时候
- 🎭 **有脾气**：被戳脸会真生气，生气时一小时内不理你；被摸头会偷懒
- 👗 **可换装**：官方 3 套 + 社区商店，改一个 JSON 就能发自己的皮肤
- 🧠 **会听你说话**：接本地 Ollama 或自己的 API Key，用方言讲民俗小故事 / 哄睡 / 答小问题
- 🔒 **本地优先**：默认不联网、不读你的文件、不传窗口内容；联网必须经你手动开启
- ⚡ **轻**：Tauri + WebView，常驻内存 < 80MB，空闲自动降到 10fps

**30 秒跑起来**（Windows x64 免安装）：
```bash
# 方式 A：下载 release 双击即可
# 方式 B：也可以自己编译
git clone ... && pnpm i && pnpm tauri dev
```

**想要一只自己的？** 看 [CONTRIBUTING.md](docs/CONTRIBUTING.md) —— 一张 PNG 图层 + 一份 manifest 就是一个新宠物。
```

**钩子设计原则**：
1. 首屏必须有 **GIF**（比任何文案都重要，展示"活"），GIF 里要出现"看时间和天气的反应"，一帧讲清差异。
2. 第二屏必须回答"它凭什么和别的桌宠不一样"——用上面 6 条对比式 bullet，不要用形容词。
3. 立即给"30 秒可跑"的路径，别让极客读完 3 屏才找到安装命令。

---

## 2. 7 天 MVP 范围

**结论：只做 1 只宠物跑通全链路，但架构从第 1 天就按"多只"设计，并用第 2 只做空壳验证。**

理由：7 天内做 2 只完整宠物 = 2 倍的动画/文案/行为工作量，但完全不能验证"平台化能力"。跑通 1 只 + 用 1 只"灰度测试宠"（只含 manifest + 1 张静图 + 1 条规则）才同时证明两件事：**单只能活** + **不是写死的**。

### MVP 宠物选型：河童（Kappa）—— 日本公版民俗，但用在中国语境也认知度高
备选：**雪女（雪天触发）**、**年兽（春节限定）**、**灶王（中国民俗，和"作息"强绑定，差异化最强）**。
建议首发用 **灶王爷（Zao Wang）**——唯一自带"家庭作息"叙事（腊月二十三上天言好事），和"时间/行为规划"天然贴合，且是中国用户情感连接最强的公版民俗 IP。
（最终二选一即可；本方案后续用"灶王爷"举例，换河童只需改 manifest。）

### Day 1–7 任务板（每项必须有可验收产物）

| Day | 交付 | 验收标准 |
| --- | --- | --- |
| D1 | 工程骨架 + 透明无边框窗口 + 托盘 + 点击穿透 | 窗口悬浮在桌面、无标题栏、右键托盘可退出；`setIgnoreCursorEvents` 生效 |
| D2 | 渲染层：PIXI.js 分层渲染 + 1 只宠物 3 个动作（idle / 摸头 / 被戳） | 60fps 待机；点击命中区域与视觉一致；分层槽位可 load 替换 |
| D3 | 交互物理：拖拽 / 扭脸（按压形变）/ 抛掷（过冲回弹+落地） / 边缘防飞 | 拖到屏幕边缘不会卡住；松手有落地动画；连续戳脸 3 次进入生气状态 |
| D4 | 行为引擎 v1：时间 + 空闲 + 前台窗口 三类触发器 + 规则 DSL 与热重载 | 改 `rules.yaml` 保存即生效；22:00 自动打盹；检测到全屏自动隐身 |
| D5 | manifest v1 + 换装（3 槽位）+ 捏脸参数 4 项 + 状态持久化 | 换装后重启仍保持；导出一份 manifest 能被第二只宠物读取（空壳宠物可跑） |
| D6 | LLM 接入（可选、默认关）：Ollama + OpenAI 兼容端点、睡前故事模板、离线兜底话术 | 断网时功能不崩，退回内置话术库；开启时提示隐私说明 |
| D7 | 打包（Windows exe）、录屏 GIF、README、贡献指南、发 Release | 别人下载双击 10 秒看到宠物；README 首屏 GIF 可复现 |

**明确不做（MVP 剪掉）**：多宠物同屏、商店、云同步、手机端、Linux 支持、多语言 UI、语音。

---

## 3. 核心模块架构图

```mermaid
flowchart TB
    subgraph Shell["外壳层 · Tauri (Rust)"]
        TRAY[系统托盘 / 开机自启]
        WIN[窗口管理: 透明/置顶/穿透/多屏/全屏隐藏]
        SYS[系统探针: 前台窗口/用户空闲/全屏/电量]
        IPC[IPC 桥]
    end

    subgraph Core["核心层 · TypeScript (WebView)"]
        RENDER[渲染: PIXI.js 分层绘制 + 参数化伪骨骼]
        INTERACT[交互: 拖拽/形变/抛掷/命中测试]
        BEHAVIOR[行为规划器: Utility AI + 状态机]
        MOOD[情感与记忆: 情绪向量/亲密度/事件日志]
        MANIFEST[资源加载: manifest 校验/热重载]
        LLM[LLM 适配层: 模板注入/缓存/限流/兜底]
    end

    subgraph Data["数据层 · 本地文件"]
        STORE[(本地存储: 设置/亲密值/日志)]
        PACK[(宠物包 packages/*)]
        RULES[(规则 rules.yaml)]
    end

    TRAY --> WIN
    SYS --> BEHAVIOR
    BEHAVIOR -->|"意图 intent"| MOOD
    MOOD --> RENDER
    RENDER --> INTERACT
    INTERACT -->|"事件: 戳/摸/拖"| MOOD
    MANIFEST --> RENDER
    MANIFEST --> BEHAVIOR
    RULES --> BEHAVIOR
    BEHAVIOR --> LLM
    MOOD --> STORE
    LLM --> STORE
    MANIFEST --> PACK
    IPC <--> WIN
```

**分层原则**：
- **外壳层（Rust/Tauri）只做系统能力**，任何平台相关代码都收敛在 `src-tauri/platform/`，换 Electron 也只需替换这一层。
- **核心层全是纯 TS**，可以脱离 Tauri 在浏览器里跑（方便贡献者调试和做网页版"预览器"）。
- **数据层无数据库**：单个 `settings.json` + 宠物包目录 + 追加式事件日志，可拷贝可备份，符合"本地优先"。

**行为规划器内部（关键设计，对标 dsh 的配置化行为脚本）**：

```
Event Bus ──▶ 条件求值器 ──▶ 候选行为列表 ──▶ Utility 打分 ──▶ 抢占/打断 ──▶ 状态机执行
                                        │
                          每个候选 = {权重, 冷却, 前置条件, 抢占等级, 动作序列}
```

---

## 4. 宠物 manifest 字段设计

采用 `manifest.json`（JSON Schema 校验），`schemaVersion` 做向后兼容。

```jsonc
{
  "schemaVersion": "1.0",
  "id": "folk.cn.zaowang",            // 命名空间: 发布者.地区.角色
  "name": { "zh-CN": "灶王爷", "en": "Kitchen God" },
  "version": "1.0.0",
  "author": { "name": "FolkPaw", "url": "https://github.com/..." },
  "license": "CC-BY-4.0",              // SPDX，必填
  "minAppVersion": "0.1.0",

  "region": "ZZ-CN",                   // 地区标签（ISO 3166 风格，用于文化标注/语言）
  "tags": ["民俗", "居家", "作息", "烘焙"],
  "summary": "住在灶台边的小小神明，嘴馋但记性好，每晚 11 点准时打呵欠。",

  "persona": {
    "personality": ["嘴硬心软", "爱记小账", "怕吵"],
    "speechStyle": "北方口语，偶尔带一点老派官腔",
    "dialect": "zh-CN",
    "greetings": { "morning": ["今儿起得早啊。"], "night": ["该睡了，灶上火我会看住。"] }
  },

  "canvas": { "width": 420, "height": 520, "anchor": [0.5, 1.0], "dpiScale": true },

  "slots": {
    "body":    { "layers": ["base/body.png"], "z": 10 },
    "face":    { "layers": ["face/mouth.png"], "z": 20, "morph": ["mouth", "blush", "eyeOpen"] },
    "hair":    { "layers": ["hair/a.png"], "z": 30, "optional": true },
    "hat":     { "layers": ["hat/official.png"], "z": 40, "optional": true },
    "top":     { "layers": ["top/robe.png"], "z": 50 },
    "bottom":  { "layers": ["bottom/pants.png"], "z": 45 },
    "prop":    { "layers": ["prop/fan.png"], "z": 60, "optional": true },
    "fx":      { "layers": ["fx/steam.png"], "z": 70, "blend": "screen", "optional": true }
  },
  "morph": {
    "mouth":   { "type": "enum", "values": { "neutral": 0, "smile": 1, "angry": 2 } },
    "blush":   { "type": "range", "min": 0, "max": 1, "default": 0.2 },
    "eyeOpen": { "type": "range", "min": 0, "max": 1, "default": 1 }
  },

  "animations": {
    "idle":    { "file": "anim/idle.json",  "loop": true,  "fps": 30 },
    "sleep":   { "file": "anim/sleep.json", "loop": true,  "fps": 12 },
    "happy":   { "file": "anim/happy.json", "loop": false, "next": "idle" },
    "annoyed": { "file": "anim/annoyed.json", "loop": false, "next": "idle" }
  },
  "hotspots": [
    { "id": "head",  "shape": "ellipse", "x": 210, "y": 110, "rx": 90, "ry": 70, "action": "pat" },
    { "id": "cheek", "shape": "rect",    "x": 130, "y": 150, "w": 60, "h": 60, "action": "pinch" }
  ],

  "behaviors": { "file": "rules/zaowang.rules.yaml" },

  "llm": {
    "enabled": false,
    "personaPrompt": "你是灶王爷，说话像一位爱唠叨的北方老邻居……",
    "storyTags": ["灶神", "祭灶", "年俗"],
    "maxTokens": 180,
    "temperature": 0.9,
    "fallbackScripts": ["story/offline-1.md"]
  },

  "permissions": ["window.foreground", "system.idle", "network.llm"],
  "privacy": { "sendsWindowTitle": false, "sendsUserText": true }
}
```

**字段设计要点**：
- `permissions` 是关键设计：manifest 声明需要什么权限，**未声明的权限运行时一律拿不到**（如前台窗口标题）。这是"隐私友好"落到代码上的方式。
- `slots` 的槽位名固定枚举（body/face/hair/hat/top/bottom/prop/fx），数量可变但名字不可自造，保证二创资产可互换。
- `morph` 让"捏脸"成为参数而非素材：社区只出 1 张脸，就能组合出多种表情。
- `region` 用 `ZZ-CN` 这种非国家代码风格全称标签，仅用于文化标注和语言选择。

---

## 5. 行为规则 DSL 示例

`rules/zaowang.rules.yaml` —— 声明式，支持 `when`（条件）/ `do`（动作）/ `weight` / `cooldown` / `priority` / `interrupt`。

```yaml
schema: 1
petId: folk.cn.zaowang

intents:
  rest:      { interrupt: "soft" }     # 可被更高权重打断
  celebrate: { interrupt: "hard" }     # 独占，执行完才释放
  talk:      { interrupt: "soft" }

rules:
  # 1. 深夜强制打盹：时间窗口 + 用户空闲
  - id: night_doze
    when:
      all:
        - time: "22:30-06:00"
        - user.idle_minutes: ">= 10"
    do:
      - anim: sleep
      - morph: { eyeOpen: 0.05 }
      - fx: steam_off
    weight: 0.92
    cooldown: 20m

  # 2. 用户在写代码时，偶尔探头
  - id: peek_while_coding
    when:
      all:
        - window.process_in: ["Code.exe", "idea64.exe", "WindowsTerminal.exe"]
        - pet.state: idle
    do:
      - say: "又熬夜？灶上留了水。"
      - anim: happy
    weight: 0.35
    chance: 0.25          # 命中也只有 25% 触发
    cooldown: 45m
    requiresPermission: window.foreground

  # 3. 下雨 + 打雷 -> 害怕，贴屏幕边角
  - id: thunder_scared
    when:
      all:
        - weather: rain_or_thunder
        - pet.affinity: ">= 30"
    do:
      - anim: annoyed
      - move: { anchor: "bottom-right", tween: 1.2s }
      - say: "这雷公电母又吵我清静。"
    weight: 0.7
    priority: 2           # 高于普通牌

  # 4. 每逢农历腊月二十三 → 年度彩蛋
  - id: festival_ji zao
    when: { lunar: "12-23" }
    do: [anim: celebrate, fx: sparkle, say: "上天言好事，回宫降吉祥。"]
    weight: 1.0
    priority: 5

  # 5. 被连续戳脸 3 次 → 生气（事件驱动）
  - id: poke_anger
    on: { event: pinch, count: 3, within: 30s }
    do: [anim: annoyed, mood: { anger: "+0.4" }, say: "别捏了！脸要变形了！"]
    weight: 0.99
```

**DSL 规范（v1 最小可用集）**：
- 条件原子：`time` `date` `lunar` `weather` `user.idle_minutes` `window.process_in` `window.title_regex` `pet.state` `pet.affinity` `pet.mood.*` `system.on_battery` `random.roll`
- 逻辑组合：`all`（与）/ `any`（或）/ `not`
- 动作：`anim` / `morph` / `say` / `fx` / `move` / `mood` / `llm.story` / `llm.qa` / `open`
- 调度语义：`weight`（Utility 竞争）→ 命中的候选按分排序 → 受 `priority` 与 `interrupt` 级别约束 → `cooldown` 防刷屏 → `chance` 做随机化（防机械重复）
- 执行环境：任何非法字段在加载期报错并回滚到上一个可用版本（热重载不能把桌宠搞崩）

---

## 6. 换装 / 二创生态规范

### 6.1 三层资产模型

| 层级 | 内容 | 门槛 | 产物 |
| --- | --- | --- | --- |
| L1 皮肤包 | 只替换 `slots` 里的图层 PNG | 会用 PS/Figma 就行 | `skins/*.petpack` |
| L2 行为包 | 替换 `rules.yaml`（可复用别人皮肤） | 会写 YAML | `behaviors/*.rules.yaml` |
| L3 完整宠物 | manifest + 资产 + 行为 + 可选 LLM 人设 | 会做动画/设定 | `packages/<id>/` |

### 6.2 宠物包目录约定

```
packages/folk.cn.zaowang/
├── manifest.json
├── LICENSE                 # 必须，且与 manifest.license 一致
├── CREDITS.md              # 每张素材的来源/作者/许可，缺一不可
├── base/  face/  hair/  hat/  top/  bottom/  prop/  fx/
├── anim/                  # 帧序列或 keyframe json（见 6.4）
├── rules/zaowang.rules.yaml
└── story/                 # 离线故事兜底文本
```

### 6.3 换装槽位与图层规范

- **固定槽位枚举**（8 个）：`body / face / hair / hat / top / bottom / prop / fx`，`z` 由 manifest 声明，同槽位多图层按数组顺序叠。
- **画布规范**：统一 420×520 逻辑像素，1x 出图 @4x（1680×2080），PNG 透明底；锚点 `[0.5, 1.0]`（脚底中点）。
- **锚点协议**：`hair` `hat` 必须落在头部热区范围内，允许 ±8px 偏移，渲染器不做自动对齐（避免"看起来能穿实际错位"）。
- **命名规范**：`槽位_变体_序号.png`，全部小写、连字符，禁中文与空格。
- **捏脸参数**（`morph`）：`enum`（选型，如嘴型）、`range`（0–1 连续，如腮红透明度）、`palette`（色板替换，皮肤/瞳色/发色）三类；社区只需按规范出 `morph` 对应的 2–4 张变体图即可被识别。
- **兼容规则**：manifest 的 `minAppVersion` 不满足时拒绝加载并提示；`schemaVersion` 主版本不同则只读降级（可以看不能装）。

### 6.4 动画格式（避开 Live2D/Spine 授权问题）

- **自研"参数化伪骨骼"**：每个图层挂一个变换节点（平移/旋转/缩放/摆动/AI 轻微呼吸），用 PIXI.js 驱动，格式即 JSON keyframe（`{t, x, y, r, s}`）。
- **帧序列兜底**：`anim.json` 也可指向 `spritesheet`（PNG + atlas.json），方便画师用逐帧。
- 明确**不集成** Live2D Cubism、Spine 运行时（商用授权复杂），只在文档里写"可自行导出帧序列接入"。

### 6.5 提交流程与许可

1. Fork → 新建 `packages/<id>/` → 本地 `pnpm validate <id>`（校验 manifest schema、资源尺寸、许可证文件、CREDITS 完整性）→ 提交 PR。
2. CI 自动跑 `packages:lint` + 资源体积上限（单包 ≤ 15MB）+ 敏感词/版权关键字扫描（文件名、描述）。
3. 许可：代码 MIT，官方美术 CC-BY-NC-SA 或 CC-BY-4.0，社区包自选但必须是 SPDX 合法值；**禁止上传受版权保护的商业 IP 同人**。
4. 给贡献者的"最小可行包"模板：`pnpm new:pet` 一条命令生成空目录 + 占位 manifest。

---

## 7. 500 stars 增长与防同质化策略

### 7.1 冷启动（0 → 100 stars，第 1 周）

- **首发物 = 15 秒 GIF + 一条反差文案**。GIF 必须出现"看时间变行为"那一秒（比如 23:00 屏幕里的灶王爷自己缩到角落打盹）。这是唯一能让人停下来的东西。
- **多平台同发**：B站/小红书/抖音（GIF+短视频，标题走民俗情绪钩子）＋ V2EX / 少数派 / 即刻 / Hacker News Show HN / Product Hunt。
- **一个可传播的记忆点**：`npm create folkpaw@latest` 或 `winget install folkpaw` —— 极客传播靠一行命令。
- **给 500 个种子用户一个理由回帖**：内置"宠物今日行程"日志（今天几点几分它干了什么），截图天然适合分享。

### 7.2 中期（100 → 500 stars，第 2–6 周）

- **每周一只新角色**（公版民俗，每个带独立行为包）：雪女 / 河童 / 年兽 / 扫帚女巫 / 无头骑士（北欧）→ 形成"民俗图鉴"收集感，这是持续产内容的引擎。
- **二创大赛 + 官方精选**：Top 3 皮肤进默认仓库，作者署名进 README。
- **Good first issue 铺满 20 个**：换装槽位、方言话术、规则条件、地区标签。
- **星标激励**：`star → 解锁第 3 只隐藏宠物`（不搞付费墙，纯社区）。

### 7.3 防同质化（护城河，别人抄 GIF 抄不走的部分）

| 同质化风险 | 我们的差异化壁垒 |
| --- | --- |
| "又一个会动的桌宠" | **行为规划器**：任何桌宠都能动，但只有它是"规则驱动的活物"，可被用户自己写规则调教 |
| 别人也做换装 | **manifest 标准 + 分层槽位 + 捏脸参数**，形成资产格式标准，社区资产只能在我们这复用 |
| 别人也接 LLM | **地区口吻人格库**（方言 + 民俗语料 + 离线兜底），离线可用，不靠 API 活着 |
| 人物形象被抄 | **民俗图鉴的广度**（12 地区 × 公版 IP）是内容壁垒，不是单点设计壁垒 |
| 大厂下场 | **本地优先 + 开源 + 社区商店**，走"标准与生态"而非"功能" |

---

## 8. 风险清单

| 风险 | 等级 | 具体表现 | 缓解措施 |
| --- | --- | --- | --- |
| **版权** | 高 | 直接画热门游戏/动漫角色；或"民俗"其实仍有在世作者/商标（如某些"原创妖怪"设定集） | 只用公版民俗（《山海经》《聊斋》《百鬼夜行》等）+ 原创设计；每个包强制 `LICENSE` + `CREDITS.md`；CI 做关键词与图片相似度抽检；PR 模板要求声明素材来源；不接受"二创同人" |
| **内容合规** | 中 | 怪谈/鬼怪可能被误解为宣扬迷信或引人不适 | 定位"民俗文化/怪谈故事"；无血腥恐怖画面；README 注明非宗教/非迷信；故事文本过审词表；加"适龄提示" |
| **性能** | 高 | 透明置顶窗口 + WebGL 常驻导致笔记本耗电/风扇响 | 空闲降帧（30→10fps）；窗口不可见/被全屏覆盖时暂停渲染；`requestAnimationFrame` 节流；内存 < 80MB 作为硬指标写进 CI（benchmark 脚本）；可选"省电模式"纯静态贴图 |
| **跨平台** | 高 | macOS Gatekeeper 拦截未签名应用；Linux Wayland 无法读前台窗口/透明需 compositor | MVP 只保证 Windows x64；macOS 用 ad-hoc/开发者签名 + 安全下载说明；Wayland 下 `window.foreground` 明确降级为不可用并在 manifest 权限校验时提示；平台差异集中隔离在 `src-tauri/platform/` |
| **LLM 成本与隐私** | 中 | 用户误开 API 后账单失控；把窗口标题/剪贴板发给第三方 | 默认关闭；BYOK 自付费；token 上限 + 每分钟限流 + 本地缓存；`privacy.sendsWindowTitle` 默认 false；首次开启弹隐私说明；支持 Ollama 本地模型零成本路径；**离线兜底话术库保证断网能用** |
| **桌面兼容** | 中 | 游戏全屏/演示模式下桌宠抢焦点；多显示器混合 DPI 模糊或错位；某些安全软件拦截全局钩子 | 检测全屏独占自动隐藏；`alwaysOnTop` 可被"演示模式"临时关闭；每屏独立 DPI 换算（逻辑像素×scaleFactor）；不装键盘钩子/不注入进程，只用官方窗口查询 API |
| **工程风险** | 中 | Tauri 2 透明窗口在不同版本行为不一致；WebView2 缺失 | 锁定 Tauri 版本；Windows 安装包内置 WebView2 bootstrapper 检测；保留 Electron 适配层接口作 B 计划 |

---

## 9. 你还需要补的（自查清单）

- [ ] **命名与域名**：`folkpaw` 是否被占用？备选 `yokai-den` / `mythpaw` / `guaitan-pet`
- [ ] **首发角色二选一**：灶王爷（作息叙事强）vs 河童（视觉识别度高）
- [ ] **动画生产方式**：是自己手搓 keyframe，还是先用"呼吸+摆动"程序化动画糊过 MVP（推荐后者）
- [ ] **目标平台优先级**：Windows 先行，是否接受 macOS 延后到 v0.2
- [ ] **是否需要"网页版预览器"**：纯 TS 核心可直接在浏览器跑，对二创作者极其友好，也可作为引流页
- [ ] **商店形态**：先做 GitHub topic `folkpaw-pet` 聚合，还是自建 JSON 索引文件（推荐后者，1 个 `registry.json` 足够）
