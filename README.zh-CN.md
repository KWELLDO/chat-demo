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
- 流式回答（正文边生成边渲染 Markdown，未闭合的代码块/公式保持纯文本预览）、深度思考、智能搜索、链接阅读与来源引用；支持停止和符合条件的继续生成，达到输出上限时自动以前缀续写（最多 3 轮，可随时停止）。
- 附件上传、粘贴与拖拽，语音输入和回复朗读；移动端录音时输入框首行显示实时频谱。移动端顶栏的喇叭按钮开启自动播报：每条回复结束后用设备语音朗读（APK 内为 Android TextToSpeech，浏览器内为 Speech Synthesis），超过 1200 字只读前半段。
- Markdown、代码高亮、KaTeX 公式和 Mermaid 图表。
- 卡片式输出：HTML/SVG 代码块沙箱实时预览（预览/代码切换、全屏、下载）；图片自动加载卡片与灯箱放大；`card JSON 协议渲染的结构化信息卡；`anim JSON 协议渲染的动画卡片（纯 SVG + CSS 动画，沙箱内播放，支持播放/暂停/重播/全屏与循环标记，遵循系统减弱动效偏好）。
- 输入框内白板：支持手绘、形状、箭头绑定、文字与橡皮；发送时可选图片、Mermaid 文本块或两者。
- 界面风格可选：官方（浅色/深色/跟随系统）或黑曜石（仅暗色），本地持久化；对话区宽度可调（默认/宽/超宽/全宽，大屏生效）；右侧提问导航轨悬停展开、点击跳转（借鉴官方 Web）。
- 简体中文与英文、移动端布局、位置设置、历史导入导出。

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
