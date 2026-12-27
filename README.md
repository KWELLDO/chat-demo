# chat-demo

English | [简体中文](README.zh-CN.md)

A static chat demo powered by the DeepSeek API. No application backend is required: the browser connects directly to the configured API service.

This repository is a fork of [deepseek-ai/chat-demo](https://github.com/deepseek-ai/chat-demo), adding card-style output and other enhancements on top of upstream.

You can [try the app online](https://kwelldo.github.io/chat-demo/) or download the Android APK from [Releases](https://github.com/KWELLDO/chat-demo/releases). For local use, build the static site (see below) and open `dist/index.html` directly, or serve `dist/` from any static web server. Enter your API key in Settings before your first chat.

## Getting started

Install Node.js 22.12+ and pnpm, then run:

```sh
git clone https://github.com/KWELLDO/chat-demo.git
cd chat-demo
pnpm install
pnpm dev
```

Open http://localhost:8090.

To build the static site:

```sh
pnpm build
```

The output is written to `dist/`. Deploy it to a static web server or open `dist/index.html` directly. Opening the file directly requires browser support for storage on `file://` pages and an API service that permits their cross-origin requests.

## Features

- Multiple conversations with automatic titles, renaming, and deletion; edit prompts, regenerate replies, and switch between message branches.
- Streaming replies with incremental Markdown rendering (unclosed code fences/formulas stay plain-text until complete), deep thinking, smart search, link reading, and source citations; stop generation or continue eligible replies, with automatic prefix continuation on output-limit truncation (up to 3 rounds, stoppable anytime).
- Upload, paste, or drag and drop attachments; use voice input and read replies aloud. The speaker button in the mobile header toggles auto-read: each finished reply is spoken with the device voice (Android TextToSpeech inside the APK, Speech Synthesis in browsers), with the first 1200 characters read. A live audio spectrum appears in the first row of the input area while recording on mobile.
- Markdown, syntax highlighting, KaTeX math, and Mermaid diagrams.
- Card-style output: sandboxed live preview of HTML/SVG code blocks with preview/code toggle, fullscreen and download; auto-loading image cards with a lightbox; structured info cards rendered from a `card JSON protocol; animation cards rendered from an `anim JSON protocol (pure SVG + CSS animations played in a sandbox with play/pause/replay/fullscreen, loop badge, and reduced-motion support).
- Inline whiteboard in the composer: draw, add shapes, bind arrows, write text and erase; send the canvas as an image, a Mermaid block, or both.
- Selectable interface style: official (light/dark/system) or Obsidian (dark only), persisted locally; adjustable chat width (default/wide/extra-wide/full on large screens); a right-edge question rail that expands on hover and jumps on click (inspired by the official web app).
- Simplified Chinese and English, mobile layouts, location settings, and chat history import and export.

## Data and storage

Your API key and settings are stored in the browser's localStorage. Conversations and original attachments are stored in IndexedDB. Local data is isolated by browser profile and site origin. Sending messages, uploading attachments, and using speech features sends the relevant content to the configured API service.

History import and export in Settings use ZIP archives. After confirmation and successful validation, importing replaces all local conversations and attachments. Exports include conversations and locally available original images, but exclude API keys, settings, and original non-image attachments. See the [history import/export documentation (Chinese)](src/services/chat/history/README.md) for the archive format and preservation details.

Settings → Data → Delete all chats clears all local conversations, original attachments, and unsent drafts after confirmation. It stops ongoing replies and returns to a new chat. Your API key and settings are preserved; files already uploaded to the API service are not deleted.

## Custom services and speech

When an API address is configured, Settings → Model settings → Web search offers two sources:

- **Gateway**: the service executes search. Magpie uses its configured search APIs (Tavily, Brave, Exa, DeepSeek and others). Manage them with `magpie search`; list, add, reorder, mix or remove sources there. The app sends no search Key.
- **Official**: the app first calls DeepSeek `/v1/tools/search` through Magpie native and then gives the results to the current model. It reuses the selected Magpie Provider and needs no separate search Key.

For Gateway source, the default Anthropic tools are `web_search_20250305` and `web_fetch_20250910`. Use the DeepSeek protocol option only when the service implements DeepSeek's private `deepseek_web_search` / `deepseek_read_url` extensions.

Voice input and read-aloud always connect directly to the official service and require the Official API Key in Settings. Attachments follow their own channel. Gateway attachments use multipart requests; Magpie's privacy masking handles JSON only and rejects multipart bodies with `415`. Either choose Official direct for the attachment channel, or let the Magpie provider pass multipart requests through unmasked:

```sh
magpie provider set <provider-id> unmasked=yes
```

`<provider-id>` is the Provider id configured in the app. This disables Magpie's privacy masking for every request sent to that provider, so use it only when that trade-off is acceptable.

## Development

| Command       | Description                  |
| ------------- | ---------------------------- |
| `pnpm dev`    | Start the development server |
| `pnpm build`  | Build into `dist/`           |
| `pnpm type`   | Run TypeScript type checks   |
| `pnpm lint`   | Lint with oxlint             |
| `pnpm format` | Format with oxfmt            |

UI design system and feature adaptation rules: [.design/README.md](.design/README.md). The interactive reference is [.design/obsidian-demo.html](.design/obsidian-demo.html).

[rspack.config.ts](rspack.config.ts) uses `https://api.deepseek.com` by default. Use `createConfig({ apiOrigin, devServer })` to customize the API origin and development server proxy.

Chat uses `deepseek-flash` by default through Anthropic-compatible Messages / Files APIs. Speech features use ASR / TTS endpoints. Requests include extensions for search, link reading, titles, and `latest_reminder`, so the configured service must support the corresponding capabilities. Supported attachment formats are determined by server-side validation.

```text
src/
  app/                 Application layout, themes, and global styles
  components/          Chat, settings, Markdown, and other UI components
  i18n/                English and Chinese translations
  services/
    api/               API requests, SSE, and protocol types
    chat/              Conversations, message branches, storage, and history import/export
    markdown/          Markdown parsing, syntax highlighting, and diagrams
    speech/            Audio recording and read-aloud playback
  utils/               Shared utilities
```

## License

[MIT](LICENSE). The build copies the license to `dist/LICENSE`; include it when distributing the app. Third-party dependencies are subject to their own licenses.
