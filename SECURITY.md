# 安全策略

## 支持的版本

| 版本 | 是否接收安全更新 |
| --- | --- |
| 0.1.x | 是 |

## 报告安全问题

请不要在公开 Issue 中披露未修复的安全漏洞。请通过 GitHub 仓库的 **Security → Report a vulnerability**（私密漏洞报告）提交，并尽量包含：

- 受影响的版本与系统环境；
- 复现步骤或概念验证；
- 影响范围（例如：权限绕过、任意文件读写、数据外传）。

我们会在确认后尽快修复并在发布说明中致谢。

## 隐私与权限模型（设计说明）

- **默认不联网**：应用本身不发起任何网络请求；LLM 功能默认关闭，且仅在你主动配置并开启后才访问你填写的本地 Ollama 或 OpenAI 兼容端点。
- **本地存储**：设置、亲密度、事件日志只写入本机 WebView 的 `localStorage` 与宠物包目录，不使用数据库，不上传任何数据。
- **系统探针最小化**：`probe_system` 只返回 manifest `permissions` 白名单中声明的字段（`window.foreground`、`system.idle`、`system.battery`）；未声明的字段一律返回 `null`。`privacy.sendsWindowTitle` 默认 `false`。
- **规则文件**：`rules.yaml` 只支持白名单内的条件与动作，解析失败保留上一版；不执行任意脚本。
- **模型与素材**：`packages/` 下的模型文件按静态资源加载；请只使用你信任来源的宠物包（模型解析器为 Three.js GLTFLoader / three-vrm / Live2D Cubism Core）。
- **依赖更新**：建议定期执行 `pnpm audit` 与 `cargo audit`。
