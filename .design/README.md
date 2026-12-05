# Obsidian UI 设计规范

本规范是 chat-demo 的 UI 单一事实来源，用于保证功能开发、UI 重构和后续适配不会互相污染。

- Token 源码：`src/app/theme.css`
- 全局基础样式：`src/app/global.css`
- 交互演示：`obsidian-demo.html`
- 基础组件：`src/components/base/`
- 功能组件：`src/components/<feature>/`

## 1. 设计原则

1. **黑曜石只有暗色形态。** 不新增浅色 token，也不重新引入明暗主题切换。
2. **深红是唯一强调色。** `#a81c28` 用于填充，`#e04a57` 用于文字和描边强调。
3. **层次来自表面抬升、顶边高光和发丝描边，不依赖重阴影。**
4. **功能逻辑与视觉表现分离。** `services/`、状态管理和数据结构不得依赖 CSS 类名或主题 token。
5. **共享组件稳定优先。** 新功能优先组合基础组件；只有出现第二个使用方时才提升为共享组件。

## 2. Token 体系

所有颜色、间距、圆角、字号、层级和动效必须使用 `--ob-*` token。禁止在功能组件中写死新的品牌色或复制 token 值。

### 2.1 表面层级

| Token             | 值        | 用途                   |
| ----------------- | --------- | ---------------------- |
| `--ob-bg-void`    | `#060608` | 最底层、抽屉遮罩参考色 |
| `--ob-bg-base`    | `#08080a` | 页面底色               |
| `--ob-bg-layer-1` | `#0c0c0f` | 侧栏、页面面板         |
| `--ob-bg-layer-2` | `#111114` | 卡片、输入框、消息气泡 |
| `--ob-bg-layer-3` | `#16161a` | 抬起的卡片、弹窗       |
| `--ob-bg-layer-4` | `#1c1c21` | 菜单、浮层             |
| `--ob-bg-layer-5` | `#24242a` | 提示、最高浮层         |

悬浮、按下和骨架屏分别使用 `--ob-bg-hover`、`--ob-bg-active`、`--ob-bg-skeleton`。

### 2.2 文字与描边

| Token                  | 用途               |
| ---------------------- | ------------------ |
| `--ob-text-primary`    | 正文、标题         |
| `--ob-text-secondary`  | 次级说明           |
| `--ob-text-tertiary`   | 辅助信息、占位说明 |
| `--ob-text-caption`    | 版本号、脚注       |
| `--ob-text-dimmed`     | 禁用或极弱提示     |
| `--ob-border-hairline` | 默认发丝描边       |
| `--ob-border`          | 普通控件边界       |
| `--ob-border-strong`   | 浮层、聚焦容器     |
| `--ob-border-focus`    | 键盘焦点环         |

### 2.3 品牌与状态

| Token                                | 用途                     |
| ------------------------------------ | ------------------------ |
| `--ob-brand`                         | 深红填充、主要按钮       |
| `--ob-brand-text`                    | 深红文字、链接、焦点强调 |
| `--ob-brand-wash`                    | 选中底色、轻微品牌着色   |
| `--ob-brand-border`                  | 品牌边界                 |
| `--ob-danger` / `--ob-danger-wash`   | 删除、错误操作           |
| `--ob-warning` / `--ob-warning-wash` | 警告、保存失败           |
| `--ob-success` / `--ob-success-wash` | 成功状态                 |
| `--ob-info` / `--ob-info-wash`       | 中性信息提示             |

状态色不与品牌红互换。深红是品牌识别，错误红和警告色承担语义。

### 2.4 间距、圆角与控件

- 间距使用 `--ob-space-1` 到 `--ob-space-10`，基准为 4px。
- 圆角使用 `--ob-radius-xs` 到 `--ob-radius-xl`，胶囊使用 `--ob-radius-full`。
- 控件高度使用 `--ob-control-xs` 到 `--ob-control-xl`，优先选择语义尺寸而不是临时像素值。

### 2.5 字体与布局

- 正文字体使用 `--ob-font-family`，代码使用 `--ob-font-family-code`。
- 字号使用 `--ob-text-2xs` 到 `--ob-text-4xl`。
- 行高使用 `--ob-leading-tight`、`normal`、`relaxed`。
- 内容宽度使用 `--ob-content-max-width`，左右留白使用 `--ob-content-padding`。
- 侧栏宽度使用 `--ob-sider-width`，侧面板使用 `--ob-panel-width`，移动顶栏使用 `--ob-header-height`。

### 2.6 动效与层级

- 时长使用 `--ob-duration-fast`、`--ob-duration`、`--ob-duration-slow`。
- 缓动使用 `--ob-ease` 或 `--ob-ease-out`。
- 层级必须使用 `--ob-z-*`，禁止随意写 `z-index: 9999`。
- 尊重 `prefers-reduced-motion`。大幅位移、缩放和模糊动画在减弱动效模式下应关闭或降级。

## 3. 基础组件契约

### Button

`Button` 支持以下语义变体：

- `primary`：页面主操作，深红填充。
- `outlined`：次级操作。
- `danger`：危险确认。
- `dangerOutlined`：删除等危险次级操作。
- `size="l | m | s"` 控制尺寸，`block` 用于占满容器宽度。

### IconButton

- `size="xs | m | xl"`，分别对应小工具栏、普通图标操作和移动端触控目标。
- `tone="tertiary | primary | brand"` 控制视觉权重。
- 有 `tooltip` 时同时作为无障碍名称；无 tooltip 时必须提供 `aria-label`。

### Modal / Menu / Select / Tooltip

- 浮层统一通过 portal 挂到 `document.body`。
- `Modal` 支持 Esc、点击遮罩关闭，并通过 `aria-modal` / `aria-labelledby` 标注。
- `Menu` 和 `Select` 使用 anchored 定位，点外部或 Esc 关闭。
- 不复制浮层的定位、遮罩和关闭逻辑，优先扩展基础组件能力。

### 图标

- 图标使用 `src/components/base/icons.tsx` 的 24 网格、1.5px 细描边体系。
- 颜色通过 `currentColor` 继承，尺寸通过 `size` 控制。
- 新增图标使用 `Outline` / `Fill` 命名后缀，保持语义和尺寸清晰。

## 4. 布局与响应式

- 桌面端使用展开侧栏；移动端使用抽屉侧栏。
- 统一在 `768px` 处切换移动布局，表达式沿用：
  `@media not all and (min-width: 768px)`。
- `1023px` 以下收窄内容宽度和页面留白。
- 移动端顶栏、欢迎页输入区、设置底部和抽屉必须适配安全区。
- 所有页面必须检查 `390 × 844`，不得出现横向溢出。

### 安全区与原生外壳

组件只使用 `var(--safe-top | right | bottom | left)`，不要直接写 `env(safe-area-inset-*)`。

- 浏览器环境由 `src/app/insets.ts` 读取 `env()` 并写入 `--safe-*`。
- Android 外壳直接把 WindowInsets 写入同一组变量。
- `html[data-native-shell]` 表示应用运行在原生 WebView 外壳内。
- 移动顶栏高度、抽屉内边距、Toast 顶部偏移和设置底部留白都必须包含安全区。

## 5. 交互与可访问性

- 焦点态统一使用 `--ob-focus-ring`，只在 `:focus-visible` 时出现。
- 无边框输入框的焦点态由外层容器表达；内部输入元素使用
  `&:focus-visible { box-shadow: none; }`，避免焦点环被裁切。
- 所有图标按钮必须有可读名称。
- 浮层关闭后焦点应回到触发元素；Esc 只关闭最上层浮层。
- 触控目标不小于 44px，移动顶栏和输入区按钮优先使用 `xl`。
- 正文与背景的对比度优先满足 WCAG AA；深红文字使用提亮红，不用填充红。

## 6. 功能与 UI 分离

### 分层规则

| 层       | 位置                               | 规则                                     |
| -------- | ---------------------------------- | ---------------------------------------- |
| 业务逻辑 | `src/services/`、store、DB、API    | 不引用 UI 组件和 CSS                     |
| 共享 UI  | `src/components/base/`、`src/app/` | 不承载具体功能文案和业务流程             |
| 功能 UI  | `src/components/<feature>/`        | 组合基础组件和 token，可删除、可独立发布 |
| 设计文档 | `.design/`                         | 不参与运行时构建                         |

### 新功能

1. 从最新 `main` 拉功能分支。
2. 业务逻辑先落在 `services/` 或 store，不依赖视觉实现。
3. UI 直接使用现有 token 和基础组件，不复制旧样式。
4. 功能专属组件放在 `components/<feature>/`；需要共享时再提升到 `base/`。
5. 新交互模式在 `obsidian-demo.html` 增加对应演示；只新增 token 时才修改 `theme.css`。
6. UI 变化必须提供桌面和移动端截图，并跑 `pnpm type`、`pnpm lint`、`pnpm build`。

### 已有功能适配

已有功能恢复时，共享设计系统保持在 `main`，功能专属 UI 跟随功能分支：

```text
main（Obsidian UI）
  └─ feat/<feature>（从 main 拉出，直接使用新 UI）

main
  └─ feat/<dormant-feature>（暂不合入）
       └─ merge/rebase main 后，只适配该功能的 components
```

- 不要把未发布功能的入口、文案、数据模型和组件塞进 UI 合并请求。
- 功能恢复时，先同步最新 `main`，再逐个替换旧 token 和旧基础组件。
- 功能视觉迁移与业务逻辑迁移分开提交，便于回滚和审查。

### WenDi 恢复路径

当前 UI-only 分支明确排除了：

- `src/components/explain/**`
- `src/services/explain/**`

WenDi 恢复时：

1. 在 `feat/wendi` 上同步最新 `main`。
2. 保留解释服务、流式请求、持久化和树模型逻辑。
3. 只把 `src/components/explain/**` 适配到 `--ob-*` token 和基础组件。
4. 保留原有的 `data-explain-*` DOM 契约、选中气泡、层级导航和背景流规则。
5. 单独跑桌面、移动端和流式状态验收，再决定是否合入。

## 7. 性能约束

- 全屏遮罩不使用 `backdrop-filter`，避免移动端滚动和大面积重绘。
- 模糊只用于小型浮层，不用于消息列表、抽屉和整页背景。
- 长会话列表使用 `content-visibility: auto` 和 `contain-intrinsic-size`。
- 抽屉跟手由 `mobileSiderState` 直接写 `transform` / `opacity`，不要用 CSS 动画覆盖手势状态。
- 手势期间避免后代选择器和通配选择器，防止整棵消息树重算样式。
- 图片、附件和 Markdown 渲染遵循现有懒加载和尺寸约束。

## 8. 验收清单

- [ ] 只使用 `--ob-*` token，没有新增散落十六进制颜色。
- [ ] 使用基础组件，没有复制 Button、Modal、Menu、Select 的交互逻辑。
- [ ] 焦点态、禁用态、加载态、空状态和错误态完整。
- [ ] `768px` 断点前后布局正确。
- [ ] `390 × 844` 无横向溢出，触控目标不小于 44px。
- [ ] 安全区、Android 外壳、软键盘场景正常。
- [ ] 减弱动效模式下没有强制大幅动画。
- [ ] `pnpm type`、`pnpm lint`、`pnpm build` 全部通过。
- [ ] 桌面和移动端截图已检查，浏览器控制台无错误。
- [ ] UI 变更与业务逻辑变更可独立审查、独立回滚。

## 9. 参考

- 交互演示：`./obsidian-demo.html`
- 旧版模型设置设计稿：`./model-settings-redesign.html`
- 应用入口壳：`../src/index.html`
- 主题 token：`../src/app/theme.css`
- 全局样式：`../src/app/global.css`
