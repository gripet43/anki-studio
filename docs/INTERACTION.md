# Anki Studio 交互手册（Interaction Guidelines）

> 本文档定义 **Anki Studio** 的业务级交互规范，包括全站快捷键地图与冲突优先级、弹窗与浮层流转、异步状态反馈分工、破坏性操作保护及多账号/跨日生命周期约定。
>
> 配套文档：视觉与组件规范见 [`docs/DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md)，系统架构与开发流程见 [`docs/DEVELOPMENT.md`](DEVELOPMENT.md)。

---

## 1. 交互核心原则

1. **键盘一等公民**：高频复习、检索、制卡、切换设置均支持全键盘闭环；任何需要输入文字的场景都必须可靠屏蔽全局单键快捷键（`isTypingTarget`）。
2. **分层渐进退出（Layered Escape）**：按 `Esc` 每次只关闭最顶层的一层浮层或编辑态，禁止一次性穿透关闭多层弹窗或意外退出复习。
3. **非阻塞与可撤销**：不滥用阻塞弹窗；耗时系统文件框不设超时；涉及批量调度的大改操作必须提供预览与撤销回执。
4. **状态确定性**：切换 Anki Profile 或跨日时，前端状态必须原子切换并丢弃过期异步请求，杜绝跨账号或跨日数据残留。

---

## 2. 全站快捷键总表与冲突优先级

### 2.1 优先级顺序（高 → 低）

1. **浏览器原生 Top Layer `<dialog>`**（如 `AvatarCropModal`）与**全屏媒体灯箱**（`ReviewerImageLightbox`）
2. **模态弹窗与命令面板**（`CardEditorModal`、`SettingsModal`、`CommandPaletteModal`、`CustomStudyModal`、`VacationModal`）
3. **系统级逃生舱与全局导航组合键**（`Ctrl+Opt/Alt+M`、`Cmd/Ctrl+K`、`Cmd/Ctrl+,`、`Ctrl+P`）
4. **当前工作区上下文快捷键**（如复习舞台、卡片库批量弹窗）
5. **文本输入保护层**：当焦点位于 `INPUT`、`TEXTAREA`、`SELECT` 或任意 `contentEditable` 节点时，单键快捷键一律让位于输入法与编辑动作（通过 [`domTarget.ts`](../frontend/src/utils/domTarget.ts) 的 `isTypingTarget` 判定）

### 2.2 全局快捷键（[`App.tsx`](../frontend/src/App.tsx)）

| 快捷键（macOS / Win & Linux） | 动作 | 生效前提 |
|---|---|---|
| `Ctrl+Opt+M` / `Ctrl+Alt+M` | 切回原生 Anki 界面（逃生舱） | 始终生效 |
| `Cmd+Shift+Z` / `Ctrl+Shift+Z` | 进入 / 退出极简禅模式（会话态） | 非输入态、无模态弹窗、行内编辑与草稿纸打开 |
| `Cmd+K` / `Ctrl+K` | 打开 / 关闭命令搜索面板 | 非禅模式、无其他阻塞型模态弹窗或原生 `<dialog>` 打开时生效（已打开时可再次按收起） |
| `Cmd+\` / `Ctrl+\` | 收起 / 展开左侧主导航栏（全局布局偏好持久化） | 非禅模式、非输入态、非复习态、无弹窗打开 |
| `Cmd+,` 或 `Cmd+P` / `Ctrl+,` 或 `Ctrl+P` | 打开 / 关闭设置弹窗 | 非禅模式、无其他阻塞型模态弹窗或原生 `<dialog>`（如头像裁切框）打开时生效 |
| `Ctrl+Shift+D` | 解锁并打开开发者设计系统视图 | 非禅模式、非输入态、无模态弹窗打开 |
| `N` | 打开快速制卡抽屉 | 非禅模式、非输入态、非复习态、无弹窗打开 |
| `Y` | 触发 Anki 原生云同步 | 非输入态、非复习态、无弹窗打开（禅意首页亦静默支持） |

### 2.3 复习舞台快捷键（[`ReviewerView.tsx`](../frontend/src/components/reviewer/ReviewerView.tsx)）

> 兼容沙盒模式（[`SandboxCardFrame.tsx`](../frontend/src/components/reviewer/SandboxCardFrame.tsx)）会自动将 iframe 内按下的复习快捷键转发回主窗口。

| 场景 | 快捷键 | 动作 |
|---|---|---|
| **正面 / 背面通用** | `Space` | 正面显示答案；背面提交「良好 (Good)」 |
| | `Enter` | 正面显示答案；背面提交「良好 (Good)」 |
| | `Tab` | 正面显示答案；背面逐条展开折叠提示（Hint） |
| | `R` | 重播当前音频 |
| | `E` | 打开当前卡片完整编辑器 |
| | `S` | 跳过当前卡片（零调度写入，30 分钟后自动在本轮复现；`Cmd/Ctrl+Z` 仅撤销跳过不影响上一张评分） |
| | `Cmd/Ctrl+I` | 切换右侧卡片信息检查器 |
| | `Cmd/Ctrl+D` | 打开 / 关闭全舞台演算草稿纸（Sandbox iframe 内同步透传；图片灯箱开启时不触发；开启时屏蔽 `Backspace` 撤销与 `Cmd/Ctrl+Shift+Z` 禅模式切换） |
| | `Cmd/Ctrl+Z` 或 `Backspace` | 撤销上一次复习评分 |
| | `Cmd/Ctrl+1` ~ `7` / `Cmd/Ctrl+0` | 切换 1–7 号旗标 / 清除旗标 |
| | `Cmd/Ctrl + =` / `-` | 放大 / 缩小卡片正文缩放比例 |
| | `Cmd/Ctrl+Shift+0` | 重置卡片缩放（100%）与舞台宽度（自动） |
| | `Esc` | 逐层关闭：媒体灯箱 → 顶部 Popover → 取消抽屉内联确认态 → 退出复习返回首页 |
| **背面评分（四键模式 / 按住 `Alt` 临时展开）** | `1` / `2` / `3` / `4` | 重来（Again）/ 困难（Hard）/ 良好（Good）/ 简单（Easy） |
| **背面评分（二键极简模式）** | `1` / `2` 或 `3` / `4` | 重来（Again）/ 良好（Good）/ 简单（Easy）；按住 `Alt/Option` 键临时显示四键 |
| **行内编辑态** | `Cmd/Ctrl+Enter` | 保存行内修改并退出编辑 |
| | `Cmd/Ctrl+Shift+C` | 插入挖空模板 `{{c1::...}}` |
| | `Esc` | 若 `/` 斜杠菜单打开则先关菜单，否则放弃草稿并退出行内编辑 |
| **触控板双指手势（普通复习，可在「设置 → 答题设置」开关；`macOS` 默认开启、`Windows / Linux` 默认关闭）** | 未翻面左右轻滑 | 高阻尼微晃并回弹，绝不误触评分 |
| | 未翻面顶栏双指下滑 | 拉出「显示答案」提示胶囊并触发 `generic` 触觉反馈，松手即翻面并锁定惯性 |
| | 已翻面左滑 / 右滑 | 默认映射 `左 = 重来 (Again)`、`右 = 良好 (Good)`，可在「设置 → 答题设置」中将左滑与右滑分别自定义为四档评分之一（重来 / 困难 / 良好 / 简单，允许左右选择相同动作）；过阈值或快甩触发 `strong` 强触觉反馈、显示对应语义色与预测间隔印章并高亮对应评分按钮后按出手速度顺滑飞出，切卡同步归位并隔离飞卡惯性余波；Qt6 原生层在 macOS / Windows / Linux 统一隔离机械鼠标滚轮并同步 Windows 精密触控板 / Linux 系统滚动方向，同时自动屏蔽双指捏合缩放与视口放大平移态（`visualViewport.scale > 1.01`）、表格/代码等横向或内层纵向可滚子元素，以及灯箱/弹窗/编辑态 |

### 2.4 专用控件与子弹窗快捷键

| 组件 | 快捷键 / 手势 | 动作 |
|---|---|---|
| **图片灯箱**（`ReviewerImageLightbox`） | 滚轮 / 左键拖拽 / `Esc` | 以光标为锚点无极缩放（75%–500%）/ 平移 / 关闭 |
| **头像裁切**（`AvatarCropModal`） | 拖拽 / 滚轮 / `方向键`（`Shift` 微调 3px） | 平移与缩放（1×–3×） |
| | `+` / `-`、`R` / `Shift+R`、`0`、`Esc` | 步进缩放 / 顺逆时针旋转 90° / 重置位置与角度 / 关闭 |
| **命令面板**（`CommandPaletteModal`） | `ArrowUp` / `ArrowDown`、`Enter`、`Esc` | 上下选择命令、执行、关闭 |
| **首次启动引导**（`OnboardingModal`） | `ArrowLeft` / `ArrowRight`、`Tab`、`Esc` | 5 步卡片弹窗（`role="dialog" aria-modal="true"` + 焦点保存/恢复与 `Tab` 循环焦点陷阱）；左右方向键前后翻页（RTL 自动反转，主题色 `radiogroup` 内部方向键独立切换配色）；按 `Esc` 或点击顶部「跳过」可立即跳过并标记完成；仅全新安装自动弹出（存量升级自动记为 `"legacy"` 豁免），支持在「设置 → 关于」随时重温 |
| **新版亮点引导**（`WhatsNewModal`） | `ArrowLeft` / `ArrowRight` | 前后翻页浏览新功能亮点（RTL 下左右方向自动反转）；屏蔽右上角关闭与 `Esc` 提前退出（`closedby="none"` + 拦截 `cancel`），唯一出口为第 4 页主按钮关闭并持久化全局 `last_seen_whats_new_id`；启动优先级低于 `OnboardingModal` 且同会话内与 `SupportPromptModal` 严格互斥，避免连续弹窗打扰 |
| **侧栏底栏 & 设置标签栏** | `ArrowLeft/Right` 或 `ArrowUp/Down`、`Home` / `End` | Roving tabindex 焦点移动（RTL 下左右方向自动反转） |
| **学习统计图表与周期切换**（`StatsView`） | `ArrowLeft` / `ArrowRight`、`Home` / `End` | 未来 30 天预测、记忆留存曲线与 24 小时活跃分布采用 Roving `tabIndex` 单 Tab 焦点漫游（RTL 下左右方向自动反转）；周期切换采用原生 `<fieldset>` + `<input type="radio">` 分段单选组 |
| **卡片库多选模式**（`LibraryView`） | `Cmd/Ctrl+A`、`Esc` | 非输入态下全选当前页卡片（若已全选当前页且存在未加载分页，再按一次升级为全选全部筛选结果）；`Esc` 按「下拉菜单 → 批量子面板 → 清空已选 → 退出多选模式」分层退出 |
| **极简禅模式**（`ZenThresholdOverlay` / `ZenHomeView` / `ZenReviewView`） | `Space` / `Enter`、`1`–`4`（`Alt` 临时四键）、`Tab`、`R`、`Backspace` / `Cmd+Z`、`Esc` | 仅保留极简两页复习闭环；焚香入静仪式每次从庭院进入时完整触发（未点香前按 `Esc` 直接退出，点香后二次点击/按空格可柔切快进，复习中途切入直达）；禅首页支持 `Space`/`Enter` 直接「开卷」与 `Esc` 退出；背诵页 `Esc` 逐层关闭（声景浮层 → 一炷香尽弹窗 → 灯箱 → 返回禅首页），屏蔽 `E` / `Cmd+I` / `Cmd+1~7` / `Cmd+K` / `Cmd+,` / `N`；从普通复习中途切入且未完赛时退出无缝落回当前卡片的普通复习页；进入背诵页前 3 秒默认展示顶栏引导按键（返回禅首页、撤销、声景、出定），随后柔和淡隐，悬停/键盘 `:focus-within`/展开声景浮层时随时唤出；纯键盘连续刷卡 2.5s 自动隐藏鼠标指针、移动即恢复 |

---

## 3. 浮层、弹窗与焦点流转规范

### 3.1 悬浮提示触发时机

| 原语 | 开启延迟 | 关闭延迟 | 特殊机制 |
|---|---|---|---|
| `<Tooltip variant="compact">` | 首次 `350ms`；300ms 暖窗内 `80ms` | `80ms` | 同一时刻只保留一个 compact tooltip，快速扫过工具栏不卡顿 |
| `<Tooltip variant="chart">` | `0ms`（即时响应） | `60ms` | 跟随图表柱条/热力格切换零迟滞 |
| `<HoverCard>` | `180ms` | `150ms` | 允许鼠标移入浮卡内部阅读或点击操作；外部点击通过 `getClosestFromTarget` 判定关闭 |

- **Top Layer 兼容**：位于 `<dialog open>` 内部的 `<Tooltip>` 会自动探测并 Portal 至当前 `<dialog>`，避免被浏览器顶层遮挡。

### 3.2 弹窗嵌套与关闭守则

1. **禁止穿透关闭**：父弹窗（如 `SettingsModal`）监听全局 `Escape` 时，若内部存在打开的子弹窗（如 `AvatarCropModal`），父弹窗必须主动 `return` 让权。
2. **保存中防中断**：在保存/裁切/提交进行中（`saving === true`），弹窗必须禁用取消/关闭按钮并拦截 `<dialog>` 的 `cancel` 事件及外部点击关闭，防止产生半提交状态。
3. **原生系统弹窗与耗时维护无超时**：调用 `pick_avatar_image`、`trigger_native_import`、`trigger_native_export`、`run_maintenance` 时，前端 IPC 必须免除 8 秒超时限制（`NO_TIMEOUT_ACTIONS`），允许用户在 Finder / 资源管理器中长时间挑选文件或在大库上完成数据库/媒体扫描；用户主动取消返回 `{ picked: false, canceled: true }`，**静默关闭且不弹出错误提示**。

---

## 4. 异步状态、错误反馈与确认门槛

### 4.1 反馈渠道分工

| 渠道 | 适用场景 | 禁止滥用 |
|---|---|---|
| **顶部 Toast**（`showToast` / `anki:toast`） | 操作成功的简短确认（已保存、已切换主题、已撤销）、背面评分后的「评分 · 预计间隔」（可在「设置 → 答题设置」关闭，禅模式始终静默）、单次轻量失败提示（图片格式不支持、超限） | 不用于需要用户阅读长文本或反复核对的错误 |
| **内联提示（Inline）** | 表单校验、文件格式/大小说明、设置项持久状态（如同步状态、补丁健康信息）、空列表引导 | 不在设置项下堆砌重复营销文案 |
| **状态胶囊（`SyncStatusPill`）** | 持续进行的云同步状态、刚刚同步完成、同步失败重连入口 | — |
| **确认框 / 预览态** | 破坏性操作或大规模调度变更（详见 4.2） | 轻量偏好开关（主题、语言、开关项）必须即时生效，**不弹确认框** |

### 4.2 破坏性操作与可撤销护栏

- **不可逆或重置进度操作（删除牌组、删除卡片、重置卡片进度）**：必须经过二次确认（复习抽屉内采用互斥内联确认态，切卡/关抽屉/按 `Esc` 自动取消）；单卡「重置进度」与「删除卡片」均纳入会话撤销栈与 Anki 原生撤销栈。
- **调度级批量操作（休假顺延、雪崩减负）**：
  - 执行前展示清晰的参数预览与影响估算；减负默认仅统计逾期普通复习卡（新卡与重新学习卡不计入），并提供默认关闭的勾选框以按需纳入今日正常到期复习卡。
  - 执行前通过 WAL 持久化排期快照，执行后保存回执（`last_rescue_receipt` / `vacation_state`），支持**一键撤销恢复快照**（`undo_rescue` / `cancel_vacation`）；撤销减负时自动跳过已有新评分或状态变动的卡片并汇报跳过数量，绝不覆盖新排期。
- **复习防误触与统计口径透明化**：
  - 前端评分请求带 `in-flight` 互斥锁与幂等 `answerToken`，连按或迟到响应不会双写 `revlog`；普通复习会话按 Anki 原生 v3 调度器顺序前进，不再由前端硬插队重来卡。
  - 当会话范围大于当前卡片所在牌组（如「全部牌组」或父牌组会话）时，顶栏/侧栏明确标注 `{会话范围} · 当前 / 总计`；复习完成页与底栏区分「独立复习卡片数（张）」与「总答题次数（次）」。
- **普通偏好设置**：采用乐观更新（立即更新 UI），失败时回滚或提示 Toast，并自动持久化。

---

## 5. 桌面壳与多账号生命周期交互

### 5.1 窗口与跨平台原生体验

- **沉浸式标题栏拖拽**：macOS 侧边栏顶部 40px 与品牌栏空白处支持 `startWindowDrag` 与双击最大化；该区域内任何可点击按钮必须绑定 `onMouseDown={(e) => e.stopPropagation()}`，避免点击被拖拽吞噬。
- **三层防迷失安全网**：快捷键 `Ctrl+Opt+M`（macOS）/ `Ctrl+Alt+M`（Win/Linux）、Anki 顶栏 Tools 菜单入口、原生顶部工具栏常驻彩色入口，保证任何时候可 1 秒切回原生 Anki。

### 5.2 多 Profile 切换隔离

当用户在 Anki 内切换账号（触发 `anki:profile-changed`）：
1. 前端立即递增 `profileGeneration`，所有旧账号在途异步请求返回时因代际不匹配而被静默丢弃。
2. 同步清空上一账号的 Profile 专属内存态（`customAvatar`、`customNickname`、休假状态、减负回执、牌组折叠态、当前复习队列等）。
3. 重新初始化并拉取新账号的仪表盘与偏好配置，杜绝跨账号串台。

### 5.3 跨日自动刷新

- 启动时读取 Anki 精确 `day_cutoff`（`dayBoundary`），前端在 `day_cutoff + 2s` 处挂设精确计时器（超时后指数退避重试至最多 60s）。
- 窗口重新聚焦（`window focus`）或标签可见（`visibilitychange`）时附带 3 秒节流触发 `checkDayRollover`，配合 Python 端 `day_did_change` 钩子推送 `anki:day-changed`，确保通宵或休眠唤醒后今日到期数与连续天数自动刷新。

---

## 6. 单选/多选交互卡片与音效护栏

- **快捷键与草稿板隔离**：复习未翻面状态下支持 `1–6` 与 `A–D` 直接选中或勾选对应显示顺位选项；`Cmd/Ctrl+D` 打开行内草稿板（`scratchpadOpen`）后严格让出按键，绝不截获数字或字母输入。
- **判题提交与防误触保护**：
  - 单选题点击或按快捷键选中即刻判分并翻面展开解析；多选题需按严格集合全等判分，点击确认或按 `Space`/`Enter` 提交，同时用绿色（选对）、红色（选错）、琥珀色（漏选）标明各选项状态。
  - 判题自动翻面后设置 `350ms` 键盘防误触冷却窗口，避免双击空格/回车直接误提交 FSRS 评分。
  - FSRS 评分栏仅通过 `.reviewer-cta-recommended` 推荐对应等级（答对推「良好」，答错推「重来」），**绝不自动提交评分**，最终遗忘/巩固判断始终由用户掌控。
- **可选轻量音效**：`reviewFeedbackSound` 默认关闭，开启后仅在桌面常规复习视图通过 Web Audio API 播放轻量对错提示音；禅模式（Zen Review）全程保持静音。
