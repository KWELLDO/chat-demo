# chat-demo

[English](README.md) | 简体中文

基于 DeepSeek API 的静态聊天示例。无需应用后端，浏览器直接请求配置的 API 服务。

本仓库 fork 自 [deepseek-ai/chat-demo](https://github.com/deepseek-ai/chat-demo)，在上游基础上增加卡片式输出等增强功能。

点击 [在线体验](https://kwelldo.github.io/chat-demo/) 即可使用，也可以前往 [Releases](https://github.com/KWELLDO/chat-demo/releases) 下载 Android APK 安装到手机。本地使用请按下方说明构建静态产物，直接打开 `dist/index.html` 或将 `dist/` 部署到任意静态服务器。首次使用时，请在设置中填写 API Key。

## 运行

准备 Node.js 22.12+ 和 pnpm：

```sh
git clone https://github.com/KWELLDO/chat-demo.git
cd chat-demo
pnpm install
pnpm dev
```

打开 http://localhost:8090 。

生成静态产物：

```sh
pnpm build
```

产物位于 `dist/`，可部署到静态服务器，也可直接打开 `dist/index.html`。直接打开时，浏览器和 API 服务需允许 `file://` 页面的存储与跨域请求。

## 功能

- 多会话、自动标题、重命名与删除；编辑提问、重新生成和切换消息分支。
- 流式回答、深度思考、智能搜索、链接阅读与来源引用；支持停止和符合条件的继续生成。
- 附件上传、粘贴与拖拽，语音输入和回复朗读；移动端录音时输入框首行显示实时频谱。移动端顶栏的喇叭按钮开启自动播报：每条回复结束后用设备语音朗读（APK 内为 Android TextToSpeech，浏览器内为 Speech Synthesis），超过 1200 字只读前半段。
- Markdown、代码高亮、KaTeX 公式和 Mermaid 图表。
- 卡片式输出：HTML/SVG 代码块沙箱实时预览（预览/代码切换、全屏、下载）；图片自动加载卡片与灯箱放大；```card JSON 协议渲染的结构化信息卡。
- 输入框内白板：支持手绘、形状、箭头绑定、文字与橡皮；发送时可选图片、Mermaid 文本块或两者。
- 界面风格可选：官方（浅色/深色/跟随系统）或黑曜石（仅暗色），本地持久化。
- 简体中文与英文、移动端布局、位置设置、历史导入导出。
- 在「设置 → 通用设置」管理本机长期记忆，也可从自己的消息保存；启用后记忆会随提问发给当前模型，不随历史备份导出。
- 可选 MCP 远程工具，每次调用前单独审批。

## MCP 远程工具（试用版）

1. 打开 **设置 → 模型设置 → MCP 远程工具 → 添加服务器**，填写名称和完整的 Streamable HTTP 地址，例如 `https://example.org/mcp`。需要认证时填写独立的 Bearer 令牌（只填令牌）。更改地址会清空原令牌并关闭服务器。
2. 点 **测试工具** 查看可用工具，不会执行工具。保存后手动开启服务器（默认关闭）。在 **编辑** 中可修改或移除。
3. 关闭输入框的 **智能搜索**，再请模型使用列表中的某个工具。核对服务器地址、工具名和完整 JSON 参数后，选 **允许一次**、**拒绝** 或 **停止回答**。拒绝会把错误返回模型；停止会取消等待和网络请求，但不能撤销服务器已经执行的操作。更改聊天地址、聊天 Key 或服务器配置会停止正在进行的 MCP 回答。

只连接可信的 HTTPS 服务器，HTTP 仅允许 `localhost`、`127.0.0.1` 和 `[::1]`。不接受 URL 内账号、查询参数、片段或重定向，不带 Cookie，不支持 stdio、旧式 SSE 传输或 OAuth 登录。浏览器直连，不经过聊天代理。服务器须允许当前站点源（APK 为 `http://localhost:8090`）的 CORS、`POST`/`OPTIONS` 及 `Content-Type`、`Authorization`、`MCP-Protocol-Version`、`Mcp-Session-Id` 请求头；有状态的服务器还须通过 `Access-Control-Expose-Headers` 暴露 `Mcp-Session-Id`。

配置和独立令牌明文保存在本机 localStorage，不复用聊天 Key，也不随历史导出。测试和工具发现会在审批前连接服务器。**智能搜索优先**（包括官方搜索）：开启时不发现 MCP 工具，也不发送 MCP 定义。关闭智能搜索后，若发现可用工具，应用会把工具定义交给模型，整条回复（含最后一轮）不提供自动搜索和网页阅读工具。没有可用工具或首次请求回退到普通聊天时，保留原有网页阅读功能。批准的参数可能含聊天信息，文本和结构化结果会发给模型。工具往返原文不写入聊天历史，但模型回答可能引用结果。不要把密钥放进 URL 或提示词。移除服务器可删除对应令牌。

模型须支持 Anthropic 兼容的客户端工具。最多 4 台服务器，每台最多 8 个工具，合计最多 16 个（另有定义大小限制）；每条回复最多 3 轮、8 次调用。参数超过 16,384 字符会拒绝执行，结果截到 12,000 字符。发现超时 8 秒，调用超时 30 秒。不可用的服务器会被跳过；续写已有回答前缀时不启用 MCP。

## 数据

API Key 和设置保存在浏览器 localStorage，会话及附件原件保存在 IndexedDB，本地数据按浏览器用户配置和站点源（origin）隔离。发送对话、上传附件和使用语音功能时，相应内容会提交给配置的 API 服务。

设置中的历史导入导出使用 ZIP 格式。导入会在确认并校验成功后替换全部本地会话和附件；导出包含会话与本地可用的图片原件，不包含 API Key、设置或非图片附件原件。格式与保留范围见[历史导入导出](src/services/chat/history/README.md)。

设置 → 数据管理 → 删除所有对话，会在确认后清空全部本地会话、附件原件和未发送的草稿，停止正在生成的回复并回到新对话。API Key 和其他设置保留，已上传到 API 服务的文件不受影响。

## 自定义服务与语音

配置 API 地址后，设置 → 模型设置 → 联网搜索可选两种来源：

- **网关**：由当前服务执行搜索。Magpie 使用它已配置的搜索源（Tavily、Brave、Exa、DeepSeek 等），可用 `magpie search` 查看、添加、排序、混用或移除；应用里不需要搜索 Key。
- **官方**：应用先经 Magpie native 调用 DeepSeek `/v1/tools/search`，再把结果交给当前模型。复用所选 Magpie 供应商，不需要额外搜索 Key。

网关搜索默认发送 Anthropic 标准工具 `web_search_20250305` 与 `web_fetch_20250910`。只有服务确实实现了 DeepSeek 私有扩展 `deepseek_web_search` / `deepseek_read_url` 时，才切换到 DeepSeek 协议。

语音输入与朗读固定直连官方，需要设置中的官方 API Key。附件单独选择通道；走网关时使用 multipart，Magpie 的隐私脱敏只处理 JSON，会以 `415` 拒绝附件。可以在「附件通道」选择「直连官方」，或允许对应 Magpie 供应商原样透传：

```sh
magpie provider set <provider-id> unmasked=yes
```

`<provider-id>` 即应用里填写的「供应商 id」。这会关闭该供应商所有请求的 Magpie 隐私脱敏，请确认可以接受这一取舍后再使用。

## 开发

`pnpm test:mcp` 使用 Node.js 22.18+ 在本机测试 HTTP/SSE 和审批流程，不需要真实 API Key。

| 命令          | 用途                |
| ------------- | ------------------- |
| `pnpm dev`    | 启动开发服务器      |
| `pnpm build`  | 构建到 `dist/`      |
| `pnpm type`   | TypeScript 类型检查 |
| `pnpm lint`   | oxlint 检查         |
| `pnpm format` | oxfmt 格式化        |

UI 设计规范与功能适配规则见 [.design/README.md](.design/README.md)，交互演示见 [.design/obsidian-demo.html](.design/obsidian-demo.html)。

[rspack.config.ts](rspack.config.ts) 默认连接 `https://api.deepseek.com`。`createConfig({ apiOrigin, devServer })` 支持自定义 API 地址和开发服务器代理。

聊天默认使用 `deepseek-flash`，通过 Anthropic 兼容的 Messages / Files API 通信；语音使用 ASR / TTS 接口。请求使用搜索、链接阅读、标题和 `latest_reminder` 等扩展，接入服务需支持相应能力。附件实际支持的格式以服务端校验为准。

```text
src/
  app/                 应用布局、主题与全局样式
  components/          聊天、设置、Markdown 等界面组件
  i18n/                中英文文案
  services/
    api/               API 请求、SSE 与协议类型
    chat/              会话、消息分支、本地存储与历史导入导出
    markdown/          Markdown 解析、代码高亮与图表
    speech/            录音与朗读
  utils/               通用工具
```

## 许可证

[MIT](LICENSE)。构建会将许可证复制到 `dist/LICENSE`，分发时请一并保留；第三方依赖遵循各自的许可证。
