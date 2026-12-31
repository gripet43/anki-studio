# Anki Studio 设计规范（Design System）

> 本文档是 **Anki Studio** 的单一可信设计来源（Single Source of Truth），沉淀自当前代码库与自动化审计护栏，用于指导后续所有页面、组件、交互与文案的设计与实现。
>
> **开发者实时预览**：在侧边栏标题 `Anki Studio` 上连续三击可解锁内置的开发者设计系统视图（[`DesignSystemView.tsx`](../frontend/src/components/design-system/DesignSystemView.tsx)），在线查看色板、字阶、三层浮层原语、语言与头像组件。

---

## 1. 设计理念与产品气质

Anki Studio 定位为**安静、克制、桌面级沉浸式学习工作区**，参考 Apple HIG、Linear、Radix Colors 与 Material 3 Dark Theme 的工程实践：

1. **安静优先（Calm First）与微里程碑边界**：界面服务于每日复习专注力，拒绝数值焦虑、高饱和霓虹色与“答对连击（Combo）/答错惩罚”等干扰 FSRS 诚实评分的游戏化噪音；常规复习进度条支持克制的阶段里程碑微印章（`25% / 50% / 75%`，按本轮完成进度自适应触发，零常驻 `transform`、离场纯透明、尊重 `prefers-reduced-motion` 并可一键关闭，禅模式始终免疫）。
2. **默认纯净画布，伴读插画可开关**：官方默认强调色 `indigo`（经典蓝）保持**纯中性极简画布**，其余 7 套强调色各自绑定一套低干扰轻纸感底色；全套 8 种配色均默认开启统一伴读小猫插画（可在「设置 → 外观」中随时一键关闭）。
3. **语义原生与桌面手感**：优先使用原生 Web 语义控件（`<dialog>`、`<fieldset>`、`<details>`、`<input type="range">`、`role="tablist"`），适配 macOS / Windows / Linux 快捷键、窗口拖拽与 RTL 阅读方向。
4. **内容与界面隔离**：界面主题绝不污染用户的 Anki 笔记内容（如表格内联样式），也不破坏第三方复杂卡片模板的原生排版。

---

## 2. 色彩与主题系统

> 核心实现：[`frontend/src/utils/themeTokens.ts`](../frontend/src/utils/themeTokens.ts)、[`frontend/src/utils/deckPalette.ts`](../frontend/src/utils/deckPalette.ts)、[`frontend/src/index.css`](../frontend/src/index.css)

### 2.1 显示模式（Theme Mode）

- 支持 `auto`（跟随系统）、`light`、`dark` 三态；历史配置值 `oled` 自动迁移归一化为 `dark`（`normalizeThemeMode`）。
- Tailwind v4 使用基于 `.dark` 类的自定义变体 `@custom-variant dark (&:where(.dark, .dark *))`，并配合 `<meta name="color-scheme">` 让滚动条、表单原生控件自动同步明暗外观。

### 2.2 表面与文字语义 Token

新组件**必须优先使用语义 CSS 变量**，不再引入新的硬编码中性灰 hex（旧组件中的 `#1A1B21`、`#EBEBF0` 等后续按模块逐步收口）。

| Token | Light 默认值 | Dark 默认值 | 用途 |
|---|---|---|---|
| `--bg-canvas` | `#F4F4F6` | `#131418` | 页面主画布底色 |
| `--bg-card` | `#FFFFFF` | `#1A1B21` | 卡片、侧边栏、抽屉、主容器与次级按钮静息表面 |
| `--bg-subtle` | `#F7F7F9` | `#20222A` | 悬停浅底（`:hover`）、凹陷分组底框、输入框浅底；**禁止用作浅色/纸感主题下密排按钮的常驻实心填充** |
| `--border-subtle` | `#EAECEF` | `#2A2C36` | 细描边与分割线 |
| `--text-primary` | `#1D1D1F` | `#F2F3F7` | 主标题与正文 |
| `--text-secondary` | `#6E6E73` | `#B8BAC6` | 次级说明、副文本 |
| `--text-muted` | `#8E8E93` | `#A4A6B4` | 元信息、时间戳、禁用辅助字 |
| `--dashboard-track` | `#ECECF2` | `#2A2C36` | 进度条/环形底轨 |
| `--dashboard-track-new` | `#D6D6DE` | `#3A3D48` | 新卡进度段底轨 |

### 2.3 8 套品牌强调色与氛围绑定

运行时通过 `buildThemeCssVars(accent, theme, systemDark)` 将以下动态 Token 注入根节点：
`--brand`、`--brand-hover`、`--brand-rgb`、`--brand-text`、`--brand-soft`、`--brand-soft-strong`、`--brand-surface`、`--brand-border`、`--brand-muted-bar`、`--heatmap-0` ~ `--heatmap-4`。

| ID | 名称 | Light `--brand` | Dark `--brand` | 浅色纸感氛围 (`data-accent`) | 插画包 (`IllustrationPackId`) |
|---|---|---|---|---|---|
| `indigo`（默认） | 经典蓝 · Studio Blue | `#3076C3` | `#3E8AD9` | 净白默认画布（`#F4F4F6` / `#FFFFFF`） | `unified`（伴读小猫 Coco，默认开启、可关闭） |
| `emerald` | 松石绿 · Sage | `#247A4F` | `#359A67` | 温润鼠尾暖纸（`#F3F2EC` / `#FCFBF8`） | `unified`（伴读小猫 Coco，随主题色染色） |
| `cyan` | 雾海蓝 · Ocean | `#2B7ABF` | `#3783C6` | 晴空微雾纸（`#EEF3F7` / `#FAFDFE`） | `unified`（伴读小猫 Coco，随主题色染色） |
| `rose` | 赤陶粉 · Rose | `#C44D6C` | `#CB5775` | 晨雾柔粉纸（`#F5F1F2` / `#FFFCFD`） | `unified`（伴读小猫 Coco，随主题色染色） |
| `amber` | 琥珀金 · Ochre | `#9F5915` | `#CA7F33` | 暖棉手账纸（`#F5F1E9` / `#FFFDF8`） | `unified`（伴读小猫 Coco，随主题色染色） |
| `teal` | 峡湾青 · Fjord | `#1D757A` | `#2A9298` | 清岚淡青和纸（`#EDF2F1` / `#FAFDFC`） | `unified`（伴读小猫 Coco，随主题色染色） |
| `violet` | 暮光紫 · Iris | `#7A50B6` | `#865EC2` | 星尘暮光纸（`#F2F1F7` / `#FDFCFF`） | `unified`（伴读小猫 Coco，随主题色染色） |
| `slate` | 石墨灰 · Graphite | `#475569` | `#64748B` | 晨雾墨韵纸（`#F0F1F4` / `#FAFAFC`） | `unified`（伴读小猫 Coco，随主题色染色） |

> **注意**：`index.css` 根节点上的 `#5B5BD6` 仅作为静态 CSS 兜底，实际运行时均由 `themeTokens.ts` 的 `indigo`（`#3076C3`）或其他所选强调色覆盖。

### 2.6 伴读小猫「Coco」视觉圣经与防跑偏铁律

全站所有主题色共用同一套伴读小猫 **Coco** 单色线稿插画（通过 CSS `mask-image` 随 `var(--brand-text)` 动态染色）。为杜绝不同场景画风割裂或出现违和的“萌系笑脸猫”，**任何新增或修改 Coco 插画的任务必须严格遵守以下规范**：

1. **视觉基准锚点（必看）**：动笔或生成前，必须先用视觉工具查看已有基准定稿图：
   - [`frontend/src/assets/illustrations/greeting/greeting-unified-2x.png`](../frontend/src/assets/illustrations/greeting/greeting-unified-2x.png)
   - [`frontend/src/assets/illustrations/celebration/celebration-unified-2x.png`](../frontend/src/assets/illustrations/celebration/celebration-unified-2x.png)
2. **四大不可动摇的角色特征（正例）**：
   - **画风**：稚拙手绘黑色针管笔/细记号笔简笔插画（带独立绘本与轻度 David Shrigley 手作质感），线条自然微抖、克制留白、**严禁**光滑圆润的商业矢量/二次元萌宠画风。**毛发清爽原则**：猫身体与耳廓内部保持干净纯白留白（**禁止**在耳内、额头、胸口、肚皮、四肢内部画杂乱短毛碎线造成“脏感”）；**耳朵必须是干净利落的尖三角耳（禁止锯齿炸毛耳）**，仅在两耳之间的头顶正中保留 2–3 撮极轻巧的小呆毛，脸颊与身体轮廓简洁顺滑。
   - **眼镜**：**超大细线圆框眼镜，镜框占满脸部且略宽于两颊**；两侧细镜腿略微向外上扬并在末端带极简小弯钩（参考 `greeting-unified-2x.png` 与 `zen-sound-unified-2x.png`，禁止画成生硬直棍或花体卷曲）。
   - **眼睛与鼻子**：极小实心黑豆豆眼（绝非大椭圆卡通眼）+ 极小黑点/短横鼻头（绝非大黑实心三角鼻）+ 两颊各 2–3 根细短手绘胡须。
   - **嘴巴（最高红线）**：**始终保持呆萌、不笑的倒 V 形小嘴（`^`）**。哪怕在庆祝、禅修、喝茶场景下，Coco 也靠动作和道具表达情绪，面部维持标志性的冷幽默呆萌表情。
3. **严格禁止的反例（一票否决）**：
   - **严禁笑脸嘴**：禁止出现 `ω` / `w` / 上扬弧线微笑嘴、张嘴大笑或吐舌。
   - **严禁两个极端跑偏**：一禁“炸毛脏感”（禁止尖刺锯齿状炸毛耳、耳内杂乱短线、全身毛躁排线）；二禁“光滑矢量萌宠”（禁止圆滑无手作感的矢量粗细线、大椭圆动漫眼、大黑三角鼻、腮红、项圈或任何文字署名）。
4. **标准提示词锚点（生成新场景时必须沿用）**：
   > Naive minimalist hand-drawn black fine-liner ink doodle on a pure solid #FFFFFF white background, indie picture-book / light David Shrigley editorial sketch style with organic slightly imperfect thin black ink lines (NOT slick smooth vector art, NOT kawaii anime). The cat Coco has clean pointed triangular ears with smooth outer edges and nearly empty white interiors (NO spiky jagged ears), just 2–3 tiny delicate fur tufts right on top of the head between the ears, clean uncluttered smooth body outline with pure white empty interior (NO scruffy messy fur or hatch lines), wearing oversized thin round wire-frame glasses slightly wider than the cheeks with thin arms angled slightly outward with tiny hooked tips, tiny solid black dot eyes, a tiny dot nose, 2–3 short whiskers per cheek, and a deadpan unsmiling inverted-V (`^`) mouth. Subtle sparse tiny hand-drawn dots/stars around the scene. Pure black ink on pure white only, NO text, NO collar, NO shading, NO gray tones, NO smiling mouth.
5. **验收与资源管线规范**：
   - 生成后**必须视觉逐张复核**嘴巴、眼镜比例与画风，确认零笑脸、零跑偏后再入库。
   - 统一提取为纯黑透明 Alpha 蒙版，按 `1x`/`2x` 尺寸输出为 **4-bit 索引透明 PNG（ColorType 3，16 级 Alpha 调色板）**，禁止直接入库未经压缩的 32-bit RGBA 大图。

### 2.4 语义状态色与 WCAG AA 对比度

复习评分（Again / Hard / Good / Easy）、图表指标与告警使用去饱和低眩光状态色；**小字号文本与浮层数字必须使用 `*-text` 前景色**（已校准在 `--bg-card` 与 `--tooltip-bg` 上满足 WCAG AA ≥ 4.5:1）：

| 语义 | 实色填充 (`Light` / `Dark`) | 柔和浅底 (`Light` / `Dark`) | 高对比文本 (`--status-*-text`，`Light` / `Dark`) |
|---|---|---|---|
| Danger（重来/危险） | `#D44854` / `#E05A66` | `#FCECEE` / `rgba(224,90,102,0.16)` | `#C43643` / `#F27782` |
| Warning（困难/提醒） | `#CC7A25` / `#E0933E` | `#FDF3E7` / `rgba(224,147,62,0.16)` | `#A25810` / `#F0A854` |
| Success（良好/完成） | `#2F9461` / `#3FAE78` | `#EAF6F0` / `rgba(63,174,120,0.16)` | `#1F7A4D` / `#4CC38A` |
| Info（简单/信息） | `#2B7ABF` / `#4693D6` | `#EBF4FC` / `rgba(70,147,214,0.16)` | `#2266A3` / `#66ACEA` |
| Violet（未到期复习队列） | `#8854C0` / `#A57CE0` | `#F3EEFA` / `rgba(165,124,224,0.16)` | `#6B3DA3` / `#C4A6F5` |

### 2.5 牌组卡单色源派生规则

首页牌组卡片**禁止使用彩虹色轮询**，统一通过 [`deckPalette.ts`](../frontend/src/utils/deckPalette.ts) 从当前 `AccentScale` 派生：
- 第 1 张主牌组偏移量为 `0`（直接使用品牌主色）。
- 5 档轮转周期（`DECK_TINT_CYCLE = 5`）：色相偏转严格控制在 **±13° 以内**（`0 / +9° / -9° / +13° / -13°`），并搭配浅底深度微调（`0 / 3 / 3 / 6 / 6`），同时保证 `brandText` 在浅底上对比度不跌破 4.5:1。

---

## 3. 排版与字号层级

### 3.1 字体栈

```css
--font-sans: -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "PingFang SC", "Inter", system-ui, sans-serif;
--font-mono: "SF Mono", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
```

### 3.2 字号与字重阶梯

| 角色 | 字号 | 字重 | 典型场景 |
|---|---|---|---|
| 页面主标题 | `20px`（`text-[20px]`） | `600–700` | Dashboard / Stats / DesignSystem 顶部标题 |
| 区块 / 弹窗标题 | `14.5px–15px` | `600–700` | 弹窗 Header（如 `AvatarCropModal`）、侧边栏品牌名、区块标题 |
| 导航与卡片标题 | `13px–14px` | `500–600` | 侧边栏主导航、设置项标题、卡片标题 |
| 正文与控件标签 | `12px` | `400–600` | 按钮文字（`.btn-*`）、常规表单、副标题、Toast |
| 辅助说明与浮层 | `11px–11.5px` | `400–500` | Tooltip、裁剪提示、统计副标签、表单小说明 |
| 徽章与快捷键 | `10px` | `600` | 卡片角标、快捷键 `<kbd>`、色块 Hex 标签 |

### 3.3 排版细节规则

- **等宽数字**：所有统计指标、百分比、倒计时、热力图与图表浮层数字**必须**加 `tabular-nums`，防止数值更新时抖动。
- **中文与多语言折行**：设置标题使用 `.settings-heading`（`text-wrap: balance`），说明文字使用 `.settings-helper-copy`（`text-wrap: pretty`）。
- **垂直光学居中**：分段按钮数字、键帽等短标签可使用 `text-box: trim-both cap alphabetic`。
- **文本可选中边界**：全局 `body` 默认 `user-select: none` 保持桌面应用质感；**复习卡片正文、输入框、可复制代码/调试信息**必须显式加 `.selectable-text`（`user-select: text`）。

---

## 4. 空间布局、圆角与层级（Z-Index）

### 4.1 间距阶梯

```css
--space-xs: 4px;
--space-sm: 8px;
--space-md: 16px;
--space-lg: 24px;
--space-xl: 32px;
```

### 4.2 核心页面骨架尺寸

| 区域 | 尺寸规格 | 说明 |
|---|---|---|
| 侧边栏（`Sidebar`） | 展开 `240px`（`w-[240px]`）↔ 收起 `72px`（`w-[72px]`）紧凑图标栏 | macOS 顶部保留 `h-10`（`40px`）红黄绿交通灯拖拽区；收起态下工具栏自动转为纵向并由右侧 Tooltip 承接提示 |
| 首页画布（`.dashboard-shell`） | `max-w-[1440px]` 居中 | 卡片使用 `.dashboard-surface` + `--dashboard-shadow-card` |
| 复习舞台（`ReviewerView`） | 紧凑 `580px` / 宽幅 `840px` / 全宽 `1120px` | 由 `reviewStageWidth`（`auto / compact / wide / full`）与卡片复杂度控制 |
| 极简禅模式（`ZenHomeView` / `ZenReviewView`） | 首页居中 `max-w-[420px]`（`156px` 真实手绘水墨圆相 WebP 开卷，4-6 吐纳呼吸 + 底部极淡残香余烟）；学习页沿用复习舞台宽度与 `440px` 素笺评判区（纯纸零烟） | 仅由工作台首页顶栏「同步按钮左侧」唯一图标或 `Cmd/Ctrl+Shift+Z` 进入；进入时隐藏 macOS 左上角红黄绿交通灯（退出/切原生必还原），步入暗墨「焚香入静」结界：由用户亲手点击或按空格点燃案头素香（`ZenIncenseCanvas` 实时流体青烟 + 火星轻响）→ 1.35s 烟起时敲响空间混响颂钵并显影真实水墨圆相与「焚香入静」→ 柔雾淡开融入四时障子光禅首页（随时可点击/按 Esc 跳过）；背诵页前 3 秒展示顶栏引导按键后隐退、纯键盘 2.5s 自动隐匿指针；全流程零待学数字、零 FSRS 间隔与零统计战报；完成态以闭合水墨圆相、朱砂「静」印与时辰素句收官 |
| 卡片库画廊（`.library-card-grid`） | `repeat(auto-fill, minmax(min(100%, 230px), 1fr))` | 间距 `12px`（`gap: 0.75rem`），支持 Subgrid 对齐 |
| 头像裁切视窗 | `256px × 256px`（`AVATAR_CROP_VIEWPORT_PX`） | 导出 `256×256` WebP/PNG（上限 512 KB） |

### 4.3 圆角阶梯

| 场景 | 圆角 |
|---|---|
| 键帽、微型徽章 | `4px–6px`（`rounded` / `rounded-md`） |
| 幽灵按钮、紧凑输入、次级按钮 | `8px`（`rounded-lg`） |
| 紧凑 Tooltip | `10px`（`rounded-[10px]`） |
| 主/次按钮、分段控制栏、图表面板浮层 | `12px`（`rounded-xl`） |
| 卡片、弹窗、弹窗内舞台 | `16px`（`rounded-2xl`） |
| Toast、胶囊开关、头像、指示点 | `9999px`（`rounded-full`） |

### 4.4 Z-Index 与 Top Layer 层级表

新增浮层必须严格遵循下表，严禁随意写 `z-[9999]`：

| 层级 | 值 / 机制 | 对应元素 |
|---|---|---|
| 局部叠层 | `1` ~ `20` | 分段选中态、Dashboard Header（`z-index: 20`） |
| 页面内抽屉 / 筛选浮层 | `z-40` | Reviewer 侧边检查器、Library 筛选 Popover、卡片操作菜单 |
| 常规模态弹窗 | `z-50` | `SettingsModal`、`CommandPaletteModal`、`CardEditorModal`、`VacationModal`、`CustomStudyModal` 等 |
| 二级叠加弹窗 | `z-[60]` | `ImageOcclusionEditorModal` |
| 媒体全屏灯箱 | `z-[120]` / `z-[130]` | `ReviewerImageLightbox` 背景与工具条 |
| 统一悬浮提示 / 浮卡 | `--z-tooltip: 9500` | `.ui-tooltip`、`.ui-hovercard`（必须严格低于 Toast） |
| 全局轻提示 Toast | `z-[9999]` | `App.tsx` 顶部居中 `.ui-toast` |
| 浏览器原生顶层（Top Layer） | `<dialog>.showModal()` | `AvatarCropModal` 等新一代独立子弹窗；位于所有普通 z-index 之上。`<Tooltip>` 已内置 `getClosestFromTarget(triggerEl, 'dialog[open]')`，会自动 Portal 到当前打开的 `<dialog>` 内部以免被顶层遮挡 |

---

## 5. 动效规范（Motion）

### 5.1 按空间尺度分层的时长与物理缓动 Token

| 层级 | Token | 值 | 适用场景 |
|---|---|---|---|
| **微交互** | `--dur-instant` / `--dur-fast` | `90ms` / `120ms` | 按钮按压、Tooltip/HoverCard/下拉显隐、弹窗与 Toast 干脆退场 |
| **状态切换** | `--dur-base` | `180ms` | 遮罩与透明度淡入、卡片信息抽屉退场、局部状态变化 |
| **中幅揭示** | `--dur-reveal` / `--dur-slow` | `240ms` / `260ms` | 复习翻面答案揭示、页面视图切入、主弹窗与 `<dialog>` 入场、Popover 位移 |
| **触感反馈** | `--dur-draw` | `320ms` | 顶部 Toast 灵动岛轻弹簧落位、图表与勾选路径绘制 |
| **大幅空间** | `--dur-panel` / `--dur-spatial` | `340ms` / `400ms` | 右侧卡片抽屉 + 复习主舞台同步位移（`300px`）、左侧主导航栏缩放（`240px ↔ 72px`） |
| **常规曲线** | `--ease-out` / `--ease-std` | `cubic-bezier(0.16, 1, 0.3, 1)` / `(0.4, 0, 0.2, 1)` | 退场与微交互强减速 / 颜色、边框与透明度过渡 |
| **物理弹簧（无回弹）** | `--ease-spring-gentle` | 15 段临界阻尼 `linear()`（`@supports` 自动回退 `--ease-out`） | 零初速度起步 + 长尾磁吸落位；用于侧边栏、抽屉与舞台联动、大弹窗、答案揭示 |
| **物理弹簧（微回弹）** | `--ease-spring-snappy` | 13 段 ~3% 轻回弹 `linear()`（`@supports` 自动回退 `--ease-out`） | 仅用于 `transform`（如 Toast 灵动岛、原生开关滑块、分段选中态、完成页指标弹起） |

### 5.2 动效约束

- **进缓退快与联动同拍**：入场采用物理弹簧从容落位（`240–400ms`），退场加快 35%–45%（`120–180ms` + `--ease-out`）绝不拖泥带水；互相关联的容器（如 `.reviewer-inspector` 抽屉与 `.reviewer-stage-shift` 主舞台/底栏）必须共享同一时长与缓动曲线，杜绝错拍。
- **严禁对 `opacity` 施加回弹弹簧**：`--ease-spring-snappy` 仅可驱动 `transform`，`opacity` 一律使用单调不超界的 `--ease-out` / `--ease-std`，避免透明度越界闪烁；禁止裸写浏览器默认 `ease`。
- **显式属性与合成层优先**：优先声明具体合成层属性（`transform`、`opacity`）与颜色属性，全站保持 `0` 处 `transition-all`；主/次/幽灵按钮在 `:active:not(:disabled)` 施加轻微缩放按压触感。
- **减弱动态效果（Opt-in 优先）**：新增空间位移、缩放或弹簧动效优先包裹在 `@media (prefers-reduced-motion: no-preference)` 内，确保 `reduce` 模式下自动直达最终态且不隐藏内容，仅保留温和的颜色/透明度反馈。

### 5.3 多步骤弹窗与分步展示转场（View Transitions）

> 标杆实现：[`WhatsNewModal.tsx`](../frontend/src/components/common/WhatsNewModal.tsx)、[`OnboardingModal.tsx`](../frontend/src/components/common/OnboardingModal.tsx)、[`viewTransition.ts`](../frontend/src/utils/viewTransition.ts)（`runWhatsNewSlideTransition`）、[`index.css`](../frontend/src/index.css)（`whats-new-*` / `onboarding-*` 规则）

在固定外壳内切换步骤或图文页（如「新版亮点」、多步引导向导）时，必须遵循以下编排规范，保证从容、稳定、无重影撞车：

1. **冻结外壳与遮罩（零闪烁）**：优先使用带 `types` 的 `startViewTransition` 配合 `:active-view-transition-type(...)` 区分方向；在回退到 `document.startViewTransition` 的运行时（如 QtWebEngine），**必须**对该转场类型显式冻结根节点（`::view-transition-old(root), ::view-transition-new(root) { animation: none; }`），确保弹窗边框、暗幕遮罩、版本号徽章与底栏纹丝不动。
2. **先退场、微停顿、再错峰滑入（杜绝双影相撞与过快闪切）**：
   - **禁止**让新旧两页在 `0ms` 同速对撞，也**禁止**用短时长前冲曲线（如 `280ms` 瞬间闪切）破坏从容节奏。
   - **旧页退场**：`180ms` + `cubic-bezier(0.4, 0, 0.6, 1)` 平顺淡出并轻退（视觉区 `±0.875rem` + `scale(0.975)`，文案区 `±0.625rem`）。
   - **视觉主区入场**：停顿 `90ms` 后以 `460ms` + `var(--ease-spring-gentle)`（临界阻尼无回弹弹簧，零初速起手）滑入（`±1.25rem → 0`，`scale(0.975 → 1)`）。
   - **文案区错峰跟进**：比视觉主区晚 `45ms`（`135ms` 延迟、`440ms` + `var(--ease-spring-gentle)`，`±0.875rem → 0`），拉开柔和的视觉层次。
   - **分页指示器同拍**：底部进度胶囊等指示控件同步使用 `340ms var(--ease-spring-gentle)`，与翻页节奏一致。
3. **杜绝文字拉伸与高度跳动**：
   - 文本快照容器**必须**显式声明 `::view-transition-old/new(<copy>) { height: auto; width: 100%; }`，覆盖浏览器默认 `height: 100%` 导致的字形纵向压扁/拉伸变形。
   - 外层正文区预留充足 `min-block-size` 使各页高度稳定；视觉主区显式 `inline-size: 100%`，避免轻滑时插画边缘被裁切。
4. **渐进回退、RTL 与减弱动态**：
   - 不支持 View Transitions / `:active-view-transition-type()` 时，回退到同曲线、同 `+45ms` 错峰的纯 CSS 合成层 `@keyframes`（`data-slide-dir`）。
   - 方向判断必须随 RTL 语言镜像反转；`@media (prefers-reduced-motion: reduce)` 下关闭空间位移与 View Transition 动画，仅保留即时切换。

### 5.4 Windows Qt6 WebEngine 防频闪铁律（Anti-Flicker Rules）

Windows 平台运行在 Qt6 WebEngine（Chromium ANGLE D3D11）之上，对 GPU 合成层频繁升层/销毁、全屏截帧与主线程同步阻塞极为敏感。所有新增页面、浮层与动效必须遵守以下铁律（已写入 `tests/test_frontend_bundle.mjs` 自动化静态门禁）：

1. **浮层状态机铁律（稳态 `none`、离场纯透明）**：
   - 所有弹窗、抽屉、下拉菜单、日期选择器、Toast、灯箱、引导遮罩与原生 `<dialog>` / `[popover]` 在打开稳态（`[data-state="entered"]`、`:popover-open`、`dialog[open]`）**必须**使用 `transform: none`，禁止保留 `translate3d(0, 0, 0)` 或 `scale(1)` 导致常驻独立 GPU 层。
   - 退场态（`[data-state="leaving"]`、`[data-closing]`）**严禁**重新施加非 `none` 的 `transform` 或 `will-change`，一律只做纯 `opacity` 淡出，避免关闭瞬间触发「重新升层 → 立刻销毁」的闪白尖峰。
2. **禁止大面积实时模糊与常驻 3D 列表层**：
   - 全站禁止使用 `backdrop-filter: blur(...)` / `backdrop-blur`。
   - 卡片库等大列表在 Windows（`:root[data-platform="win"]`）下禁用常驻 `perspective` / `preserve-3d` / `backface-visibility` 3D 合成层，改用平滑 2D 透明度切换；禅意模式在 Windows 下禁用大面积 `filter: blur(...)` 动画与整屏常驻背景漂移。
3. **嵌入式 Qt6 WebEngine（全平台含 macOS / Windows / Linux）跳过全屏 `document.startViewTransition()`**：
   - `utils/viewTransition.ts` 在 Windows 以及内嵌 Anki QtWebEngine（检测 `window.pycmd` 或 `QtWebEngine/` UA）下自动跳过 `document.startViewTransition()`（走安全同步状态更新与纯 CSS 合成层淡入回退，如 `.zen-vt-fallback` / `.theme-switching` / `data-slide-dir`），防止 Windows ANGLE D3D11 闪白/黑帧，以及 macOS Qt 6.11 / Chromium 140 在全屏 Canvas + 原生窗口按钮切换并发时 `startViewTransition` 抓帧死锁导致整窗无响应。
4. **关窗动画期与同步 `pycmd` 错峰**：
   - 编辑卡片（`saveCardEdits`）、新建卡片（`quickAddCard`）、批量操作（`executeBatchAction`）等关闭浮层或收起菜单后，后台全量刷新（`initFromAnki`）**必须**延迟 ≥ `220ms`（晚于 120ms 离场动画），并携带 `profileGeneration` 防串号守卫，防止同步 `pycmd` 抢占 Qt 主线程导致动画撕裂。
5. **宿主 WebView 底色与原生刷新隔离**：
   - 主题切换（Light / Dark / Auto）必须实时同步 `QWebEnginePage.setBackgroundColor`，避免窗口缩放或从系统弹窗返回时露出反色底边。
   - 现代界面激活期间，后端休假/减负操作避免触发原生 `mw.reset()` 重显 Anki 原生工具栏与主 WebView。

---

## 6. 核心组件规范

### 6.1 按钮四层级

优先复用 [`index.css`](../frontend/src/index.css) 定义的语义类：

| 层级 | 类名 / 样式 | 默认高度与圆角 | 使用场景 |
|---|---|---|---|
| Primary | `.btn-primary` | `h-9`（`36px`） / `rounded-xl` | 页面或弹窗内唯一主操作（保存、确认、开始学习） |
| Secondary | `.btn-secondary` | `h-9`（`36px`） / `rounded-xl` | 次要操作（取消、刷新、切换选项、侧栏快速制卡） |
| Danger Tinted | `.btn-danger-tinted` | `h-9`（`36px`） / `rounded-xl` | 确认弹窗内的破坏性操作（如「放弃更改」）：低饱和浅红底配高对比深红字，悬停加深，防误触并贴合暖纸调性 |
| Ghost | `.btn-ghost` | `h-8`（`32px`） / `rounded-lg` | 轻量辅助动作（更换图片、重置、低干扰文字按钮） |
| Icon Button | `w-7 h-7` 或 `w-8 h-8` `rounded-lg` / `rounded-full` | `28px–32px` | 工具栏、关闭按钮、缩放微调；**必须**带 `aria-label` + `<Tooltip>` |

- 弹窗 Footer 紧凑动作可通过 `!h-8 !rounded-lg !text-[12px]` 统一降一档高度。
- 禁用态统一降低透明度（`opacity-45`）、去除阴影并弱化描边，同时取消手型光标。
- **密排动作网格与纸感主题表面纪律（Inspector / Popover 动作区）**：
  1. **禁止“泥色砖块墙”**：浅色模式（尤其 7 套纸感氛围）下的密排次级按钮**严禁使用 `--bg-subtle` 作为常驻实心填充**，也严禁在 hover 中硬编码冷灰（如 `#ECECF1`）。抽屉与浮层自身表面须使用 `var(--bg-card)`，按钮静息态采用透明或 `var(--bg-card)` 净底 + `1px` `var(--border-subtle)` 细描边，仅在 `:hover` 时浮现 `var(--bg-subtle)` 或 `var(--brand-soft)`。
  2. **禁止“伪禁用”降灰**：同一动作组内，所有可点击按钮必须使用统一启用态正文色（`var(--text-primary)`）；低频辅助功能（如「调试信息」）不得通过把字色调灰或降低底色透明度来区分层级，以免与真正禁用态混淆。
  3. **危险操作静息克制原则**：在常驻侧栏、检查器或工具栏内的危险操作（如「删除卡片」），**静息态禁止常驻大面积粉红底与亮红框**；静息时保持与同排一致的净底细框 + `var(--status-danger-text)` 文字与图标，`:hover` 时浮现 `var(--status-danger-soft)` 与淡红边，点击进入二次确认态后才实心高亮 `var(--status-danger)`。
  4. **对齐纪律（带框居中、无框靠起始边）**：凡带独立边框的按键（Boxed Button，含 `.btn-primary` / `.btn-secondary` 及带框动作网格）内容统一**居中（`justify-center`）**，保证短文案重心平衡且切换确认态不横跳；仅无边框菜单项、侧边栏导航与下拉列表行使用靠起始边（`justify-start`）以维持纵向扫读基线。

### 6.2 悬浮提示与信息浮卡（三层原语）

> 核心实现：[`Tooltip.tsx`](../frontend/src/components/common/Tooltip.tsx)、[`HoverCard.tsx`](../frontend/src/components/common/HoverCard.tsx)、[`useFloatingPosition.ts`](../frontend/src/hooks/useFloatingPosition.ts)

**铁律：严禁在 JSX UI 组件中使用原生 `title=` 属性（唯一例外：`<iframe>` 无障碍标题）。此规则由 `frontend_audit.py` 自动门禁强制拦截。**

| 层级 | 组件与属性 | 延迟参数 | 适用场景 |
|---|---|---|---|
| Tier 1 · 紧凑提示 | `<Tooltip variant="compact" content={...} shortcut={...}>` | 首次 `350ms` / 300ms 暖窗内 `80ms` / 关闭 `80ms` | 图标按钮说明、快捷键提示（`.ui-tooltip-kbd`）、截断文本提示 |
| Tier 2 · 图表数据提示 | `<Tooltip variant="chart" content={<ChartTooltipContent ... />}>` | 开启 `0ms` 即时 / 关闭 `60ms` | 热力图、周节奏、30 天预测、成熟度、24 小时专注等所有图表数据点 |
| Tier 3 · 可交互信息浮卡 | `<HoverCard size="sm \| md \| lg \| auto" content={...}>` | 开启 `180ms` / 关闭 `150ms` | 含多行结构化说明、多指标对比或需要鼠标移入交互的富信息卡片 |

### 6.3 弹窗与抽屉规范

- **新一代子弹窗首选原生 `<dialog>`**：参考 [`AvatarCropModal.tsx`](../frontend/src/components/settings/AvatarCropModal.tsx)，使用 `showModal()` 进入 Top Layer、`closedby="any"` + 兼容外部点击回退、`<dialog>::backdrop` 纯半透明暗幕遮罩（全屏弹窗遮罩统一禁用实时 `backdrop-filter: blur(...)`，防止 Windows QtWebEngine/ANGLE 合成层丢帧闪屏）；**不要**在原生 `<dialog>` 上重复写 `role="dialog"` 或 `aria-modal="true"`。
- **原生 `[popover]` / `<dialog>` 严禁根节点直挂 `flex`/`grid`/`block`**：作者样式表的无条件 `display` 会覆盖浏览器默认的 `[popover]:not(:popover-open) { display: none }`，在配合 `opacity: 0` 过渡时会残留**不可见但可点击的幽灵拦截层**。布局类必须放在内层包裹 `<div>` 上，或限定在 `:popover-open` / `[open]` 伪类下，并在关闭态显式加 `display: none; pointer-events: none`。
- **滚动隔离**：所有弹窗遮罩与可滚动内容区必须加 `.modal-contain-scroll`（`overscroll-behavior: contain`），防止滚动穿透到主工作区。
- **嵌套弹窗防误关**：当主弹窗内打开子弹窗（如 `SettingsModal` 内打开 `AvatarCropModal`）时，父弹窗的全局 `Escape` 监听器必须检测子弹窗状态并让权，禁止一次按 `Esc` 同时关闭两层弹窗。
- **标准弹窗结构**：Header（标题 + 右上关闭 `×`）+ Body（主内容）+ Footer（左侧辅助动作如「更换图片」，右侧「取消 + 主操作」）。
- **工具栏设置浮层规范（Toolbar Popover，以「视图与字号」为视觉基准）**：
  > 标杆实现：[`ReviewerView.tsx`](../frontend/src/components/reviewer/ReviewerView.tsx) 中的「视图与字号」（`displayPopoverId`）与「声音与朗读」（`audioPopoverId`）
  1. **统一外壳与表面**：固定宽度 `w-[300px]`、`rounded-2xl border p-3.5`，内层单列 `flex flex-col gap-3`；浅色严格使用 `bg-[var(--bg-card)] border-[var(--border-subtle)]`，禁止 `backdrop-blur` 或半透明底。
  2. **准确的总标题栏**：顶部固定 `h-9 pb-3 border-b`，标题为 `text-[12px] font-semibold tracking-tight text-[var(--text-primary)]`。标题必须准确涵盖弹层内所有独立功能区（例如同时控制卡片朗读与学习提示音时标题为「声音与朗读」，不得用单一子项标题造成信息归属错位）。
  3. **去套框扁平分区**：弹层内各功能组直接平铺于 `var(--bg-card)` 净底上，**严禁在 `300px` 窄弹层内再嵌套灰色圆角子卡片框**；分组眉标统一采用 `text-[11px] font-medium text-[var(--text-secondary)]`（如「学习卡片内容缩放」「操作栏位置」「卡片朗读」），不同独立功能区之间用一条 `pt-3 border-t` 细横线清晰区隔。
  4. **紧凑控件与音量条**：开关行统一使用 `.anki-switch.anki-switch-sm` + 显式 `<label htmlFor>`（主标签 `12px font-medium`，辅助说明 `11px leading-snug text-[var(--text-secondary)]`）；音量/数值滑块使用 `.reviewer-volume-slider`（`[14px 图标] + 原生 <input type="range">（品牌色填充 + RTL 镜像）+ [tabular-nums 读数]`），主开关关闭时附属滑块通过 `opacity-45` + `disabled` 降权。
  5. **底部跳转行降权**：底部「前往某设置页 >」等次级入口采用 `pt-2.5 border-t` + 轻量幽灵行（`h-8 px-2 -mx-2 rounded-lg text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]`），禁止做成重边框大胶囊抢夺主体控件焦点。

### 6.4 表单与设置项规范

- **输入框**：使用 `.settings-text-input`（边框清晰、聚焦时 `border-color: var(--brand)` + `3px` 品牌光环）。
- **下拉选择器**：全站严禁直接使用原生 `<select>`（Anki QtWebEngine Chromium 版本低于 `appearance: base-select` 支持线，会弹出割裂的原生系统白底菜单）；统一使用 [`StudioSelect.tsx`](../frontend/src/components/common/StudioSelect.tsx)（`role="combobox"` + Portal `role="listbox"` + `useFloatingPosition` 边缘自动翻转 + 选项数 ≥ 10 时自动启用内置搜索过滤 + 品牌柔和选中态与勾选图标）。
- **日期选择器**：全站严禁使用原生 `<input type="date|time|datetime-local|month|week">` 或 `showPicker()`（macOS Qt6 `libqcocoa` 在处理 QtWebEngine 原生日历浮窗的 `QAccessible::TableCellInterface` 时存在空指针解引用 `SIGSEGV` 闪退）；统一使用 [`StudioDatePicker.tsx`](../frontend/src/components/common/StudioDatePicker.tsx)（纯 CSS Grid + 标准 `<button>` 网格，严禁 `<table>` / `role="gridcell"`，支持 `<dialog>` Top Layer Portal、年月快速跳转、16 语种与 RTL 适配）。
- **单选与分段控制**：单选组使用语义 `<fieldset>` + 原生 `<input type="radio">`，多档数值（如缩放比例）使用 `.settings-segmented-bar` + `.settings-segmented-option`。
- **滑块**：使用原生 `<input type="range">`，通过 CSS 变量驱动已填充轨道进度并支持 `:dir(rtl)` 镜像（参考 `.avatar-crop-slider`）。
- **折叠面板**：次级多选项（如 16 语种选择器）优先使用原生 `<details>` 渐进展开，避免视觉堆砌。
- **极简设置文案**：设置页**不堆叠冗长营销口号或重复副标题**（如已由输入框显示当前值时不再重复一行「当前生效名称」），保持单行直白。

### 6.5 头像组件（`<UserAvatar>`）

> 核心实现：[`UserAvatar.tsx`](../frontend/src/components/common/UserAvatar.tsx)、[`avatarImage.ts`](../frontend/src/utils/avatarImage.ts)

- 预设尺寸：`xs`（24px）、`sm`（32px）、`md`（40px）、`lg`（56px）、`xl`（64px）或自定义像素值。
- 三种模式：首字母（`initial`，随品牌色变化）、8 枚内置矢量预设（`book / owl / leaf / spark / cat / mountain / compass / flame`，自动随当前强调色和明暗模式着色）、自定义本地图片（`image`，严格限制安全光栅 Base64 Data URL ≤ 512 KB，**绝对阻断 SVG 与远程/本地路径 URL**）。
- 自定义图片上传后必须经过 `<AvatarCropModal>`（支持拖拽平移、1×–3× 缩放、±90° 旋转、键盘精调）导出标准 1:1 头像。

### 6.6 图标规范

- 统一使用 `lucide-react` 或 `viewBox="0 0 24 24"` 的圆角线条内联 SVG（`fill="none"`、`stroke="currentColor"`、`strokeLinecap="round"`、`strokeLinejoin="round"`）。
- 线条粗细：常规 `14px–16px` 图标使用 `strokeWidth="2"`（轻量装饰或 18px+ 可用 `1.8`）。
- 装饰性图标必须标记 `aria-hidden="true"`；纯图标交互按钮必须提供 `aria-label`。

---

## 7. 无障碍、国际化与跨平台适配

### 7.1 无障碍（Accessibility）

- **焦点可见**：所有可交互元素必须有清晰的 `focus-visible` 样式（`outline-2` 或品牌色焦点环），禁止无替代方案地移除 `outline`。
- **触控与粗指针适配**：`@media (pointer: coarse)` 下关键控件最小点击高度抬升至 `2.75rem`（`44px`），输入框字号不低于 `1rem`。
- **高对比度模式**：关键自定义边框/选中态/浮层需提供 `@media (forced-colors: active)` 适配（使用 `ButtonBorder` / `CanvasText` / `Highlight` 等系统色）。
- **实时播报**：键盘缩放、旋转、重置等无可见弹窗提示的连续操作应通过 `sr-only` + `aria-live="polite"` 区域同步播报。

### 7.2 国际化（16 语种全覆盖）

> 核心实现：[`translations.ts`](../frontend/src/i18n/translations.ts) 及 [`frontend/src/i18n/locales/`](../frontend/src/i18n/locales)

- 任何新增或修改的用户可见文案，**必须同步补齐全部 16 种官方支持语言**：
  `zh-CN`、`zh-TW`、`en`、`ja`、`ko`、`es`、`fr`、`de`、`ru`、`pt-BR`、`it`、`ar`、`vi`、`tr`、`pl`、`nl`。
- **禁止**在组件内硬编码中文或英文 UI 文案；占位符统一使用 `{param}` 并在所有语种保持一致。
- 文案风格：动词前置、简短精准（如「上传头像」「向左旋转 90°」「恢复默认」），避免生硬直译和冗长解释。

### 7.3 RTL（阿拉伯语）布局规则

当 `resolvedLang === 'ar'` 时，根节点设置 `dir="rtl"`。编写样式时：
- **必须**使用逻辑方向类与属性：`ms-* / me-*`、`ps-* / pe-*`、`start-* / end-*`、`text-start / text-end`、`border-s / border-e`、`inset-inline-*`。
- **禁止**对具有方向含义的布局硬编码 `ml- / mr- / left- / right- / text-left / text-right`（纯居中 `left-1/2 -translate-x-1/2` 除外）。
- 代码、快捷键、等宽数字（`kbd`、`code`、`.font-mono`）已在 `index.css` 中强制隔离为 `direction: ltr; unicode-bidi: isolate`。

### 7.4 三平台桌面适配

- **快捷键显示**：统一使用 `formatShortcut(shortcut, platform)` 自动将 `Cmd / Opt` 渲染为 macOS 符号（`⌘ / ⌥`）或 Windows / Linux 标签（`Ctrl / Alt`）。
- **窗口拖拽区保护**：位于窗口拖拽区域（绑定了 `startWindowDrag` 的标题栏/侧栏头部）内部的可点击按钮，必须加 `onMouseDown={(e) => e.stopPropagation()}`，防止点击被拖拽逻辑吞噬。

### 7.5 界面与发版文案规范（UX Writing Guidelines）

所有用户可见文案（含按钮、设置说明、空态、新手引导与新版亮点）统一遵循**冷静、笃定、克制、零噪音**的现代桌面产品语感（对标 Apple 中文、Things 3、Linear 与微信），同时警惕两个极端：**AI/周报官腔**与**随性口水腔**。

0. **情绪预算原则（克制的情绪 = 高级，泛滥的情绪 = 失真）**
   - **工具层（90% 界面）**：设置项、按钮、表单提示、统计指标、速查路径、排期弹窗、报错等高频操作界面，严格执行零噪音与禁词表——冷静、笃定、事实准确，不放一滴多余情绪。
   - **情绪峰值节点（10% 界面）**：首次迎新收官、老用户支持对话、今日复习通关祝贺、立下目标庆祝、休假圣殿与禅模式收官等少数真正需要调动共鸣的时刻，允许集中释放克制的人味、温和鼓励与极少量感叹号。因为日常足够安静，这些时刻的温度才会真实而不廉价。
1. **零信息增量即删除（Zero-Noise 原则）**
   - 凡是任何软件天然如此的常识性补白一律删除（如「随时可以换」「随时切换」「点击即可」「一键操作」「供你自由选择」）。
   - 删除无事实支撑的空泛赞美（如「更护眼舒心」「极致流畅」「丝滑体验」），只陈述可感知的具体事实。
2. **正序主谓，克制自然（语序纪律）**
   - 保持清晰的主谓宾正序，禁止口语化宾语前置倒装（如「调 X、开 Y，现在都能直接用」）与松散的「了」字研发汇报腔（如「顶栏精简了」「修好了……」）。
   - 避免无意义的连词与四字同义堆叠（如「简洁清晰」「此外，」「同步支持」）。
3. **语域一致，双向禁词表（Register Discipline）**
   - **禁止 AI / 研发周报黑话**：`焕新`、`打磨`、`精调`、`赋能`、`全站`、`单点直达`、`避让`、`顺延`、`一键调额`、`温和预判`、`加载骨架`、`无缝协同`。
   - **禁止随性 / 粗俗 / 廉价口语**：`顺手`、`小毛病`、`硬塞`、`切来切去`、`老快捷键`、`直接用`、`搞定`、`治好了`。
   - 使用准确、中性的动词（`提供 / 可选 / 打开 / 遵循 / 减少 / 对比 / 应用 / 修复`），保持专业与尊重。
4. **单页聚焦与篇幅预算（版面纪律）**
   - 新版亮点 / 引导卡片：**标题 6–11 字**（同一套卡片忌连续重复「A 与 B」对仗公式）；**正文 1–2 句、35–65 字**（两行收束，不把完整 CHANGELOG 塞进弹窗）；不暴露纯底层实现细节（如骨架屏、内部迁移标记）。
   - 入口路标（`whatsNewWhereLabel` 后）：**纯坐标、≤ 22 字**，不重复「入口」二字，不夹带宣传语（例：`复习顶栏「Aa」· 设置 → 答题设置`）。
5. **用户视角而非研发自白**
   - 描述界面现时的清晰状态或用户能完成的事，不以「我们精简了 / 我们优化了」作自我汇报。
6. **交付前六项自检（Pre-Ship Copy Audit）**
   - [ ] 删掉任意一个短语后，信息是否真的变少？（若无损则必删）
   - [ ] 全句是否正序通顺、主语明确，无口语倒装？
   - [ ] 是否零命中双向禁词表（既无 AI 官腔，也无随性口水词）？
   - [ ] 同组标题句式是否有变化，未套用统一模板？
   - [ ] 同一卡片内是否避免了关键词无意义重复（含「入口：…入口」）？
   - [ ] 默读一遍是否像成熟桌面产品的官方说明，笃定克制？

---

## 8. 工程安全与 Anki 生态护栏

以下约束已固化到自动化静态审计脚本（[`tests/scenarios/frontend_audit.py`](../tests/scenarios/frontend_audit.py)）与单元测试中，违反将直接阻塞构建门禁：

1. **事件目标防御**：严禁在 `frontend/src/utils/domTarget.ts` 之外直接调用 `.closest(`（Windows/WebView 下 `event.target` 可能是 `document` 或文本节点导致运行时崩溃）；统一使用 `getClosestFromTarget` 和 `isTypingTarget`。
2. **第三方卡片模板与原生等价沙盒（Track B 默认）**：
   - 复习模式（`ReviewerView` / `ZenReviewView`）、编辑器实时预览（`CardEditorModal`）与搜索预览（`CommandPaletteModal`）已与移动端 Studio Cards §5.5 全面对齐双轨策略：默认启用 **默认精排模式（Track A，`compatMode: false` / `cardRenderMode: "minimal"`，通过 `render_mode_v2_migrated` 对新老用户执行一次性平滑迁移）**；遇到脚本、`[[type:...]]`、加密字段等复杂卡片自动升级至 **兼容模式（Track B，`<SandboxCardFrame>`）**，用户也可在设置页或复习顶栏 `Aa` 面板随时手动开启/关闭「兼容模式」。
   - **Track A 视觉融合标准化（§5.5）**：`.anki-native-card` 取消深色白纸内框，根背景统一 `transparent`、根字色 `var(--text-primary)` 融入净白/暖纸/深色画布；`build_card_css` 内置子元素颜色分类适配引擎（成对 `background+color` 容器原样保留；未配背景的灰阶极端字自动映射语义色；高饱和学习强调色深色下保色相提亮至 WCAG ≥ 4.6:1；未配字色的纯白包裹层深色下自动剥离为 `transparent` / `var(--bg-subtle)`）。
   - **Track A 优先覆盖（内置选择题组件）**：Anki Studio 内置的单选/多选模板（`Anki Studio Single Choice` `1795790001` 与 `Anki Studio Multiple Choice` `1795790002`）默认绕过全局 `compatMode: true` 沙盒并走 `<McqReviewCard>` 原生 Track A 交互渲染（`.mcq-*` 语义样式与 `.reviewer-cta-recommended` 静止边框高亮，遵守 §5.4 防闪烁与逻辑方向约束），仅当用户在管理面板中把该模板显式加入 `sandboxNoteTypeIds` 时才回退至 Track B 沙盒。
   - **常规复习纸面材质与实体纸堆（`cardPaperStyle`）**：与移动端 Studio Cards 对齐，通过 [`cardPaperStyle.ts`](../frontend/src/utils/cardPaperStyle.ts) 与 4 张 768×768 无缝纸纹贴图（`frontend/src/assets/paper/`）为常规复习舞台的 Track A 与 MCQ 卡片提供 `clean`（默认（极简纯色））/ `note`（拟真便签，默认四槽位循环）/ `cotton`（棉绒和纸）/ `grid`（点阵手账三槽位循环）四档材质（界面排序 `clean` 居首）、微斜角双层垫纸（`slot(i+1).current === slot(i).next` 确定性无跳色）与径向桌面光晕；浅色便签/棉绒纸自动加深「显示答案」主按钮对比度，Track B 沙盒兼容卡、行内编辑态与禅模式（`ZenReviewView`）严格豁免。设置页「答题设置」与复习顶栏 `Aa` 面板均提供实时缩略色卡切换（不纳入 `Aa` 排版重置条件）。
3. **笔记数据纯净**：
   - 富文本挖空序列化必须走 `serializeFromWysiwyg` 并保留 `innerHTML`，禁止退回 `textContent`。
   - 编辑器生成的表格内联样式（[`editorTable.ts`](../frontend/src/utils/editorTable.ts)）禁止引用 `isDark`，必须自带独立高对比表头文字色，避免在 Anki 原生白底中不可见。
4. **SSR 同步单测兼容**：所有工具函数与通用浮层组件必须对 `window` / `document` / `HTMLElement` 做存在性守卫，确保能在 Node 环境中被 `renderToStaticMarkup` 同步渲染测试。
5. **配置隔离**：用户个性化外观（如 `custom_avatar`、`custom_nickname`）与学习状态必须按 Anki Profile 隔离（`PROFILE_SCOPED_KEYS`），且打包脚本严禁携带真实用户隐私字段。

---

## 9. 开发与验收自检清单

提交前端界面改动前，请按以下清单逐项核对：

- [ ] 浅色（默认 `indigo` + 至少 1 套纸感主题如 `emerald`）与深色模式均对比度清晰，无硬编码冲突色。
- [ ] 所有悬浮提示均使用 `<Tooltip>` / `<HoverCard>`，无原生 `title=` 属性。
- [ ] 无裸写 `.closest(`，事件目标判断走 `domTarget.ts`。
- [ ] 布局与对齐使用逻辑方向属性，兼容阿拉伯语 RTL。
- [ ] 所有新增/改动文案已同步更新 16 种语言。
- [ ] 交互支持键盘聚焦（`focus-visible`）、`Esc` 关闭与 `prefers-reduced-motion`。
- [ ] 完整跑通构建与两档门禁（已自动覆盖全量设计规范、RTL 逻辑方向、Z-Index、灰幕防误关、产物新鲜度与发版包一致性）：
  ```sh
  # 日常开发一键门禁（含 tsc + 前端单测 + 设计/产物门禁 + Python 单测 + 场景冒烟）
  ./tests/scenarios/gate.sh --with-project

  # 正式打包发版门禁（先重建 .ankiaddon 并同步 ~/Downloads，再校验包内与工作区 SHA-256 一致、无旧包残留）
  python3 scripts/build_ankiaddon.py
  ./tests/scenarios/gate.sh --release
  ```
