# Changelog (项目改动日志)

本文件严格遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.0.0/) 规范，并采用 [语义化版本 (Semantic Versioning)](https://semver.org/lang/zh-CN/)。

> 注：`docs/DESIGN_AND_DEV_GUIDELINES.md`、`docs/DEVELOPMENT.md` 与 `docs/ANKIWEB_LISTING.md` 已移至内部维护目录，不再随公开仓库分发；以下历史条目中的文件名仅保留记录用途。

---

## [v1.11.0] - 2026-12-30

- **[Antigravity] v1.11「新版亮点 (What's New)」开屏引导升级**（改 [`frontend/src/utils/whatsNew.ts`](frontend/src/utils/whatsNew.ts)、全量 16 语种词典、[`tests/frontend/specs/whatsNew.spec.tsx`](tests/frontend/specs/whatsNew.spec.tsx) 与 [`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
  - 将 `CURRENT_WHATS_NEW_ID` 升级为 `1.11-highlights`（展示版本 `v1.11`），4 页聚焦老用户立即可用的核心更新：卡片纸面风格、直接打开原生窗口、排期遵循原生轻松日、多目标追踪与高峰提醒，并配齐 4 张全新绘制的 Coco 4-bit 索引透明插画（`paper-style` / `native-dialogs` / `easy-days` / `goals-peak`）。

- **[Antigravity] 复习卡片实体纸面质感、三处入口联动与顺序命名优化**（新增 [`frontend/src/utils/cardPaperStyle.ts`](frontend/src/utils/cardPaperStyle.ts) 与纸纹贴图资源；改 [`config.default.json`](config.default.json)、[`ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`OnboardingModal.tsx`](frontend/src/components/common/OnboardingModal.tsx) 及 16 语种词典）：
  - 新增 4 套卡片纸面风格：**默认**（排首位，纯净无纹）、**拟真便签**（配彩纸层叠）、**棉绒和纸**与**点阵手账**，深浅色均经低眩光精调，支持在复习顶栏 `Aa` 面板、「设置 → 答题设置」与新手引导第 3 步实时切换预览。

- **[Antigravity] 单点原生 Anki 弹窗直达、原生快捷键补齐与智能兼容提示**（新增 [`bridge/native_dialogs.py`](bridge/native_dialogs.py)、[`frontend/src/utils/compatHint.ts`](frontend/src/utils/compatHint.ts) 与 [`frontend/src/utils/vacationReason.ts`](frontend/src/utils/vacationReason.ts)；改 [`bridge/router.py`](bridge/router.py)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`config.default.json`](config.default.json) 与各主要视图）：
  - 支持在卡片库、统计、牌组、编辑器与设置内单点唤起原生窗口（浏览器、牌组选项、统计、添加卡片、偏好、插件、笔记类型），统一收敛为克制的无边框「原生 ↗」链接；补齐 `A/D/T/B/Shift+B/O/-/=/@/!/Y` 等原生快捷键。
  - Track A 默认模式下检测到脚本/交互/空渲染/损坏媒体等复杂卡问题时轻提示一键切换兼容模式；触控板划卡手势默认保持 `"auto"`（macOS 默认开启、Windows/Linux 默认关闭，用户显式开关优先）；清理多语种界面残留英文与中文泄漏。

- **[Antigravity] Anki 原生轻松日（Easy Days）排期避让、多目标一键调额与 7 天高峰轻提示**（新增 [`bridge/easy_days.py`](bridge/easy_days.py)、[`frontend/src/utils/easyDaysPreview.ts`](frontend/src/utils/easyDaysPreview.ts)；改 [`bridge/vacation_service.py`](bridge/vacation_service.py)、[`DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`StudyGoalsModal.tsx`](frontend/src/components/dashboard/StudyGoalsModal.tsx)、[`VacationModal.tsx`](frontend/src/components/vacation/VacationModal.tsx) 与 [`IcuRescueModal.tsx`](frontend/src/components/vacation/IcuRescueModal.tsx)）：
  - 休假顺延与进度减负自动识别 Anki 原生 `easyDaysPercentages` 权重，避开休息日且不将卡片拉入假期；学习目标支持多目标对比与一键应用建议每日新卡；首页新增未来 7 天复习高峰温和预判提示。

- **[Antigravity] 全新 4 步分屏交互式新手引导、卡片库顶栏精简与侧边栏加载骨架屏**（改 [`OnboardingModal.tsx`](frontend/src/components/common/OnboardingModal.tsx)、[`frontend/src/utils/onboarding.ts`](frontend/src/utils/onboarding.ts)、[`LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`Sidebar.tsx`](frontend/src/components/layout/Sidebar.tsx) 与 [`useAppStore.ts`](frontend/src/stores/useAppStore.ts)）：
  - 欢迎引导升级为 4 步分屏工作台（1:1 实时首页预览 + 可试刷翻面的纸堆卡片），第 4 步提供「开始今日学习 →」与次要「进入首页」双出口并优化文案；同步精简卡片库工具栏布局，修复启动与切换 Profile 时侧边栏左下角闪现「学习者」的问题（改为零位移骨架屏占位）。

## [v1.10.1] - 2026-12-24

- **[Antigravity] 修复 macOS（Anki 26 / Qt 6.11 / Chromium 140）点击进入禅模式整窗卡死无响应**（改 [`frontend/src/utils/viewTransition.ts`](frontend/src/utils/viewTransition.ts)、[`frontend/src/components/zen/ZenThresholdOverlay.tsx`](frontend/src/components/zen/ZenThresholdOverlay.tsx)、[`frontend/src/components/zen/ZenHomeView.tsx`](frontend/src/components/zen/ZenHomeView.tsx)、[`frontend/src/components/zen/ZenIncenseCanvas.tsx`](frontend/src/components/zen/ZenIncenseCanvas.tsx)、[`frontend/src/components/zen/ZenReviewView.tsx`](frontend/src/components/zen/ZenReviewView.tsx)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/index.css`](frontend/src/index.css)、[`bridge/router.py`](bridge/router.py)、[`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md)、[`tests/frontend/specs/zenMode.spec.tsx`](tests/frontend/specs/zenMode.spec.tsx) 与 [`tests/test_day_rollover.py`](tests/test_day_rollover.py)）：
  - **绕过嵌入式 QtWebEngine 全屏 `document.startViewTransition()`**：在 `viewTransition.ts` 识别 Anki QtWebEngine 运行时（`window.pycmd` / `QtWebEngine/` UA），禅模式切换与主题切换统一走零截帧纯 CSS 合成层回退（`.zen-vt-fallback` / `.theme-switching`），彻底消除 Qt 6.11 / Chromium 140 下 `GPU state invalid` 与全屏 `startViewTransition` 挂起卡死，并为独立浏览器路径补齐 `applyOnce` 与 1200ms 看门狗兜底。
  - **解耦入禅首帧 Web Audio 同步阻塞与双 Retina Canvas 并发**：移除 `ZenThresholdOverlay` 挂载期同步 `prewarmZenAudio()`（原会阻塞主线程 300–400ms 并触发 `MojoAudioOutputIPC` 异常），将声景/颂钵/复习页预热延后至首帧绘制后执行；焚香结界遮挡期间挂起底层 `ZenHomeView` 的背景香炉 Canvas（`suspended`），避免入禅瞬间分配双份 `2x` 全屏画布与双路 60fps RAF。
  - **macOS 交通灯隐藏 IPC 异步化与白名单隔离**：将 `set_zen_window_chrome` 等窗口动作加入 `_RECONCILE_SKIP_ACTIONS` 杜绝触发集合对账锁；缓存 Cocoa `objc` 句柄、跳过 macOS 原生全屏态与状态未变化时的冗余 `setHidden:`，并在 `action_set_zen_window_chrome` 内通过 `QTimer.singleShot(0)` 与代次防串号异步派发，避免在 `webview_did_receive_js_message` 中同步改动 `NSWindow` 标题栏。

## [v1.10.0] - 2026-12-21

- **[Antigravity] GitHub Issue #18 拼写输入卡自动聚焦、长时间静置同步防卡顿与进度条 Coco 布局精修**（改 [`frontend/src/components/reviewer/SandboxCardFrame.tsx`](frontend/src/components/reviewer/SandboxCardFrame.tsx)、[`frontend/src/components/reviewer/ReviewerProgressBar.tsx`](frontend/src/components/reviewer/ReviewerProgressBar.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、[`frontend/src/App.tsx`](frontend/src/App.tsx)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`__init__.py`](__init__.py)、[`bridge/router.py`](bridge/router.py)、[`config.md`](config.md)、全量 16 语种词典、[`tests/test_day_rollover.py`](tests/test_day_rollover.py) 与 [`tests/frontend/specs/sandboxCardFrame.spec.ts`](tests/frontend/specs/sandboxCardFrame.spec.ts)）：
  - **拼写输入卡（`#typeans`）自动聚焦与引导文案修正**：复习进入含 `#typeans` 的拼写卡时自动聚焦输入框（`preventScroll: true`）并免点击直接键入；同步修正 16 语种图片遮挡制卡指引与拼写制卡提示文案。
  - **长时间静置后点击同步卡顿修复**：同步与后台自动备份期间屏蔽主线程跨日检查、休假/安全票据对账及偏好读取/保存时的 `col.config` 读写（避免撞上 Anki 26 Rust `Collection` 独占锁），并通过首帧 `requestAnimationFrame` 让出绘制与 `QTimer.singleShot(0)` 异步派发原生同步，确保同步动画即时响应。
  - **复习进度条 Coco 布局精修**：微调进度条奔跑小猫尺寸为 `38px × 24px` 并通过 `.reviewer-header:has([data-coco-runner="true"])` 留出顶栏底部间距，消除与顶栏按钮及标题的重叠。

- **[Antigravity] v1.10「新版亮点 (What's New)」开屏引导升级与设置页细节收口**（改 [`frontend/src/utils/whatsNew.ts`](frontend/src/utils/whatsNew.ts)、[`frontend/src/components/common/ThemeIllustrations.tsx`](frontend/src/components/common/ThemeIllustrations.tsx)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、全量 16 语种词典、[`tests/frontend/specs/whatsNew.spec.tsx`](tests/frontend/specs/whatsNew.spec.tsx) 与 [`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
  - **v1.10 新版亮点弹窗**：将 `CURRENT_WHATS_NEW_ID` 升级为 `1.10-highlights`（展示版本 `v1.10`），4 页聚焦本次大版本核心更新：默认精排与跨端排版同步、进度条安静里程碑与全站手绘 Coco、侧边栏常用功能速查与聚光灯指引、双路独立音量与复习手感打磨。
  - **设置页规范对齐**：将「兼容模式」从原生勾选框统一为全站胶囊开关（`.anki-switch`），并把 7 档卡片内容缩放分段条修复为单行等宽排布。

- **[Antigravity] 复习进度条「安静里程碑（25%/50%/75%）」与全站 Coco 逐帧手绘 6 帧赛璐璐动画升级**（改 [`frontend/src/utils/reviewMilestones.ts`](frontend/src/utils/reviewMilestones.ts)、[`frontend/src/components/reviewer/ReviewerProgressBar.tsx`](frontend/src/components/reviewer/ReviewerProgressBar.tsx)、[`frontend/src/components/common/ThemeIllustrations.tsx`](frontend/src/components/common/ThemeIllustrations.tsx)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`bridge/router.py`](bridge/router.py)、[`config.default.json`](config.default.json) 与 4-bit 精灵资源）：
  - **进度条安静里程碑**：在进度条 25% / 50% / 75% 位置引入极轻节点与 580ms 漫步/冲刺小猫 Coco（严格基于真实已完成卡数单调去重触发，支持 `show_review_milestones` 全局偏好与禅模式静默，无连击/正确率说教）。
  - **全站逐帧手绘 6 帧精灵升级**：为复习页双角（`wave` / `pat` / `doze` 与 `sprout` / `tail`）、进度条 Coco（修长猫科 `idle` / `walk` / `sprint`）、复习完成页起跳庆祝、首页书桌嫩芽（常规/下班）及下班茶气星光统一换装 4-bit indexed-alpha 逐帧手绘精灵；双角与进度条精灵采用预挂载叠层切换避免 `mask-image` 解码闪白，并加高深色模式隐藏选择器优先级防止叠影。
  - **体验与交互打磨**：补充学习提示音音量 60% 默认值与双路独立音量调节条、复习页滑动手势反馈、新卡片标签右上角定位、卡片排版自定义（字族/行距/对齐，通过 `col.config` 跨端同步）、常用功能速查（`?`）引导，以及统计页成就分享卡片导出加载提示与全量 16 语种文案对齐。

- **[Antigravity] 桌面端全面对齐移动端 Studio Cards §5.5「默认模式 / 兼容模式」双轨策略、Track A 内外联保色相双主题适配与 70% 最小缩放下限**（改 [`bridge/media_utils.py`](bridge/media_utils.py)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`bridge/router.py`](bridge/router.py)、[`config.default.json`](config.default.json)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/index.css`](frontend/src/index.css)、[`SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、全量 16 语种词典、[`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md) 及 Python 单测）：
  - **全量切换默认模式（Track A）+ 一次性迁移**：新老用户通过 `render_mode_v2_migrated` 一次性平滑切入新版默认精排模式（`compatMode: false`），用户后续手动切换「兼容模式」后永久记住选择；复杂脚本、`{{type:}}`、加密卡仍由 `needsSandbox` 自动兜底走沙盒。
  - **移植 §5.5 Track A 视觉融合 CSS + 内联颜色双主题适配引擎**：取消 `.anki-native-card` 深色白纸内框，根背景与根字色成对归一为 `transparent` + `var(--text-primary)`；`<style>` 子元素规则与 HTML 内联 `<font color>` / `style="color:"` 均按「成对容器保留 / 灰阶极端字兜底 / 语义强调色保色相调明度（浅色 ≥ 4.8:1、深色 ≥ 4.6:1）/ 未配字色白底剥离」智能适配，并补上 `<picture><source srcset>` 媒体路径重写。
  - **缩放下限降至 70%**：`REVIEW_CONTENT_SCALES` 扩充至 `70 / 80 / 90 / 100 / 115 / 130 / 150`，同步对齐移动端 Studio Cards `70%` 最小缩放。
  - **16 语种兼容模式说明**：在设置页与复习顶栏 `Aa` 面板补充 `compatModeSub` 清晰说明（「保留卡片原有样式与脚本，兼容复杂模板」），与移动端完全统一。

- **[Antigravity] 真实牌组兼容性 4 项修复（拼写对比自动沙盒、媒体 `%20` 路径双解码、首屏队列字节预算截断与深色 Pygments 代码块对比度）**（改 [`bridge/review_service.py`](bridge/review_service.py)、[`bridge/media_utils.py`](bridge/media_utils.py)、[`frontend/src/index.css`](frontend/src/index.css) 并重建 `web/`）：
  - **`{{type:}}` 自动进沙盒**：`needs_sandbox` 新增 `[[type:` 检测，确保无脚本的拼写核对卡默认切入 Track B 沙盒呈现 `#typeans` 输入框与 diff 比对。
  - **字面 `%XX` 媒体文件名防双解码**：新增 `_resolve_media_filename`，先核对 `media_dir` 原始路径是否存在，存在时保留原名（将 `%` 编为 `%25`），不存在再回退 `unquote`，修复含 `%20` 文件名加载 404。
  - **首屏队列字节预算与去重**：`_serialize_cids_batch` 在首屏分片下增加 `1 MB` 软预算截断，超预算卡片自动转入 `remainingCardIds` 后台拉取；非遮挡长卡的 `frontAnswerHtml` 与 `frontHtml` 一致时不再重复下发。
  - **深色 Pygments 代码块对比度守卫**：为 `.dark .anki-native-card` 下的 `.highlighttable` / `.highlight` / `.codehilite` / `.linenodiv` 强制暗色代码底色与高对比前景字，解决浅色内联背景配浅灰字不可读问题。

## [v1.9.1] - 2026-12-02

- **[Antigravity] 补齐「草稿纸（`scratchpad`）」与「成就分享卡片（`share_card`）」匿名功能埋点并同步统计看板**（改 [`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/stats/StatsView.tsx`](frontend/src/components/stats/StatsView.tsx) 与 [`scripts/analytics-worker/worker.js`](scripts/analytics-worker/worker.js)）：
  - 在 `ReviewerView.tsx` 监听 `scratchpadOpen` 从关闭切为开启时上报 `scratchpad`；在 `StatsView.tsx` 点击打开成就分享卡片弹窗时上报 `share_card`（均按天每设备去重）；同步在看板 `FEATURE_NAMES` 补充中文映射并部署上线。

## [v1.9.0] - 2026-11-30

- **[Gemini] v1.9.0「新版亮点 (What's New)」开屏引导更新**（改 [`frontend/src/utils/whatsNew.ts`](frontend/src/utils/whatsNew.ts)、[`frontend/src/components/common/ThemeIllustrations.tsx`](frontend/src/components/common/ThemeIllustrations.tsx)、全量 16 语种词典、[`tests/frontend/specs/whatsNew.spec.tsx`](tests/frontend/specs/whatsNew.spec.tsx) 与 [`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
  - 将 `CURRENT_WHATS_NEW_ID` 升级为 `1.9-highlights`（展示版本 `v1.9`），4 页图文聚焦本次核心实用升级：学习统计全面升级（周期切换 + 牌组健康度对比）、成就打卡卡片一键分享、复习舞台全屏草稿纸、原生单卡编辑器弹窗与深色/休假底层优化。

- **[Antigravity / Gemini] 学习统计「成就分享」打卡卡片生成器、复习舞台全屏透明草稿纸、非侵入式原生单卡编辑器弹窗与底层渲染/休假重构**：
  - **学习统计「成就分享」打卡卡片生成器**（新增 [`frontend/src/components/stats/StatsShareCardModal.tsx`](frontend/src/components/stats/StatsShareCardModal.tsx) 与 [`tests/frontend/specs/statsShareCard.spec.tsx`](tests/frontend/specs/statsShareCard.spec.tsx)）：支持 2× 高清 Canvas PNG 导出，内置票根 / 拍立得样式、`3:4` / `1:1` 比例、里程碑 / 周报模式、Coco 插画、随机学习语录与隐私开关，并接入原生 Qt 保存对话框与剪贴板图片复制。
  - **复习舞台全屏透明草稿纸（Scratchpad）**（新增 [`frontend/src/components/reviewer/ReviewerScratchpad.tsx`](frontend/src/components/reviewer/ReviewerScratchpad.tsx) 与 [`tests/frontend/specs/reviewerScratchpad.spec.tsx`](tests/frontend/specs/reviewerScratchpad.spec.tsx)；改 [`ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)）：复习页顶栏画笔按钮或 `Cmd/Ctrl + D` 一键呼出，支持画笔 / 荧光笔 / 对象级橡皮擦、4 色 3 档线宽、撤销/重做/清空、滚轮穿透滚动卡片及本地偏好持久化，严格遵守 Windows Qt6 防闪烁规范。
  - **非侵入式原生单卡编辑器弹窗**（新增 [`bridge/native_editor.py`](bridge/native_editor.py) 与 [`tests/test_native_editor.py`](tests/test_native_editor.py)；改 [`bridge/router.py`](bridge/router.py)、[`CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx) 与 [`useAppStore.ts`](frontend/src/stores/useAppStore.ts)）：在编辑卡片底部栏提供「原生编辑器」入口，以独立 `QDialog` 嵌入 Anki 原生编辑器（Anki 26.08+ 优先 `aqt.editor_legacy.Editor`），零侵入 `mw.reviewer.card`，顺畅兼容 HyperTTS / AwesomeTTS / AnkiHub / Image Occlusion 等第三方插件。
  - **Track A 智能深色模式分级与 `.nightMode` 选择器改写**（改 [`bridge/media_utils.py`](bridge/media_utils.py) 与 [`tests/test_general_fixes.py`](tests/test_general_fixes.py)）：自动识别 `dark-aware` / `basic` / `light-only` 模板，让原生 Basic/Cloze 及支持夜色的模板自然融入深色画布，同时为纯浅色词典卡保守保留白纸兜底。
  - **休假模式防扎堆顺延与万卡性能重构**（改 [`bridge/vacation_service.py`](bridge/vacation_service.py) 与 [`tests/test_card_safety.py`](tests/test_card_safety.py)）：休假 N 天时将到期卡与未来复习卡统一顺延 `+N` 天避免返工日扎堆；切换为批量 `update_cards` + 异步非阻塞备份 + 独立侧车快照文件（防止 `meta.json` 膨胀）并跳过筛选牌组，取消休假保持零差异无损还原。
  - **5 步新手引导打磨、禅模式环境音减半、分层动效庆祝插画与手势稳定性**：同步纳入 5 步欢迎引导优化、同步猫帧动画、禅模式白噪音音量减半、庆祝插画双星光图层动效、Windows 窗口 `setGeometry` 几何守卫与触控板滑卡回顶稳定窗。

- **[Antigravity] 补齐「学习 / 复习卡片」功能埋点并修复中途退出复习漏报 `review_session`**（改 [`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts) 与 [`scripts/analytics-worker/worker.js`](scripts/analytics-worker/worker.js)）：
  - **新增 `card_review` 功能埋点**：在 `answerCurrentCard` 完成真实卡片评分后上报 `feature_use: 'card_review'`（前端按本地日节流避免每次评分重复走 IPC，后端沿用按天每设备去重），并在看板 `FEATURE_NAMES` 中映射为「学习 / 复习卡片」。
  - **修复 `review_session` 中途退出漏报**：在 `exitReview()` 与复习态切走 Tab（`setActiveTab()`）时，若非预览、未触发清零完成且 `sessionStudiedCount > 0`，补发 `review_session` 携带已学张数，避免只统计清零用户。

- **[Gemini] 学习统计页全量 UI/UX 与无障碍审计修复（P0 + P1 + P2 共 18 项）**（新增 [`frontend/src/hooks/useChartRovingFocus.ts`](frontend/src/hooks/useChartRovingFocus.ts)；改 [`frontend/src/components/stats/StatsView.tsx`](frontend/src/components/stats/StatsView.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、全量 16 语种词典、[`docs/INTERACTION.md`](docs/INTERACTION.md)、[`tests/frontend/specs/render.spec.tsx`](tests/frontend/specs/render.spec.tsx) 与 [`tests/frontend/specs/statsInsights.spec.ts`](tests/frontend/specs/statsInsights.spec.ts)）：
  - **P0（语义与信息准确）**：留存率胶囊与曲线末期差值按目标留存率动态分档着色（达标绿 / 低于目标 10pp 内琥珀 / 低于 10pp 以上警戒红），消除「低于目标却绿字」误导；留存趋势右上角改为展示相对目标差值（如 `-0.2% 距目标`）避免与 KPI 卡重复；所有时间范围标注胶囊统一改用中性灰 `.stats-kpi-pill--neutral` 并明确标注 `固定半年` / `历史累计`；24 小时活跃图以顶部绿色圆点 + 描边环与图例清晰区分「复习量峰值」与「黄金时段（最高正确率）」。
  - **P1（无障碍、高对比度与设计系统一致）**：清零组件内硬编码 `#8E8E93` 与 `border-black/[0.04]`，统一接入 `--text-secondary` 与 `--chart-grid` 语义令牌；周期切换器由 `role="tablist"` 改为语义化 `<fieldset>` + `<input type="radio">` 复用 `.settings-segmented-bar`；抽离 `useChartRovingFocus` 为预测柱、留存折线与 24 小时图实现单 Tab 落点与 `ArrowLeft`/`ArrowRight`/`Home`/`End` 键盘漫游（含 RTL 镜像）；补齐 `@media (forced-colors: active)` 图表高对比度描边、`<figure>` + `sr-only` `<figcaption>` 屏幕阅读器摘要、成熟度堆叠条去重复聚焦并增加 `.stats-maturity-unseen` 斜线区分未学新卡、以及移除黄金时段静态胶囊多余的 `tabIndex` 与重复 Tooltip。
  - **P2（精度与细节打磨）**：日均负载数字取整并补齐预测图 Y 轴峰值与均值虚线内联标注；对齐 24 小时图刻度（`00:00`–`23:00`）与预测图刻度到实际柱条中心；留存趋势曲线按真实 `bucketDate` 比例定位 X 轴；为 4 张 KPI 卡统一补齐 `(i)` 解释浮层；洞察提示条允许最多两行自然换行、常驻低存在感关闭按钮并按 Profile 隔离持久化已关闭状态；为 KPI 主数值与表格单元格启用 `.selectable-text`；通过 `.stats-chart-card` 容器查询在窄宽下自动稀疏次要刻度与图例。

- **[Gemini] 学习统计页新增「时间周期切换（近 7 天 / 近 30 天 / 近 90 天 / 全部）」与全部牌组视角下的「牌组健康度对比表」**（改 [`bridge/deck_service.py`](bridge/deck_service.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/data/mockData.ts`](frontend/src/data/mockData.ts)、[`frontend/src/utils/statsInsights.ts`](frontend/src/utils/statsInsights.ts)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/stats/StatsView.tsx`](frontend/src/components/stats/StatsView.tsx)、全量 16 语种词典、[`tests/test_stats_phase1.py`](tests/test_stats_phase1.py) 与 [`tests/frontend/specs/statsInsights.spec.ts`](tests/frontend/specs/statsInsights.spec.ts)）：
  - **时间周期切换（默认近 30 天）与自适应粒度**：顶栏新增紧凑分段控件 `近 7 天 | 近 30 天 | 近 90 天 | 全部`，后端 `get_statistics` 按所选周期联动 KPI（新晋长期记忆、周期学习节奏与上周期环比、专注时长）、24 小时活跃分布、答题按钮分布与三口径 True Retention（切至「全部」时左卡自动保持「近 30 天」避免与右侧历史累计重复），记忆留存趋势曲线自动切换统计粒度（`7d` 按天 / `30d` 按 3 天 / `90d` 按周 / `all` 按月），并引入请求序列号 `statsRequestSeq` 防竞态与无骨架闪动过渡。
  - **牌组横向健康度对比表（全部牌组视角）**：当处于「全部牌组」且有效顶层牌组 ≥ 2 个时，在底部展示按顶层牌组自动汇总子牌组（排除筛选牌组与空牌组）的 6 列对比表（牌组、熟记进度、周期复习、真实保留率、重来率、未来 7 天到期），后端通过零 N+1 批量 SQL 聚合，前端支持点击表头排序、默认折叠至 8 行并可展开全部，点击任意牌组行即可直接下钻该牌组统计并平滑回顶。

## [v1.8.5] - 2026-11-29

- **[Antigravity] Windows Qt6 WebEngine 全局频闪根因紧急热修复与沙盒切卡无缝复用升级**：
  - **彻底清零残留玻璃模糊与静态 GPU 合成层**：移除复习底栏、侧栏、弹层、Toast、图片灯箱、`CommandPaletteModal` 与 `dialog.support-dialog::backdrop` 中全部 `backdrop-blur` / `backdrop-filter: blur()` 声明并改用不透明表面令牌；移除空闲态 `.reviewer-swipe-glow` / `.reviewer-swipe-stamp` / `.reviewer-pull-flip-pill` 与卡片头部的常驻 `will-change` 合成层及 `.ui-toast` / `.reviewer-inspector` / `.reviewer-popover` 稳态 `transform`；拍平 `.greeting-watermark-stage` 外层与内层图标的嵌套 `mask-image`；并将 `view-transition-scope` / `view-transition-name` 严格限定在激活态 `[data-vt-scope="active"]` 过渡周期内，消除 Windows Direct3D11 ANGLE 合成器整窗频繁重绘闪黑。
  - **跨卡热复用沙盒 `<iframe>` 消除切卡白闪与高度跳变**：移除 `<iframe key={cardId}>` 与卡片壳层的 `key={cardInstanceKey}` 强重建，新增 `anki-sandbox-card` 跨卡热替换协议，在保留同源沙盒 `<iframe>` 实例的前提下原子切换 `#qa` 内容、`#anki-model-css`、`#anki-cloze-css`、`body.className` 与缩放比例，并借助交替入场类 `ui-card-enter-alt` / `zen-paper-enter-alt` 保留换卡微动效；新增下一张卡自定义字体与 KaTeX 字体 CSS 预取，彻底消除首帧空白闪屏与字体回流跳动。
  - **锁死沙盒高度双向振荡回路与布局防抖**：在沙盒内置样式 `body` 上强制 `height: auto !important; min-height: 0 !important;`，用 `requestAnimationFrame` 节流 `MutationObserver`，修复 `MutationObserver` 误清空 `roGrowthLocked` 的问题，并新增 `oscillationLockH`（600ms 内发生 ≥ 3 次双向反转即锁定至较大高度直到翻面或切卡）；为 `.reviewer-gesture-stage` 与 `.zen-review-stage` 增加 `scrollbar-gutter: stable`。
  - **首屏快速建队对齐与探测移除**：简化 `WhatsNewModal.tsx` 中的 `canTransitionDisplay()` 检测逻辑以消除 DOM 探测写读抖动，并为 `initFromAnki` 队列刷新分支补全 `initialBatchSize: REVIEW_INITIAL_BATCH_SIZE` 与后台增量水合。

## [v1.8.4] - 2026-11-28

- **[Antigravity] 全新「新版亮点 (What's New)」开屏引导弹窗、伴读小猫「安扣」插画体系、方向性 View Transitions 动效与侧栏单一焦点修复**（新增 [`frontend/src/components/common/WhatsNewModal.tsx`](frontend/src/components/common/WhatsNewModal.tsx)、[`frontend/src/utils/whatsNew.ts`](frontend/src/utils/whatsNew.ts)、[`frontend/src/utils/viewTransition.ts`](frontend/src/utils/viewTransition.ts)、3 组安扣 4-bit 索引透明蒙版插画资产、[`tests/frontend/specs/whatsNew.spec.tsx`](tests/frontend/specs/whatsNew.spec.tsx) 与 [`tests/test_whats_new.py`](tests/test_whats_new.py)；改 [`config.default.json`](config.default.json)、[`config.md`](config.md)、[`bridge/router.py`](bridge/router.py)、[`frontend/src/App.tsx`](frontend/src/App.tsx)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/common/ThemeIllustrations.tsx`](frontend/src/components/common/ThemeIllustrations.tsx)、[`frontend/src/components/dashboard/StudyGoalsModal.tsx`](frontend/src/components/dashboard/StudyGoalsModal.tsx)、[`frontend/src/components/layout/Sidebar.tsx`](frontend/src/components/layout/Sidebar.tsx)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、全量 16 语种词典、[`AGENTS.md`](AGENTS.md)、[`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md)、[`docs/INTERACTION.md`](docs/INTERACTION.md) 与 [`tests/frontend/specs/issue9ReviewStates.spec.tsx`](tests/frontend/specs/issue9ReviewStates.spec.tsx)）：
  - **开屏亮点弹窗与方向切换动画**：以 4 页诗意图文 + 伴读小猫安扣插画与「入口在哪里」轻提示呈现核心新功能，全局持久化 `last_seen_whats_new_id` 且同会话内与好评引导互斥，支持在「设置 → 关于」随时重放；基于渐进式 Scoped / Document View Transitions (`:active-view-transition-type`) 与合成层兜底动画，为「新版亮点」翻页与「学习倒计时」向导提供丝滑的方向性过渡与 RTL 自动镜像。
  - **侧边栏单一焦点修复**：修正左侧牌组列表长期跟随 `activeDeckId` 导致与「今日概览」同时双选中的问题，改为仅在「卡片库」按指定牌组筛选时高亮对应牌组行。

- **[Antigravity] 原生等价沙盒渲染引擎升级与卡片库跨页全选闭环**（新增 [`frontend/src/utils/librarySelection.ts`](frontend/src/utils/librarySelection.ts)、[`tests/frontend/specs/librarySelection.spec.ts`](tests/frontend/specs/librarySelection.spec.ts) 与 [`tests/test_native_card_fidelity.py`](tests/test_native_card_fidelity.py)；改 [`bridge/media_utils.py`](bridge/media_utils.py)、[`bridge/review_service.py`](bridge/review_service.py)、[`bridge/search_service.py`](bridge/search_service.py)、[`bridge/edit_service.py`](bridge/edit_service.py)、[`frontend/src/components/reviewer/SandboxCardFrame.tsx`](frontend/src/components/reviewer/SandboxCardFrame.tsx)、[`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`frontend/src/components/search/CommandPaletteModal.tsx`](frontend/src/components/search/CommandPaletteModal.tsx) 与 [`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)）：
  - **高保真沙盒渲染与增量预取**：增强原生 `[[type:...]]` 拼写核对、按需 `@font-face` 自定义字体注入、卡片编辑器实时零写库预览、`Cmd+K` 单卡沙盒预览及首屏 `8` 张队列分块补齐。
  - **卡片库跨页全选与 `Cmd/Ctrl+A` 支持**：抽离纯函数状态机支持全选当前页、二次触发升级为全选全部筛选匹配卡片，并同步展开同笔记子卡接入自定义学习与批量操作。

- **[Gemini] 增强学习模式 macOS 触控板滑动手势（左滑 / 右滑 / 下滑翻面）的震动反馈力度**（改 [`bridge/router.py`](bridge/router.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/utils/reviewSwipeGesture.ts`](frontend/src/utils/reviewSwipeGesture.ts)、[`tests/frontend/specs/reviewSwipeGesture.spec.ts`](tests/frontend/specs/reviewSwipeGesture.spec.ts) 与 [`tests/test_bridge.py`](tests/test_bridge.py)）：
  - **避开 Taptic Engine ~30ms 合并阈值**：将 `strong`（左滑 / 右滑评分）由原先 `0ms + 26ms` 升级为 `0ms / 45ms / 90ms` 三连击 `NSHapticFeedbackPatternGeneric`（总长仅 90ms，每击均越过执行器阻尼恢复窗）；新增 `firm` 档位（`0ms / 48ms` 双连击 `Generic`）并接入下滑翻面手势，同时引入递增代数守卫取消旧手势残留定时器，避免快速连滑时震动串扰。

- **[Gemini] 修复「设置 → 外观与语言 → 主题色」色块悬停提示仍残留旧版分主题插画流派名的问题**（改 [`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx) 与 [`tests/frontend/specs/render.spec.tsx`](tests/frontend/specs/render.spec.tsx)）：
  - 将 8 个主题色块的 `<Tooltip>` 与 `aria-label` 由已废弃的 `accentAtmoName_*`（如「京都和纸」「纯净默认 · 无插画」「橘猫伴读」等 v1.6.0 分主题插画流派名）切换为 16 语种已就绪的纸感画布词条 `accentAtmoPaper_*`（如「北欧青碧 · 清岚淡青和纸」「Linear 靛蓝 · 净白默认画布」），与 v1.8.1 统一伴读小猫插画及 `themeTokens.ts` 保持一致；同步补充 SSR 回归断言防止旧文案回流。

- **[Gemini] 原生顶部菜单栏 `Anki Studio` 入口移除旧版 `🌟` 并升级为官方双面棱镜 SVG `QIcon`**（改 [`__init__.py`](__init__.py) 与 [`tests/test_bridge.py`](tests/test_bridge.py)）：
  - **统一品牌视觉**：新增 `_NATIVE_MENUBAR_LOGO_SVG`（复用 [`AnkiStudioLogo.tsx`](frontend/src/components/common/AnkiStudioLogo.tsx) 经典蓝 `#A1C1E4` / `#3076C3` 双面棱镜几何，在 Windows/Linux 浅色与深色原生菜单栏下均具清晰对比度）与 `_build_menubar_logo_icon()`，将 `mw.form.menubar` 的一级 `QAction` 由 `🌟 Anki Studio` 改为 `QIcon` + 纯文字 `Anki Studio` 并显式启用 `setIconVisibleInMenu(True)`。
  - **无 `QtSvg` 环境优雅降级**：优先通过 `QSvgRenderer` 以 2× HiDPI 光栅化生成 `QIcon`，缺失 `QtSvg` 绑定时自动回退至 `QPixmap.loadFromData(..., "SVG")`，若 SVG 插件亦不可用则静默退回纯文字 `Anki Studio` 不抛异常；同步补齐 `test_native_menubar_action_uses_prism_svg_qicon_with_qtsvg_fallback` 单测。

- **[Antigravity] 匿名日活快照新增「主题配色、明暗模式、插画开关与控制栏布局」统计并升级看板展示**（改 [`bridge/analytics_service.py`](bridge/analytics_service.py)、[`tests/test_analytics_service.py`](tests/test_analytics_service.py)、[`scripts/analytics-worker/worker.js`](scripts/analytics-worker/worker.js) 与 [`tests/test_analytics_worker.mjs`](tests/test_analytics_worker.mjs)）：
  - **无新增请求、零改表结构**：[`AnalyticsService.start`](bridge/analytics_service.py) 在每日 `daily_active` 事件的 `props` 中附带当前界面偏好快照（`accent_color`、`theme`、`show_illustrations`、`review_dock_position`，含 `oled → dark` 与白名单回退校验），完全复用现有 `props` 列且不含任何个人或卡片隐私。
  - **看板新增偏好洞察**：[`worker.js`](scripts/analytics-worker/worker.js) 按所选时段内每台设备最新一条快照去重聚合，新增「主题配色排行（8 套带色块圆点与中文主题名）」与「插画开关 & 界面偏好」双卡区，同步区分全部设备插画关闭率与剔除无插画默认靛蓝后的 7 套插画主题真实关闭率，并展示明暗模式与复习控制栏位置分布。

## [v1.8.3] - 2026-11-28

- **[Antigravity] 修复 `AnkiQt.onPrefs()` 崩溃、Compat Mode 无限拉高死循环、深层子牌组选中重置与复习队列误报完成（GitHub #9）**（改 [`__init__.py`](__init__.py)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`bridge/review_service.py`](bridge/review_service.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/App.tsx`](frontend/src/App.tsx)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/reviewer/SandboxCardFrame.tsx`](frontend/src/components/reviewer/SandboxCardFrame.tsx)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/zen/ZenReviewView.tsx`](frontend/src/components/zen/ZenReviewView.tsx)、[`frontend/src/components/layout/Sidebar.tsx`](frontend/src/components/layout/Sidebar.tsx)、全量 16 语种词典、[`tests/frontend/specs/sandboxCardFrame.spec.ts`](tests/frontend/specs/sandboxCardFrame.spec.ts)；新增 [`tests/test_issue9_fixes.py`](tests/test_issue9_fixes.py)、[`tests/test_issue9_store.mjs`](tests/test_issue9_store.mjs) 与 [`tests/frontend/specs/issue9ReviewStates.spec.tsx`](tests/frontend/specs/issue9ReviewStates.spec.tsx)）：
  - **修复切回原生界面 `Ctrl+P` / 偏好设置崩溃**：新增 `_make_modern_on_prefs` 签名探测并将 `actionPreferences.triggered` 包装为 `lambda _checked=False: modern_on_prefs()`，杜绝 PyQt6 将 `QAction.triggered(bool)` 布尔参数透传给 0 参数原生 `AnkiQt.onPrefs(self)` 引发 `TypeError`。
  - **修复 Compat Mode 卡片高度无限拉升至 4200px 上限并优化沙盒快捷键**：新增 `stabilizeSandboxViewportUnits` / `stabilizeSandboxInlineStyles` 将模板 CSS 与内联样式中的 `vh`/`dvh`/`svh`/`lvh` 改写为外层窗口驱动的固定变量 `--anki-studio-vh`（窗口 resize 同步更新，永不随 iframe 自身高度联动），解除 `html { height: 100% }` 循环撑高；修正 `reportHeight()` 去除视口贴合态 `+8px` 棘轮递增并加入 `ResizeObserver` 连续自增熔断器，同时切卡自动复位 iframe 高度；沙盒 `keydown` 延后至 `DOMContentLoaded` 注册、尊重卡片已处理的 `e.defaultPrevented` 且未翻面不再拦截 `1–4` 数字键；`review_service.py` 新增 `script_renders_empty_front` 自动将脚本填充型空白正面模板路由至 Compat Mode。
  - **修复原生 ↔ Studio 深层子牌组选中重置与反向覆盖**：`get_dashboard` 下发原生当前选中牌组 `currentDeckId`，切回 Studio 时主动同步原生选中的深层子牌组（如 6 层嵌套 `Language Learning::JLPT::N1::N2::N3::N4`）而不再用旧父牌组反写 `col.decks.select`；侧边栏新增激活牌组高亮、深层嵌套缩进柔和封顶与完整路径 `<Tooltip>`。
  - **消除活跃牌组误跳「本轮复习已完成（0 张）」**：普通复习与禅模式新增独立加载态（`reviewLoading`）与错误重试态（`reviewLoadError`，覆盖 16 语种）；`start_review` IPC 超时放宽至 `30000ms` 并在后端全部单卡序列化失败时显式回报 `error`，不再将加载中、超时或异常静默误判为完成页。

---

## [v1.8.2] - 2026-11-27

- **[Antigravity] 修复多牌组共用预设时修改每日限额互相串台的 Bug，全面升级 Anki 原生单牌组独立限额与休假守护覆盖**（改 [`bridge/deck_service.py`](bridge/deck_service.py)、[`bridge/vacation_service.py`](bridge/vacation_service.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/decks/DecksView.tsx`](frontend/src/components/decks/DecksView.tsx)、[`frontend/src/components/dashboard/StudyGoalsModal.tsx`](frontend/src/components/dashboard/StudyGoalsModal.tsx)、全量 16 语种词典、[`tests/test_audit_fixes.py`](tests/test_audit_fixes.py) 与 [`tests/frontend/specs/studyGoals.spec.ts`](tests/frontend/specs/studyGoals.spec.ts)）：
  - **单牌组独立限额默认隔离**：`save_deck_options` 默认以 `limitScope = "deck"` 写入 Anki 官方原生单牌组覆盖字段 `deck["newLimit"]` / `deck["reviewLimit"]`（通过 `col.decks.save` 持久化，同步清理残留的当日覆盖，跨日持久生效且 100% 兼容 AnkiWeb / iOS / Android 双向同步）；新建同级牌组虽默认挂在 `Default` 预设下，修改单个牌组的每日新卡或复习上限时不再误伤同预设下的其他牌组。
  - **牌组选项生效范围透明可控**：当多个牌组共用同一预设时，在「牌组选项」顶部提供「仅此牌组（默认）/ 预设」切换，并在 FSRS 期望保留率区块标注预设级共享提示；学习倒计时「应用建议每日新卡」同步走单牌组独立生效。
  - **休假模式冻结/恢复同步适配**：升级 `VacationService` 冻结、恢复与卡 0 巡检逻辑，开启「冻结新卡」时一并冻结并记录 `frozen_deck_new_overrides`，防止单牌组 `newLimit` 绕过休假冻结，结束或撤销休假时完整还原并做回读校验。
- **[Antigravity] 首页牌组卡片空态文案细分**（改 [`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、全量 16 语种词典与 [`tests/frontend/specs/dashboardRing.spec.ts`](tests/frontend/specs/dashboardRing.spec.ts)）：区分「今日已学完（非空牌组无到期卡）」与「暂无卡片（0 张卡空牌组）」状态提示与按钮浮层说明。

---

## [v1.8.1] - 2026-11-27

- **[Antigravity] 好评引导弹窗全域人群覆盖、高转化视觉精修、分级里程碑胶囊与 5 秒混合跳转状态机**（改 [`bridge/deck_service.py`](bridge/deck_service.py)、[`bridge/router.py`](bridge/router.py)、[`scripts/build_ankiaddon.py`](scripts/build_ankiaddon.py)、[`config.md`](config.md)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/utils/supportPrompt.ts`](frontend/src/utils/supportPrompt.ts)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/App.tsx`](frontend/src/App.tsx)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/common/SupportPromptModal.tsx`](frontend/src/components/common/SupportPromptModal.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、全量 16 语种词典、[`tests/frontend/specs/supportPrompt.spec.ts`](tests/frontend/specs/supportPrompt.spec.ts) 与 [`tests/test_bridge.py`](tests/test_bridge.py)）：
  - **全域用户覆盖与场景分层里程碑胶囊**：`support_prompt` 新增 `active_days` / `last_active_date` / `core_action_count` 稀疏向后兼容字段，除连续复习用户外同步覆盖搜索、制卡、编辑、批量整理、自定义学习及隔天复习/中途退出复习用户（在回到安静首页 `1000ms` 后温和触发，遵循原有最多 3 次与冷静期封顶约束）；顶部问候升级为柔和呼吸感胶囊，按触发来源与天数自动分层（复习完成页且连续打卡 ≥ 7 天展示连签夸奖，工作区触发或不足 7 天切为「已陪伴你高效使用 X 天」，不足 3 天自动省略胶囊不硬凑小数字）。
  - **吉祥物情感化升级与 5 秒桌面混合跳转**：第 2 步接入伴读致谢猫插画（关闭插画自动回退 `👍` 徽章），第 4 步致谢页接入欢呼猫插画；将操作指引拆分为独立轻量条（含内联 `Rate This` 徽章），全 16 语种如实提示留一句简短好评（如「好用」）降低空白输入阻力；点击前往 AnkiWeb 后原地切为禁用过渡态保留 `Rate This` 指引，支持离开 ≥ 2s 切回秒切第 3 步与 5s 后台静默兜底（不抢占外部浏览器焦点、返回或关闭即刻清理）。

- **[Antigravity] 修复复习最后一张卡片切入完成页时的画面残留与底层工作区闪烁**（改 [`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/zen/ZenReviewView.tsx`](frontend/src/components/zen/ZenReviewView.tsx)、[`tests/frontend/specs/render.spec.tsx`](tests/frontend/specs/render.spec.tsx)、[`tests/frontend/specs/zenMode.spec.tsx`](tests/frontend/specs/zenMode.spec.tsx) 与 [`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
  - 移除普通复习与禅模式全屏完成页不透明背景层上的 `ui-view-enter`（将入场动效收拢至内层卡片/舞台），彻底杜绝首帧 `opacity: 0` 透出底层首页/侧边栏；引入 `cardInstanceKey` 并在 `await answerCurrentCard(...)` 全程通过 `try/finally` 保持滑飞/墨散退场态，杜绝最后一张卡片在异步 IPC 期间回弹闪现。

- **[Antigravity] 伴读小猫插画全 8 主题默认开启并补齐 7 处空态/里程碑位点，新增牌组管理页拖拽排序**（新增 [`frontend/src/utils/deckOrder.ts`](frontend/src/utils/deckOrder.ts)、[`tests/frontend/specs/deckOrder.spec.ts`](tests/frontend/specs/deckOrder.spec.ts) 及 7 组统一伴读小猫插画资产；改 [`config.default.json`](config.default.json)、[`config.md`](config.md)、[`bridge/profile_config.py`](bridge/profile_config.py)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`bridge/router.py`](bridge/router.py)、[`frontend/src/utils/themeTokens.ts`](frontend/src/utils/themeTokens.ts)、[`frontend/src/components/common/ThemeIllustrations.tsx`](frontend/src/components/common/ThemeIllustrations.tsx)、[`frontend/src/components/decks/DecksView.tsx`](frontend/src/components/decks/DecksView.tsx)、[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`frontend/src/components/dashboard/StudyGoalsModal.tsx`](frontend/src/components/dashboard/StudyGoalsModal.tsx)、[`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`frontend/src/components/stats/StatsView.tsx`](frontend/src/components/stats/StatsView.tsx)、[`frontend/src/components/vacation/IcuRescueModal.tsx`](frontend/src/components/vacation/IcuRescueModal.tsx)、[`AGENTS.md`](AGENTS.md)、[`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md)、[`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) 与对应前后端单测）：
  - **全主题伴读插画体验**：包括默认经典蓝 `indigo` 在内的全套 8 种配色默认开启统一伴读小猫插画（保留设置页一键关闭），新增今日清零「下班喝茶猫」、倒计时创建成功、休假守护、卡片库搜索空态、雪崩减负、统计空态与好评致谢 7 组插画位点。
  - **牌组管理拖拽排序与一键恢复**：基于 Pointer Events 实现同级牌组拖拽重排与子树落点指示线，Profile 级持久化 `deck_order_ids`（入 `PRIVATE_CONFIG_KEYS` 防泄漏），并提供「恢复默认排序」入口与 `aria-live` 无障碍播报。

## [v1.8.0] - 2026-11-26

- **[Antigravity] 全新「考前倒计时与学习目标（Study Countdowns）」三步低负担向导与自研日期选择器**（新增 [`frontend/src/components/dashboard/StudyGoalsModal.tsx`](frontend/src/components/dashboard/StudyGoalsModal.tsx)、[`frontend/src/components/common/StudioDatePicker.tsx`](frontend/src/components/common/StudioDatePicker.tsx)、[`frontend/src/utils/studyGoals.ts`](frontend/src/utils/studyGoals.ts)、[`frontend/src/utils/datePicker.ts`](frontend/src/utils/datePicker.ts)、[`tests/test_study_goals.py`](tests/test_study_goals.py)、[`tests/frontend/specs/studyGoals.spec.ts`](tests/frontend/specs/studyGoals.spec.ts) 与 [`tests/frontend/specs/datePicker.spec.ts`](tests/frontend/specs/datePicker.spec.ts)；改 [`bridge/deck_service.py`](bridge/deck_service.py)、[`bridge/router.py`](bridge/router.py)、[`bridge/profile_config.py`](bridge/profile_config.py)、[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、全量 16 语种词典与统一无框主题插画资产）：
  - **三步渐进向导与实时配速测算**：支持按考试日期与多牌组（自动按父子层级去重并排除暂停卡）创建 Profile 隔离的备考倒计时目标，结合 Anki 逻辑日与休假状态实时测算每日建议新卡/复习配速与进度状态，内置全键盘无障碍自研日历控件 `StudioDatePicker`。

- **[Antigravity] 全面升级离线 WOFF2 KaTeX 数学排版引擎并修复德语/多语言间隔后缀（GitHub #5）**（新增 [`frontend/src/styles/katex-woff2.css`](frontend/src/styles/katex-woff2.css)、[`frontend/src/utils/katexSandboxCss.ts`](frontend/src/utils/katexSandboxCss.ts)、[`tests/test_issue5_math_and_locale.py`](tests/test_issue5_math_and_locale.py) 与 [`tests/frontend/specs/wysiwygMath.spec.ts`](tests/frontend/specs/wysiwygMath.spec.ts)；改 [`frontend/package.json`](frontend/package.json)、[`frontend/vite.config.ts`](frontend/vite.config.ts)、[`frontend/src/utils/mathRenderer.ts`](frontend/src/utils/mathRenderer.ts)、[`frontend/src/utils/wysiwygField.ts`](frontend/src/utils/wysiwygField.ts)、[`frontend/src/components/quick-add/TowerWysiwygEditor.tsx`](frontend/src/components/quick-add/TowerWysiwygEditor.tsx)、[`frontend/src/components/reviewer/SandboxCardFrame.tsx`](frontend/src/components/reviewer/SandboxCardFrame.tsx)、[`bridge/review_service.py`](bridge/review_service.py) 与 [`bridge/router.py`](bridge/router.py)）：
  - **纯离线 KaTeX 引擎与沙盒字体按需注入**：打包 20 枚 KaTeX WOFF2 字体实现零外网高质量渲染（完整支持 `\mathbb`、`\bigcup`、`\frac xn`、`aligned` 等复杂 LaTeX），移除公式彩色底框；沙盒 iframe 按需通过 `get_katex_font_css` 注入缓存 Data URI 字体并修复 Blink 富文本编辑器拆裂加粗公式的问题。
  - **多语言预测间隔本地化修复**：修复德语等 13 种非中英文界面下预测间隔被错误拼接中文「后」字的问题，繁体中文统一使用「後」。

- **[Antigravity] 卡片库选卡 / 筛选统一接入「自定义学习」（零筛选牌组、原生 FSRS 与学习步闭环）（GitHub #6）**（新增 [`frontend/src/utils/libraryCustomStudy.ts`](frontend/src/utils/libraryCustomStudy.ts)、[`tests/test_custom_study_library.py`](tests/test_custom_study_library.py)、[`tests/test_custom_study_fsrs_real.py`](tests/test_custom_study_fsrs_real.py)、[`tests/test_snooze_and_scoped_study_store.mjs`](tests/test_snooze_and_scoped_study_store.mjs) 与 [`tests/frontend/specs/reviewSnoozeAndLibraryStudy.spec.ts`](tests/frontend/specs/reviewSnoozeAndLibraryStudy.spec.ts)；改 [`bridge/search_service.py`](bridge/search_service.py)、[`bridge/review_service.py`](bridge/review_service.py)、[`bridge/router.py`](bridge/router.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/study/CustomStudyModal.tsx`](frontend/src/components/study/CustomStudyModal.tsx)、[`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`frontend/src/index.css`](frontend/src/index.css) 与全量 16 语种词典）：
  - **单一总控中心 + 首页一键接力挑卡**：卡片库多选批量栏与筛选结果区统一收拢进 `CustomStudyModal`（支持自动展开笔记全部非暂停子卡、单次 SQLite 零 N+1 预览与状态构成摘要、保持原序及上限 500）；首页/牌组页打开 `CustomStudyModal` 时展示轻量通栏引导条「去卡片库挑选 →」，一键自动带入牌组、开启多选并显示挑卡引导条。
  - **真实 FSRS 调度与选定集学习步闭环**：不创建任何 Anki 筛选牌组，新卡学习步（`1m → 10m`）、到期/提前/逾期复习的真实 FSRS 稳定性曲线、重学回流与兄弟卡埋没均可稳定落库与撤销，`scopedSessionCardIds` 严格隔离回流范围绝不越界拉取无关卡片，并附带真实 Anki 26 FSRS 端到端回归测试。
  - **现代化悬浮批量工具栏重构**：修复卡片库多选栏在窄窗与长文案下的竖向折字溢界问题，升级为贴底满宽 `role="toolbar"`（`focusgroup="toolbar wrap"` + 方向键回退），并将次高频批量操作收纳进原生 Top-Layer `popover="auto"` 上浮面板。

- **[Antigravity] 复习页 `•••` 菜单新增「跳过（30 分钟后再出现）」与安全撤销隔离（GitHub #7）**（改 [`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/reviewer/SandboxCardFrame.tsx`](frontend/src/components/reviewer/SandboxCardFrame.tsx)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`docs/INTERACTION.md`](docs/INTERACTION.md) 与全量 16 语种词典）：
  - **零数据库污染的 Profile 级 30 分钟暂缓池**：在复习页右上角 `•••` 二级菜单提供「跳过（30 分钟后再出现）」（快捷键 `S`，含沙盒转发），零 SQL / 零 `revlog` 写入，30 分钟内防重出、到期自动插回下一顺位，队列提前学完时完成页展示剩余倒计时与「立即学习 ({n})」入口；跳过快照标记 `nativeUndoable: false`，按 `Cmd/Ctrl+Z` 仅撤回跳过绝不误撤上一张卡的 FSRS 评分。

## [v1.7.6] - 2026-11-24

- **[Antigravity] 全量代码安全与稳定性审计修复（P0 + P1 + P2 共 16 项）**（改 [`__init__.py`](__init__.py)、[`bridge/media_utils.py`](bridge/media_utils.py)、[`bridge/review_service.py`](bridge/review_service.py)、[`bridge/search_service.py`](bridge/search_service.py)、[`bridge/edit_service.py`](bridge/edit_service.py)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`bridge/vacation_service.py`](bridge/vacation_service.py)、[`bridge/day_rollover.py`](bridge/day_rollover.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/utils/mathRenderer.ts`](frontend/src/utils/mathRenderer.ts)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/App.tsx`](frontend/src/App.tsx)、[`frontend/src/components/reviewer/SandboxCardFrame.tsx`](frontend/src/components/reviewer/SandboxCardFrame.tsx)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`frontend/src/components/vacation/VacationModal.tsx`](frontend/src/components/vacation/VacationModal.tsx)、全量 16 语种词典、[`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md)、[`docs/INTERACTION.md`](docs/INTERACTION.md)、[`tests/test_release_safety.py`](tests/test_release_safety.py)；新增 [`tests/test_audit_fixes.py`](tests/test_audit_fixes.py) 与 [`tests/frontend/specs/auditFixes.spec.ts`](tests/frontend/specs/auditFixes.spec.ts)）：
  - **非沙盒卡片安全边界与媒体粘贴加固**：将非沙盒 Track A HTML 清洗全面升级为基于标准库 `HTMLParser` 的结构化清洗并覆盖复习器与卡片库/Cmd+K 所有原始字段出口，前端 `mathRenderer.ts` 增加引号感知二次清洗防线，彻底阻断 HTML5 斜杠分隔事件、同源 `<iframe srcdoc>`、SVG 动画事件及 `javascript:`/`data:text/html` 桥接越权；`save_pasted_image` 剥离路径穿越并如实回报写入失败。
  - **原生写操作零静默丢数据 & 系统维护对齐 Anki 26 原生 API**：彻底阻断原生环境下制卡、改卡、粘贴图片、牌组 CRUD、批量操作与复习动作失败后跌落浏览器 Demo Mock 或误塞 Base64 Data URL；系统维护「空白卡扫描/清理」与「冗余媒体清理」正式对接 Anki 26 `col.get_empty_cards()`、`col.remove_cards_and_orphaned_notes()` 与 `col.media.check()`，严格保护 `_` 前缀模板静态资源，并为 `run_maintenance` 放宽 IPC 超时限制；全面清除 `edit_service`/`search_service` 残留裸 SQL 写旗标，将 `test_release_safety.py` 升级为 AST 级多行检测。
  - **复习队列、撤销栈、跨平台切号、筛选牌组与跨日边界修复**：复习中途刷新队列改按当前卡 ID 精准重定位防止跳卡；改卡/标旗/制卡同步清空过期复习撤销快照并校验 `answer_card` 返回值防止 `Z` 撤销错位；Windows/Linux 切号重建 WebView 时重置 `WheelPhaseFilter`、清理重复 `ResizeFilter` 并为无 `config.json` 源码环境补齐 `meta.json` 合并读取；休假模式与弹窗日期预览统一对齐 `day_cutoff` 逻辑日（`logical_today`）；拦截筛选牌组（`dyn == 1`）预设保存并回滚乐观态。
  - **沙盒翻面、编辑器、卡片库与快捷键护栏打磨**：沙盒切换深浅色保持背面并通过 `<iframe onLoad>` 补发早期翻面/缩放；卡片库切换搜索或筛选条件自动清空隐藏多选集；新建卡片弹窗尊重 `openQuickAdd(deckId)` 目标牌组、加入 `submittingRef` 同步防重入并自动合入未回车标签草稿；行内编辑双击选词不再误弹完整编辑器；全局 `Cmd+K`/`Cmd+,`/`Ctrl+P`/`Ctrl+Shift+D`/`N`/`Y` 补齐阻塞弹窗与原生 `<dialog>` 护栏。

## [v1.7.5] - 2026-11-24

- **[Antigravity] 修复 CSS 注入头部脚本的动态解密/脚本卡渲染空白及密文乱码泄露（GitHub #3）**（改 [`bridge/media_utils.py`](bridge/media_utils.py)、[`bridge/review_service.py`](bridge/review_service.py)、[`bridge/search_service.py`](bridge/search_service.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/utils/cardDebugInfo.ts`](frontend/src/utils/cardDebugInfo.ts)、[`frontend/src/components/reviewer/SandboxCardFrame.tsx`](frontend/src/components/reviewer/SandboxCardFrame.tsx)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/zen/ZenReviewView.tsx`](frontend/src/components/zen/ZenReviewView.tsx) 及前后端回归测试）：
  - **沙盒 `<head>` 头部脚本支持**：新增 `extract_model_css_script_html` 与 `SandboxRender.head_html`，从卡型 CSS 字段中安全抽取通过 `</style><script>...</script><style>` 注入的头部脚本（如 CryptoJS），当 `render_output().css` 已被 Anki 清洗时自动回退读取 `note_type()["css"]`，并在普通复习与禅模式沙盒的 `<head>` 中先于正文解析执行，同时改进 `extract_model_css_text` 保留断口前后全部 CSS 规则。
  - **自动沙盒路由与密文回退清理**：新增卡型 CSS 含 `<script>`、模板 `createElement('script')` 动态加载及脚本卡型长段 Base64/Hex 密文的通用识别，自动启用沙盒渲染；在复习纯文本回退区与卡片库/Cmd+K 列表中以简洁占位替代大段密文乱码，完整保留原始 `fields` 字段且绝不误伤不含脚本的普通密码学/哈希卡片。

- **[Antigravity] 修复休假模式结束后个别牌组预设新卡上限未恢复且静默吞错的问题（GitHub #4）**（改 [`bridge/vacation_service.py`](bridge/vacation_service.py)、[`bridge/router.py`](bridge/router.py)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/vacation/VacationModal.tsx`](frontend/src/components/vacation/VacationModal.tsx)、[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、全量 16 语种词典及回归测试）：
  - **官方 `update_config` 持久化、逐预设隔离与读回校验**：冻结/恢复牌组预设优先调用 `col.decks.update_config(conf)` 避免 `col.decks.save(conf)` 因缺少 `maxTaken` 键走错分支；改为逐个预设独立捕获错误并在写盘后读回验证 `new.perDay`，防止单个预设异常中断其余预设恢复；`reconcile_expired_vacation()` 在 `col is None` 时暂缓结案避免跳过限额恢复。
  - **失败显式告警与一键手动重试恢复**：新增 `restore_vacation_limits` 动作与 `inspect_pending_limit_restore` 实时巡检（同时自动识别旧版遗留卡在 `0` 的预设，手动修复后自动消警）；当恢复失败或原快照为空且存在 `0` 限额预设时，结束/撤销休假不再假报成功，而是在休假弹窗与首页状态栏给出明确告警并提供「重新恢复新卡限额 / 按默认 20 张恢复 / 忽略提示」操作。

## [v1.7.4] - 2026-11-23

- **[Antigravity] 修复学习页标题栏无法拖动窗口，并补齐侧栏模式顶边拖拽、牌组/统计页标题栏与浮层防误触保护**（改 [`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/utils/windowDrag.ts`](frontend/src/utils/windowDrag.ts)、[`frontend/src/components/decks/DecksView.tsx`](frontend/src/components/decks/DecksView.tsx)、[`frontend/src/components/stats/StatsView.tsx`](frontend/src/components/stats/StatsView.tsx)、[`tests/frontend/suite.ts`](tests/frontend/suite.ts)、[`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)；新增 [`tests/frontend/specs/windowDrag.spec.ts`](tests/frontend/specs/windowDrag.spec.ts)）：
  - **学习页全状态标题栏拖拽与双击最大化**：为默认底部控制栏模式的主标题栏与本轮完成页标题栏补齐 `startWindowDrag` / `handleWindowDoubleClick` 绑定，并为栏内全部按钮及 3 个原生 `[popover]` 面板补上事件隔离；在右侧控制栏模式下同步开放左侧阅读舞台顶部 `44px` 空白标题栏带拖拽（避让卡片主体与 LTR/RTL 滚动条）。
  - **全站标题栏补齐与浮层保护**：为牌组管理页、学习统计页顶部 `<header>` 统一补齐拖拽与双击最大化；[`windowDrag.ts`](frontend/src/utils/windowDrag.ts) 新增 `WINDOW_NON_DRAG_SELECTOR` / `isNonDragTarget`，补充屏蔽 `label`、`[popover]`、`[role="dialog"]`、`[role="listbox"]`、`[role="menu"]` 防止浮层空白处误触拖动。

- **[Antigravity] 答题手势自定义、Windows Qt6 滚轮隔离与平台默认策略、首页近 7 天口径对齐、卡片库状态配色重构与 Cmd+K 含空格牌组搜索修复**（改 [`__init__.py`](__init__.py)、[`config.default.json`](config.default.json)、[`config.md`](config.md)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`bridge/router.py`](bridge/router.py)、[`bridge/search_service.py`](bridge/search_service.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/utils/reviewSwipeGesture.ts`](frontend/src/utils/reviewSwipeGesture.ts)、[`frontend/src/utils/themeTokens.ts`](frontend/src/utils/themeTokens.ts)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`frontend/src/components/search/CommandPaletteModal.tsx`](frontend/src/components/search/CommandPaletteModal.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、16 语种词典、三册手册与对应前后端测试）：
  - **自定义触控板左右滑动作 + Windows 适配**：在「设置 → 答题设置」新增左滑/右滑动作独立下拉（支持四档评分及左右同选，覆盖 16 语种）；[`__init__.py`](__init__.py) `WheelPhaseFilter` 扩展 Windows Qt6 原生机械鼠标滚轮（120 刻度）隔离与 Precision Touchpad 滚动方向同步；`review_swipe_gestures` 默认改为 `"auto"`（macOS 默认开启，Windows/Linux 默认关闭，用户显式开关优先）。
  - **首页统计口径清晰拆分**：热力图底栏滚动 7 天指标文案改为「近 7 天已学」与结构化 16 语种「较前 7 天 ±N%」（`wowDeltaPct`），与右侧自然周「本周复习节奏」彻底区分。
  - **卡片库 7 项状态配色去重与统一**：新增 `--status-violet` 语义 Token；`全部` 改为空心灰环加分割线，6 种卡片状态独立于 8 套强调色（蓝/橙/绿/紫/红/灰，零撞色），同步拉齐下拉筛选、卡片视图角标与表格圆点。
  - **Cmd+K 全局搜索修复与快捷入口增强**：新增 `formatAnkiSearchFilter` 与后端 `_quote_unquoted_spaced_deck_terms` 双向容错解决含空格牌组（如 `deck:"4000 Words"`）0 命中问题；新增「已搁置（`is:buried`）」与「已暂停（`is:suspended`）」快捷按钮；修复检索中误闪「未找到」空态、补齐真实匹配总数 `cmdKTotalCount` 并在跳转卡片库时清空残留旧筛选。

- **[Antigravity] 修复原生 Image Occlusion 翻面重复裸图，并升级嵌套 Cloze 栈式解析器**（改 [`bridge/media_utils.py`](bridge/media_utils.py)、[`bridge/review_service.py`](bridge/review_service.py)、[`bridge/search_service.py`](bridge/search_service.py)、[`bridge/edit_service.py`](bridge/edit_service.py)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/zen/ZenReviewView.tsx`](frontend/src/components/zen/ZenReviewView.tsx)、[`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx) 与 [`tests/test_bridge.py`](tests/test_bridge.py)）：
  - **原生图像遮挡翻面去重与备注展示**：[`bridge/media_utils.py`](bridge/media_utils.py) 新增 `extract_native_io_extra_html`，翻面后背面仅展示 `Back Extra` / `Comments`（无额外备注时彻底留空并隐藏多余分隔线），彻底消除原先正面已揭示遮罩框下方重复出现一张无遮罩裸图及 `extraHint` 重复回显的问题；普通复习、禅模式与卡片编辑只读预览三端同步对齐，同时保留卡片库 3D 翻面的双面图接口兼容。
  - **嵌套 Cloze 栈式解析**：将原单层正则 `CLOZE_RE` 升级为对齐 Anki 26.09 原生规则的栈式解析器（`iter_cloze_spans` / `extract_cloze_ordinals` / `strip_cloze_markup` / `render_cloze_html` / `render_cloze_library_html`），完整支持 `{{c1::outer {{c2::inner}}}}` 等多层嵌套填空在复习、卡片库检索、编辑保存孤卡裁剪（防止误删内层 `c2` 卡）及沙盒兜底渲染中的准确处理。

- **[Antigravity] Linux 桌面兼容性加固（Wayland/X11 拖拽、滚轮/触控板隔离、CJK 与 Emoji 字体栈）与侧栏「管理」胶囊对齐修复**（改 [`__init__.py`](__init__.py)、[`bridge/router.py`](bridge/router.py)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/utils/windowDrag.ts`](frontend/src/utils/windowDrag.ts)、[`frontend/src/utils/reviewSwipeGesture.ts`](frontend/src/utils/reviewSwipeGesture.ts)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/reviewer/SandboxCardFrame.tsx`](frontend/src/components/reviewer/SandboxCardFrame.tsx)、[`frontend/src/components/layout/Sidebar.tsx`](frontend/src/components/layout/Sidebar.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、[`tests/frontend/specs/reviewSwipeGesture.spec.ts`](tests/frontend/specs/reviewSwipeGesture.spec.ts)、[`tests/test_bridge.py`](tests/test_bridge.py) 与 [`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
  - **Wayland / X11 窗口拖拽防护**：[`windowDrag.ts`](frontend/src/utils/windowDrag.ts) 改为 `await startSystemMove()`，在 Linux 下成功接管或 Wayland 拒绝时直接退出，不再误落入 X11 坐标 RAF 兜底导致无响应或窗口瞬移；[`bridge/router.py`](bridge/router.py) 在 Wayland 下 `action_move_window` 安全返回 `wayland_unsupported`。
  - **Linux 滚轮隔离与 X11 触控板解锁**：[`__init__.py`](__init__.py) `WheelPhaseFilter` 扩展支持 Linux 120 刻度物理鼠标滚轮识别为 `mouse`、X11 `NoScrollPhase` 非零 `pixelDelta` 触控板发送 `touchpad` 解锁鼠标锁并同步自然滚动方向，彻底防止 Linux 滚轮误触发滑卡且不破坏触控板手势。
  - **Linux 中文字体 / 彩色 Emoji 回退与侧栏视觉修边**：为 `--font-sans` / `--font-mono`、沙盒卡片与点赞弹窗 `👍` 徽章补齐 Linux `Noto Sans CJK SC` / `Source Han Sans SC` / `WenQuanYi Micro Hei` / `Noto Color Emoji` 字体栈；修复侧栏「管理」按钮悬停/激活态胶囊左右内边距不对称（`!px-2 -me-2`），与下方牌组计数严格视觉右对齐。

- **[Antigravity] 学习页 Tinder 滑动手势全面打磨（P0+P1+P2）、macOS Taptic 震动增强与飞卡惯性切卡零残留修复**（改 [`config.default.json`](config.default.json)、[`config.md`](config.md)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`bridge/router.py`](bridge/router.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/utils/reviewSwipeGesture.ts`](frontend/src/utils/reviewSwipeGesture.ts)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/reviewer/SandboxCardFrame.tsx`](frontend/src/components/reviewer/SandboxCardFrame.tsx)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、全量 16 语种词典、[`docs/INTERACTION.md`](docs/INTERACTION.md)、[`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) 及对应前后端单测）：
  - **飞卡惯性隔离与下一张卡片即时归位**：解决甩飞当前卡片后 macOS 触控板残余惯性与迟到相位事件泄露到下一张卡片导致新卡斜偏 `±2.2°` 的问题——同步锁死飞出期相位、切卡时 `useLayoutEffect` 同步复位变换与冷却护栏（`commitGuardUntilTs`）、无条件锁住 `momentum` 余波，并增设未翻面微晃 `180ms` / 翻面与下拉 `1400ms` 静默看门狗及窗口失焦自动回弹。
  - **手势质感、沙盒兼容与全局开关**：拉出翻面胶囊移至外层防长卡/右侧栏裁切并配 180° 旋转指示；印章内联展示 FSRS 预测间隔并随进度动态缩放、按出手速度自适应飞出时长（`205ms → 115ms`）；收紧翻面横滑轴锁与滚回顶部防误触稳定窗，补齐沙盒内层纵向滚动感知及横向手势粘滞防回退；新增全局「触控板双指滑卡手势」开关（`review_swipe_gestures`，默认开启，覆盖 16 语种），支持「设置 → 答题设置」一键启停。
  - **macOS 触控板震动力度增强**：[`bridge/router.py`](bridge/router.py) 将 Cocoa `NSHapticFeedbackManager` 触发时机切换为即时 `NSHapticFeedbackPerformanceTimeNow (1)`，新增 `strong` 强振模式（立即 `generic` 脉冲 + `26ms` 非阻塞二次加强脉冲），左右滑卡评分越阈升级为 `strong`、下拉翻面升级为 `generic`，并为未过线快甩提交补齐松手即时触觉反馈。

- **[Antigravity] 首页「本周学习节奏」图表统一接入 oklab 语义色阶，并与热力图视觉一致**（改 [`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、[`tests/frontend/specs/dashboardRing.spec.ts`](tests/frontend/specs/dashboardRing.spec.ts) 与 [`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
  - 移除周柱状图内联 sRGB 十六进制硬编码，改为共享 `.dashboard-rhythm-bar` / `.dashboard-rhythm-avg-line` / `.dashboard-chart-pill`（`--dashboard-chart-*` oklab 色阶），在全套主题色与深浅模式下与活跃度热力图保持柔和统一。

- **[Antigravity] 升级 AnkiWeb 点赞支持引导为原生 `<dialog>` 多步精装弹窗与科学提醒策略**（新增 [`frontend/src/components/common/SupportPromptModal.tsx`](frontend/src/components/common/SupportPromptModal.tsx)、[`frontend/src/utils/supportPrompt.ts`](frontend/src/utils/supportPrompt.ts)、[`tests/frontend/specs/supportPrompt.spec.ts`](tests/frontend/specs/supportPrompt.spec.ts)；改 [`config.default.json`](config.default.json)、[`config.md`](config.md)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`bridge/router.py`](bridge/router.py)、[`bridge/profile_config.py`](bridge/profile_config.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/App.tsx`](frontend/src/App.tsx)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、16 语种词典及前后端单测）：
  - **科学峰终触发与全局静默状态机**：仅在连续打卡满 3 天、非禅模式/非预览/未跨日且本轮复习正确率 ≥ 60% 进入完成页 `800ms` 后弹出（并避让打开中的设置/命令/制卡弹窗）；全局 `support_prompt` 状态持久化并自动迁移旧版 `support_prompt_status`，点击前往 AnkiWeb 即刻落盘 `opened_unconfirmed` 防直接退出重复弹窗，确认点赞或选择「不再提醒」后永久静默，未确认/暂退遵循 `14 天 → 30 天（升级可提前至 14 天）→ 最多 3 次封顶` 冷静期，反馈分流（中文小红书 / 非中文 GitHub Issues）则等待新版本且满 21 天才温和回访。
  - **克制原生 `<dialog>` 交互与 16 语种视觉精修**：采用原生 `<dialog closedby="closerequest">`（与全站弹窗一致仅支持 `×` 与分层 `Esc` 关闭，不误退复习完成页），支持个性化打卡问候、悬停「挺顺手」红心点亮、原生 `👍` 徽章与合并式「点击网页右上角 `Rate This` 点赞」主按钮，并同步更新「设置 → 关于」AnkiWeb 点赞指引。

- **[Antigravity] 为复习页卡片滑动手势（左滑/右滑评分与滑动翻面）补齐 `swipe_gesture` 匿名功能埋点并同步统计看板**（改 [`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx) 与 [`scripts/analytics-worker/worker.js`](scripts/analytics-worker/worker.js)）：
  - 在 `ReviewerView.tsx` 的手势评分（`triggerRateWithSwipe` 且 `fromGesture === true`）与手势翻面（`decision.kind === 'flip'`）分支上报 `swipe_gesture`（沿用按天每设备去重机制）；同步在看板 `FEATURE_NAMES` 补充「卡片滑动手势」中文映射并部署上线。

## [v1.7.3] - 2026-11-22

- **[Antigravity] 学习页底栏单行三栏瘦身与外层边距自适应收紧**（改 [`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、[`tests/frontend/specs/render.spec.tsx`](tests/frontend/specs/render.spec.tsx) 与 [`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
  - **底栏高度大幅精简**：将原多行底栏收敛为单行三栏 `.reviewer-dock-grid`（`69px` / 主按钮 `48px`），左翼展示「本轮完成卡片」，中段保留核心翻面/评分按钮，右翼展示「记忆正确率」并在 `···` 详情抽屉打开时柔和淡隐；移除底部重复的「卡片信息」按钮及第三行独立快捷键提示条（保留按钮内 `<kbd>` 角标）。
  - **外层阅读舞台边距自适应**：为沙盒卡片与宽幅长卡片适度收紧外层纵向内边距（`py-3` / `px-5 py-4`），释放更多纵向有效阅读空间。

- **[Antigravity] 学习页新增「右侧全高控制栏」布局模式（`review_dock_position: 'bottom' | 'side'`）**（改 [`config.default.json`](config.default.json)、[`config.md`](config.md)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`bridge/router.py`](bridge/router.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/utils/cardDebugInfo.ts`](frontend/src/utils/cardDebugInfo.ts)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、全量 16 语种词典及对应前后端单测）：
  - **左侧近全屏纵向阅读区**：移除顶部栏与底部栏占高，短卡片保持垂直居中，医学/图文长卡片从顶到底接近 100% 视口高度自由滚动；在 `macOS` 超宽画幅及窄窗口（`<= 1240px`）自动预留 `40px` 顶部安全边距避让左上角红绿灯。
  - **右侧全高控制栏与「双行宽适」评分按钮**：`224px`（窄窗 `204px`）右侧栏集成可拖拽顶区（支持双击最大化）、紧凑 5 键工具栏与进度条、双行宽适纵向评分按钮（复用全部键盘快捷键与 macOS 触控板滑卡高亮）及底部学习统计；打开 `···` 详情抽屉时原地覆盖右侧栏，左侧阅读舞台零跳动；在 `Aa`「视图与字号」浮层与「设置 → 答题设置」提供「底部 / 右侧」带示意图切换，完整覆盖 16 种界面语言与阿拉伯语 RTL 镜像。

- **[Antigravity] 卡片库大卡库分页缓存与「加载更多」交互优化 + 首页滚动容器修正**（新增 [`tests/frontend/specs/libraryLoadMore.spec.ts`](tests/frontend/specs/libraryLoadMore.spec.ts)；改 [`bridge/search_service.py`](bridge/search_service.py)、[`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`tests/frontend/suite.ts`](tests/frontend/suite.ts)、[`tests/test_bridge.py`](tests/test_bridge.py) 与中日英文案）：
  - **SQLite 指纹感知分页缓存**：[`bridge/search_service.py`](bridge/search_service.py) 为 `search_cards` 新增带集合指纹校验与写操作即时失效的短时候选集缓存，翻页与仅分页请求跳过 5 万+ 卡片全量重扫描和无效摘要解析（新增 `test_54_search_cards_pagination_cache_and_invalidation`）。
  - **「加载更多」防重入与加载态体验 + 首页外层滚动修正**：补齐 `libraryLoadingMore` 加载指示、防连点重入保护与错误提示，同步修正 [`DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx) 外层滚动高度壳层。

## [v1.7.2] - 2026-11-22

- **[Antigravity] 修复匿名统计后台线程并发读写 `meta.json` 导致主题色、头像等用户配置偶发重置的竞态 Bug**（改 [`__init__.py`](__init__.py)、[`bridge/analytics_service.py`](bridge/analytics_service.py) 与 [`tests/test_analytics_service.py`](tests/test_analytics_service.py)）：
  - **进程内锁 + 原子替换写盘**：`AnkiModernHost` 新增 `threading.RLock()` 串行保护全部配置读-改-写闭环，并新增 `_atomic_write_json`（写入同目录临时文件 + `fsync` + `os.replace` 原子替换 `meta.json`），消除 Anki 原生非原子 `open("meta.json", "w")` 截断期读到空文件回落默认配置的风险。
  - **后台网络线程彻底剥离配置 I/O**：`AnalyticsService.track()` 合并为单次配置写入，`start()` 批量入队后再单次触发 `flush_async()`；后台线程仅执行纯 HTTP 上报，严禁访问 `mw` 或读写 `meta.json`，上报成功后通过 `mw.taskman.run_on_main` 回到主线程清理队列；新增 3 项多线程压测与线程亲和性回归守卫。

- **[Antigravity] 原生 Anki 顶栏返回按钮替换为官方双面棱镜 Logo 并精简文案**（改 [`__init__.py`](__init__.py) 与 [`tests/test_bridge.py`](tests/test_bridge.py)）：
  - 使用与 [`AnkiStudioLogo.tsx`](frontend/src/components/common/AnkiStudioLogo.tsx) 几何一致的双阶纯白内联 SVG 替换原 `🌟` emoji，并移除按钮胶囊内的快捷键文字（保留鼠标悬停 `tip` 快捷键提示）。

## [v1.7.1] - 2026-11-21

- **[Antigravity] 普通复习卡片新增 macOS 触控板 Tinder 式跟手划卡、双指下拉翻面与 120fps 合成器引擎**（新增 [`frontend/src/utils/reviewSwipeGesture.ts`](frontend/src/utils/reviewSwipeGesture.ts)、[`tests/frontend/specs/reviewSwipeGesture.spec.ts`](tests/frontend/specs/reviewSwipeGesture.spec.ts)；改 [`__init__.py`](__init__.py)、[`bridge/router.py`](bridge/router.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/reviewer/SandboxCardFrame.tsx`](frontend/src/components/reviewer/SandboxCardFrame.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、[`docs/INTERACTION.md`](docs/INTERACTION.md)、[`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) 与 [`tests/test_bridge.py`](tests/test_bridge.py)）：
  - **混合原生相位与触觉反馈**：macOS Qt6 只读 `WheelPhaseFilter` 推送 `anki:wheel-phase`（`begin` / `end` / `momentum` / 外接鼠标 `mouse`，附 `inverted` 自然滚动标志）实现 0ms 松手判定与飞卡惯性隔离；新增 `trigger_haptic` Bridge Action 调用 Cocoa `NSHapticFeedbackManager` 越阈轻震；Windows/Linux/Web 自动降级为静默超时与冷却兜底。
  - **正反面分级物理交互**：未翻面左/右轻滑仅高阻尼微晃回弹，在顶部双指轻快下拉（`72px` 或快甩）弹出「显示答案」胶囊并松手翻面；已翻面固定 `左 = 重来 (Again)`、`右 = 良好 (Good)`（与二键/四键模式无关），支持快甩提交、角标印章、顶栏自动淡隐防遮挡、底栏对应按钮高亮与从拖拽姿态无缝衔接飞出。
  - **零 React 重渲染与多重防误触**：拖拽期全程由 `requestAnimationFrame` 直接驱动 GPU `transform` 与预光栅化光晕层 `opacity`（0 次 React 重渲染、0 次 `box-shadow` 重绘、0 次 `backdrop-filter` 回读）；原生硬件级识别外接鼠标滚轮与双指捏合/视口放大态（`visualViewport.scale > 1.01`）、灯箱关闭冷却与内部横向滚动容器避让，全面杜绝误触。

- **[Antigravity] 增强脚本卡型（含 `Cloze Overlapping`）通用沙盒自动识别与原生样式兼容**（改 [`bridge/review_service.py`](bridge/review_service.py)、[`frontend/src/components/reviewer/SandboxCardFrame.tsx`](frontend/src/components/reviewer/SandboxCardFrame.tsx)、[`tests/test_enhanced_cloze_sandbox.py`](tests/test_enhanced_cloze_sandbox.py) 与 [`tests/frontend/specs/sandboxCardFrame.spec.ts`](tests/frontend/specs/sandboxCardFrame.spec.ts)）：
  - 新增 `_question_hides_body_without_script` 通用结构探测，当模板将正文藏在隐藏节点并依赖脚本渲染时自动路由安全沙盒；沙盒 `<body>` 补齐原生 `cardN` 类名并尊重模板自定义画布背景与 `.cloze` 样式。

- **[Antigravity] 禅模式书案燃香竖排旁批微调**（改 [`frontend/src/components/zen/ZenIncenseCanvas.tsx`](frontend/src/components/zen/ZenIncenseCanvas.tsx)、[`frontend/src/components/zen/ZenReviewView.tsx`](frontend/src/components/zen/ZenReviewView.tsx)、[`frontend/src/utils/zenMode.ts`](frontend/src/utils/zenMode.ts) 与中日繁简词典）：优化燃香悬停余时旁批的纵中纵横数字排版、锚点高度与柔和淡入淡出过渡。

- **[Antigravity] 匿名功能埋点扩充至全站 35 项核心功能并同步更新统计看板**（改 [`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`bridge/analytics_service.py`](bridge/analytics_service.py) 与 [`scripts/analytics-worker/worker.js`](scripts/analytics-worker/worker.js)）：
  - **全站功能埋点补齐**：在原有 5 项（卡片库搜索、快速制卡、休假模式、雪崩减负、专注模式）基础上，新增 30 项无隐私风险的纯计数功能埋点，覆盖轻量复习、自定义学习、数据统计页、牌组管理页、Cmd+K 全局搜索、AnkiWeb 同步、卡片编辑、粘贴图片制卡、卡片库批量操作、牌组增删改与学习设置、专注白噪音、卡片朗读与自动播音开关、撤销评分、旗标/暂停/搁置/重置进度/删除卡片、原生兼容沙盒、图片灯箱缩放、复习画幅/字号与答题模式、主题/配色与语言切换、自定义头像、侧边栏缩放、导入/导出、数据库维护及切回原生界面。
  - **去重上限扩容**：[`analytics_service.py`](bridge/analytics_service.py) 每日去重标记上限由 50 提升至 100，避免重度用户在单日内跨功能过多时提前淘汰去重键。
  - **看板升级**：[`worker.js`](scripts/analytics-worker/worker.js) 放宽功能排行返回条数上限（15 → 50），补齐全部 35 项中文功能名映射，并在「功能热度排行」卡片新增「展开全部 / 隐藏 0 次」一键切换。

## [v1.7.0] - 2026-11-21

- **[Antigravity / Gemini] 全新「极简禅模式（Zen Mode）」正式上线（庭院、焚香入静、纯纸背诵、离线声景与全端打磨）**（新增 [`frontend/src/components/zen/ZenThresholdOverlay.tsx`](frontend/src/components/zen/ZenThresholdOverlay.tsx)、[`frontend/src/components/zen/ZenHomeView.tsx`](frontend/src/components/zen/ZenHomeView.tsx)、[`frontend/src/components/zen/ZenReviewView.tsx`](frontend/src/components/zen/ZenReviewView.tsx)、[`frontend/src/components/zen/ZenIncenseCanvas.tsx`](frontend/src/components/zen/ZenIncenseCanvas.tsx)、[`frontend/src/components/zen/ZenSoundControl.tsx`](frontend/src/components/zen/ZenSoundControl.tsx)、[`frontend/src/components/zen/ZenEnsoGlyph.tsx`](frontend/src/components/zen/ZenEnsoGlyph.tsx)、[`frontend/src/utils/zenMode.ts`](frontend/src/utils/zenMode.ts)、[`frontend/src/utils/zenAudio.ts`](frontend/src/utils/zenAudio.ts)、[`tests/frontend/specs/zenMode.spec.tsx`](tests/frontend/specs/zenMode.spec.tsx) 及和纸书法/圆相资源；改 [`__init__.py`](__init__.py)、[`bridge/router.py`](bridge/router.py)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`config.default.json`](config.default.json)、[`config.md`](config.md)、[`frontend/src/App.tsx`](frontend/src/App.tsx)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/utils/viewTransition.ts`](frontend/src/utils/viewTransition.ts)、[`frontend/src/index.css`](frontend/src/index.css)、16 语种词典与 [`docs/INTERACTION.md`](docs/INTERACTION.md)）：
  - **极简两页静寂空间与焚香仪式**：首页顶栏新增毛笔书法「禅」字入口（快捷键 `Cmd/Ctrl+Shift+Z`），进入时隐藏侧栏与一切统计数字，macOS 自动隐藏/恢复左上角原生交通灯；每次从庭院进入触发宋韵焚香烟凝圆相仪式（未点香前按 `Esc` 直接退出，点香后二次轻触/按空格可柔切快进，复习中途切入直达）；禅首页支持呼吸圆相「开卷」、一签择卷浮层及 `Space`/`Enter`/`Esc` 全键盘闭环。
  - **纯纸背诵舞台、15 分钟书案燃香与防重叠/低功耗调度**：背诵页隐藏所有 FSRS 预测间隔与进度噪音，内置 15 分钟真实流体燃香计时与「一炷香尽」续香/歇息弹窗（弹窗键盘焦点严格隔离防穿透）；窄窗/宽卡挤压书案留白时自动柔隐防重叠，窗口隐藏或香尽挂起 `requestAnimationFrame`（0% 后台占用）、失焦/闲置降至 15fps 护航笔记本续航；全部燃香余时与香尽文案覆盖 16 种语言。
  - **纯离线 Web Audio 声景引擎与偏好持久化**：零外部音频依赖合成木厅混响、青铜颂钵、法鼓、和纸翻面/落卡声与 4 种无缝环境声景（静默/檐雨/松风/暖寂），支持独立双音量滑块持久化、卡片朗读自动闪避环境音、全局兼容模式透传以及从普通复习中途切入/退出无缝落回当前卡片；所有禅模式浮层与遮罩移除 `backdrop-filter` 杜绝 Windows 端闪屏。

- **[Antigravity] 全局兼容模式开关、全站物理弹簧动效、主按钮触感及休假/减负暖纸配色精修**（改 [`config.default.json`](config.default.json)、[`config.md`](config.md)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`bridge/router.py`](bridge/router.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`frontend/src/components/vacation/VacationModal.tsx`](frontend/src/components/vacation/VacationModal.tsx)、[`frontend/src/components/vacation/IcuRescueModal.tsx`](frontend/src/components/vacation/IcuRescueModal.tsx)、[`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、[`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md) 及对应单测）：
  - **兼容模式升级为全局开关（`compat_mode`）**：彻底解决同一牌组混刷不同笔记模板时兼容模式中途自动关闭的问题，兼容历史 `sandbox_notetype_ids` 老用户无缝继承。
  - **全站非线性弹簧动效与主按钮触感升级**：升级 `--ease-spring-gentle` / `--ease-spring-snappy` 物理缓动并统一面板、弹窗、抽屉、Toast 与答案揭晓节奏；修复内联 `backgroundColor` 覆盖导致首页「开始今日学习」及全站 `.btn-primary` 悬停无反馈的问题。
  - **暖纸配色与编辑确认框修边**：休假与雪崩减负双弹窗对齐 7 套暖纸语义表面 Token；将卡片编辑器「未保存更改」确认遮罩移出外框同级渲染，消除 1px 亮白外边框残留。

- **[Gemini] 修复森系绿「嫩芽」牌组图标残缺，并完成 7 套主题 42 枚牌组微章全量几何排查与精修**（改 [`frontend/src/components/common/ThemeIllustrations.tsx`](frontend/src/components/common/ThemeIllustrations.tsx)）：
  - **森系绿（`botanical`）3 处修复**：移除 `book` 槽位多余的嵌套外框 `<rect>` 并将右半边画残的「一叶一秃枝」重绘为完整舒展的双叶嫩芽；移除 `code` 槽位的框套框并改为翻开的手账本轮廓；将 `folder` 槽位内孤立的一根弧线秃枝补全为完整闭合小叶片。
  - **其余主题 4 处几何精修**：京都和纸（`kyoto`）`code` 槽位因两段斜线重叠导致毛笔难辨，重绘为清晰的和风折扇；窗边咖啡馆（`cafe`）`code` 槽位手冲壶右侧悬空断头手柄补全闭合；橘猫伴读（`neko`）`sparkles` 槽位小猫轮廓补齐双眼；星夜天文台（`celestial`）`sparkles` 槽位错位散架的三条直线重绘为严格同心居中的星芒罗盘。

- **[Gemini] 应用内 Logo 升级为「白瓷微浮雕徽章 + 哑光双阶钛灰双面棱镜」，全站 8 套主题与深浅模式克制百搭**（改 [`frontend/src/components/common/AnkiStudioLogo.tsx`](frontend/src/components/common/AnkiStudioLogo.tsx)、[`frontend/src/components/layout/Sidebar.tsx`](frontend/src/components/layout/Sidebar.tsx)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx) 与 [`tests/frontend/specs/render.spec.tsx`](tests/frontend/specs/render.spec.tsx)）：
  - **去雾化实色双阶钛灰标**：`AnkiStudioLogo` 默认切为 `variant="titanium"`（浅色模式采用实色银钛 `#B8BEC8` + 炭钛 `#474C56`，深色模式 `#787E8C` + `#E4E7EE`，保留 `variant="ink"` 与 `variant="brand"` 经典蓝变体），彻底消除低透明度半灰在白底上的「灰雾感」与实心大黑块抢戏问题，在 8 套主题色下均保持克制中性与清晰立体度。
  - **白瓷微浮雕独立徽章底座**：侧边栏左上角与「设置 → 关于」页统一采用带细边框与柔和顶高光的亮白/深石墨微浮雕圆角徽章（`28×28` 内置 `16px` 标 / 关于页 `44×44` 内置 `24px` 标），既立住品牌视觉秩序感，又不与右侧学习主卡片争夺注意力；同步更新 SSR 单测守卫。

- **[Gemini] 卡片库「牌组」下拉筛选接入跨维度分面统计（`deckCounts` / `deckAllCount`）**（改 [`bridge/search_service.py`](bridge/search_service.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx) 与 [`tests/test_bridge.py`](tests/test_bridge.py)）：
  - **消除「显示 423 张点进去却是 0 张」的口径割裂**：原牌组下拉框直接显示静态全库卡数 `deck.totalCards`，与已激活的标签/状态/难度/旗标/搜索词及按笔记去重口径脱节。现复用 `_load_card_index_meta` 单次 SQL 扫描新增 `c.did` 并沿父子牌组层级（`A::B` → `A`）自动向上汇总去重，在 `facetCounts` 中下发 `deckCounts` 与 `deckAllCount`；前端牌组下拉框实时显示当前筛选条件下的命中条数（无匹配项显示 `0` 并柔和置淡），并新增 `test_53_library_deck_facet_counts_cross_filter_and_rollup` 守卫。

- **[Gemini] 完成全站 P0 + P1 大卡库性能优化（消除 6 处主线程 N+1 逐卡查库与冷启动无效扫描）**（改 [`bridge/search_service.py`](bridge/search_service.py)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`bridge/vacation_service.py`](bridge/vacation_service.py)、[`bridge/safety.py`](bridge/safety.py)、[`bridge/edit_service.py`](bridge/edit_service.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx) 与 [`tests/test_bridge.py`](tests/test_bridge.py)）：
  - **P0-1 卡片库排序/难度/旗标筛选前置至 SQL 索引层**（[`bridge/search_service.py`](bridge/search_service.py)）：扩展 `_load_card_index_meta` 单次只读 SQL 扫描，补齐 `ivl`、`reps`、`sfld` 与 FSRS `stability` 派生索引，将 `difficulty`/`flag` 过滤及全部 6 种 `sortBy` 排序完全前置在切片 `[offset : offset + limit]` 之前；仅对当页命中的 `<= limit` 张卡片调用 `_serialize_library_card`，大卡库翻页/排序告别全量 N 次 `get_card` + `render_output`。
  - **P0-2 设置 → 维护「扫描空白卡」单次 SQL 快路径**（[`bridge/deck_service.py`](bridge/deck_service.py)）：`_scan_empty_cards` 改为单条 `cards LEFT JOIN notes` 只读 SQL 搭配预构建 `cloze_mids` 集合，消除大卡库 2N 次 `get_card`/`get_note` 卡顿（保留 mock 回退）。
  - **P1-1 轻量复习抽卡批量 SQL 排序**（[`bridge/vacation_service.py`](bridge/vacation_service.py)）：`start_low_energy_session` 改为分批只读 SQL `SELECT id, ivl FROM cards WHERE id IN (...)` 按 `ivl DESC` 排序，不再对全部待复习卡逐张 `get_card`。
  - **P1-2 冷启动与后台刷新按需懒加载卡片库**（[`bridge/deck_service.py`](bridge/deck_service.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)）：`initFromAnki()` 仅在当前处于 `library` 页时拉取卡片库，其余页面跳过重型 `search_cards` 并标记 `libraryStale`，由 `get_dashboard` 下发 `allTags`；切换至卡片库页时按需触发加载并展示骨架屏。
  - **P1-3 休假与进度减负批量只读 SQL 化**（[`bridge/vacation_service.py`](bridge/vacation_service.py)、[`bridge/safety.py`](bridge/safety.py)）：`_filter_schedulable_cids`、`capture_schedule`、`_snapshot_card_schedule` 及 `rescue_backlog` 完成后回执分布统计（`day_counts` 与前 30 条 `card_samples`）全部改为批量只读 SQL，仅对越界/异常行回退单卡校验。
  - **P1-4 批量标旗去重写库与同笔记展开批量 SQL 化**（[`bridge/search_service.py`](bridge/search_service.py)、[`bridge/edit_service.py`](bridge/edit_service.py)）：原生 `col.set_user_flag_for_cards` 成功后不再重复执行逐卡 `get_card` + `update_card` + 裸 `UPDATE`；`_expand_note_card_ids` 与 `_resolve_nids_for_cids` 改为分批只读 SQL。
  - **回归守卫**：在 [`tests/test_bridge.py`](tests/test_bridge.py) 新增 `test_52_p0_p1_sql_fast_paths_avoid_n_plus_one`，锁住全部 5 组后端 SQL 快路径的零 N+1 `get_card` 契约。

- **[Gemini] 重构首页顶栏同步状态按钮（`SyncStatusPill`）为左侧单槽位刷新图标结构**（改 [`frontend/src/components/dashboard/SyncStatusPill.tsx`](frontend/src/components/dashboard/SyncStatusPill.tsx) 与 [`tests/frontend/specs/render.spec.tsx`](tests/frontend/specs/render.spec.tsx)）：
  - **消除“双图标夹心”臃肿感**：移除触发按钮左侧重复的云朵/脉冲点，将刷新双箭头收口至左侧单一图标槽位（`↻ 未同步` / `↻ 3 分钟前`），与右侧搜索框的「图标在前、文字在后」视觉节奏保持一致；云朵状态图标保留在悬停详情浮层（`HoverCard`）标题栏中。
  - **统一 6 态微交互与动效**：常态保持透明无框，悬停时唯一刷新箭头顺转 180° 并染品牌色；同步中原地持续旋转配淡琥珀微底与底部 2px 流光（不再出现脉冲点 + 旋转箭头双动效打架）；刚完成瞬态 2 秒内原地切换为绿色绘线对勾 `✓ 已同步`，开启快捷键提示时在右侧紧凑追加 `Y` 键帽，并补齐 SSR 回归单测。

- **[Gemini] 修复大卡库下打开「自定义学习」弹窗及切换参数严重卡顿的性能问题**（改 [`bridge/review_service.py`](bridge/review_service.py)、[`frontend/src/components/study/CustomStudyModal.tsx`](frontend/src/components/study/CustomStudyModal.tsx) 与 [`tests/test_bridge.py`](tests/test_bridge.py)）：
  - **消除后端主线程全库 N+1 查询**：原 `_collect_custom_study_cids` 在打开弹窗（默认「错题集特训 + 全部牌组」）及每次点选参数时会先拉取全库所有卡片 ID，再在 Qt 主线程逐张调用 `col.get_card(cid)` 与 `card.note()`（大卡库下高达数万至十余万次同步跨层查询，直接卡死界面数秒）。现新增只读单次 SQLite 查询快路径 `_query_custom_study_sql`：`preview_custom_study` 走 `SELECT count(*)` 毫秒级返回（零 `get_card` / `note` 对象实例化、零全量排序）；`start_custom_study` 将排序与 `LIMIT` 下推至 SQL，仅序列化最终抽中的 `<= limit` 张卡片。
  - **消除前端无效重查与关闭态全局订阅**：`CustomStudyModal` 拆出轻量外壳仅在打开态挂载内容体，避免关闭时随全局 store 高频重渲染；将 `preview_custom_study` 依赖收敛为真正影响匹配数的筛选条件（`preset` / `deckId` / `effectiveDays` / `flag` / `tag`），调整「抽卡上限」「排序方式」或切换「纯预览」开关时零 IPC 瞬时响应。
  - **回归守卫**：在 `test_bridge.py` 新增 `test_51_custom_study_sql_fast_path_avoids_n_plus_one`，锁住 4 种预设、牌组子树、精确标签、错题回退与零 `get_card` 预览契约。

- **[Gemini] 修复 Windows 端设置弹窗（及全站全屏弹窗）悬停控件触发整窗闪屏的问题**（改 [`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`frontend/src/components/search/CommandPaletteModal.tsx`](frontend/src/components/search/CommandPaletteModal.tsx)、[`frontend/src/components/study/CustomStudyModal.tsx`](frontend/src/components/study/CustomStudyModal.tsx)、[`frontend/src/components/vacation/VacationModal.tsx`](frontend/src/components/vacation/VacationModal.tsx)、[`frontend/src/components/vacation/IcuRescueModal.tsx`](frontend/src/components/vacation/IcuRescueModal.tsx)、[`frontend/src/components/decks/DecksView.tsx`](frontend/src/components/decks/DecksView.tsx)、[`frontend/src/components/quick-add/ImageOcclusionEditorModal.tsx`](frontend/src/components/quick-add/ImageOcclusionEditorModal.tsx)、[`frontend/src/components/reviewer/ReviewerImageLightbox.tsx`](frontend/src/components/reviewer/ReviewerImageLightbox.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、[`tests/frontend/specs/render.spec.tsx`](tests/frontend/specs/render.spec.tsx) 与 [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md)）：
  - **统一移除全屏弹窗遮罩实时 `backdrop-blur`**：将 `SettingsModal`、`CommandPaletteModal`、`CustomStudyModal`、`VacationModal`、`IcuRescueModal`、`DecksView` 牌组选项弹窗、`ImageOcclusionEditorModal`、`ReviewerImageLightbox` 与 `dialog.avatar-crop-dialog::backdrop` 的全屏实时模糊统一收口为与 `CardEditorModal` 一致的纯半透明暗幕，根治 Windows QtWebEngine/ANGLE 在全屏 `BackdropFilter` RenderPass 之上重绘时丢帧导致整窗瞬间消失闪现底层页面的问题。
  - **收敛 Tooltip / HoverCard 合成层震荡**：移除 `.ui-tooltip` / `.ui-hovercard` 在 `entering`/`leaving` 动态开关的 `will-change: opacity, transform`，将 3D `translate3d` 改为 2D 位移并在 `entered`/`leaving` 态保持 `transform: none`，避免鼠标划过设置页主题色块等高频 Tooltip 区域时反复升降 GPU 合成层。
  - **补齐回归守卫**：在 `render.spec.tsx` 中新增 `SettingsModal` 禁止挂 `backdrop-blur` 断言并同步更新设计规范。

- **[Gemini] 适配 `Enhanced Cloze 2.1 v2` 等脚本填空模板及沙盒相对脚本加载**（改 [`bridge/review_service.py`](bridge/review_service.py)、[`bridge/media_utils.py`](bridge/media_utils.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/components/reviewer/SandboxCardFrame.tsx`](frontend/src/components/reviewer/SandboxCardFrame.tsx)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/zen/ZenReviewView.tsx`](frontend/src/components/zen/ZenReviewView.tsx)、[`tests/frontend/suite.ts`](tests/frontend/suite.ts)，新增 [`tests/test_enhanced_cloze_sandbox.py`](tests/test_enhanced_cloze_sandbox.py) 与 [`tests/frontend/specs/sandboxCardFrame.spec.ts`](tests/frontend/specs/sandboxCardFrame.spec.ts)）：
  - **自动识别并路由安全沙盒**：在 `_template_needs_script_shim` 中精准识别 `Enhanced Cloze`（`#enhanced-cloze-content` / `#enhanced-clozes` 或卡型名含 `enhanced cloze`），避免默认模式剥离 `<script>` 导致正文空白并显形 `#no-more-cloze` 红条，同时不波及普通卡型。
  - **零副作用相对脚本路径解析**：不注入 `<base href>`（避免破坏 `<a href="#">` 与内联 SVG `url(#id)`）；后端 `resolve_media_script_src_for_sandbox` 改写静态 `<script src="_xxx.js">`，前端 `SandboxCardFrame` 仅拦截 `HTMLScriptElement.prototype.src` / `setAttribute('src', ...)` 的相对路径赋值并补上本地 HTTP 媒体基址，打通 `_jquery.min.js` 等动态加载脚本。
  - **按需预载本地 jQuery**：新增 `find_sandbox_preload_scripts`，仅当模板含 `<script>` 且使用 jQuery / Enhanced Cloze、且本地媒体目录存在 `_jquery.min.js` 时按需预载，兼容旧版无自注入脚本的模板且对无关卡型零额外开销。

- **[Gemini] 首页顶栏禅模式入口图标替换为毛笔书法「禅」字图标**（改 [`frontend/src/components/common/Icons.tsx`](frontend/src/components/common/Icons.tsx)、[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)）：新增 `ZenModeIcon` 并采用 `fill="currentColor"` 适配浅/深色、7 套纸感主题与悬停品牌色高亮，替代原先单薄的圆环加中心点图标。

- **[Gemini] 优化卡片编辑器「未保存更改」确认弹窗文案与低饱和 Tinted Destructive UI**（改 [`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、[`frontend/src/i18n/translations.ts`](frontend/src/i18n/translations.ts)、14 份 `frontend/src/i18n/locales/*.ts` 与 [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md)）：
  - **极简文案与 16 语种同步**：精简中文重复“修改”措辞，改为「放弃未保存的更改？」/「关闭后，这张卡片的改动将无法恢复。」/「继续编辑 · 放弃更改」，并同步精简其余 15 种语言正文中的冗余前句。
  - **低饱和危险按钮与 WCAG AA 对比度**：新增语义按钮类 `.btn-danger-tinted`（浅红底 `--status-danger-soft` 配高对比深红字 `--status-danger-text`，悬停加深，适配深色模式、高对比度与减弱动效），替代高饱和实心红按钮以降低误触并贴合暖纸调性；正文文字由 `--text-muted` 提色至 `--text-secondary`（`13px`），收紧弹窗宽幅至 `max-w-[380px]`、统一 `rounded-lg` 紧凑按钮与 `mt-2 / mt-5` 节奏。
  - **无障碍与分层退出**：补齐 `aria-labelledby`、`aria-describedby`、`modal-contain-scroll` 及捕获阶段 `Esc` 监听，确保按一次 `Esc` 仅关闭二次确认弹窗而不穿透关闭编辑器。

- **[Antigravity] 升级实时统计看板 `/dashboard` 与 `/v1/stats`（增长留存、复习深度、Anki 版本、24 小时活跃、设备排除与时间戳兜底）**（改 [`scripts/analytics-worker/worker.js`](scripts/analytics-worker/worker.js) 与 [`tests/test_analytics_worker.mjs`](tests/test_analytics_worker.mjs)）。**仅服务端 Worker 改动，不改插件客户端**：
  - **新增与留存**：新增「今日/昨日新增设备」、近 7 日新客次日留存率（D1）与 DAU/WAU 粘性指标，并将每日趋势图升级为连续日期补齐的「新增 + 老用户回访」双色堆叠柱状图；新增「24 小时分时段活跃图」。
  - **补齐已采集维度**：新增「复习深度（`review_session` 次数/人数与单次刷卡张数分布 `cards_bucket`）」与「Anki 本体版本分布（`anki_version`）」。
  - **展示与交互打磨**：`darwin` → `macOS` 等系统/事件/功能名全部中文化并展示占比百分比；支持按事件类型筛选最近 30 条上报流、一键屏蔽/排除测试设备 ID 前缀（参数化 `NOT LIKE` 过滤）、导出 JSON、以及刷新失败时的可见错误提示条。
  - **服务端兜底**：`sanitize()` 对偏离服务器时间超过 ±7 天的异常客户端时间戳（如 `ts=0`）自动回落为服务器当前时间；单元测试扩充至 20 项全绿并部署上线。

## [v1.6.13] - 2026-11-19

- **[Antigravity] 侧边栏点击缩放、统计与首页图表焕新、头像交互式裁剪与旋转、复习抽屉 2×3 动作网格及三册规范沉淀**：
  - **左侧主导航栏支持点击与 `Cmd/Ctrl+\` 缩放及品牌直达关于页**（改 [`frontend/src/components/layout/Sidebar.tsx`](frontend/src/components/layout/Sidebar.tsx)、[`frontend/src/App.tsx`](frontend/src/App.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`bridge/router.py`](bridge/router.py)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`config.default.json`](config.default.json)、[`config.md`](config.md)、16 语种词典及单测）：
    - 支持在展开态（`240px`）与紧凑图标栏（`72px`，兼容 macOS 交通灯拖拽区）之间以 `400ms` 临界阻尼弹簧动效（CSS `linear()` + 回退）平滑切换，并将 `sidebar_collapsed` 持久化为全局布局偏好；收起态下工具栏自动转为纵向并由右侧 Tooltip 承接；
    - 点击左上角 Logo 与「Anki Studio」直接打开「设置 → 关于」页，同步将底部头像与 `Cmd+,` 显式定位至「外观」页。
  - **统计页（`StatsView`）与首页图表视觉重制**（改 [`frontend/src/components/stats/StatsView.tsx`](frontend/src/components/stats/StatsView.tsx)、[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、16 语种词典及单测）：
    - 精简统计页 6 张卡片表头并将口径说明收纳进 `(i)` 解释浮层，统一 6 阶段生命周期色阶、升级平滑折线面积图与 90% 留存目标基线、修复黄金时段 `20:00:00` 格式及 16 语种横轴单位本地化；
    - 首页「学习热力图」改为 12px 柔角色块与轻盈淡彩 `oklab` 色阶，消除赫曼网格残影并突出「开始今日学习」主视觉；「本周复习节奏」补齐周均虚线基线、区分未来日与 0 卡过往日，并与热力图底栏对齐为两行指标。
  - **头像交互式圆形裁剪与 ±90° 旋转**（新增 [`frontend/src/components/settings/AvatarCropModal.tsx`](frontend/src/components/settings/AvatarCropModal.tsx)，改 [`frontend/src/utils/avatarImage.ts`](frontend/src/utils/avatarImage.ts)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`frontend/src/components/common/Tooltip.tsx`](frontend/src/components/common/Tooltip.tsx)、[`bridge/profile_config.py`](bridge/profile_config.py)、[`bridge/router.py`](bridge/router.py)、16 语种词典及单测）：
    - 基于原生 `<dialog>` 打造零外部依赖圆形裁切弹窗，支持拖拽平移、滚轮/滑块 1×–3× 缩放、±90° 顺逆时针旋转（锁定裁切中心并自动交换边界）、键盘方向键/缩放/旋转/重置与 Canvas 1:1 旋转导出（256×256 WebP/PNG）；
    - `<Tooltip>` 支持自动 Portal 至打开的 `dialog[open]` 顶层；将设置页上传按钮文案由「上传图片」统一升级为「上传头像」（16 语种同步）。
  - **复习抽屉底部重构为对称 `2 × 3` 六宫格、「重置进度」与 Popover 幽灵点击修复**（改 [`bridge/edit_service.py`](bridge/edit_service.py)、[`bridge/router.py`](bridge/router.py)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/common/CopyDebugInfoButton.tsx`](frontend/src/components/common/CopyDebugInfoButton.tsx)、[`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)、16 语种词典及单测）：
    - 新增 `forget_cards` 桥接动作，调用 Anki 官方 `col.sched.schedule_cards_as_new` API 将卡片重置为新卡并接入会话撤销栈与 Anki 原生撤销栈；
    - 抽屉背景与 6 颗动作按钮全面对齐语义 Token（适配 7 套纸感主题、`bg-[var(--bg-card)]` 净底细框、带框居中对齐、危险按钮静息克制与互斥内联二次确认）；
    - 修复 `ReviewerView` 顶部「视图与字号」及音频 `<div popover="auto">` 关闭态因根节点 `flex` 覆盖 `display: none` 导致的隐形遮挡拦截问题，并新增架构守卫 Item #68。
  - **学习小贴士永久关闭开关与今日隐藏分治**（改 [`bridge/router.py`](bridge/router.py)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`frontend/src/components/dashboard/DashboardTipLine.tsx`](frontend/src/components/dashboard/DashboardTipLine.tsx)）：
    - 设置页「首页显示学习小贴士」改为永久开关（`showDashboardTips`），首页隐藏图标保持「今日不再显示」（`tipsHiddenOn`）。
  - **全站下拉选择器统一与设计/交互/开发三册手册沉淀**（新增 [`frontend/src/components/common/StudioSelect.tsx`](frontend/src/components/common/StudioSelect.tsx)、[`frontend/src/components/common/Icons.tsx`](frontend/src/components/common/Icons.tsx)、[`frontend/src/utils/viewTransition.ts`](frontend/src/utils/viewTransition.ts)、[`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md)、[`docs/INTERACTION.md`](docs/INTERACTION.md)、[`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) 与 [`AGENTS.md`](AGENTS.md)）。

## [v1.6.12] - 2026-11-18

- **[Antigravity] 休假与减负双弹窗同源统一、Studio 滑轨交互升级与设置中心语义精修**：
  - **共用 Studio 滑轨组件与弹窗焦点 Hook**（新增 [`frontend/src/components/vacation/StudioDurationControl.tsx`](frontend/src/components/vacation/StudioDurationControl.tsx)、[`frontend/src/hooks/useDialogFocus.ts`](frontend/src/hooks/useDialogFocus.ts)，改 [`frontend/src/components/vacation/VacationModal.tsx`](frontend/src/components/vacation/VacationModal.tsx)、[`frontend/src/components/vacation/IcuRescueModal.tsx`](frontend/src/components/vacation/IcuRescueModal.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、16 语种词典与 [`tests/frontend/specs/render.spec.tsx`](tests/frontend/specs/render.spec.tsx)/[`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
    - 休假模式以「预设 + Studio 滑轨」替换自定义天数步进器，进度减负同步迁入同一套弹窗面板、分段页签、单选卡片、手风琴明细与底栏规则；
    - 新建 `.studio-range-slider` 实现渐变填充轨道（优先 CSS `progress()` 并以 `calc()` 回退 `--slider-progress`，适配 `:dir(rtl)`、`forced-colors` 与 `44px` 触控区），统一 `CheckGlyph` 标记并补全 `dayUnitSingular`、`icuTabHistory`、`icuZeroDueToday`、`icuFooterRescueHint` 及打开弹窗同步 `suggestedDays`；
    - 提取 `useDialogFocus` 统一管理两套弹窗的开窗聚焦、关窗还焦、`Tab` 焦点环路（跳过未展开 `<details>`）与 `Esc` 优先取消内联确认。
  - **设置中心、自定义学习与编辑器无障碍/样式精修**（改 [`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/study/CustomStudyModal.tsx`](frontend/src/components/study/CustomStudyModal.tsx)、[`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`frontend/src/components/decks/DecksView.tsx`](frontend/src/components/decks/DecksView.tsx)）：
    - 设置中心升级语义 `role="tablist"`、`<fieldset>` 单选卡片（`ThemeModeGlyph` / `AnswerModeGlyph` / 复用 `ReviewerWidthGlyph`）、分段字体缩放条、可折叠 `<details>` 语言选择器及语义 `<dl>` + `<Keycap>` 快捷键速查表；
    - 自定义学习预览保护升级为 `.anki-switch`（原生 `[switch]` + 降级），连续制卡开关补全 RTL 滑块位移与焦点环，牌组新建按钮去重 `+` 前缀。
  - **构建资产换行属性修复**（改 [`.gitattributes`](.gitattributes)）：将 `web/` 内 `.avif`/`.webp`/`.png`/`.jpg` 等光栅与字体文件显式标为 `binary`，消除 `web/** text eol=lf` 对二进制插画资源的换行符误转损坏。

## [v1.6.11] - 2026-11-18

- **[Antigravity] 全场景单色淡墨主题插画重制、显示插画开关、首页工具栏极简化与学习页显示/撤销交互打磨**：
  - **7 套主题全场景单色细线淡墨光栅 Alpha 蒙版插画升级与总开关**（新增 `frontend/src/assets/illustrations/{greeting,corner,celebration,empty}/*` 140 份 `1x`/`2x` `avif`/`webp` 资源，删除原 `frontend/src/components/common/illustrations/` 内联 SVG 包，改 [`frontend/src/components/common/ThemeIllustrations.tsx`](frontend/src/components/common/ThemeIllustrations.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`bridge/router.py`](bridge/router.py)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、16 语种词典及单测）：
    - 将首页问候装饰（位点 A `GreetingVignette`）、学习页四角边饰（位点 C `ReviewerCornerDecor`）、完成仪式页主插画（位点 D1 `CelebrationIllustration`）及空状态引导插画（位点 D2 `EmptyStateIllustration`）全面升级为按主题 `var(--brand-text)` 动态染色的光栅 Alpha 蒙版（含亮/暗色透明度平衡、`[dir='rtl']` 水平镜像与 `forced-colors` 适配）；保留 `ThemedDeckEmblem`（21×21）与默认经典蓝零插画体验。
    - 设置「主题色」标题右侧新增全局「显示插画」开关（`showIllustrations`），前后端偏好持久化并统一门控所有主题插画展示。
  - **首页顶栏同步指示极简化与搜索框收窄自适应**（改 [`frontend/src/components/dashboard/SyncStatusPill.tsx`](frontend/src/components/dashboard/SyncStatusPill.tsx)、[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)）：
    - 首页同步状态胶囊收敛为清爽无框云朵图标与状态摘要；全局搜索触发胶囊改用内容自适应宽度（`w-auto min-w-[144px] sm:min-w-[152px] max-w-[208px]`），消除右侧冗余空白并保留多语言 `truncate` 与 `:focus-visible` 焦点环。
  - **学习页「视图与字号」弹层卡片重构与统一撤销栈收敛**（新增 [`tests/frontend/specs/reviewDisplayPopover.spec.ts`](tests/frontend/specs/reviewDisplayPopover.spec.ts)、[`tests/frontend/specs/reviewUndo.spec.ts`](tests/frontend/specs/reviewUndo.spec.ts)、[`tests/test_reviewer_undo_store.mjs`](tests/test_reviewer_undo_store.mjs)，改 [`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/index.css`](frontend/src/index.css)）：
    - 「视图与字号」弹层采用统一三段式字体缩放条（`.reviewer-scale-stepper`）、`<fieldset>` + 抽象比例图示的单选画幅卡片（`.reviewer-width-card`，去掉 `580/840` 等像素数字）及居中对齐的 `.anki-switch-sm` 兼容模式开关（去掉模板名副标题与底部冗余重置框/提示文案），并拦截弹层开启时的底层翻卡热键。
    - 统一学习页评分/暂停/搁置/删除 `undoStack` 回退快照（支持 `Cmd Z` / `Backspace`），并将显式撤销按钮优雅收纳进「···」卡片详情抽屉底部操作栏。

## [v1.6.10] - 2026-11-18

- **[Antigravity] 本地档案个人头像定制、侧边栏/首页/卡片库/关于页视觉与现代 Web 无障碍精修**：
  - **本地个人头像定制与多档案隔离存储**（新增 [`frontend/src/utils/avatarImage.ts`](frontend/src/utils/avatarImage.ts)、[`frontend/src/components/common/UserAvatar.tsx`](frontend/src/components/common/UserAvatar.tsx)、[`tests/frontend/specs/avatarProfile.spec.ts`](tests/frontend/specs/avatarProfile.spec.ts)，改 [`bridge/profile_config.py`](bridge/profile_config.py)、[`bridge/router.py`](bridge/router.py)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`frontend/src/components/design-system/DesignSystemView.tsx`](frontend/src/components/design-system/DesignSystemView.tsx)、[`frontend/src/components/layout/Sidebar.tsx`](frontend/src/components/layout/Sidebar.tsx)、[`scripts/build_ankiaddon.py`](scripts/build_ankiaddon.py)、16 语种词典及后端测试）：
    - 支持首字母徽章、预设动物插画与本地图片上传（仅限光栅图像、自动方形裁切压缩、Qt 文件选择器支持），头像元信息按 Anki 档案（Profile）隔离存储于 `user_files/avatars/`，绝不写入 `collection.media` 或泄漏进 `.ankiaddon` 发行包。
  - **设置「关于」页精简重构与作者卡片焕新**（新增 [`frontend/public/creator-avatar.jpg`](frontend/public/creator-avatar.jpg) → [`web/creator-avatar.jpg`](web/creator-avatar.jpg)，改 [`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、[`frontend/src/i18n/translations.ts`](frontend/src/i18n/translations.ts)、14 份语言包与 [`tests/frontend/specs/render.spec.tsx`](tests/frontend/specs/render.spec.tsx)）：
    - 移除顶部与底部的重复版本号、重复反馈状态行、更新检测与技术栈矩阵，收敛为「版本标识 · 作者名片（gripet / 兴趣驱动 AI 产品建筑师） · 匿名统计原生开关（`.anki-switch`）」；作者外链栏支持「小红书主页」「GitHub 源码与反馈」「给本项目点赞（AnkiWeb）」固有弹性换行排版。
  - **卡片库工具栏「重置筛选」主题色强化与侧边栏导航去重**（改 [`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`frontend/src/components/layout/Sidebar.tsx`](frontend/src/components/layout/Sidebar.tsx)、[`tests/frontend/specs/libraryDefaultSort.spec.ts`](tests/frontend/specs/libraryDefaultSort.spec.ts)）：
    - 在卡片库存在激活筛选条件时将「重置筛选」升级为高辨识度 `.btn-primary` 主题色按钮；精简侧边栏与卡片库顶栏的「自定义学习」入口，统一收敛至首页今日学习主面板。
  - **首页今日进度圆环表盘精修**（改 [`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、[`tests/frontend/specs/dashboardRing.spec.ts`](tests/frontend/specs/dashboardRing.spec.ts)）：
    - 移除圆环内部 `completed / totalWorkload` 次级数字行，放大主百分比并利用 `text-box: trim-both cap alphabetic` 消除行框虚位与百分号偏心偏移；补齐内圈细刻度线、0% 任务起点锚点、`100%` 完成态成功绿配色、`prefers-reduced-motion` 与 `forced-colors` 适配。
  - **侧边栏左下角个人与节奏工具栏无框极简化**（改 [`frontend/src/components/layout/Sidebar.tsx`](frontend/src/components/layout/Sidebar.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、[`tests/frontend/specs/avatarProfile.spec.ts`](tests/frontend/specs/avatarProfile.spec.ts)）：
    - 移除「休假模式 / 进度减负」的冷灰伪分段开关外框与左下角冗余「设置」副行，将「休假」「减负」「设置」整合进底栏右侧单一 `role="toolbar" focusgroup="toolbar wrap"` 键盘漫游区，统一采用 `28×28` 透明无框细线幽灵图标（悬停或激活/预警状态时浮现柔和浅底与 6px 提示圆点；打开设置时仅轻量点亮齿轮图标）。

## [v1.6.9] - 2026-11-18

- **[Antigravity] 卡片库默认排序改为「最新添加」、首页进度圆环改为百分数展示、编辑器新增「清除格式」**：
  - **卡片库默认「最新添加」排序**（改 [`bridge/search_service.py`](bridge/search_service.py)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`tests/test_bridge.py`](tests/test_bridge.py)、[`tests/frontend/suite.ts`](tests/frontend/suite.ts)、新增 [`tests/frontend/specs/libraryDefaultSort.spec.ts`](tests/frontend/specs/libraryDefaultSort.spec.ts)）：
    - 后端 `search_cards` 在 `sortBy` 缺省或为空时默认采用 `"newest"` 并按 `-int(entry[0])` 预排序切片分页，保留显式 `"default"` 与其他排序模式；
    - 前端统一通过 `DEFAULT_LIBRARY_SORT = 'newest'`、`createEmptyLibraryState()` 与 `resetLibraryFilters()` 保持冷启动、切档、清空筛选与表头二次点击同步回归 `'newest'`，并同步修正 `hasActiveLibraryFilters` 与 `compareNewestCardIds` 纯数字 ID 比较逻辑。
  - **首页进度圆环百分数展示**（改 [`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`tests/frontend/suite.ts`](tests/frontend/suite.ts)、新增 [`tests/frontend/specs/dashboardRing.spec.ts`](tests/frontend/specs/dashboardRing.spec.ts)）：
    - 提取 `computeHeroProgressRing`，将中心主指标改为动画百分数 `{animatedProgressPct}%` 搭配 `{completed} / {totalWorkload}` 副行，完善 `0` 任务量与超 `100%` 边界处理，同步校准 `role="progressbar"` 的 `aria-valuenow` / `aria-valuemax` / `aria-valuetext` 与休假/同步状态表现。
  - **富文本编辑器新增「清除格式」**（改 [`frontend/src/components/quick-add/TowerWysiwygEditor.tsx`](frontend/src/components/quick-add/TowerWysiwygEditor.tsx)、[`frontend/src/i18n/translations.ts`](frontend/src/i18n/translations.ts)、`frontend/src/i18n/locales/*.ts`、[`tests/frontend/suite.ts`](tests/frontend/suite.ts)、[`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)、新增 [`tests/frontend/specs/editorClearFormat.spec.ts`](tests/frontend/specs/editorClearFormat.spec.ts)）：
    - 16 套语言词典新增 `editorToolClearFormat`；工具栏新增带 `<Tooltip variant="compact">` 的清除格式按钮（`clearFormatting` / `applyClearFormatting`），支持全选、跨块/局部选区与折叠光标，清理加粗/斜体/下划线/颜色/高亮/内联样式/标题格式并保留单步 Undo；同步保留图片、`.anki-io-wrap`、`.anki-cloze-pill`（含 `.anki-cloze-prefix` 的 `contenteditable="false"`）、`{{c1::...}}` 与 LaTeX 公式，导出纯函数 `stripFormattingFromHtml`。

## [v1.6.8] - 2026-11-17

- **[DeepSeek] 修复制卡成功提示：不再复用「添加至」按钮文案**（改 [`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts) 与 16 语言词典）：
  - 新增 `cardAddedToast`：成功后显示完成态文案「已添加 {count} 张卡片至「{deck}」」，与按钮的「添加至「{deck}」」明确区分；
  - 张数优先取后端 `createdCount`，反向卡等一次生成多张时也能正确显示；开发/离线回退路径按实际插入数量显示；
  - 连续制卡模式下同样在每次添加后显示该成功提示，不再出现「看起来什么都没发生」的错觉。
  - **验证**：`tsc --noEmit`、前端单元 141 项、Bundle 审计、Python 168 项、场景冒烟 705/705 + 前端静态审计 24/24、打包全绿。版本 1.6.7 → 1.6.8。

## [v1.6.7] - 2026-11-17

- **[DeepSeek] 新建卡片窗口新增「连续制卡」模式开关**（改 [`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`frontend/src/components/quick-add/TowerWysiwygEditor.tsx`](frontend/src/components/quick-add/TowerWysiwygEditor.tsx)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`bridge/router.py`](bridge/router.py)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`config.default.json`](config.default.json)、[`config.md`](config.md)、16 语言词典与 [`tests/test_bridge.py`](tests/test_bridge.py)/[`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
  - 弹窗**左下角**新增 `连续制卡` 开关（仅在新建卡片时显示，编辑已有卡片时隐藏）；状态持久化为配置项 `continuous_card_creation`，默认关闭。
  - 开启后，添加成功的卡片**不再关闭窗口**：自动清空题目/答案/附加字段并回到编辑态，**保留当前牌组、卡型与标签**（方便同一牌组连续录入、批量打标签），焦点自动回到题目输入框；顶部仍会显示「已添加至…」toast。
  - 关闭开关后恢复原有「添加后关闭」行为；编辑模式、取消/Esc、未保存确认逻辑不变；关闭后重新打开仍保留用户的开关选择。
  - 同时给查重请求加取消标记，避免连续制卡重置后上一张卡的异步查重结果回填到下一张卡。
  - **验证**：`tsc --noEmit`、前端单元 141 项、Bundle 审计、Python 168 项、场景冒烟 705/705 + 前端静态审计 24/24、打包全绿。版本 1.6.6 → 1.6.7。

## [v1.6.6] - 2026-11-16

- **[Antigravity] 修复第三方卡片模版在标准复习页、卡片库正反面与编辑预览的图标放大、边框变形、表格缩窄及背面溢出问题**（改 [`frontend/src/index.css`](frontend/src/index.css)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`frontend/src/utils/mathRenderer.ts`](frontend/src/utils/mathRenderer.ts)、[`tests/frontend/specs/mathRenderer.spec.ts`](tests/frontend/specs/mathRenderer.spec.ts) 与 [`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
  - **恢复原生模板默认基线与属性尺寸尊重**：在 `@layer base` 内为 `.anki-native-card`、`.library-card-title`、`.library-card-answer` 与 `.library-card-snippet-body` 还原浏览器默认 `border-style: none`、`img/svg` 的 `inline-block` 排列及 `img[height]` 的 `height: revert-layer; width: auto`，并在 `index.css`、[`ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx) 与 [`CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx) 将 `width: auto`、圆角、上下边距限定于未显式声明宽高属性的内容图片，避免 `<img width="15px">` 等小图标被拉伸或断行、单边竖线被 Tailwind Preflight 画成四边黑框；同时把表格 `width: auto !important` 限定为 `:not([width]):not([style*="width"])` 以保留 `<table width=100%>` 多栏布局。
  - **精准区分内联图标与实质媒体卡**：新增 `hasSubstantiveMediaPreview`，将宽高 ≤ 36px 的属性/内联小图标视作正文徽章而非大片媒体，防止纯文字词卡（如《托福绿宝书》）在卡片库误入 `.library-card--media` 相框模式。
  - **卡片库背面（`.library-card-answer`）溢出裁切与排布收敛**：补齐 `.library-card-answer` 的 `min-width: 0; overflow: hidden;` 及 `:has(img, .anki-io-wrap, table)` 上限（`max-height: 5.5rem`），防止翻转后的富文本背面越过底部分割线遮挡操作按钮，同时令表格与行内小图标保持单行内联对齐。

- **[Antigravity] 修复卡片库状态计数（如“已搁置”）作用域提示与实时同步**（改 [`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`tests/test_bridge.py`](tests/test_bridge.py)、[`tests/frontend/suite.ts`](tests/frontend/suite.ts) 与新增 [`tests/frontend/specs/libraryFacetSync.spec.ts`](tests/frontend/specs/libraryFacetSync.spec.ts)）：
  - **状态变更即时刷新与乐观同步**：抽取 `applyQueueFlagToLibraryCards` 统一更新卡片及同笔记兄弟卡的 `suspended`/`buried` 状态，并在切换至卡片库页签（`setActiveTab('library')`）且存在既有筛选数据时主动后台静默重拉，保证外部浏览器或复习页执行搁置/解除搁置后计数与列表即时对齐。
  - **多维筛选范围显式提示**：在卡片库状态下拉菜单通过 `hasNonStatusFilter` / `nonStatusScopeParts` 标注当前统计隶属的条件作用域（牌组/标签/难度/旗标/关键词），消除切换牌组或筛选后“全库与当前作用域数量差”造成的误解，升级版本至 `v1.6.6`。

## [v1.6.5] - 2026-11-16

- **[Antigravity] 修复首页打开全局搜索后关闭再重新打开仍保留上次搜索词的问题**（改 [`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/search/CommandPaletteModal.tsx`](frontend/src/components/search/CommandPaletteModal.tsx)、[`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)、新增 [`tests/frontend/specs/cmdkReset.spec.ts`](tests/frontend/specs/cmdkReset.spec.ts) 与 [`manifest.json`](manifest.json)）：
  - **开关状态统一清空与防抖请求防竞态**：在 [`setAppState`](frontend/src/stores/useAppStore.ts) 处理 `cmdKOpen` 开启与关闭转换时统一调用 `cancelPendingCmdKSearch()` 并重置 `EMPTY_CMDK_STATE`（`cmdKQuery`、`cmdKSelectedIndex`、`cmdKResults`、`cmdKCardStyles`、`cmdKFrontCardStyles`、`cmdKSearching`）；同时为 `searchCmdKDebounced` 增加递增序列号 `cmdKRequestSeq`，在关闭弹窗或输入清空后立即丢弃尚未返回的异步查询结果，避免残余关键词或过期搜索结果回填。
  - **平滑退场与重新打开聚焦**：[`CommandPaletteModal`](frontend/src/components/search/CommandPaletteModal.tsx) 在 `120ms` 关闭退场过渡期保留当次渲染快照避免结果页闪回引导页，并在再次打开时自动聚焦搜索输入框，升级版本至 `v1.6.5`。

## [v1.6.4] - 2026-11-16

- **[Antigravity] 移除主题色选择器中「推荐 / Recommended」标签并保留单元格防溢出约束**（改 [`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`frontend/src/components/design-system/DesignSystemView.tsx`](frontend/src/components/design-system/DesignSystemView.tsx) 与 [`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
  - **移除角标并保持全语种网格统一**：删除设置面板与设计系统页主题色色块上的 `officialBrandBadge` 标签，消除英文 `Recommended` 等长词条导致的拥挤或视觉割裂；同时保留 8 个色块按钮的 `w-full min-w-0 overflow-hidden` 与标签 `truncate` 约束（并将 `DesignSystemView` 窄列保持为 `grid-cols-2`），并在前端构建审计脚本更新 Item #51 守卫。

- **[Antigravity] 复习台现代 Web UI/UX 全面精修（保留牌面纸盒与正文排版不变）**（改 [`frontend/index.html`](frontend/index.html)、[`frontend/src/utils/themeTokens.ts`](frontend/src/utils/themeTokens.ts)、[`frontend/src/components/common/ThemeIllustrations.tsx`](frontend/src/components/common/ThemeIllustrations.tsx)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、[`frontend/src/i18n/translations.ts`](frontend/src/i18n/translations.ts)、[`frontend/src/i18n/locales/zh-TW.ts`](frontend/src/i18n/locales/zh-TW.ts)、[`frontend/src/i18n/locales/tr.ts`](frontend/src/i18n/locales/tr.ts)、[`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)、[`tests/frontend/specs/translations.spec.ts`](tests/frontend/specs/translations.spec.ts) 与 [`manifest.json`](manifest.json)）：
  - **顶栏结构、进度条与键盘工具栏**：将原生 `<progress>` 进场轨重定位至顶栏 `<header>` 底边框；将右上角控制项统一收纳为 `role="toolbar" focusgroup="toolbar wrap"`（并附带 `!('focusGroup' in HTMLElement.prototype)` 门控的 JS 键盘 roving tabindex 回退）；将高频低变动「兼容模式」开关移入 `Aa` 显示弹出层并采用 `role="switch"`。
  - **原生 Popover API + CSS Anchor Positioning 浮层体系**：音频、旗标与 `Aa` 显示浮层改用原生 `popover="auto"` + `popoverTarget` + `anchorName`/`position-area: block-end`（`@supports` 渐进增强配 `getBoundingClientRect()` JS 定位与 `@starting-style` 出入场动效），同步修复零音频队列仍高亮播放图标的状态问题。
  - **主舞台语义、统一底部 Dock 与微调对比度**：复习卡片舞台封装为 `<main>`；将“显示答案 / 四档评分 / 卡片信息”收拢进单一 `.reviewer-bottom-dock`，将“卡片信息”调整为低重心辅助胶囊（`.reviewer-meta-btn`），替换硬编码 `#8E8E93`/`#8E8E98` 为语义变量；为检查器标签改为可点击 `<button>` 并移除静态标签的 `tabIndex={0}`；校准浅色模式下 `emerald`/`amber`/`teal` 品牌色以达到 WCAG AA 白字对比度；补充 `<meta name="text-scale" content="scale" />`；角饰插画降低静息透明度、支持展开卡片信息时淡出与窄屏响应式隐藏；并将 `recallPrompt` 改为通用卡片提示语。
- **[Antigravity] 落地多档案配置隔离、插画模块拆分、休假连胜冻结提示与 Windows 打包安全加固**（新增 [`bridge/profile_config.py`](bridge/profile_config.py)、[`frontend/src/components/common/illustrations/`](frontend/src/components/common/illustrations/)、[`tests/test_profile_isolation.py`](tests/test_profile_isolation.py) 与 [`.gitattributes`](.gitattributes)，修改 [`__init__.py`](__init__.py)、[`frontend/src/App.tsx`](frontend/src/App.tsx)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`frontend/src/i18n/locales/*.ts`](frontend/src/i18n/locales/)、[`scripts/build_ankiaddon.py`](scripts/build_ankiaddon.py) 与 [`tests/test_release_safety.py`](tests/test_release_safety.py)/[`tests/test_card_safety_round3.py`](tests/test_card_safety_round3.py)/[`tests/scenarios/`](tests/scenarios/)）：
  - **按档案隔离运行时配置与切号重置**：通过 `profile_states[profile_key]` 隔离休假、救援回执、安全票据等用户态键，并在 `anki:profile-changed` 事件触发时重置前端与 WebView 本地状态；完善干净仓库打包（临时文件原子替换、`config.default.json` 清洗、`web/**` LF 行尾锁定）及首页休假冻结连胜多语种提示，升级版本至 `v1.6.4`。

## [v1.6.3] - 2026-11-15

- **[Antigravity] 修复二选一复习模式下「记得」按钮随主题色变色导致与「遗忘」撞色的问题**（改 [`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs) 与 [`manifest.json`](manifest.json)）：
  - **锁定评分按钮语义色彩**：将二选一评分栏中「记得（Good）」按钮从随主题色变化的 `--brand-soft` / `--brand-border` / `--brand-text` 改为与四档评分模式完全一致的固定语义成功绿 `--status-success-soft` / `--status-success`，彻底避免在赤陶粉（`rose`）或琥珀金（`amber`）等主题下「遗忘」与「记得」视觉混淆；并在静态审计套件新增守卫断言防止回归，升级版本至 `v1.6.3`。

## [v1.6.2] - 2026-11-15

- **[Antigravity] 实现 Anki 调度器过零 / 换日精确感知与新一天卡片智能浮现系统**（新增 [`bridge/day_rollover.py`](bridge/day_rollover.py)、[`tests/test_day_rollover.py`](tests/test_day_rollover.py)、[`tests/frontend/specs/dayRollover.spec.ts`](tests/frontend/specs/dayRollover.spec.ts)、[`tests/test_day_rollover_store.mjs`](tests/test_day_rollover_store.mjs)，修改 [`__init__.py`](__init__.py)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`bridge/review_service.py`](bridge/review_service.py)、[`bridge/router.py`](bridge/router.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/data/mockData.ts`](frontend/src/data/mockData.ts)、[`frontend/src/utils/localDate.ts`](frontend/src/utils/localDate.ts)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/App.tsx`](frontend/src/App.tsx)、[`frontend/src/components/dashboard/DashboardTipLine.tsx`](frontend/src/components/dashboard/DashboardTipLine.tsx)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/i18n/translations.ts`](frontend/src/i18n/translations.ts)、14 份 [`frontend/src/i18n/locales/*.ts`](frontend/src/i18n/locales/) 与 [`manifest.json`](manifest.json)）：
  - **调度器过零真相源与主动推进（消除原生 10 分钟盲区）**：以 `col.sched.today` 与 `col.sched.day_cutoff` 为准提供 `dayBoundary`（含 `rolloverHour` 与抗夏令时漂移的 `logicalDate`）；过点后由 `refresh_scheduler_if_needed()` 主动推进调度器，并通过 `DayRolloverTracker` 区分真正换日（`rollover`）与单纯改偏好时间（`schedule_adjusted`）。
  - **Qt + WebView + 休眠唤醒多通道监听**：宿主机注册 `day_did_change` / `focus_did_change` / `profile_will_close`、`QApplication.applicationStateChanged`、`day_cutoff + 2s` 单次精准定时器与 60s 守护定时器；前端同步维护浏览器端 `dayCutoff + 2s` 定时器（含防空转退避）与 `focus`/`visibilitychange` 节流检查。
  - **分场景无打扰刷新与跨日安全**：非复习态立即静默刷新并弹出温和提示；清卡完成页在次日就绪时切换为新日入口；复习中绝不强行换卡，显示顶部单行提示条并支持「立即切换今日队列」或当前卡评分落库后自动无缝合流今日新队列，同时修复了复习中同步队列忽略 `'all'` 范围与跨日 Undo 误覆写新日统计的问题，并让学习小贴士「今日不再显示」同步遵循 Anki 逻辑日，升级版本至 `v1.6.2`。

## [v1.6.1] - 2026-11-15

- **[Antigravity] 移除极黑（OLED）主题模式，并将「跟随系统（`auto`）」置为主题模式首选项**（改 [`config.default.json`](config.default.json)、[`config.md`](config.md)、[`__init__.py`](__init__.py)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`bridge/router.py`](bridge/router.py)、[`frontend/index.html`](frontend/index.html)、[`frontend/src/index.css`](frontend/src/index.css)、[`frontend/src/utils/themeTokens.ts`](frontend/src/utils/themeTokens.ts)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/App.tsx`](frontend/src/App.tsx)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`frontend/src/components/design-system/DesignSystemView.tsx`](frontend/src/components/design-system/DesignSystemView.tsx)、各视图与弹窗组件、16 语种词典、[`manifest.json`](manifest.json) 与相关单测/审计用例）：
  - **三档简化与系统跟随**：主题模式收敛为 `跟随系统 (auto)` · `浅色 (light)` · `深色 (dark)` 三档，其中 `跟随系统` 排在设置面板首位，并在按钮描述中动态展示当前系统外观解析结果（如 `随系统自动切换 · 当前浅色`）；默认模板 [`config.default.json`](config.default.json) 启用 `"theme": "auto"`。
  - **实时响应 OS 外观切换与原生防闪烁**：前端监听 `window.matchMedia('(prefers-color-scheme: dark)')` `change` 事件实时切换 `.dark` 类与 `<meta name="color-scheme">`，CSS `:root` 通过 `color-scheme: light dark` 与 `:has(> head > meta[name="color-scheme"])` 联动；Qt 宿主机初始化通过 `styleHints().colorScheme()` / 调色板 / `mw.pm.night_mode()` 匹配初始背景底色。
  - **旧配置平滑迁移与全端清理**：前后端统一新增 `_normalize_theme_mode` / `normalizeThemeMode`，历史配置中的 `"oled"` 自动迁移为 `"dark"`；全量移除 `.oled` CSS 样式块、组件 `oled` 分支及 16 国语言包 `themeOled*` 词条，升级版本号至 `v1.6.1`。

## [v1.6.0] - 2026-11-14

- **[Antigravity] 上线与 8 大官方主题色 1:1 绑定的艺术插画与温润纸感氛围系统**（改 [`frontend/src/utils/themeTokens.ts`](frontend/src/utils/themeTokens.ts)、[`frontend/src/index.css`](frontend/src/index.css)、[`frontend/src/App.tsx`](frontend/src/App.tsx)、[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/decks/DecksView.tsx`](frontend/src/components/decks/DecksView.tsx)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`frontend/src/components/layout/Sidebar.tsx`](frontend/src/components/layout/Sidebar.tsx)、[`frontend/src/components/stats/StatsView.tsx`](frontend/src/components/stats/StatsView.tsx)、[`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、16 语种词典、[`manifest.json`](manifest.json)，新增 [`frontend/src/components/common/ThemeIllustrations.tsx`](frontend/src/components/common/ThemeIllustrations.tsx) 并补充 [`tests/frontend/specs/themeTokens.spec.ts`](tests/frontend/specs/themeTokens.spec.ts)、[`tests/frontend/specs/render.spec.tsx`](tests/frontend/specs/render.spec.tsx) 单测）：
  - **配色即氛围（零额外排列组合开关）**：官方默认 `indigo`（经典蓝）严格维持零插画、纯白极简工作台与既有色值；其余 7 个主题色各自自动搭配专属插画与浅色护眼纸感：`emerald`→植物手账、`teal`→京都和纸（移除原红色十字印章纹样，改为极简朱砂圆月印）、`amber`→窗边咖啡馆、`rose`→橘猫伴读、`violet`→星夜天文台（深浅双模式皆宜）、`cyan`→云端纸飞机、`slate`→古典藏书阁。
  - **四处克制点位与完整保留连胜火苗**：仅部署于主页问候微景、牌组藏书票微章（支持 6 档 `deck.accent` 槽位）、复习页底部边饰、以及清卡完成仪式主画 / 空状态引导；Hero 区连胜火苗设计 100% 保持不动；设置页「主题色」卡片保持简洁，只在右上角保留当前流派小徽标并移除冗余底部说明框。
  - **跨界面纸感与全语种一致**：浅色画布、侧栏、复习台与数据卡片接入 `--bg-canvas` / `--bg-card` / `--bg-subtle` / `--border-subtle` CSS 变量并同步至 `<html data-accent>`，补齐全部 16 种语言译文，升级版本至 `v1.6.0` 并重新构建 `web/` 与 `.ankiaddon`。

- **[Antigravity] 全面更新 Windows 验版测试用例与沙盒冒烟守卫至 v1.5.9+ 基线**（改 [`tests/WINDOWS_HANDOFF.md`](tests/WINDOWS_HANDOFF.md)、[`tests/scenarios/smoke.py`](tests/scenarios/smoke.py)、[`tests/scenarios/README.md`](tests/scenarios/README.md)）：
  - **更新 [`tests/WINDOWS_HANDOFF.md`](tests/WINDOWS_HANDOFF.md)**：从过时的 `v1.4.66` 基线升级为 `v1.5.9+`，去除已于 `v1.5.4` 解决的 Windows 临时补丁提醒；补齐 Python `unittest`（150 项）、前端单测（126 项）、Analytics Worker 测试（19 项）、静态审计（24 项）、场景冒烟（705 项）与 Bundle 审计（Item #1–#49）的完整自动化命令与预期结果；将手工验收整合扩充为 **25 项**（A 组基础基线 7 项 + B 组 Windows QtWebEngine/防屏闪/中文 IME/事件防御 5 项 + C 组 v1.5.1–v1.5.8 表格/伴生 `(Cloze)`/灯箱/`Aa`/调试信息 6 项 + D 组 v1.5.9+ 统一浮层/英文同步胶囊/音频自动播放双开关/分体式朗读控制 4 项 + `media` 真音频 / `io-native` IO 只读 / `mixed` 七色旗标 3 项），补充 `power` 20k 压力测试、干净环境 `.ankiaddon` 打包校验注意项与 `r6` 报告模板。
  - **补齐 [`tests/scenarios/smoke.py`](tests/scenarios/smoke.py) 真实 Anki 集合回归断言（692 → 705 项，11 场景）**：新增 `get_preferences` 与 `preferences:save`/`roundtrip` 对 `autoPlayFrontAudio`、`autoPlayBackAudio`、`reviewStageWidth`、`reviewContentScale` 的字段与往返校验；新增 `debug-info` 对 `get_card_debug_info` 结构和 `runtime.configSnapshot` 的断言；新增 `media:audio-side-split` 对 `[sound:]` 拆入 `frontAudioFiles` 且不污染 `backAudioFiles` 的断言；新增 `exam` 场景 `editor:companion-cloze` 伴生 `(Cloze)` 派生与原卡型隔离断言，并同步更新 [`tests/scenarios/README.md`](tests/scenarios/README.md)。

- **[Antigravity] 新增学习卡片音频自动播放双开关设置与学习页快捷入口**（改 [`config.default.json`](config.default.json)、[`config.md`](config.md)、[`bridge/media_utils.py`](bridge/media_utils.py)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`bridge/router.py`](bridge/router.py)、[`bridge/review_service.py`](bridge/review_service.py)、[`bridge/search_service.py`](bridge/search_service.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/utils/reviewAudio.ts`](frontend/src/utils/reviewAudio.ts)、[`frontend/src/utils/cardDebugInfo.ts`](frontend/src/utils/cardDebugInfo.ts)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/reviewer/SandboxCardFrame.tsx`](frontend/src/components/reviewer/SandboxCardFrame.tsx)、16 语种词典、[`tests/test_bridge.py`](tests/test_bridge.py)，新增 [`tests/frontend/specs/reviewAudio.spec.ts`](tests/frontend/specs/reviewAudio.spec.ts) 并注册至 [`tests/frontend/suite.ts`](tests/frontend/suite.ts)）：
  - **Studio 全局「设置 → 答题设置」双开关**：新增 `auto_play_front_audio`（显示正面时自动播放，默认关闭）与 `auto_play_back_audio`（翻面显示答案时自动播放，默认开启）两个独立配置项与设置卡片；通过布尔规范化校验保证持久化和调试快照一致。
  - **正反面音频拆分与翻面回退规则**：后端新增 `split_card_side_audio` 区分 `frontAudioFiles` 与 `backAudioFiles`（同时兼容保留合并 `audioFiles` 并为沙盒提供 `sandboxQuestionAudioFiles` / `sandboxAnswerAudioFiles`），剔除 Cloze 隐藏挖空音频对正面的剧透以及 `{{FrontSide}}` 重复携带的题干音频；前端通过 `resolveAutoPlayAudioFiles` 实现「正面仅播正面」「翻面若无独立背面音频则回退重播正面音频」「多段 `[sound:]` 通过 `AVPlayer.play_tags` 顺序连播」，并在切换卡片、`startReview`、`answerCurrentCard` 等异步转换处加入会话纪元（epoch）防抖。
  - **学习页顶部快捷入口与模态快捷键隔离**：[`ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx) 顶栏将「朗读」与音频自动播放设置合并为一体式分体按钮（当前面有音频时展示 `[朗读 | ⚙]`，无音频时折叠为紧凑图标触发器），点开气泡可即时切换正面/背面开关、查看回退提示并一键跳转「设置 → 答题设置」；正面仅显示/朗读当前面所属音频；同步补齐 `settingsOpen || cmdKOpen || quickAddOpen` 键盘监听守卫，避免弹窗中按 `Esc` 误退出复习。

- **[Antigravity] 优化 Windows 端卡片编辑器（含挖空编辑）屏闪与合成重绘开销**（改 [`frontend/src/index.css`](frontend/src/index.css)、[`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`frontend/src/components/quick-add/TowerWysiwygEditor.tsx`](frontend/src/components/quick-add/TowerWysiwygEditor.tsx)、[`__init__.py`](__init__.py)，并补充 [`tests/test_general_fixes.py`](tests/test_general_fixes.py) 与 [`tests/frontend/specs/render.spec.tsx`](tests/frontend/specs/render.spec.tsx) 回归测试；待重新构建并按需要打包发布）：
  - **消除编辑弹窗全屏实时毛玻璃与合成层震荡**（[`CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`index.css`](frontend/src/index.css)）：移除卡片编辑弹窗全屏遮罩 `backdrop-blur-[6px]`、3 处不透明下拉弹出层 `backdrop-blur-xl` 与未保存确认层 `backdrop-blur-xs`，避免 Windows QtWebEngine/ANGLE 在 `contentEditable` 输入/选区变化时全屏重采样背景动画；`.ui-modal-panel[data-state="entered"]` 入场结束后由 `transform: translateY(0) scale(1)` 改为 `transform: none`，避免编辑器长期持有 GPU 变换层；同步扩展 `prefers-reduced-transparency: reduce` 覆盖 `.ui-modal-backdrop`。
  - **防抖选区工具栏与回流重载，保护 Windows IME 与挖空操作**（[`TowerWysiwygEditor.tsx`](frontend/src/components/quick-add/TowerWysiwygEditor.tsx)）：`updateActiveFormats()` 对 9 项激活状态字段做浅比较一致时直接复用 `prev`，阻止拖选文本或移动光标时每像素/每字符重复重渲染整条工具栏与 17 个 `<Tooltip>`；`useEffect([value, mediaBaseUrl])` 在回流值等于 `lastLoadedValueRef.current` 且 `mediaBaseUrl` 未变时直接短路，避免每次击键整树 `cloneNode` 序列化或覆盖 Windows IME 组合态下的 `innerHTML`。
  - **去掉卡片编辑器每次击键的全表查重与字段分区重挂载**（[`CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)）：用基于 `[libraryCards]` 缓存的 `libraryDupIndex` 映射替代每次击键 `libraryCards.filter(...)` 全量扫描；将 220ms `check_duplicate` IPC 监听键收敛到 `[normalizedFrontForDup, quickAddOpen, editingCardData?.noteId]`，纯加挖空/格式标签不改变纯文本时不再重复查询 SQLite；`isMultiFieldEdit` 字段分组改用初始字段非空状态 `isPrimarySectionField(k)`，防止输入首字或清空末尾字符时编辑器意外卸载重挂载。
  - **过滤 Windows QtWebEngine 冗余 `Resize` / `LayoutRequest` 几何重置**（[`__init__.py`](__init__.py)）：提取 `AnkiModernHost._sync_webview_rect`，在 `_sync_webview_geometry_and_focus` 与 `ResizeFilter.eventFilter` 中先比对 `webview.geometry()` 是否已为 `(0, 0, w, h)`，尺寸坐标未变化时跳过 `setGeometry(0, 0, w, h)`。

- **[Antigravity] 为统计 Worker 新增受密钥保护的实时看板 `/dashboard` 与汇总接口 `/v1/stats`**（改 [`scripts/analytics-worker/worker.js`](scripts/analytics-worker/worker.js)、[`scripts/analytics-worker/README.md`](scripts/analytics-worker/README.md) 与 [`tests/test_analytics_worker.mjs`](tests/test_analytics_worker.mjs)）。**仅服务端 Worker 改动，不改插件客户端、不进 `.ankiaddon`，需重新部署 Worker 并配置 `DASHBOARD_TOKEN` 后生效**：
  - **功能**：浏览器访问 `https://anki.63096039.xyz/dashboard` 即可查看 15 分钟/1 小时实时活跃、今日/昨日 DAU 对比、7/30 日活跃、90 天累计独立安装、每日 DAU 趋势图、国家地区、插件版本、操作系统、界面语言、时区偏移、热门功能与最近 15 条脱敏实时上报流，支持 30 秒自动刷新与深浅色自适应，零外部 CDN 依赖（国内直连无阻塞）。
  - **安全**：`/v1/stats` 强制校验 Worker Secret `DASHBOARD_TOKEN`（常量时间比较 `timingSafeEqual`，未配置时返回 503，错误/缺失返回 401 且不触发 D1 查询），响应带 `Cache-Control: no-store` 与 `X-Robots-Tag: noindex, nofollow`。
  - **验证**：[`tests/test_analytics_worker.mjs`](tests/test_analytics_worker.mjs) 扩充至 19 项（含 `/dashboard` HTML 内嵌脚本 `vm.Script` 语法校验、未配置 503、无/错密钥 401、合法密钥 200 汇总字段断言）。

- **[Antigravity] 匿名统计默认端点切换为 Cloudflare Worker 自定义域名 `anki.63096039.xyz`**（改 [`bridge/analytics_service.py`](bridge/analytics_service.py)、[`config.md`](config.md)、[`scripts/analytics-worker/README.md`](scripts/analytics-worker/README.md)、[`scripts/analytics-worker/wrangler.toml`](scripts/analytics-worker/wrangler.toml) 与 [`tests/test_analytics_service.py`](tests/test_analytics_service.py)）：
  - **原因**：原内置端点 `*.workers.dev` 在中国大陆绝大多数网络环境下被 DNS 污染/SNI 阻断，导致未开系统级代理的国内用户无法上报、D1 统计里 `CN = 0`。现已注册独立域名 `63096039.xyz`（与个人 NAS 域名隔离），并在 Cloudflare Worker 绑定自定义域 `anki.63096039.xyz`，实测国内直连正常。
  - **改动**：`DEFAULT_ENDPOINT` 更新为 `https://anki.63096039.xyz/v1/events`；同步更新配置文档与 Worker 部署文档；`test_builtin_endpoint_is_configured` 精确断言新默认端点，防止回退到 `*.workers.dev`。
  - **兼容**：Cloudflare 后台暂时保留原有 `*.workers.dev` 生产路由开关，确保已装旧版插件在升级前不中断上报（已由 `AnkiStudio/` UA 白名单挡住伪造写入）。

- **[Antigravity] 首页「学习小贴士」扩充至 40 条并按主题穿插排布**（改 [`frontend/src/content/learningTips.ts`](frontend/src/content/learningTips.ts)、[`tests/frontend/suite.ts`](tests/frontend/suite.ts)；新增 [`tests/frontend/specs/learningTips.spec.ts`](tests/frontend/specs/learningTips.spec.ts) 并重新构建 `web/`）：
  - **新增 20 条**：在保留原有 20 条的前提下，围绕「FSRS 评分与长期节奏」「卡片迭代与进阶制卡」「Anki Studio 功能工作流」三个方向补充 20 条中英文文案（如诚实点「遗忘」校准 FSRS、控制每日新卡配额、积压先停新卡、休假模式、轻量复习、简洁双按钮、活卡片修改、对比卡/例句/标签/正反双向/拼写核对卡、搁置关联卡与暂停顽固卡、点击图片放大灯箱、智能宽屏、旗标标记、卡片库按失误/熟记度排序、AnkiWeb 同步胶囊、真实记忆留存率）。
  - **文案与排布约束**：严格遵守「无快捷键教育、一句话直述、不用冒号小标题、不用分号、单行可控长度」，并将全部 40 条按主题在数组中穿插排列（不改 [`DashboardTipLine.tsx`](frontend/src/components/dashboard/DashboardTipLine.tsx) 轮播逻辑，相邻及首尾循环均不连续出现同分类）。
  - **单测守卫与验证**：新增 `learningTips.spec.ts` 守住条目数、唯一 ID、标点/长度/无快捷键约束及相邻异类排布；`tsc --noEmit`、`npm run build`、前端单元 109 项、Bundle 审计、前端静态审计 17 项、Python 142 项全部通过。

- **[WorkBuddy] 匿名统计端点加 User-Agent 白名单**（改 [`scripts/analytics-worker/worker.js`](scripts/analytics-worker/worker.js) 与同级 `README.md`；新增 [`tests/test_analytics_worker.mjs`](tests/test_analytics_worker.mjs)）。**不改插件运行时代码、不进 `.ankiaddon`，必须重新 `wrangler deploy` 才在线上生效**：
  - **起因**：`152.32.210.61`（中国香港 UCloud HK / AS135377，AbuseIPDB 6 次举报、2026-11-12 仍有 aggressive 扫描记录）对 `*.workers.dev` 统计端点异常访问。端点地址明文写在 public 仓库，而原 Worker **无鉴权、无限流、CORS `*`** —— 任何人构造 32 位 hex 的 `install_id` 就能往 D1 塞假事件；D1 又不存 IP，事后无法区分真假行。
  - **做法**：在解析 body / 打开 D1 batch **之前**校验 `User-Agent` 必须以 `AnkiStudio/` 开头、版本号非空、长度 ≤80，否则直接 403。插件自 v1.4.33 引入统计起就固定发 `AnkiStudio/<human_version>`（`git show 21cdad0` 核对过），**不挡任何已装用户，客户端零改动**。浏览器 JS 无法伪造 UA，所以 `Access-Control-Allow-Origin: *` 带来的跨站写入风险也一并堵住。UA 只比较不落库，「不存 IP / 不上报卡片内容」的披露不变。
  - **边界**：这挡的是**数据污染，不是流量** —— 扫描请求仍到达 Worker、仍消耗请求额度。要少挨打仍需限流 / WAF / 自定义域名。README 的验证 curl 同步补了 `-A`（否则现在会 403），并留了反向验证示例。
  - **验证**：新增 `node tests/test_analytics_worker.mjs`（14 项，data: URL 加载 Worker + mock D1，覆盖合法/旧版 UA、无 UA、curl、python-requests、Go、浏览器、空版本、前缀伪装、超长 UA、无效 install_id、OPTIONS 预检、GET 404）；Bundle 审计、Python 141 项、前端 96 项、`npm run build` 全绿，前端产物无 diff。

## [v1.5.10] - 2026-11-14

- **[Antigravity] 修复休假守护、连胜冻结统计与顺延坏卡容错逻辑漏洞**（改 [`bridge/deck_service.py`](bridge/deck_service.py)、[`bridge/vacation_service.py`](bridge/vacation_service.py)、[`tests/test_bridge.py`](tests/test_bridge.py)、[`tests/test_rescue_robustness.py`](tests/test_rescue_robustness.py)、[`manifest.json`](manifest.json)）：
  - **连胜与本周活跃天不再被冻结日注水**（[`bridge/deck_service.py`](bridge/deck_service.py)）：`current_streak` 与 `longest_streak` 改为用冻结日（且仅限历史/当日）**桥接**连续复习间隙但不累加天数，0 复习开启休假不再产生虚高连胜；`week_active_days` 仅统计真实复习天（`count > 0`）。
  - **真实复习不被冻结状态掩盖**（[`bridge/deck_service.py`](bridge/deck_service.py)）：热力图单元格仅在 `count == 0` 且处于 `frozen_dates` 时设置 `isStreakFrozen = True`，若当天存在真实复习则正常渲染复习数量、正确率与热度色阶。
  - **提前结束休假回收未消耗冻结日期**（[`bridge/vacation_service.py`](bridge/vacation_service.py)）：`end_vacation()` 在非自然到期（`reason != "auto_expired"`）提前结束时，从 `vacation_state.frozen_dates` 与 `vacation_frozen_dates` 中移除 `>= today` 的未消耗冻结日（保留 `< today` 的已过休假记录），防止反复开启 30 天休假并立即结束来白嫖未来冻结日。
  - **休假顺延复习卡容错过滤异常卡片**（[`bridge/vacation_service.py`](bridge/vacation_service.py)）：`_shift_due_cards()` 在调用 `col.sched.set_due_date` 前先经 `_filter_schedulable_cids` 剔除不可读/越界卡片，避免单张异常卡片导致整批顺延静默归零。
  - **回归验证**：新增 `test_43`、`test_44` 与 `test_vacation_shift_due_cards_skips_unreadable_cards`；`manifest.json` 同步升级至 `1.5.10` 并重新打包 `.ankiaddon`。

## [v1.5.9] - 2026-11-14

- **[Antigravity] 修复英文界面顶栏同步胶囊（`SyncStatusPill`）字母下沉部被裁切显示不全的问题**（改 [`frontend/src/components/dashboard/SyncStatusPill.tsx`](frontend/src/components/dashboard/SyncStatusPill.tsx)、[`tests/frontend/specs/render.spec.tsx`](tests/frontend/specs/render.spec.tsx)）：
  - **原因**：同步状态文本外层容器带有 `overflow-hidden` 且子文本行使用 `leading-none`（`line-height: 1`）并缺乏 `whitespace-nowrap`，英文模式下 `Last synced · 1m ago` 中的小写字母下沉部（`y`、`g` 等）与拉丁变音字符超出 `1em` 行盒下沿时会被容器底边齐平裁掉。
  - **修复**：移除文本容器的 `overflow-hidden` 裁切约束，统一改为 `leading-[1.4]`、`whitespace-nowrap` 与适度垂直留白 `py-0.5`，并在外层触发按钮与刷新图标组补充 `shrink-0` / `whitespace-nowrap`；补充 `SyncStatusPill` 英文态 SSR 回归单测。

## [v1.5.8] - 2026-11-14

- **[Antigravity] 修复挖空卡片在编辑器初开预览、学习模式胶囊样式及兼容模式沙盒下的全链路一致性问题**（改 [`frontend/src/index.css`](frontend/src/index.css)、[`frontend/src/utils/mathRenderer.ts`](frontend/src/utils/mathRenderer.ts)、[`CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`SandboxCardFrame.tsx`](frontend/src/components/reviewer/SandboxCardFrame.tsx)、[`bridge/media_utils.py`](bridge/media_utils.py)、[`bridge/review_service.py`](bridge/review_service.py)、[`bridge/search_service.py`](bridge/search_service.py)、[`bridge/edit_service.py`](bridge/edit_service.py) 与单测 [`mathRenderer.spec.ts`](tests/frontend/specs/mathRenderer.spec.ts) / [`test_bridge.py`](tests/test_bridge.py) `test_38`）：
  - **修复学习模式挖空胶囊样式缺失与非当前序号间隙错位**：后端 [`media_utils.py`](bridge/media_utils.py)、[`review_service.py`](bridge/review_service.py) 与 [`search_service.py`](bridge/search_service.py) 原先拼入 Tailwind v4 未扫描的任意十六进制类名（`bg-[#5E5CE6]/25`、`text-[#8684FF]`、`bg-[#28CD41]/20`、`text-[#32D74B]`、`text-[#5E5CE6]`），导致编译产物 `web/assets/index.css` 缺失对应样式，复习正面 `[...]` 退化为黑框白底、背面挖空无绿色高亮，且非当前序号（如 `c2`）误套 `px-1.5` 造成文字前多出空隙。现统一在 [`index.css`](frontend/src/index.css) 定义全局语义类 `.anki-cloze-question` / `.anki-cloze-answer` / `.anki-cloze-lib` / `.cloze-inactive`（并补齐暗黑/OLED 模式下 `.anki-native-card` 白纸底高对比度覆盖），前后端渲染与卡片库完全同源。
  - **修复编辑器未修改前预览（`!hasChanges`）挖空直接剧透问题**：[`CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx) 从卡片库打开含挖空的卡片但尚未编辑时，不再走静态 `editingCardData.frontHtml` 分支（会泄露答案且不支持 `c1|c2` 切换与答案页揭晓），仅只读 Image Occlusion 与非挖空自定义卡型保留原生静态预览；含文本挖空卡片统一走实时 `previewCardContent` 渲染并扫描扩展字段中的挖空序号。
  - **兼容模式沙盒默认 `.cloze` 样式与遗留普通卡型兜底**：[`SandboxCardFrame.tsx`](frontend/src/components/reviewer/SandboxCardFrame.tsx) 在 `#anki-model-css` 之前注入兼容明暗主题的默认 `.cloze` / `.cloze[data-cloze]` / `.cloze-inactive` 样式（伴生 `Basic (Cloze)` 等原模板缺 `.cloze` 规则时亦能清晰高亮，同时保留第三方卡型覆盖能力）；[`render_sandbox_card_sides`](bridge/media_utils.py) 对尚未迁移的遗留普通卡型中的字面 `{{cN::...}}`（跳过 `<script>`/`<style>`/IO）在兼容模式中渲染为原生 `.cloze` 跨度。
  - **新建挖空优先选用原生 `Cloze` 卡型**：[`edit_service.py`](bridge/edit_service.py) 默认预设新建挖空时优先匹配非伴生原生 `Cloze` 卡型。

- **[Antigravity] 普通卡型添加挖空时自动派生配套 `(Cloze)` 卡型并完整保留自定义模板样式**（改 [`bridge/edit_service.py`](bridge/edit_service.py)、[`bridge/media_utils.py`](bridge/media_utils.py)、[`bridge/review_service.py`](bridge/review_service.py)、[`bridge/search_service.py`](bridge/search_service.py)、[`bridge/router.py`](bridge/router.py)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts) 与 [`tests/test_bridge.py`](tests/test_bridge.py) `test_37`）：
  - **后端配套 `(Cloze)` 卡型转换（不破坏同卡型其他普通笔记）**：当用户在自定义普通卡型（`model.type == 0`）的编辑保存（`update_card_inline`）或新建（`quick_add`）中加入了 `{{cN::...}}` 挖空语法（排除图片遮挡指令），后端按原卡型 `M` 的全部字段与 CSS 创建或复用同名配套挖空卡型 `M (Cloze)`（`type == 1`），把含挖空的字段引用改写为 `{{cloze:...}}`、展开 `{{FrontSide}}` 并确保正背面均合法可渲染，再通过 `col.models.change_notetype_of_notes` 仅迁移当前单条笔记，原卡型下其余普通笔记零改动；多模板转挖空后多余的旧模板空卡一并清理（`remove_cards_and_orphaned_notes`）并回传存活 `cardId`。
  - **自定义挖空模板样式与挖空胶囊双保留**：[`review_service.py`](bridge/review_service.py) 不再对挖空卡跳过 `card.render_output()`（恢复沙盒兼容模式输出），并对非原生白板 `Cloze` 的自定义挖空卡型走原生模板渲染 + 作用域 `.anki-native-card` CSS 包装，同时通过 `split_native_cloze_answer` 拆分正背面以避免空背面或无 `<hr id=answer>` 时的重复渲染，并用 `style_native_cloze_spans` 为挖空跨度注入 Studio 挖空胶囊样式；[`search_service.py`](bridge/search_service.py) 同步保留卡片库正面的自定义包装结构与胶囊样式。
  - **保存即生效与沙盒配置联动**：[`BridgeRouter.action_update_card_inline`](bridge/router.py) 在卡型转换后自动同步 `sandbox_notetype_ids` 并随响应返回最新序列化的 `reviewCard`、`libraryCard`、`cardStyles`/`cardFrontStyles`；[`useAppStore.ts`](frontend/src/stores/useAppStore.ts) 支持 `/\{\{c\d+::/i` 任意序号识别、乐观挖空胶囊格式化、权威响应无缝覆盖队列/卡片库状态及转换后刷新 `get_note_types`。
  - **验证**：真实 Anki 26.x `Collection` E2E（单模板带/不带背面、双模板正反面卡清理空卡、`quick_add` 复用配套卡型）、Python `unittest` 143 项、前端 `tsc --noEmit` + 109 项单测、Bundle 审计与前端静态审计。

- **[Antigravity] 学习模式复杂卡片与思维导图清晰度三层正交增强**（改 [`ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`SandboxCardFrame.tsx`](frontend/src/components/reviewer/SandboxCardFrame.tsx)、[`SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`bridge/router.py`](bridge/router.py)、16 份语言包与 [`tests/test_bridge.py`](tests/test_bridge.py)；新增 [`ReviewerImageLightbox.tsx`](frontend/src/components/reviewer/ReviewerImageLightbox.tsx)）：
  - **第一层（思维导图/大图灯箱）**：放宽正背面图片内联限高为随画幅与倍率动态计算的 CSS 变量 `--reviewer-img-max-h` / `--reviewer-io-max-h`；单击卡片内任意图片、`.anki-io-wrap`（图片遮挡）或兼容沙盒 iframe 内的非交互图片即可打开全屏无极缩放漫游灯箱（以光标为中心的 `75% ~ 500%` 滚轮缩放、左键拖拽漫游、双击 `100%/225%` 切换、`Esc` 关闭），同时防止双击图片误跳卡片编辑器。
  - **第二层（刚性骨骼 + 双维解耦）**：顶部导航栏与底部 `560px × 58px` 答题坞保持固定占位绝不重叠，仅对中间可滚动舞台应用「卡片画幅宽度」（`智能宽屏 580/840px`、`标准 580px`、`宽屏 840px`、`超宽 1120px`）与「流式内容缩放」（`90% / 100% / 115% / 130% / 150%`），并同步穿透兼容模式 iframe 内部 `#qa`（`ResizeObserver` 自适应重算高度，上限提升至 `4200px`）。
  - **第三层（现场 `Aa` 快捷胶囊 + 恢复默认 + 设置同步）**：复习顶栏新增 `Aa` 视图调节弹窗，支持 `A- / % / A+` 实时缩放、画幅切换、一键「恢复默认（`100% · 智能宽屏`）」及 `Cmd/Ctrl + =/-`、`Cmd/Ctrl + Shift + 0` 快捷键（保留 `Cmd/Ctrl + 0` 原生清除旗标快捷键），并在设置 →「答题设置」与后端持久化对齐。

- **[Antigravity] 卡片详情抽屉内新增「复制调试信息」功能（排查挖空/模板/渲染异常）**（新增 [`CopyDebugInfoButton.tsx`](frontend/src/components/common/CopyDebugInfoButton.tsx)、[`cardDebugInfo.ts`](frontend/src/utils/cardDebugInfo.ts) 与 [`cardDebugInfo.spec.ts`](tests/frontend/specs/cardDebugInfo.spec.ts)；改 [`review_service.py`](bridge/review_service.py)、[`router.py`](bridge/router.py)、[`clipboard.ts`](frontend/src/utils/clipboard.ts)、[`pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、16 份语言包、[`test_bridge.py`](tests/test_bridge.py) 与 Bundle 审计 Item #47）：
  - **入口收敛在 `•••` 内**：遵循主界面克制原则，不在复习顶栏或编辑器主栏默认暴露 Debug 图标；仅当点击复习页右上角「`•••`（卡片信息）」打开右侧详情抽屉时，在底部操作区提供次级「复制调试信息」按钮，点击后给出 2 秒绿色对勾状态与 Toast 提示，用户可直接粘贴给开发者。
  - **后端底层透视（`get_card_debug_info`）**：直接读取 Anki `card` / `note` / `note_type()`，输出 `modelType`（区分 `0 Standard` 与 `1 Cloze`）、`activeTemplate` 的原始 `qfmt`/`afmt`、`modelCss`、`card.render_output()` 原生正背面输出、`sandboxNoteTypeIds` 与运行环境（Studio/Anki/Qt/Python/OS 版本及 `patchHealth`）；同步扫描原始字段中的零宽/不可见字符（如 `U+200B`）与「`Standard` 卡型 + `{{cN::...}}` 挖空语法 / 缺少 `{{cloze:...}}` / 未闭合挖空」等异常并汇总在报告顶部 `[Summary]` 与 `[Anomaly Checks]`。
  - **剪贴板保真**：为 [`copyTextToClipboard`](frontend/src/utils/clipboard.ts) 增加可选 `{ stripHtml?: boolean }` 参数（现有调用保持默认剥离纯文本不变，调试信息传 `stripHtml: false` 完整保留 `<span class="cloze">` 等 HTML 标签、模板代码与原始字段），并仅折叠超长 inline `base64` 数据流以避免聊天软件吞字。

## [v1.5.7] - 2026-11-13

- **[DeepSeek] 补漏：卡型下拉里还留着「Image Occlusion」，等于绕过了只读策略**（改 [`imageOcclusionPolicy.ts`](frontend/src/utils/imageOcclusionPolicy.ts)、[`CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、16 份语言包的 Cloze 预设描述；新增 4 项单测 + Bundle 审计 Item #46）：
  - **用户截图发现**：v1.5.6 关掉遮挡编辑器后，「新建卡片 → 选择卡型」下拉里仍能看到并选中 `Image Occlusion`（5 字段）。它来自 `get_note_types` → `col.models.all()`，是一条和遮挡编辑器完全独立的建卡路径 —— 选中它照样能建出 IO 笔记，等于从侧门绕过了 `IMAGE_OCCLUSION_AUTHORING_ENABLED`。**上一轮只收口了 5 个专用入口，漏了这个通用入口，是我的疏忽。**
  - **修法一（展示层）**：`get_note_types` 的结果在喂给下拉前过滤掉 IO 卡型。判别 `isImageOcclusionNoteType(name, fields)` 走双信号 —— 名字是 `Image Occlusion`（大小写/空格不敏感），**或**字段同时含 `Occlusion` + `Image`。只按名字会在 Anki 把内置卡型名本地化时漏掉，只按字段又不够直白，两个一起最稳。**只过滤前端展示，不改后端返回值**（`get_note_types` 还有别的调用方，且显示链路需要知道卡型信息）。
  - **修法二（提交层兜底）**：`isIoModelSelected` 用当前卡型的字段集合（`frontFieldName` + `backFieldName` + `additionalFields` 键）再判一次，`canSubmit` 与 `handleSubmit` 都加护栏 —— 即使有残留的旧选中项或将来又冒出一条新入口，也写不出 IO 笔记。
  - **顺手清掉过时文案**：Cloze 预设描述原本写「支持多处挖空与图片遮挡」（英文 `or draw Image Occlusion masks`），16 份字典里都还承诺着这个已下线能力，一并改成只讲多处挖空。Item #33 的键与占位符一致性仍通过。
  - **验证**：拿真实 collection 跑 `EditService.get_note_types()` 得到 6 个卡型（Basic ×4 / Cloze / Image Occlusion），喂给判别器 → **只过滤 Image Occlusion，其余 5 个一个没误伤**，下拉里 >2 字段的可见项只剩 `Basic (optional reversed card)`。前端单元 96 → **100 项**（新增按名/按字段/本地化名/普通卡型不误伤/null 安全 4 项）；Bundle 审计新增 **Item #46**，负向对照把过滤那行去掉立刻报红，还原转绿；Item #45 的提交兜底断言同步更新。
  - **门禁**：`tsc --noEmit` 干净、前端单元 100 项、Bundle 审计、Python 141 项、前端静态审计 17/17，全绿。版本 1.5.6 → 1.5.7。

## [v1.5.6] - 2026-11-13

- **[DeepSeek] 产品决定：图片遮挡改为「只显示、不创建、不编辑」**（新增 [`utils/imageOcclusionPolicy.ts`](frontend/src/utils/imageOcclusionPolicy.ts)；改 [`CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、16 份语言包；新增 [`tests/frontend/specs/imageOcclusionPolicy.spec.ts`](tests/frontend/specs/imageOcclusionPolicy.spec.ts) 7 项 + Bundle 审计 Item #45；Item #38 同步改口径）：
  - **为什么下线**：上一轮实测确认，Studio 的编辑器固定产出「整图一组」的笔记，而 Anki 原生支持多组 + 两种遮挡模式。继续提供编辑入口只有两个结局 —— 要么摆一个实际不起作用的模式开关，要么在「重新编辑」时把原生的多组笔记静默压扁成一组（数据损失）。而且编辑器画框时仍按 `maxCloze+1` 顺序编 c1/c2/c3、预览按多组渲染，落库却全写 c1，**预览与成品本来就不一致**。与其半吊子，不如把建卡与改卡完整交回 Anki 原生编辑器，Studio 专注显示。
  - **关掉的是什么**：`IMAGE_OCCLUSION_AUTHORING_ENABLED = false` 一处策略常量，把 5 个创建/编辑入口全部收口 —— 富文本工具栏的「图片遮挡」按钮（本来就是 `onOpenImageOcclusion` 存在才渲染）、正面字段的遮挡入口、附加字段的逐字段入口、遮挡摘要卡上的「重新编辑 / 移除」、遮挡编辑器弹窗本身；`canSubmit`、`saveCardEdits` 字段回填、`quickAddCard` 的 `imageOcclusion` 载荷也一并加同样的护栏，连残留状态都写不回去。
  - **保留的是什么**：**没有删解析与渲染能力**。`media_utils.render_native_image_occlusion`（含 v1.5.3 的 `oi` 模式还原）、`restore_rendered_io_rects` / `restoreRenderedIoRects`、`mathRenderer` 的遮罩色块、`review_service` 的 `card.ord + 1` 定位、`search_service` 的卡片库/Cmd+K 路径全部原样保留。复习、卡片库、Cmd+K、预览仍能正确显示 Anki 原生做出来的两种模式与多组笔记。`ImageOcclusionEditorModal.tsx` 里的纯函数（`buildNativeOcclusion` 等）也保留，作为格式知识库并继续被单测守着 —— **关的是 UI 入口，不是格式理解**。
  - **只读态的交互**：打开一张已有的遮挡卡时，弹窗**默认落在预览态**（看到的是卡片而不是一串 `{{c1::image-occlusion:rect:...}}` 原始指令），顶栏显示「当前不支持图片挖空卡片编辑」+「仍可预览与复习；修改遮罩/分组/模式请在 Anki 原生编辑器中打开」，隐藏「返回编辑」切换与保存按钮，Esc 改为直接关闭弹窗。`handleSubmit` 另有兜底 `return`，任何漏掉的入口也写不回去。
  - **判别必须准**（这是最容易误伤的地方）：`isImageOcclusionNote()` 只认三类结构化信号 —— ① 字段名同时含 `Occlusion` 和 `Image`（大小写/空格不敏感）；② 任一字段值含原生指令 `image-occlusion:rect:` 等；③ 已渲染 HTML 含 `.anki-io-wrap`。**故意不做「正文里出现 image occlusion 就算」的模糊匹配**，否则一张正文讨论这个术语的普通卡会被误锁成只读。
  - **i18n**：新增 `ioEditUnsupportedTitle` / `ioEditUnsupportedSub` 两个键，ZH-CN + EN + 14 个懒加载语言包共 **16 份字典全部补齐**；Item #33 的键与占位符一致性守卫通过。
  - **验证**：① 用真实 collection 跑 `SearchService._serialize_library_card` 导出一张 IO 卡和一张**正文故意写到 "image occlusion"** 的 Basic 卡，喂给 TS 判别器 —— `true` / `false`，在真实后端数据上不误伤。② `tsc --noEmit` 干净、前端单元 **96 项**（84→89→96）、Bundle 审计（Item #33/#38/#43/#44/#45）、Python 141 项、前端静态审计 17/17。③ Item #45 负向对照：把提交兜底那行 `readOnlyImageOcclusion ||` 去掉，守卫立刻报红，还原后转绿。
  - 版本 1.5.5 → 1.5.6。


## [v1.5.5] - 2026-11-13

- **[DeepSeek] 修：应用遮挡后点「预览」整块空白**（改 [`CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)；新增 [`tests/frontend/specs/occlusionPreview.spec.ts`](tests/frontend/specs/occlusionPreview.spec.ts) 5 项 + Bundle 审计 Item #44）：
  - **根因不在渲染，在取数**。`previewCardContent` 里 `rawQ` / `rawA` 一律取自 `front` / `back` 两个输入框字符串。但遮挡卡的正文根本不在这两个字段里 —— 用户一个字都没往输入框写（截图里「背面」是空的），图片与遮罩全挂在 `ioPayload` 上（`Occlusion` 指令 + `Image` 字段）。于是 `rawQ.trim()` 为假，渲染分支直接落到「输入正面问题或词条…」的占位文字；翻到答案侧又因为 `rawA` 为空而只剩分隔线。看起来就是一块白板。
  - 线索其实早就在代码里：`hasBlockMarkup` 的正则本来就含 `anki-io-wrap`，答案侧占位判断也专门写了 `!front.includes('anki-io-wrap')` —— 说明这条路径当初是按「预览 HTML 会流进 `rawQ`」设计的，只是 v1.5.1 把编辑器改成产出原生 IO 笔记后，`previewHtml` 只喂给了 `ImageOcclusionEditorModal` 的「重新编辑」（`initialFrontHtml`），**从没接到预览舞台**。
  - **修法**：`previewCardContent` 优先取 `ioPayload.previewHtml` 作为正面内容源，仍走原有的 `renderMathAndRichHtml` —— 这个渲染器本来就会按 `maskClozeAsQuestion` 把 `{{c1::label}}` 换成「问题态琥珀遮罩 / 答案态绿框揭晓」，所以一行取数改动就同时修好了两面。答案侧的空内容占位在 `ioPayload` 存在时也一并抑制（此时「翻面」这件事由同一份 HTML 从遮罩变揭晓来表达，不需要也不该再补一块空白答案区）。
  - **验证**：用 esbuild 把 `buildNativeOcclusion` + `renderMathAndRichHtml` 打进 IIFE，喂真实的三遮罩 payload，把生成的问题态/答案态 HTML 在无头 Chrome 里 1:1 复现预览舞台并截图 —— 问题态是三块不透明琥珀「? #1」盖住底图，答案态是三块绿色描边「#1」露出底图，标题与图片都在，没有裸 `{{c1::}}` 灰字、没有空白。
  - **测试**：前端单元 84 → **89 项**（新增 `occlusionPreview.spec.ts`：previewHtml 结构、问题态色块、答案态揭晓、`hide-one` 下非本题遮罩 `opacity:0`、普通卡片不受影响）；Bundle 审计新增 **Item #44** 钉住取数链路，**负向对照**把 `ioPreviewHtml` 改回空串后守卫立刻报红，还原后转绿。
  - **验证门禁**：`tsc --noEmit` 干净、前端单元 89 项、Bundle 审计（含 Item #43/#44）、Python 141 项、前端静态审计 17/17，全绿。版本 1.5.4 → 1.5.5。

- **[DeepSeek] 概念澄清（不改代码）：1 张卡 vs N 张卡不是「和 Anki 冲突」，是同一条规则下的两种配置**。详见本轮对话结论；这里把实测数据留档：
  - 原生 `Image Occlusion` 卡型只有 **1 个卡片模板**（`templates: [('Image Occlusion', 0)]`）、5 个字段 `Occlusion/Image/Header/Back Extra/Comments`。**不存在「自带两套卡片」**。
  - 卡数 = **`Occlusion` 字段里不同 ordinal 的个数**，与遮挡模式无关。实测：`c1` 重复 3 次 → **1 张卡**；`c1/c2/c3` → **3 张卡**；单个遮罩 → 1 张卡。
  - Anki 自带编辑器（`_aqt/data/web/sveltekit/_app/immutable/chunks/ma7HtDcV.mjs` 的 `Wa()`）给每个**未分组**的新形状分配一个新 ordinal（`o===void 0 → o=s,s++`），所以原生默认是「N 个矩形 = N 张卡」；只有框选后 `toGroup()` 把一组形状统一成 `Math.min(...ordinals)` 才会合成一张卡。
  - 我们全部写 `c1`，等价于「默认把用户画的所有框归到一组」——**是 Anki 原生支持的合法配置，不是另起一套逻辑**。之前改成 1 张卡是为了满足「一个笔记 = 一张卡」，在当时那套 Cloze 实现里 3 个框确实产出 3 张重复卡。
  - **代价（必须说清）**：只有一组时，「隐藏全部 / 仅隐藏当前提问框」这两个模式在最终卡片上**画面相同**（没有别的组可以「一起盖住」）。实测 `oi=1` 与不写 `oi` 的正面 HTML 确实不同（`data-occludeInactive="1"` 出现 3 次 vs 0 次），但没有第二组可遮挡，肉眼无差别。所以 v1.5.3 修好的 `oi` 开关在**当前单组设计下没有可观察效果**；它要在 ≥2 组（≥2 张卡）时才真正生效。这是「1 张卡」这个决定的连带影响，不是回归。


## [v1.5.4] - 2026-11-13

> 本版对**已装用户的运行时体验**只有第一条（学习统计页入场动效）；其余为注释修正与测试/构建工具链修复，`tests/` 与 `scripts/` 都不进 `.ankiaddon`。

- **[DeepSeek] 学习统计页加上卡片库同款入场动效**（改 [`StatsView.tsx`](frontend/src/components/stats/StatsView.tsx)、[`index.css`](frontend/src/index.css)；`tests/test_frontend_bundle.mjs` 新增 Item #43 守卫）：
  - **做了什么**：把卡片库 Gallery 的「错峰淡入 + 轻微上浮」搬到学习统计页的 6 块面板上 —— 每块延迟 28ms 依次进场，时长 260ms、缓动 `cubic-bezier(0.22, 1, 0.36, 1)`，与卡片库完全一致。
  - **顺便消掉一处重复**：原本关键帧与规则叫 `@keyframes library-card-enter`，只有卡片库在用。既然要跨页面复用，把关键帧改成中性名 `ui-stagger-enter`，规则写成 `.library-card-enter, .stats-panel-enter` 共用同一条 `animation` 声明 —— 只留一个真值来源，以后调手感不会出现「改了卡片库、统计页没跟上」。`.library-card-enter` 这个类名本身保留，`LibraryView` 与它的 `animationDelay` 不用动。
  - **错峰上限沿用 12 档**：`Math.min(index, 12) * 28`。统计页只有 6 块，实际延迟 0 / 28 / 56 / 84 / 112 / 140ms，最后一块 400ms 内全部落位。
  - **`fill: backwards` 是关键**：有 `animationDelay` 时，元素在延迟期间就停在 `from` 态（opacity 0、下移 7px），不会先闪一下完整内容再重播；动画结束后 fill 撤回成 `transform: none`，也不干扰面板内已有的 hover / tooltip 层。
  - **`prefers-reduced-motion: reduce` 下关闭**，与卡片库同规则。
  - **验证（三层，全部实测）**：
    1. **计算样式**：无头 Chrome 读 `getComputedStyle`，`library-card-enter` 与 `stats-panel-enter` 都解析到 `ui-stagger-enter` / 0.26s / `backwards` / 同一条 cubic-bezier；内联延迟分别回报 `0s`、`0.028s`、`0.14s`。
    2. **按时间点采样**（Web Animations API 把进度钉死，不信虚拟时钟）：`t=0` 六块全在 `opacity 0 / translateY 7px`；`t=130ms` 出现干净阶梯 `0.96 → 0.91 → 0.81 → 0.62 → 0.29 → 0.00`（最后一块还没起步）；`t=400ms` 六块全部 `opacity 1 / transform none`。
    3. **截图对照**：固定 `currentTime=130ms` 截出明显的三级淡入梯度；固定 `400ms` 截出完整对齐的 2 列栅格，无残留淡出或位移。（第一次用 `--virtual-time-budget` 抓拍得到一张「只剩一块」的假象，是虚拟时钟跟 CSS 动画不同步的伪影，换成冻结 `currentTime` 才可信 —— 记一笔，别再被它骗。）
  - **测试**：新增 Item #43，断言「统计页至少 6 块面板挂了 `stats-panel-enter`」「错峰常量是 28ms」「CSS 里 `@keyframes ui-stagger-enter` 存在」「共用选择器与 `animation` 声明绑在一条规则里」「`prefers-reduced-motion` 下同选择器 `animation: none`」。**负向对照跑过**：把 `.stats-panel-enter` 从共享选择器里摘掉，守卫立刻报 `[AUDIT CHECK FAILED] Item #43`；恢复后转绿。（第一版守卫用宽松正则只查选择器，被 `prefers-reduced-motion` 里那对同名选择器蒙过去了 —— 改成「选择器 + 动画声明」绑定的整串匹配才真正咬得住。）
  - **验证门禁**：`tsc --noEmit` 干净、前端单元 84 项、Bundle 审计（含新 Item #43）、Python 141 项，全绿。版本 1.5.3 → 1.5.4。

- **[DeepSeek] 修掉 Windows 验版报告点出的 4 个跨平台缺陷**（改 [`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)、[`tests/test_card_safety_round3.py`](tests/test_card_safety_round3.py)、[`scripts/build_ankiaddon.py`](scripts/build_ankiaddon.py)、8 个测试模块的导入头部；新增 [`tests/_addon_bootstrap.py`](tests/_addon_bootstrap.py)；**只动测试与构建脚本，`scripts/` 与 `tests/` 都不进 .ankiaddon，运行时零变化**）：
  - **背景**：本机（macOS）门禁一直全绿，但 Windows 侧干净 clone 上四处跑不通，全部集中在工具链、与产品功能无关。报告见 [`tests/reports/windows-20261113-r5.md`](tests/reports/windows-20261113-r5.md) 与 [`tests/reports/windows-compat-20261113.md`](tests/reports/windows-compat-20261113.md)。本次逐个修，并且**在 macOS 上造出等价环境实测**，不靠读代码猜。
  - **① CRLF 让 i18n 字典守卫误报（Item #33）**：Windows 版 Git 默认 `core.autocrlf=true`，工作区换行变 CRLF；`test_frontend_bundle.mjs` 里 63 处 `fs.readFileSync(..., 'utf-8')` 读进来的每一行都带 `\r`，`parseFlatDict()` 的 `/^ {2}(\w+):\s*(['"])(.*)\2,?$/` 里 `(.*)` 匹配不了换行符、`$` 也不认 `\r`，于是字典解析出 **0 条**，报「解析 ZH_CN 基准字典失败」。修法是加一个 `readText()` 统一读取并 `replace(/\r\n?/g, '\n')`，63 处调用全部改走它 —— 一处归一化，字典边界、按行解析、多行 `includes` 全部恢复稳定。**没动 `.gitattributes`**：给全仓加 `eol=lf` 会让 Windows 侧下一次 checkout 产生大面积 diff，收益与风险不匹配。
  - **② `signal.SIGKILL` 在 Windows 不存在**：`test_card_safety_round3.py` 崩溃恢复用例里 `os.kill(os.getpid(), signal.SIGKILL)` 直接 `AttributeError`（CPython 只在 POSIX 定义该常量），整套 43 项挂 1 个 error。改为 `_SIGKILL = getattr(signal, "SIGKILL", None)` + `_hard_kill_self()`：POSIX 走真 SIGKILL，Windows 退回 `os._exit(1)`（同样跳过 `finally` / `atexit` / 缓冲区刷新，对「事务已提交、ticket 仍 pending」这个待测中间态没有区别）。断言相应改成平台分支 —— POSIX 断 `-SIGKILL`，Windows 断「非 0」。**没有用 `sys.exit` / `raise` 代替**：那是优雅退出，`finally` 会把 ticket 收尾掉，用例就测不到崩溃恢复了。
  - **③ `build_ankiaddon.py` 调不动 npm**：`subprocess.run(["npm", ...])` 不走 shell、不按 PATHEXT 展开，Windows 上真实文件是 `npm.cmd` → `FileNotFoundError [WinError 2]`，干净 clone 打不出包。改为 `_npm_executable()`：`shutil.which("npm")`（Windows 会按 PATHEXT 命中 `.cmd`），拿不到才退回 `"npm.cmd" if os.name == "nt" else "npm"` 并打 WARNING。**同一函数里还有个同源 bug**：`env["PATH"] = ":".join(extra_paths) + ":" + ...` 用死了冒号，Windows 的 `os.pathsep` 是分号，会把整条 PATH 拼成一条无意义字符串 —— 一并改成 `os.pathsep.join(...)`。
  - **④ 测试硬编码包名 `anki_modern_os`**：8 个模块都是 `sys.path.insert(0, ADDON_ROOT.parent)` 再 `from anki_modern_os.bridge...`，**等于要求仓库目录名恰好等于包名**；`git clone` 下来的目录叫 `anki-studio`，于是 `ModuleNotFoundError`。新增 `tests/_addon_bootstrap.py`：用 `importlib` 从真实路径加载 `__init__.py` 并把包名硬指定为 `anki_modern_os`，与目录名彻底解耦；万一入口文件将来真硬依赖 `aqt`，退回一个只带 `__path__` 的命名空间替身（子包照常导入，只有依赖入口符号的用例会红，不会整套在 collection 阶段崩掉）。8 个模块的头部统一改成两行 `from _addon_bootstrap import ADDON_ROOT, ensure_importable` + `ensure_importable()`。
  - **连带修掉一处静态守卫**：`test_frontend_bundle.mjs` 的 Item #19 原本断言 `round3Src.includes('signal.SIGKILL')`，改动后这串字面量不存在了，守卫会误伤；改为断言 `_hard_kill_self`（更精确，也天然跨平台）。
  - **验证（关键：在 macOS 上造 Windows 等价环境，一正一反）**：
    - 把整个仓库 rsync 到 `/tmp/wbcompat/anki-studio`（**目录名故意不是包名**），并把 162 个文本文件全部转成 **CRLF**，等于复刻 Windows 工作区。结果：`node tests/test_frontend_bundle.mjs` **ALL CHECKS PASSED**，`python3 -m unittest discover -s tests` **141/141 OK**。
    - **负向对照**：在同一副本里把 `readText()` 的 `replace` 去掉，立刻复现出报告里那条 `[AUDIT CHECK FAILED] Item #33: 解析 ZH_CN 基准字典失败（解析到 0 条）` —— 证明这条守卫此前确实是靠「路径恰好叫 anki_modern_os 且行尾是 LF」才绿。
    - **Windows 分支实测**：macOS 有 SIGKILL，走不到 `os._exit` 那条路，所以单独 fork 一个子进程并在 fork 前把 `_SIGKILL` 抹成 `None`（fork 继承内存），实测子进程 exitcode = **1**；对照「优雅退出」子进程 exitcode = **0**，说明断言真的能区分「硬停」与「正常结束」。
    - **npm 解析实测**：`_npm_executable()` 返回绝对路径 `/…/bin/npm`，`os.pathsep` 拼接后 `npm --version` 正常输出 `10.9.7`、rc=0。
    - 常规门禁同样全绿：`tsc --noEmit` 干净、前端单元 84 项、Bundle 审计通过、Python **141 项**。
  - **未修、留给下一轮**：`build_ankiaddon.py` 在干净 clone 下还依赖一个不在版本库里的 `config.json`（仓库 `.gitignore` 忽略它，里面是私人字段），报告把这算作「干净 clone 不能一键打包」的另一半原因。这属于发布流程设计而非跨平台缺陷，本次不动。

- **[DeepSeek] 纯文档修正：把三处「注释与实际不符」的地方拉齐**（改 [`bridge/analytics_service.py`](bridge/analytics_service.py)、`docs/DESIGN_AND_DEV_GUIDELINES.md`、[`frontend/tailwind.config.ts`](frontend/tailwind.config.ts)；**无运行时行为变化，不需要重新打包**，1.5.3 的发布产物保持冻结）：
  - **`analytics_service.py` 的模块 docstring 与实际相反**：原文写「endpoint 为空时是 no-op，**这也是默认状态**，等 `scripts/analytics-worker/` 的 Worker 部署后再配」—— 实际从 v1.4.33 起就是**默认开启**，`DEFAULT_ENDPOINT` 早已指向线上 Worker，`enabled()` 缺省 `True`。这种「注释说没上报、代码在天天上报」的落差属于最该修的一类文档债，容易被后来的人当成隐私承诺引用。现已改为如实描述：默认开启、两种关闭方式（`analytics_enabled: false`，或把 `analytics_endpoint` 设成空串）、国家由 Worker 侧从 `cf.country` 推断而非客户端上报。同时把 `DEFAULT_ENDPOINT` 上方那句「部署 Worker 后填写，例如 https://stats.example.com/v1/events」改成说明这是线上正式端点、用户可改自建或清空。
  - **`DESIGN_AND_DEV_GUIDELINES.md` 的焦点环规范写死了旧品牌色**：原文要求 `outline: 2px solid #5E5CE6`，而代码用的是 `var(--brand)`。这不只是色值过期（`indigo` 早已复用为官方经典蓝 `#3076C3`），更重要的是**规范本身会诱导后来者写死十六进制** —— accent 是用户可切换的 8 套色板之一，写死任何字面色值都会在换色后与界面其余部分脱节。现改为 `var(--brand)` 并补充这条理由。
  - **`frontend/tailwind.config.ts` 是彻底不生效的历史文件**：项目已迁到 Tailwind v4（`index.css` 用 `@import "tailwindcss"` + `@custom-variant dark` + `@theme`），全仓库**没有任何 `@config` 指令**，v4 的 Vite 插件不会读它；`brand-*` / `surface-*` 工具类在 `src/` 里也一次都没用过（实测 `grep` 零命中）。它里面还留着 `brand.indigo: '#5E5CE6'` 这个过期值，是纯粹的误导源。本次在文件头写明「不参与构建 + 真正令牌来源是 `themeTokens.ts` 与 `index.css` 的 `:root`」，并把色值对齐到 `#3076C3`；文件保留（删掉属于构建结构变更，不在本次范围内）。
  - **顺带核对过 `config.md`**：`analytics_enabled`（默认 `true`）、`analytics_endpoint`（默认线上端点）、`accent_color` 的 8 个取值本来都是准确的，无需改动。
  - **验证**：实跑 `AnalyticsService` 确认三种状态与新 docstring 逐条对应（缺省 `enabled()` = `True`、`analytics_enabled: false` = `False`、`analytics_endpoint: ""` = `False`）；`tsc --noEmit` 干净、前端单元 84 项、Bundle 审计通过、Python 141 项，全绿。

## [v1.5.3] - 2026-11-13

- **[DeepSeek] 遮挡编辑器的「隐藏全部 / 仅隐藏当前提问框」原来在原生 Anki 里不生效**（改 [`ImageOcclusionEditorModal.tsx`](frontend/src/components/quick-add/ImageOcclusionEditorModal.tsx)、[`bridge/media_utils.py`](bridge/media_utils.py)；新增 [`tests/frontend/specs/nativeOcclusion.spec.ts`](tests/frontend/specs/nativeOcclusion.spec.ts)）：
  - **先回答命名问题**：这两个模式是 **Anki 原生自带**的，不是我们发明的 —— 官方 Image Occlusion 编辑器顶部就这两个选项 **Hide All, Guess One** / **Hide One, Guess One**（`Anki.app` 里就是 `hideAllGuessOne` 这个 store）。我们的中文文案与按钮外观是自己做的，语义与原生一致。
  - **但实现漏了关键一环**：这两种模式在原生里**不是**单独的存储字段，而是靠每条遮挡指令末尾的 `:oi=1` 区分 —— 原生编辑器由 `hideAllGuessOne` 直接决定写不写它（`return _ && k("oi","1")`）。我们把它写死成 `:oi=1`，于是**选了「仅隐藏当前提问框」建出来的卡，进原生 Anki 仍然是「隐藏全部」**，选项等于摆设。
  - **复现证据**（真实 collection，`card.render_output()`）：带 `:oi=1` 的形状渲染成 `<div class="cloze" … data-occludeInactive="1">`（复习器据此把别组的遮罩也盖住）；不带的**完全没有这个属性**。两者都稳定只出 1 张卡。
  - **修法**：写侧按模式决定是否追加 `:oi=1`（`hide-all` 才写）；读侧 `render_native_image_occlusion` 从指令串里还原模式 —— 全部形状都带 `oi` 才算 `hide-all`，出现任何一个不带的就按 `hide-one` 处理（宁可少盖一块让人看见答案，也不要多盖一块把人挡死）。此前它把 `data-io-mode="hide-all"` 也写死了，等于插件自己的复习界面同样无视这个选项。
  - **兼容性**：本次修复之前建的遮挡卡全都带 `oi=1`，读出来仍是 `hide-all`，行为不变。
  - **测试**：前端单测 78 → **84 项**（新增 `nativeOcclusion.spec.ts`：`hide-all` 每条都带 `oi=1`、`hide-one` 一个 `oi` 都不许出现、坐标必须是 0–1 小数、全部共用 `c1`、Header 去空白）；Python `test_22` 补两侧断言（带 `oi` → `data-io-mode="hide-all"`，不带 → `hide-one`）。
  - **验证**：`tsc --noEmit`、前端单元 84 项、Bundle 审计、Python 141 项、场景冒烟 692/692 + 前端静态审计 17/17、真实 Anki `get_image_occlusion_note()` 与 `render_output()` 实测，全绿。版本 1.5.2 → 1.5.3。

## [v1.5.2] - 2026-11-13

- **[DeepSeek] 审计「编辑器产出的卡片在 Anki 原生界面是否正常」，修掉两个真问题**（新增 [`frontend/src/utils/wysiwygField.ts`](frontend/src/utils/wysiwygField.ts)、[`frontend/src/utils/editorTable.ts`](frontend/src/utils/editorTable.ts)、[`tests/frontend/specs/editorTable.spec.ts`](tests/frontend/specs/editorTable.spec.ts)、[`tests/frontend/run_browser.py`](tests/frontend/run_browser.py)；改 [`TowerWysiwygEditor.tsx`](frontend/src/components/quick-add/TowerWysiwygEditor.tsx)、[`frontend_audit.py`](tests/scenarios/frontend_audit.py)）：
  - **审计结论（好消息）**：编辑器所有格式在原生 Anki 里都能正常显示。实测方式——把「标题 / 加粗 / 斜体 / emoji / 高亮 / 有序无序列表 / 引用 / 代码块 / 表格 / 分隔线 / `\(…\)` 公式 / 图片 / 居中 / 缩进」一次性写进一个 Basic 笔记，交给 `card.render_output()`（Anki 复习界面真正用的那条渲染路径）：17 项特性**逐字原样输出，零丢失、零转义**。原因是编辑器存的都是标准 HTML + 内联样式 + 裸文件名图片，不依赖任何插件 CSS 类。
  - **问题一：深色模式下插入的表格，进了原生卡片表头不可见。** 表格样式原先按 `isDark` 烘进了笔记内容：深色主题下 `th` 写死 `background:#21222E`，而文字颜色是**继承**来的——在插件深色界面里继承到浅色字（正常），到了原生白底卡片继承到黑字，就成了黑底黑字。现抽出 [`editorTable.ts`](frontend/src/utils/editorTable.ts) 统一为**主题无关**样式：`th` 显式声明 `background:#F5F5F7` + `color:#1F2328`（对比度 13.6:1），`td` 刻意不写色以便跟随宿主主题，并去掉写死的 `font-size`（编辑器里多大，原生里就多大）。单测用 WCAG 公式算对比度，不靠肉眼。
  - **问题二：挖空里的富文本被静默吃掉。** `serializeFromWysiwyg` 取挖空正文用的是 `bodyEl.textContent`，于是 `{{c1::<b>答案</b>}}` 打开一次编辑器再保存就变成 `{{c1::答案}}`，`{{c1::<img …>}}` 里的图直接消失。界面当时看不出来，下次打开才发现。现在改为取 **innerHTML**，并把该函数从 1700 行的组件里抽到 [`wysiwygField.ts`](frontend/src/utils/wysiwygField.ts)。
  - **顺带踩到并绕过的一个坑**：直接 `replaceChild(createTextNode('{{c1::<b>x</b>}}'))` 也不行——`innerHTML` 序列化文本节点时会把 `<b>` 转义成 `&lt;b&gt;`，存进去就是「Cloze 里印着字面量 `<b>`」。改用控制字符占位符 `\u0001ANKI_CLOZE_n\u0001` 先占位、序列化完再替换回原文，既保留标签又不破坏转义语义（挖空里本来是文本的 `<` 依然是 `&lt;`）。
  - **测试补强**：前端单测 72 → **78 项**（`editorTable.spec.ts` 6 项）；静态审计 8 → **17 项**（新增：挖空序列化必须用 innerHTML、编辑器必须走同一个实现、表格样式不得出现 `isDark`）。新增可选的 [`tests/frontend/run_browser.py`](tests/frontend/run_browser.py)：用 esbuild 把 `wysiwygField.ts` 打成 IIFE 交给无头 Chrome 跑 **8 项** DOM 往返断言（加粗、图片、hint 不重复、空挖空清理、文本 `<` 仍转义、只剩图片的高亮不被误删、普通内容原样、零宽空格清干净）。无 Chrome 时跳过返回 0，不进门禁。
  - **验证**：`tsc --noEmit`、前端单元 78 项、浏览器往返 8 项、Bundle 审计、Python 141 项、场景冒烟 692/692 + 前端静态审计 17/17、无头 Chrome 白底截图比对（表头黑底黑字 → 浅底深字），全绿。版本 1.5.1 → 1.5.2。

## [v1.5.1] - 2026-11-13

- **[DeepSeek] 遮挡编辑器改为产出**原生 Image Occlusion 笔记**，并修掉翻面后遮罩标签裸露与卡片背面按钮悬空两个样式 bug**（改 [`bridge/edit_service.py`](bridge/edit_service.py)、[`bridge/media_utils.py`](bridge/media_utils.py)、[`bridge/search_service.py`](bridge/search_service.py)、[`bridge/review_service.py`](bridge/review_service.py)、[`frontend/src/components/quick-add/ImageOcclusionEditorModal.tsx`](frontend/src/components/quick-add/ImageOcclusionEditorModal.tsx)、[`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`frontend/src/utils/mathRenderer.ts`](frontend/src/utils/mathRenderer.ts)、[`frontend/src/index.css`](frontend/src/index.css)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、14 个语种文件；新增 [`tests/frontend/specs/ioRects.spec.ts`](tests/frontend/specs/ioRects.spec.ts)）：
  - **一、遮挡编辑器不再写 Cloze。** 旧实现把每个遮罩写成 `{{c1::}}`/`{{c2::}}`/`{{c3::}}` 塞进 Cloze 卡型的 `Text` 字段，而 Anki 的规则是**一个 ordinal 出一张卡**，于是「加一张遮挡卡」变成「三张卡」。现在 `quick_add` 检测到 `imageOcclusion` 载荷就走 `_quick_add_image_occlusion`：查（必要时创建）原生 `Image Occlusion` 卡型，用 `col.get_image_occlusion_fields()` 定位 `occlusions/image/header/back_extra` 四个字段，一条笔记只建一张卡。
  - **二、遮罩指令格式换成 Anki 自己的。** 之前 `render_native_image_occlusion` 解析的是 `<svg><rect>`，**在真实卡包里从来没匹配上过**（手写的 SVG `Occlusion` 字符串 Anki 也不认，`get_image_occlusion_note().note.occlusions` 直接返回空）。正确写法是文本指令 `{{c1::image-occlusion:rect:left=.0361:top=.8137:width=.2539:height=.0147:oi=1}}`，坐标是相对底图的 **0–1 小数**。全部遮罩共用同一个 ordinal（实测 `c1` ×3 → 1 个 shapes 组、3 个 shape、**1 张卡**），这样画多少个框都只出一张卡，同时每个框都保留。
  - **三、翻面后图上飘 `c1`/`c2`/`c3`。** `card.render_output()` 会先把 `{{c1::label}}` 就地重写成 `<span class="cloze" data-ordinal="1">label</span>`，Studio 的遮罩正则只认原始写法，于是挖空框退化成「有定位、没背景」的 span，标签文字裸露在图片上。新增 `restore_rendered_io_rects()`（Python）与 `restoreRenderedIoRects()`（TS）把这一层逆向还原成 `{{cN::label}}`；只处理 `span.anki-io-rect` 里面那一层，**对普通挖空卡是彻底的空操作**。同时背面按「答案面 = 图去掉遮罩」处理，不再盖一层琥珀色把用户想看的图挡住。
  - **四、卡片背面「编辑 / …」浮在卡片中间。** `.library-card-answer` 是 `flex:1; max-height:42px`，撑不开也缩不下去；正面带 66px 标题区往往比背面高，卡片高度取两面较大者，多出来的高度无处可去，footer 就浮在正中、下面留一大片空白。`.library-card-foot-back` 加 `margin-top:auto` 顶到底部与正面对齐。
  - **回归护栏**：Python 新增 `test_35`（锁「N 个遮罩 = 1 张卡」，并用递增 ordinal 反证会变 3 张，证明假集合的建卡规则与真 Anki 一致）；前端新增 `ioRects.spec.ts` 5 项（还原、幂等、缺 `data-ordinal` 时退回 `data-io-rect`、框外 cloze 不动、空输入安全）。前端套件 67 → **72 项**，Python 140 → **141 项**。
  - **顺手修掉两处「测试在骗人」的地方**：
    - `render_native_image_occlusion` 之前把每个遮罩重编号成 1/2/3。看着无害，实际把**组号抹平**了——下游按 `card.ord + 1` 决定露哪一组，多组遮挡笔记的两张卡会显示成同一片区域。现在 `data-io-rect` 与内层 `{{cN::}}` 一律保留原始 ordinal（同组多遮罩共用同一个号）。
    - 场景生成器 [`tests/scenarios/builder.py`](tests/scenarios/builder.py) 还在造 `{{c1::<svg>…<rect/>…</svg>}}` 这种**根本不存在**的遮挡格式，等于整条 io-native 场景一直在测一个虚构输入。改成真实的 `image-occlusion:rect:` 指令串后，冒烟里那 3 项（`frontHtml` / `review` / `multi-cloze`）才真正开始验证。⚠️ **改了场景生成器必须 `./gate.sh --rebuild`**，否则复用旧 `.anki2` 会得到「改了没生效」的假绿或假红。
    - 顺带给 `smoke.py` 的 `native-io:multi-cloze` 加了先决断言：遮罩没被按 `cloze_ord` 解析时直接报「未解析」，而不是只丢一个 `[(), ()]` 让人猜。
  - **验证**：`tsc --noEmit`、前端单元 72 项、Bundle 审计、Python 141 项、场景冒烟 692/692 + 前端静态审计 8/8（`./gate.sh --rebuild`）、真实 collection 端到端（建卡 1 张 / Anki 解析 1 组 3 形 / 复习与卡片库两条读路径背景遮罩均为 0）/ 无头 Chrome 复现浅深两套图比对，全绿。版本 1.5.0 → 1.5.1。

## [v1.5.0] - 2026-11-13

- **[WorkBuddy] 版本号收敛：v1.4.7–v1.4.66 的 60 个补丁版本合并为 1.5.0**（改 [`manifest.json`](manifest.json)、[`CHANGELOG.md`](CHANGELOG.md)、`docs/ANKIWEB_LISTING.md`）：
  - **为什么合并**：一天之内连打 60 个 patch 版本，语义化版本已经退化成流水号。AnkiWeb 只认 `mod` 时间戳、发布不受影响，但版本号是给人看的——「1.4.37 引入的」这种定位方式一旦失效，回滚和排查都失去锚点。这批改动同属一个主题（沙盒渲染 + 复习器 + 卡片库 + 测试体系），够格作为一个 minor。
  - **处理方式**：**不删除历史**。下面 v1.4.66 及更早的各条原样保留，作为逐次改动的施工记录；1.5.0 只是给这一段一个可引用的版本名。后续再发版从 1.5.1 继续，不再逐个补丁跳号。
  - **本批内容概览**（细节见下方各条）：
    - **架构**：脚本型卡组沙盒渲染（`SandboxCardFrame` + `127.0.0.1:<mediasrv 端口>` 本地媒体 + `pycmd` 垫片与白名单 + `ResizeObserver` 高度回传），模板含脚本且依赖 `gData` / IO 标记时自动走沙盒；真实卡组验版扩到 18 个 AnkiWeb 热门 `.apkg`。
    - **复习**：队列跟随原生 v3 调度器顺序、可选原生四按钮布局、快捷键按原生校准、会话跨批累计与续学、切卡停止音频、单牌组/全牌组的完成文案区分。
    - **卡片库**：Gallery 3D 翻面卡、多选批量操作、背面更多操作菜单、标签可筛选、卡片不再整卡进编辑、正文纯文本摘要。
    - **编辑器**：≥3 字段按真实 `fieldOrder` 平铺并折叠空字段、「预览」按钮文案、挖空/高亮的空壳清理、遮挡编辑器快捷键按平台注入。
    - **首页与设置**：学习小贴士多条轮播、今日进度圆环说明、进度减负按复习量动态计算、今日学完置灰、新增「答题设置」页、关于页动态版本与外链。
    - **隐私**：可选匿名使用统计（默认开启、设置内可关、AnkiWeb 描述已披露），数据仅含安装哈希、事件名、版本/OS/Anki 版本/界面语言、时区偏移与国家，不含任何卡片内容、牌组名、标签、搜索词。
    - **工程**：新增前端 TS 单测套件（67 项）、`tests/apkg` 真卡组验版与 `known_issues` 降级机制、`bridge/compat.py` 把 monkey-patch 是否生效变成可检查事实、隔离测试环境与一键门禁、打包后自动复制到 `~/Downloads` 并打印 SHA-256。
    - **修复**：`mathRenderer` 在 `<style>` 块内插 `<br/>` 导致整张样式表被 Chromium 丢弃、`@charset` 作用域失效、公式里的 HTML 实体变字面量、Windows 下 `event.target` 非 `Element` 调 `closest` 抛错。

## [v1.4.66] - 2026-11-13

- **[DeepSeek] Windows 验版流程补上「前端事件 target」这一类覆盖**（新增 [`tests/scenarios/frontend_audit.py`](tests/scenarios/frontend_audit.py)；改 [`tests/WINDOWS_HANDOFF.md`](tests/WINDOWS_HANDOFF.md)、[`tests/scenarios/gate.sh`](tests/scenarios/gate.sh)、[`tests/scenarios/README.md`](tests/scenarios/README.md)、[`README.md`](README.md)）：
  - **新增 Node 无关的前端静态审计**（Windows 只需 Python）：检查 `domTarget.ts` 的鸭子类型防御、复习键盘/窗口拖拽是否走 helper、helper 之外是否还有直接 `.closest(` 调用、构建产物是否包含防御逻辑，共 **8 项**；已挂进 `gate.sh` 第 5/6 步。
  - **Windows 作业指导**新增「第三步·补：前端静态审计」，并补 4 条人工检查：页面未聚焦时按 Space/1–4、标题栏拖拽/双击、编辑器输入框内按键、Gallery 翻面/标签筛选/正文链接/编辑按钮；界面检查从 15 项增至 **19 项**，报告模板同步。
  - README 测试命令补充 `frontend_audit.py`，并把过时的 Python 单测数 122 修正为 140。
  - **验证**：`tsc --noEmit`、前端单元 67 项、Bundle 审计、Python 140 项、场景冒烟 692/692 + 前端静态审计 8/8、打包全绿。版本 1.4.65 → 1.4.66。

## [v1.4.65] - 2026-11-13

- **[DeepSeek] 复盘 Windows `closest is not a function`：抽防御 helper + 补前端单测 + 静态守卫**（新增 [`frontend/src/utils/domTarget.ts`](frontend/src/utils/domTarget.ts)、[`tests/frontend/specs/domTarget.spec.ts`](tests/frontend/specs/domTarget.spec.ts)；改 [`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/utils/windowDrag.ts`](frontend/src/utils/windowDrag.ts)、[`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
  - **根因复盘**：原代码写的是 `target?.closest(...)`，可选链只防 `null/undefined`，不防「target 是 document/文本节点」；再加上 `as HTMLElement` 类型断言把 TS 的提醒绕了过去。Windows/WebView 在页面未聚焦时 `event.target` 会是 `document`，于是抛 `TypeError`；报错经压缩后变量名变成 `He`，进一步增加了定位成本。
  - **修法**：把「target 是不是带 closest 的 Element」抽成 `getClosestFromTarget()` / `isTypingTarget()` 两个纯函数，复习键盘处理与窗口拖拽统一走 helper，不再各写一遍类型判断。
  - **测试补盲**：前端单测新增 4 项 `domTarget` 用例（document / 文本节点 / null / 正常 Element / contentEditable），套件从 63 → **67 项**；Bundle 审计新增 Item #32：禁止在 helper 之外直接调用 `.closest(`，防止同类问题回流。
  - 说明：这类「真实浏览器事件 target 差异」无法靠 Node 纯逻辑测试完全覆盖，仍需真机验证；但已把最容易出错的判断收拢到一个可测函数里。
  - **验证**：`tsc --noEmit`、前端单元 67 项、Bundle 审计、Python 140 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.64 → 1.4.65。

## [v1.4.64] - 2026-11-13

- **[DeepSeek] 修复 Windows 下 `xxx.closest is not a function` 报错**（改 [`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/utils/windowDrag.ts`](frontend/src/utils/windowDrag.ts)）：
  - **根因**：`event.target` 在部分 Windows / WebView 场景（例如页面没有聚焦元素时）会是 `document` 而不是 Element，`document` 没有 `.closest()`，于是键盘处理里 `target?.closest(...)` 抛 `TypeError: ...closest is not a function`；
  - 复习界面键盘处理、窗口拖拽（mousedown）与双击标题栏三处都加了 `typeof target.closest === 'function'` 防御；
  - 行为不变，只是不再因非元素 target 崩溃。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 140 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.63 → 1.4.64。

## [v1.4.63] - 2026-11-13

- **[DeepSeek] Gallery 卡片增加错峰进入动画**（改 [`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`frontend/src/index.css`](frontend/src/index.css)）：打开卡片库或切换筛选时，卡片按索引依次淡入并轻微上浮（每张延迟 28ms、最多叠加 12 张；动画 260ms，`cubic-bezier(0.22,1,0.36,1)`）。使用 `animation-fill-mode: backwards`，动画结束后不影响 hover 抬升与翻面；`prefers-reduced-motion` 下不播动画。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 140 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.62 → 1.4.63。

## [v1.4.62] - 2026-11-13

- **[DeepSeek] 提高 Gallery「更多操作」菜单文字对比度**（改 [`frontend/src/index.css`](frontend/src/index.css)）：菜单项由 secondary 色改为主文字色、字重 500；「删除」用更深的 danger 色 + 600 字重；标签输入框文字同色，placeholder 提高不透明度。深色模式下自动跟随主题。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 140 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.61 → 1.4.62。

## [v1.4.61] - 2026-11-13

- **[DeepSeek] Gallery 卡片交互修正：卡片本身不再进编辑、标签可筛选、正文纯文本**（改 [`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`frontend/src/index.css`](frontend/src/index.css)）：
  - 整卡点击/双击不再打开编辑器（多选模式下点击仍是选择），进入编辑统一走背面的「编辑」按钮，避免 hover 翻面后误点；
  - 背面标签改为可点击的筛选入口：hover 时变品牌色、上浮 1px + 下划线，点击即按该标签筛选卡片库；
  - 正文里的链接按纯文本处理（颜色继承、无下划线、`pointer-events: none`），不会被误点跳转；
  - 卡片光标随模式变化（多选 pointer / 普通 default）。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 140 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.60 → 1.4.61。

## [v1.4.60] - 2026-11-13

- **[DeepSeek] Gallery 改为整张卡片翻转**（改 [`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`frontend/src/index.css`](frontend/src/index.css)）：
  - 之前卡面（背景/边框/阴影）留在外层 article，翻转的只是内部内容，视觉上像「内容在框里翻」；
  - 现在把卡面样式移到正反两个 face 上，翻转时整张卡片（含背景、圆角、边框、阴影、hover 抬升）一起转动，贴近参考稿的效果；
  - 选中态 ring、深色/浅色主题、hover 阴影同步跟随 face；多选模式禁翻、媒体卡视窗等行为不变。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 140 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.59 → 1.4.60。

## [v1.4.59] - 2026-11-13

- **[DeepSeek] 侧边栏牌组树的折叠三角放大**（改 [`frontend/src/components/layout/Sidebar.tsx`](frontend/src/components/layout/Sidebar.tsx)）：原来用 10px 的 `▸ / ▾` 字符，太细小；改为 12px 的矢量 chevron，折叠状态旋转 90°，点击热区扩到 20×20，并有 hover 背景反馈；无子牌组的圆点占位同步对齐，保证牌组名整齐。附带 `aria-expanded` 状态。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 140 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.58 → 1.4.59。

## [v1.4.58] - 2026-11-13

- **[DeepSeek] Gallery 图片卡统一媒体视窗**（改 [`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`frontend/src/index.css`](frontend/src/index.css)）：
  - 检测正面是否含图片/SVG/遮挡卡等媒体，给卡片加 `library-card--media`；
  - 媒体卡使用固定 **108px 高**的浅色媒体视窗（圆角），横图按宽度铺满、竖图居中显示，不再出现「有的图很大、有的图缩成一小块」和四周大片留白；
  - `object-fit: contain` 保证不裁切卡片内容；多元素时垂直居中排列；
  - 文字卡保持原有 3 行题目布局，不受影响。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 140 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.57 → 1.4.58。

## [v1.4.57] - 2026-11-13

- **[DeepSeek] 卡片编辑器预览切换按钮文案「查看」改为「预览」**（改 [`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx) 及 16 种语言字典）：
  - 新增独立 key `previewCardBtn`（预览 / Preview），避免与首页牌组卡的「查看」（View，跳转卡片库）共用同一 key 而被误改；
  - 眼睛图标的按钮现在点击后进入「预览」，语义更准确。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 140 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.56 → 1.4.57。

## [v1.4.56] - 2026-11-13

- **[DeepSeek] Gallery 背面新增「更多操作」菜单**（改 [`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/index.css`](frontend/src/index.css) 及 16 种语言字典）：
  - 背面底部「编辑」右侧新增 `…` 按钮，点开菜单支持：**添加标签**（输入后回车）、**暂停 / 恢复**、**搁置 / 取消搁置**、**删除**（二次确认）；
  - 菜单操作走现有 `batch_action` 通道，但只作用于当前卡片，不需要先进入多选模式；`executeBatchAction` 新增可选的显式 cardIds 参数；
  - 菜单打开时移开鼠标会自动收回，避免残留。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 140 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.55 → 1.4.56。

## [v1.4.55] - 2026-11-13

- **[DeepSeek] 多选模式下关闭 Gallery 卡片翻转**（改 [`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`frontend/src/index.css`](frontend/src/index.css)）：进入多选模式后卡片不再响应 hover 翻面与反光，始终展示正面，方便连续点选；退出多选后恢复正常翻转。多选模式下的 hover 抬升/勾选框不受影响。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 140 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.54 → 1.4.55。

## [v1.4.54] - 2026-11-13

- **[DeepSeek] 去掉 Gallery 背面那层「白色蒙层」**（改 [`frontend/src/index.css`](frontend/src/index.css)）：
  - 背面此前叠了 `color-mix(… 55%, transparent)` 的半透明浅色背景，翻过来时像盖了一层白纱；改为完全透明，正反面共用同一张卡面；
  - 给翻面容器加 15px 圆角，让 hover 时的反光层按卡片圆角裁切，避免方角反光外溢；
  - 翻面动画与布局不变。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 140 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.53 → 1.4.54。

## [v1.4.53] - 2026-11-13

- **[DeepSeek] Gallery 小卡底部「熟记度」改为右对齐**（改 [`frontend/src/index.css`](frontend/src/index.css)）：到期信息留在左侧、熟记度圆环和百分比推到卡片右侧边缘，底部信息形成「左到期 / 右熟记度」的对称结构；`.library-card-stats` 改为 `flex: 1 + space-between`。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 140 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.52 → 1.4.53。

## [v1.4.52] - 2026-11-13

- **[DeepSeek] Gallery 小卡正面正文改为居中对齐**（改 [`frontend/src/index.css`](frontend/src/index.css)）：题目正文水平居中（配合已有的垂直居中），单行短题不会再缩在左上角；图片等内联内容也居中；背面答案仍保持左对齐以便阅读。同时包含 v1.4.51 的卡片高度收紧（背面答案 2 行、标签 1 行、整卡约 155–160px）。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 140 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.51 → 1.4.52。

## [v1.4.51] - 2026-11-13

- **[DeepSeek] Gallery 小卡继续收紧：背面不再把整卡撑高**（改 [`frontend/src/index.css`](frontend/src/index.css)）：
  - 卡片高度此前由背面（答案 3 行 + 标签 2 行 + 分隔线）决定，约 190px；现在背面答案 2 行（42px）、标签 1 行（20px），内边距与间距同步收紧，整卡约 155–160px；
  - 正面仍为题目保留 3 行（66px）高度并垂直居中，1 行与 3 行题目的留白更接近；
  - 网格间距 14 → 12px，一屏可容纳更多卡片。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 140 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.50 → 1.4.51。

## [v1.4.50] - 2026-11-13

- **[DeepSeek] Gallery 小卡尺寸收紧：一屏更多列、正反面都裁剪、单行与三行更平衡**（改 [`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`frontend/src/index.css`](frontend/src/index.css)）：
  - **卡片变小**：网格最小列宽 254px → 230px、间距 16px → 14px，常见窗口下从 3 列回到 4 列；正面内边距收紧为 14/16/12，题目字号 14.5 → 14px。
  - **文字不再溢出**：正反两面都加 `overflow: hidden`；题目与答案都做 3 行硬裁剪（66px / 64px 高度上限），带图片/表格的长题也不会顶穿卡片、压住底部信息。
  - **单行与三行平衡**：题目放进 `flex: 1` 的居中容器，1 行题在标题区垂直居中，3 行题自然填满，不再出现「短短一行、下面一大片空白」。
  - 背面答案由 4 行改 3 行，标签区最多 2 行，整体高度更紧凑。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 140 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.49 → 1.4.50。

## [v1.4.49] - 2026-11-13

- **[DeepSeek] 匿名统计补强：记录国家/地区、时区偏移与真实界面语言，便于判断大陆用户**（改 [`bridge/analytics_service.py`](bridge/analytics_service.py)、[`bridge/router.py`](bridge/router.py)、[`scripts/analytics-worker/worker.js`](scripts/analytics-worker/worker.js)、[`scripts/analytics-worker/schema.sql`](scripts/analytics-worker/schema.sql)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts) 及 16 种语言隐私文案）：
  - Cloudflare Worker 增加 `country` / `colo`（来自 `request.cf`，仅两位/三位代码，不存 IP）；
  - 客户端上报 `tz_offset`（本地时区偏移小时）与**已解析界面语言**（此前 config 为 `auto` 时只能记到 `auto`）；
  - 隐私说明同步：明确「国家/地区代码、时区偏移」属于粗粒度环境信息；README / config.md / 设置页文案更新；
  - Worker 已重新部署并执行 `ALTER TABLE`（`tz_offset` / `country` / `colo`），实测落库：`locale=zh-CN, tz_offset=8, country=SG, colo=SIN`；
  - 附注：当前 D1 仅 9 条事件 / 4 个安装，全部来自本轮开发测试，暂无真实用户数据；Cloudflare 的国家图是按请求 IP 的粗粒度统计，代理出口会显示为 SG/HK/US。
  - **验证**：Python 140 项、`tsc --noEmit`、前端单元 63 项、Bundle 审计、隔离场景冒烟 692/692、打包全绿。版本 1.4.48 → 1.4.49。

## [v1.4.48] - 2026-11-13

- **[DeepSeek] Gallery 小卡按参考稿重构：延迟翻面、纸面反光、正反面分工**（改 [`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`frontend/src/index.css`](frontend/src/index.css)）：
  - **翻面节奏**：hover 后 **220ms 才翻**（鼠标只是划过不会误触发），离开立即翻回；时长 640ms、`cubic-bezier(0.22, 1, 0.36, 1)`，并加一道很淡的纸面反光（sheen）扫过；
  - **正面只放**：牌组（圆点 + 名称）、旗标/状态、题目（3 行截断）、到期（时钟图标，今天/逾期高亮、7 天内次强调）、熟记度（小圆环 + 百分比，按 90/60 分档着色）；
  - **背面放**：答案（4 行截断）、完整标签、编辑操作；背面底部有分隔线；
  - 卡片 hover 时轻微抬升 + 阴影加深，`prefers-reduced-motion` 下改为淡入淡出；
  - 多选模式勾选框保留在正面右上角，Table 视图不变。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 140 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.47 → 1.4.48。

## [v1.4.47] - 2026-11-13

- **[DeepSeek] Gallery 小卡翻转动画放慢并改为对称缓动**（改 [`frontend/src/index.css`](frontend/src/index.css)）：460ms 的快速翻转变慢为 **780ms**，缓动由偏「快出慢停」的 `cubic-bezier(0.22, 1, 0.36, 1)` 改为更从容的对称缓动 `cubic-bezier(0.65, 0.05, 0.36, 1)`（EaseInOutCubic 风格），翻转起始与收尾都更柔和；`prefers-reduced-motion` 仍直接切换。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 140 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.46 → 1.4.47。

## [v1.4.46] - 2026-11-13

- **[DeepSeek] 卡片库 Gallery 小卡：默认只显示正面，hover 翻转显示背面**（改 [`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`frontend/src/index.css`](frontend/src/index.css)）：
  - 小卡默认只渲染正面（题目），不再同时堆「正面 + 背面摘要」，降低小尺寸下的信息密度；
  - 鼠标移到卡片上时，内容区做 460ms 的 3D 翻转动画露出背面摘要；移开翻回；
  - 正反两面放在同一个 grid cell，容器高度自动取两者较大值，翻转不跳高；`prefers-reduced-motion` 下关闭动画；卡片头部/底部（牌组、标签、到期、编辑）不参与翻转；
  - Table 视图与其他字段保持现状。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 140 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.45 → 1.4.46。

## [v1.4.45] - 2026-11-13

- **[DeepSeek] 进度减负的活跃天数边界修正：5 天可正常计算，7 天改用线性插值的 75 分位**（改 [`bridge/deck_service.py`](bridge/deck_service.py)、[`tests/test_backlog_alert.py`](tests/test_backlog_alert.py)）：
  - 确认活跃天数 ≥ 5 时会正常计算日容量；恰好 5 个活跃日时容量取排序后的第 4/5 个值（80 张的例子里就是 80）。
  - 发现 7 个活跃日的边界问题：原先 `round(0.75 × 6) = 4`（银行家舍入）取到第 5 个值，实际是约 71 分位（90），比真正的 75 分位（95）偏低，会让提示变得过于敏感；改为线性插值的 75 分位。
  - 新增 2 项边界回归（5 天、7 天各一），总测试 140 项。
  - **验证**：Python 140 项、`tsc --noEmit`、前端单元 63 项、Bundle 审计、隔离场景冒烟 692/692、打包全绿。版本 1.4.44 → 1.4.45。

## [v1.4.44] - 2026-11-13

- **[DeepSeek] 进度减负提示改为「相对用户自己复习量」的动态标准，并统一首页胶囊与侧边栏圆点**（改 [`bridge/deck_service.py`](bridge/deck_service.py)、[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)；新增 [`tests/test_backlog_alert.py`](tests/test_backlog_alert.py) 8 项回归）：
  - **旧标准的问题**：首页胶囊写死 `dueReview >= 60`，侧边栏圆点用后端 `overdue >= 30 或总数 >= 60`，两套标准互相打架；而且固定张数对「每天 20 张」和「每天 300 张」的用户意义完全不同。
  - **新标准（相对）**：取最近 56 天内有复习记录的日子，用每日复习量的 **75 分位** 作为「我平时认真复习一天能处理多少张」；`积压天数 = 逾期卡数 / 日容量`，`今日压力 = 今日待复习+新卡 / 日容量`；当 **积压天数 ≥ 2 或 今日压力 ≥ 2** 时提示。活跃天数不足 5 天的新用户不提示（没有基准，不打扰）。
  - **抑制条件**：休假中不提示；最近 7 天用过进度减负则进入冷却；首页胶囊与侧边栏圆点统一读取 `backlog.hasAvalanche`。
  - **弹窗默认平摊天数也相对化**：`clamp(压力 × 2, 5, 14)` 天，不再用 14/7/5 的固定阶梯。
  - 顺带修复 dashboard preferences 载荷里重复/错位的 `analyticsEnabled` / `answerButtonMode` 键。
  - **验证**：Python 138 项（新增 8 项相对标准回归）、`tsc --noEmit`、前端单元 63 项、Bundle 审计、隔离场景冒烟 692/692、打包全绿。版本 1.4.43 → 1.4.44。

## [v1.4.43] - 2026-11-13

- **[DeepSeek] 同步更新设置里的快捷键速查表与复习界面提示**（改 [`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)）：
  - 速查表按两种答题模式分别列出：简洁双按钮（1 重来 · 2/3 良好 · 4 简单）与原生四按钮（1/2/3/4 = 重来/困难/良好/简单）；
  - 补充「Space / Enter：正面显示答案、背面良好」语义；
  - 撤销键更新为 **Backspace / Cmd+Z**（之前只写了 Cmd+Z）；
  - 保留「按住 Opt 临时四按钮」说明；
  - 复习界面底部快捷键提示也随当前答题模式动态变化，并加上 Backspace。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 130 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.42 → 1.4.43。

## [v1.4.42] - 2026-11-13

- **[DeepSeek] 对照 Anki 原生快捷键校准复习键位：空格、四按钮模式、Backspace 撤销**（改 [`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)）：
  - **空格**：原生 Anki 是「正面显示答案 / 背面给良好」；Studio 之前无论正反面都执行翻面（背面按空格会把卡翻回正面）。现在背面空格 = 良好，与原生一致。
  - **四按钮模式快捷键**：之前切到「原生四按钮」只是视觉变化，键位仍走双按钮映射（2 = 良好）；现在四按钮模式下严格 1 = 重来 / 2 = 困难 / 3 = 良好 / 4 = 简单，与原生完全一致。
  - **Backspace 撤销**：补上原生习惯的 Backspace 撤销（原仅 Cmd/Ctrl+Z）。
  - 默认双按钮模式仍保留 1 = 重来、2/3/Enter = 良好、4 = 简单，减少误触难度按钮；按住 Option 仍是临时原生 1–4。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 130 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.41 → 1.4.42。

## [v1.4.41] - 2026-11-13

- **[DeepSeek] 「答题按钮」设置升级为独立一级标签页「答题设置」**（改 [`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx) 及 16 种语言字典）：
  - 设置侧边栏在「外观与语言」之后新增 **答题设置**（Answer）标签页，图标为四宫格；
  - 原「外观 → 答题按钮」卡片移入该页，页面副标题为「答题时的按钮布局与相关偏好」；
  - 16 种语言新增 `settingsTabAnswer` / `settingsAnswerTabSub`。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 130 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.40 → 1.4.41。

## [v1.4.40] - 2026-11-13

- **[DeepSeek] 新增可选「原生四按钮」答题布局（默认仍为简洁双按钮）**（改 [`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`bridge/router.py`](bridge/router.py)、[`bridge/deck_service.py`](bridge/deck_service.py) 及 16 种语言字典）：
  - 尊重从 Anki 迁移、习惯「重来 / 困难 / 良好 / 简单」四按钮和 1–4 键的用户，但**不改变默认体验**：默认仍是「重来 + 良好」的大按钮，减少每张卡的决策负担；
  - 设置 → 外观新增「答题按钮」选项：简洁双按钮（默认）/ 原生四按钮；四按钮模式持久化到 config（`answer_button_mode`），重启后保持；
  - 原有「按住 Option 临时显示四按钮」仍然可用，两种方式互不冲突；
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 130 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.39 → 1.4.40。

## [v1.4.39] - 2026-11-13

- **[DeepSeek] 首页 Hero 主按钮与牌组卡保持一致：今日学完后变灰显示「明日再来」**（改 [`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)）：
  - 之前今日任务清空时，Hero 主按钮会直接换成「自定义学习」，与牌组卡新增的「明日再来」状态不一致；
  - 现在清空状态下主按钮为灰色禁用的「明日再来」（check 图标），「自定义学习」与「浏览卡片库」保留为次级按钮；
  - 仍保留完成态的其他入口（低能量 / 进度减负等在各自条件下显示）。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 130 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.38 → 1.4.39。

## [v1.4.38] - 2026-11-13

- **[DeepSeek] 首页牌组学习按钮：今日任务完成后置灰并显示「明日再来」**（改 [`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx) 及 16 种语言字典）：
  - 当牌组的待复习 + 新卡数都为 0（今日限额已学完）时，「学习」按钮变为灰色禁用态，文案改为「明日再来」，悬停提示同步；
  - 整张牌组卡片的点击也一并禁用（保留「查看」按钮），并去掉禁用卡片的 hover 抬升/描边，避免误导为可点；
  - 16 种语言新增 `studyTomorrow`。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 130 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.37 → 1.4.38。

## [v1.4.37] - 2026-11-13

- **[DeepSeek] 修复休假弹窗底部按钮换行/溢出，并统一休假与进度减负弹窗尺寸**（改 [`frontend/src/components/vacation/VacationModal.tsx`](frontend/src/components/vacation/VacationModal.tsx)、[`frontend/src/components/vacation/IcuRescueModal.tsx`](frontend/src/components/vacation/IcuRescueModal.tsx)）：
  - **按钮换行**：底部「取消」被挤成竖排两行、主按钮「开启休假保护（3 天）」换行并溢出卡片圆角；给两个按钮加 `whitespace-nowrap shrink-0`，footer 改为 `flex-wrap`，底部说明文字 `min-w-0 flex-1` 可正常换行，按钮始终单行、靠右。
  - **尺寸不一致**：休假弹窗 `max-w-[500px]` / `max-h-[85vh]`，进度减负是 `560px` / `86vh`；统一为 `560px` / `86vh`，两个弹窗切换时不再跳大小。
  - 进度减负弹窗底部按钮同步加 `whitespace-nowrap shrink-0`，防止同类问题。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 130 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.36 → 1.4.37。

## [v1.4.36] - 2026-11-13

- **[DeepSeek] 修复卡片库「筛选命中有 N 张、列表却为空」的假空态**（改 [`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)）：
  - **现象**：选中一个含子牌组的牌组（如 `0 Zivilprozessrecht`）后，顶部显示「1,057 张符合条件」，下方却提示「当前筛选条件下暂无卡片」。
  - **根因**：后端已用 Anki 搜索语法按 `deck:` 过滤（包含子牌组），前端又按 `card.deckId === filterDeckId` 精确匹配做了一遍本地过滤——子牌组里的卡片 deckId 是子牌组 ID，于是全部被前端滤掉，而计数仍来自后端，形成「有数字、无列表」。
  - **修法**：原生环境下直接信任后端返回的 `libraryCards`（后端已经应用状态/难度/旗帜/标签/牌组/搜索词等全部条件并按需排序）；仅 demo / 网页环境保留本地兜底过滤。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 130 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.35 → 1.4.36。

## [v1.4.35] - 2026-11-13

- **[DeepSeek] 更新 AnkiWeb 上架描述：移除「不发网络请求」旧声明，补新功能（16 种语言同步）**（改 `docs/ANKIWEB_LISTING.md`、[`README.md`](README.md)）：
  - **修正事实性声明**：`No network requests` / 「不发任何网络请求」已不成立（新增了可选匿名统计），改为「隐私优先」说明——卡片内容、牌组名、标签与搜索词永不上传；匿名使用计数可在设置中关闭；写操作仍走 Anki 官方 API，AnkiWeb 同步不受影响。
  - **补充新功能**：卡片库与检索（多选批量编辑/暂停/搁置/移动/删除）、脚本型卡组兼容（选择题模板 / Image Occlusion 沙盒渲染）、学习小贴士（牌组旁每日原则）。
  - 英文 + 15 种语言段落全部同步，列表头版本号更新为 v1.4.35。
  - **验证**：文档改动；`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 130 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.34 → 1.4.35。

## [v1.4.34] - 2026-11-13

- **[DeepSeek] 匿名统计端点正式上线：Cloudflare Worker + D1 部署完成**（改 [`bridge/analytics_service.py`](bridge/analytics_service.py)、[`config.md`](config.md)、[`scripts/analytics-worker/README.md`](scripts/analytics-worker/README.md)）：
  - 在 Cloudflare 创建 **D1 数据库**（APAC 区域）并部署 Worker：`https://anki-studio-analytics.congtoubyby.workers.dev/v1/events`，已写入 `DEFAULT_ENDPOINT`，重启后即开始收数；
  - 实测：`POST /v1/events` 返回 `200 {"ok":true,"stored":1}`，D1 查询确认落库；从当前网络请求耗时约 0.7s；
  - 修复 flush 竞态：首轮上报期间新入队的事件会残留到下一次启动，改为按内容移除已发送事件并循环最多 3 轮，队列最终清空；
  - `config.md` / worker README 更新为「默认内置官方端点，设为空字符串则完全停止上报」；
  - 说明：当前使用 `*.workers.dev` 域名，大陆目前实测可达；后续绑自定义域名会更稳。统计默认开启，设置 → 关于可关闭。
  - **验证**：Python 129 项、`tsc --noEmit`、前端单元 63 项、Bundle 审计、隔离场景冒烟 692/692、打包全绿。版本 1.4.33 → 1.4.34。

## [v1.4.33] - 2026-11-13

- **[DeepSeek] 新增可选匿名使用统计（默认开启、可关闭）+ Cloudflare Worker 端点代码**（新增 [`bridge/analytics_service.py`](bridge/analytics_service.py)、[`scripts/analytics-worker/`](scripts/analytics-worker/)、[`tests/test_analytics_service.py`](tests/test_analytics_service.py)，改 [`bridge/router.py`](bridge/router.py)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx) 及 16 种语言字典）：
  - **采集**：启动、日活、复习会话张数区间（1–20 / 21–50 / 51–100 / 100+）、功能使用计数（快速制卡 / 卡片库搜索 / 休假 / 进度减负）；附版本、系统、Anki 版本、界面语言、随机安装 ID 的 SHA-256 哈希。
  - **不采集**：卡片内容、牌组名、标签、搜索词、文件路径、AnkiWeb 账号；IP 不写入数据库；数据保留 90 天。
  - **隐私与开关**：设置 → 关于新增「匿名使用统计」开关（默认开启），关闭后前端不再发送、后端也不再入队；`analytics_endpoint` 为空时**完全不会发出任何请求**（默认状态，直到部署端点）。
  - **端点**：`scripts/analytics-worker/` 提供 Cloudflare Worker + D1 的 `worker.js`、建表 SQL、wrangler 配置和 5 分钟部署说明；建议绑定自定义域名（`*.workers.dev` 在大陆不稳定）。接口协议简单，可平移到阿里云/腾讯云函数。
  - **文档**：`config.md` 增加统计配置说明；README 增加「隐私与匿名统计」章节（明确「卡片内容永不上传」）。
  - **验证**：Python 129 项（新增 7 项统计服务回归）、`tsc --noEmit`、前端单元 63 项、Bundle 审计、隔离场景冒烟 692/692、打包全绿。版本 1.4.32 → 1.4.33。

## [v1.4.32] - 2026-11-13

- **[DeepSeek] 学习小贴士去分号：改用逗号连接，句子更轻**（改 [`frontend/src/content/learningTips.ts`](frontend/src/content/learningTips.ts)）：
  - 分号会让一句话看起来像两个复杂分句；审计 20 条后共改写 12 处（中文 8 条、英文 4 条），能逗号连接的就逗号连接，需要分层的改用句号或破折号。
  - 示例：`20–80 字、10 秒内能答完；长知识点拆成几张。` → `20–80 字、10 秒内能答完，长知识点拆成几张。`；`稍微吃力是好事；如果一张卡每次都是一眼就会…` → 逗号连接。
  - 语义不变，中英文同步。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 122 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.31 → 1.4.32。

## [v1.4.31] - 2026-11-13

- **[DeepSeek] 修复学习小贴士 hover 后图标不消失、自动轮播中断**（改 [`frontend/src/components/dashboard/DashboardTipLine.tsx`](frontend/src/components/dashboard/DashboardTipLine.tsx)）：
  - **hover 热区过大**：提示行原先用 `flex-1` 撑到 620px，鼠标移到文字外的空白仍算 hover，导致「换一条 / 今天不再显示」不消失、轮播也一直暂停。改为 `w-fit` + `max-w-[620px]`，热区与文字宽度一致。
  - **点击后图标常显**：按钮点击后保持焦点，`focus-within` 让图标继续显示；点击后主动 `blur()` 释放焦点（键盘 Tab 聚焦时仍会显示，保留可访问性）。
  - **自动轮播中断**：从 `setInterval` 改为按 `index` 重新计时的 `setTimeout`，手动「换一条」后自动按完整周期继续；hover 暂停后移开一定恢复。
  - 同时 hover 暂停改用 `pointerenter/pointerleave`，比 mouse 事件更可靠。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 122 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.30 → 1.4.31。

## [v1.4.30] - 2026-11-13

- **[DeepSeek] 审计并精简 20 条学习小贴士：去掉「小标题 + 冒号」式前缀**（改 [`frontend/src/content/learningTips.ts`](frontend/src/content/learningTips.ts)）：
  - 原则：一句话直接说事，避免「主题标签：具体建议」的双层结构增加阅读负担（例：`定期清理卡片库：删掉永远答不对和一眼就会的卡，留好卡比留多卡重要。` → `删掉永远答不对和一眼就会的卡，留好卡比留多卡重要。`）。
  - 共改写 9 条：先理解再制卡——、卡片短一点：、自己做的卡记得最牢：、学习与复习分开：、优先用填空：、定期清理卡片库：、用自己的话写卡面：、积压别一口气清完：、先复习最可能忘的：；其余 11 条本身已是单句直述，保留。
  - 中英文同步改写，语义不变。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 122 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.29 → 1.4.30。

## [v1.4.29] - 2026-11-13

- **[DeepSeek] 首页今日进度圆环新增悬停说明**（改 [`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx) 及 16 种语言字典）：
  - 鼠标移到圆环上，浮出「今天已完成 20 张，总共 45 张」的完整说明（原圆环只显示 `20 / 45 张`，缺少「已完成/总共」的语义）；
  - 休假模式下改为显示休假进度「休假中 · 剩余 / 总天数」；
  - 沿用首页已有的 tooltip 样式（深/浅色自动适配），不额外占布局高度。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 122 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.28 → 1.4.29。

## [v1.4.28] - 2026-11-13

- **[DeepSeek] 学习小贴士扩充到 20 条 + 与牌组计数再拉开 10px**（改 [`frontend/src/content/learningTips.ts`](frontend/src/content/learningTips.ts)、[`frontend/src/components/dashboard/DashboardTipLine.tsx`](frontend/src/components/dashboard/DashboardTipLine.tsx)）：
  - **新增 10 条**（调研 SuperMemo「20 条知识构建规则」、FSRS 文档、检索练习 / 合意困难 / 睡眠巩固相关研究后去重筛选）：最小信息原则（一卡一点）、题干要留够上下文、多问「为什么 / 如果……」、填空优先于整句背诵、先回忆再翻卡、接受合意困难、睡前巩固最难的卡、定期清理卡片库、用自己的话写卡面、只记值得记十年的内容。
  - **仍坚持内容质量**：第三方工具广告、与 Studio 无关的软件推荐不放入；每条控制在一行内（约 20–40 字），保持轮播轻盈。
  - **间距**：提示行左边距从 `ms-2.5` 增至 `ms-5`（再 +10px），与「共 N 个牌组」拉开距离。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 122 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.27 → 1.4.28。

## [v1.4.27] - 2026-11-13

- **[DeepSeek] 学习小贴士与「共 N 个牌组」拉开间距**（改 [`frontend/src/components/dashboard/DashboardTipLine.tsx`](frontend/src/components/dashboard/DashboardTipLine.tsx)）：给提示行加 `ms-2.5`（约 10px）左侧外边距，与牌组计数从约 10px 拉开到约 20px，避免挤在一起；其余布局不变。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 122 项、打包全绿。版本 1.4.26 → 1.4.27。

## [v1.4.26] - 2026-11-13

- **[DeepSeek] 学习小贴士改版：移到「我的牌组」标题行、Hero 恢复原样、悬停才出操作**（改 [`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`frontend/src/components/dashboard/DashboardTipLine.tsx`](frontend/src/components/dashboard/DashboardTipLine.tsx)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`bridge/router.py`](bridge/router.py) 及 16 种语言字典）：
  - **位置**：Hero 卡片恢复原来的横排布局，不再内嵌提示；提示行移到「我的牌组 / 共 N 个牌组」右侧，与牌组管理同一行，安静地待着。
  - **精简**：删掉分类标签（「制卡原则」）和 `2/10` 页码，只剩一个灯泡图标 + 一句灰字，过长自动省略，悬停可看全文。
  - **悬停操作**：鼠标移到这行字上（或键盘聚焦）时，行尾才淡入两个小图标——「换一条」与「今天不再显示」；「换一条」用 160ms 淡出淡入切换，鼠标移开自动恢复轮播。
  - **今天不再显示**：只隐藏当天，明天自动恢复（config 持久化日期 `dashboard_tips_hidden_on`）；设置 → 外观的开关同步为「今天显示/隐藏」语义。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 122 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.25 → 1.4.26。

## [v1.4.25] - 2026-11-13

- **[DeepSeek] 设置-外观文案精简：「品牌强调色 (Accent Color)」→「主题色」，「官方推荐」→「推荐」**（改 16 种语言字典的 `settingsThemeColorTitle` / `officialBrandBadge`）：
  - 「品牌强调色」偏营销术语，且括号英文与旁边的语言/主题风格不一致；「官方推荐」中的「官方」对独立插件而言也不准确，且徽章只是首选项提示，改为中性的「推荐」。
  - 16 种语言同步：英文 `Theme Color` / `Recommended`，其余语言对应意译。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 122 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.24 → 1.4.25。

## [v1.4.24] - 2026-11-13

- **[DeepSeek] 首页 Hero 底部新增「学习小贴士」轮播（不新增独立卡片）**（新增 [`frontend/src/components/dashboard/DashboardTipBar.tsx`](frontend/src/components/dashboard/DashboardTipBar.tsx)、[`frontend/src/content/learningTips.ts`](frontend/src/content/learningTips.ts)，改 [`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`bridge/router.py`](bridge/router.py)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx) 及 16 种语言字典）：
  - **位置**：嵌在「今日进度」Hero 卡片内部最底部，用一条发丝分隔线承接，**不新增独立卡片**，保持首页「Hero + 牌组 + 图表」的简洁层次。
  - **内容**：10 条 Studio 定制原则——先理解再制卡、卡片 20–80 字/10 秒答完、自己做的卡最牢、错题只记错点、学习与复习分开、宁少刷不糊弄、固定复习时段、积压分批追赶（进度减负）、FSRS 排序、卡片+笔记成体系。剔除了第三方工具广告类建议；中文/英文文案，其余语言回退英文。
  - **交互**：10 秒自动轮播（hover 暂停）、左右箭头 + `2/10` 计数、`×` 收起；收起偏好写入 config，可在 **设置 → 外观 → 首页显示学习小贴士** 重新打开；尊重 `prefers-reduced-motion`。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 122 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.23 → 1.4.24。

## [v1.4.23] - 2026-11-13

- **[DeepSeek] 卡片库信息层级优化：多选模式化、标签计数说明、移除无含义状态点**（改 [`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts) 及 16 种语言字典）：
  - **勾选框改为「多选模式」**：卡片库工具栏新增「多选」按钮，默认不显示勾选框；开启后卡片（画廊 + 表格两种视图）才出现勾选框，卡片点击变为选择，再点「完成」退出并清空选择。表格视图的选择列也只在多选模式下出现。
  - **标签计数不再用 `+5`**：首标签保留 `#tag` 样式，后续数量改为明确的「还有 5 个标签」小胶囊（悬停可看完整标签列表），表格视图同样处理，避免被误解为「加 5 个」。
  - **移除左下角无语义绿点**：到期信息只保留文字「到期 445 天后」+「熟记度 98%」，不再用没有说明的颜色圆点；特殊状态（暂停/搁置/新卡）仍由顶部状态徽章表达。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 122 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.22 → 1.4.23。

## [v1.4.22] - 2026-11-13

- **[DeepSeek] 支持脚本型选择题/刷题模板卡组：自动沙盒 + gData 兼容垫片**（改 [`bridge/review_service.py`](bridge/review_service.py)、[`frontend/src/components/reviewer/SandboxCardFrame.tsx`](frontend/src/components/reviewer/SandboxCardFrame.tsx)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)；[`tests/test_general_fixes.py`](tests/test_general_fixes.py) 新增 4 项回归）：
  - **现象**：新增的「（单/多）选择题模板」卡组在 Studio 里只显示题干，没有选项；原生 Anki 里选项正常。
  - **根因**：这类模板（`选择题模板（单选多选自动匹配）`）把选项/答案藏在隐藏 div 里，用模板脚本生成可点击选项并判分，脚本还依赖作者配套插件注入的全局 `gData`。默认渲染出于安全会剥掉 `<script>`，所以只剩题干；沙盒模式虽然保留脚本，但缺少 `gData` 会直接抛 `ReferenceError`，选项同样不出现。
  - **修法**：
    1. 后端 `_template_needs_script_shim()` 自动识别「模板含脚本且依赖 gData / Image Occlusion 标记」的卡，序列化时标记 `needsSandbox`，前端无需手动开兼容模式即可走沙盒；
    2. `SandboxCardFrame` 在模板脚本之前预置一个中性的 `window.gData` 兼容对象（`clickedValues/correct/total/sum/score/...`），原模板的选项生成、单选/多选、点击、判分、正确率统计与解析全部保留；
    3. 顺带覆盖 **Image Occlusion Enhanced**（默认渲染只有一个隐藏 ID 的空白卡，现在自动沙盒执行遮罩脚本）。
  - **验证**：在 Chromium 的 `sandbox="allow-scripts"` iframe 中实测原模板：生成 4 个选项、可点击、翻面后显示「正确答案 / 你的答案 / 得分 / 正确率 / 解析」；Python 122 项（新增 4 项自动沙盒识别回归）、`tsc --noEmit`、前端单元 63 项、Bundle 审计、隔离场景冒烟 692/692、打包全绿。版本 1.4.21 → 1.4.22。
  - **仍待覆盖的交互卡类型**（已排查，下一步处理）：`{{type:}}` 输入框被 sanitizer 移除；旧版 `Image Occlusion` 需要插件预处理；`Cloze (overlapping)` 的 `[[oc1::...]]` 标记需要插件展开；`\ce{}` 等 mhchem 进阶 LaTeX；外部 iframe / YouTube 等网络内容。

## [v1.4.21] - 2026-11-13

- **[DeepSeek] 重写「关于」页设计理念文案：从技术自夸改为用户视角的文艺表达**（改 16 种语言字典的 `settingsPhilosophyTitle` / `settingsPhilosophyBody`）：
  - **旧文案**：「专注 90% 核心心流，零数据锁定」+ 罗列复习/制卡/检索/统计/减负并强调「100% 读写 Anki SQLite」，偏自我发挥、技术堆砌。
  - **新文案（简体）**：「设计理念：把专注还给你」/「每天坐下来复习的那十几分钟，本该是安静的。我们收起多余的按钮和打断，只把卡片、进度和节奏留给你；内容始终存放在你自己的 Anki 里——来去自由，始终是你的。」
  - 16 种语言同步意译，语气统一为「对用户说话」而不是「介绍自己」。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 118 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.20 → 1.4.21。

## [v1.4.20] - 2026-11-13

- **[DeepSeek] 设置-关于完善：动态版本号、产品亮点、小红书与 GitHub 外链**（改 [`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`bridge/router.py`](bridge/router.py)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts) 及 16 种语言字典；[`tests/test_general_fixes.py`](tests/test_general_fixes.py) 新增 3 项回归）：
  - **动态版本号**：版本卡原先写死 `Version 1.3.0`，现在读取 `manifest.json` 的 `human_version`（`envInfo.studioVersion`），并保留平台 / Anki 版本徽章。
  - **产品亮点**：新增一行卖点摘要（沉浸式桌面界面 · 16 种语言 · FSRS 调度 · 休假守护 · 零数据锁定），16 种语言同步。
  - **关注与反馈**：新增「关注与反馈」区块，包含 **小红书主页**（<https://www.xiaohongshu.com/user/profile/6496d6f8000000001001ff0f>）与 **GitHub 源码 / 反馈** 两个入口。链接通过新增的 `open_external_url` action 交给系统浏览器打开（WebView 从 `file://` 加载，直接导航会把整个工作区替换成网页）；只放行 `http(s)`，拒绝 `javascript:` / `file:` / `data:` 等 scheme。
  - **验证**：Python 118 项（新增 3 项关于页/外链回归）、`tsc --noEmit`、前端单元 63 项、Bundle 审计、隔离场景冒烟 692/692、打包全绿。版本 1.4.19 → 1.4.20。

## [v1.4.19] - 2026-11-13

- **[DeepSeek] 离开复习界面时停止音频播放**（改 [`bridge/review_service.py`](bridge/review_service.py)、[`bridge/router.py`](bridge/router.py)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)；[`tests/test_general_fixes.py`](tests/test_general_fixes.py) 新增 4 项回归）：
  - **现象**：卡片正面/背面音频（较长时）播放中返回首页，声音继续播放。
  - **根因**：音频由 Anki 的 `aqt.sound.av_player` 播放，与前端组件生命周期无关；退出复习只切换了界面，从未下发停止指令。
  - **修法**：新增 `stop_audio` 后端 action（优先 `av_player.stop_and_clear_queue()`，回退 `av_player.stop()` / `aqt.sound.stop()`）；前端在 `exitReview()`、`setActiveTab()` 离开复习、答题切下一张时调用，并在 `ReviewerView` 卸载时兜底停止。
  - **验证**：Python 115 项（新增 4 项停止音频回归）、`tsc --noEmit`、前端单元 63 项、Bundle 审计、隔离场景冒烟 692/692、打包全绿。版本 1.4.18 → 1.4.19。

## [v1.4.18] - 2026-11-13

- **[DeepSeek] 复习完成提示按会话范围区分：单牌组显示「当前牌组」，全牌组才显示「今日全部」**（改 [`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx) 及 16 种语言字典）：
  - **现象**：只复习完一个牌组时，完成弹窗写「恭喜完成今日牌组复习！」，容易被理解成「今日所有牌组都学完了」。
  - **修法**：按 `reviewScopeDeckId` 区分——单牌组会话用新文案「恭喜完成当前牌组复习！」/「当前牌组所有到期卡片均已完成 FSRS 间隔重算…」；只有首页「开始今日学习」（scope = `'all'`）才用「恭喜完成今日全部复习！」。
  - **验证**：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 111 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.17 → 1.4.18。

## [v1.4.17] - 2026-11-13

- **[DeepSeek] 复习会话按批续学：进度跨批累计 + 「本批完成，继续下一批」提示**（改 [`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts) 及 16 种语言字典）：
  - **先澄清 100 的语义**：单批 100 张是 IPC 传输批量（后端 `limit` 默认 100），**不是每日上限**；每天实际可学多少由 Anki 调度器决定（新卡/复习限额、learn-ahead、兄弟卡埋没）。超过 100 张时会自动续批，50/150/300 都一样。
  - **续批不再静默跳回 1/100**：进度改为跨批累计（例如第一批学完后显示 `101 / 200`），并在批次衔接时弹出「本批 100 张已完成，继续下一批」；只有调度器真的返回空才显示「恭喜完成今日牌组复习！」——不会把「100 张学完」误报成「今日学完」。
  - **验证**：150 张新卡的合成集合上，batch1 = 100，全部答完后重新取队列非空（成功续批）；Python 111 项、`tsc --noEmit`、前端单元 63 项、Bundle 审计、隔离场景冒烟 692/692、打包全绿。版本 1.4.16 → 1.4.17。

## [v1.4.16] - 2026-11-13

- **[DeepSeek] 修复复习会话「首页 360 张却只学 20 张就显示今日完成」+ 学习步卡片丢失**（改 [`bridge/review_service.py`](bridge/review_service.py)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)；[`tests/test_general_fixes.py`](tests/test_general_fixes.py) 新增 5 项回归）：
  - **根因 1（首页与会话口径不一致）**：首页「开始今日学习」之前只启动 `decks[0]`（第一个牌组）的会话，而首页数字是全部牌组汇总，于是出现「首页 360 张、会话只有 20 张」。
  - **根因 2（学习步卡片被丢掉）**：会话队列是启动时的一次性快照；答完最后一张就直接判「今日完成」，但刚答完的卡还处在 1m / 10m 学习步，Anki 的 learn-ahead 会把它们放回调度器队列（原生界面会继续考）——我们没再问调度器，于是误报完成，首页也看不到待复习的 17 张。
  - **修法**：`get_review_queue(deckId="all")` 跨全部顶层牌组逐个取 Anki 原生队列（每日限额、learn ahead、兄弟卡埋没都交给调度器）并合并去重，取完恢复原来的当前牌组；首页「开始今日学习」改传 `'all'`；队列耗尽时先等 `answer_card` 落库，再调用 `start_review` 重新取队列——有卡就续上（`isSessionComplete=false`），只有调度器真的返回空才显示「今日已完成」。
  - **验证**：真实集合副本上「全部牌组」队列 = 各顶层牌组 pending 之和（42 = Default 18 + 错题 24）；全新集合上答完唯一新卡（Good → 10 分钟学习步）后重新取队列仍返回该卡，不再误判完成。Python 111 项（新增 5 项聚合队列断言）、`tsc --noEmit`、前端单元 63 项、Bundle 审计、隔离场景冒烟 692/692、打包全绿。版本 1.4.15 → 1.4.16。

## [v1.4.15] - 2026-11-13

- **[DeepSeek] 首页牌组区入口文案「全部牌组管理」精简为「牌组管理」**（改 [`frontend/src/i18n/translations.ts`](frontend/src/i18n/translations.ts)、[`frontend/src/i18n/locales/zh-TW.ts`](frontend/src/i18n/locales/zh-TW.ts)）：该入口只是切换到牌组页签，没有「全部 / 部分」的筛选语义；其他语言（Manage Decks / デッキ管理 …）本来就没有这层冗余，简繁中文对齐。
  - 验证：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 106 项、打包全绿。版本 1.4.14 → 1.4.15。

## [v1.4.14] - 2026-11-13

- **[DeepSeek] 移除「卡片信息」面板底部多余的「切回原生」按钮**（改 [`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)）：该入口与三层防迷失机制（`Ctrl+Opt+M` / `Ctrl+Alt+M` 快捷键、工具菜单、原生工具栏胶囊）完全重复，放在卡片检查器底部既占空间又容易误触。移除后原生兜底入口一个不少。
  - 验证：`tsc --noEmit`、前端单元 63 项、Bundle 审计、Python 106 项、隔离场景冒烟 692/692、打包全绿。版本 1.4.13 → 1.4.14。

## [v1.4.13] - 2026-11-13

- **[DeepSeek] 修复兼容模式图片全部破图：QtWebEngine 默认禁止 file:// 页面加载本地媒体服务**（改 [`__init__.py`](__init__.py)、[`tests/test_general_fixes.py`](tests/test_general_fixes.py)；README / DESIGN 计数同步）：
  - **现象**：同一张图卡在默认模式正常显示，切到「兼容模式」后图片变成破图（Track B 沙盒 iframe 里所有媒体都加载失败）。
  - **根因**：沙盒 iframe 为了隔离模板脚本使用 `sandbox="allow-scripts"`（opaque origin），媒体只能走 Anki 本地媒体服务 `http://127.0.0.1:<port>/...`；而插件 SPA 是用 `file://` 加载的，QtWebEngine 默认 `LocalContentCanAccessRemoteUrls = false`，会在引擎层直接拦截该请求。默认模式媒体是 `file://`，所以不受影响——正好对上「默认正常、兼容模式破图」。
  - **修法**：创建 WebView 时显式开启 `LocalContentCanAccessRemoteUrls` 与 `LocalContentCanAccessFileUrls`。用 Anki 自带 PyQt6 + 真实媒体服务探针验证：开启前 sandbox / 普通 img 的 `naturalWidth=0`，开启后全部为 `611`（同时确认不会因 `Origin: null` 被媒体服务拒绝——实际 `<img>` 请求不带 Origin）。
  - **验证**：Python 106 项（新增 1 项入口配置守卫）、`tsc --noEmit`、前端单元 63 项、Bundle 审计、隔离场景冒烟 692/692、打包全绿。版本 1.4.12 → 1.4.13。

## [v1.4.12] - 2026-11-13

- **[DeepSeek] 新增真实 .apkg 卡组显示兼容性测试（17 个 AnkiWeb 排名卡组）+ 修复 @charset 导致的模板 CSS 作用域失效**（新增 [`tests/apkg/`](tests/apkg/README.md)（`run.py` / `render_check.mjs` / `decks.json` / `known_issues.json`）；改 [`bridge/media_utils.py`](bridge/media_utils.py)、[`tests/scenarios/gate.sh`](tests/scenarios/gate.sh)、[`tests/test_general_fixes.py`](tests/test_general_fixes.py)、[`README.md`](README.md)、`docs/DESIGN_AND_DEV_GUIDELINES.md`）：
  - **测试框架**：每个 `.apkg` 导入临时隔离 collection（不碰真实数据），按卡型抽样走 `ReviewService` / `SearchService` 真实序列化管线，再由 Node 端用界面同一个 `renderMathAndRichHtml` 渲染抽样 HTML。断言覆盖空卡面、`<script>` / `[sound:]` / 模板占位符残留、图片相对路径、公式实体、正反两面 `display:none` 语义、搜索接口正/背面样式下发等。17 个卡组约 16 秒；卡组文件不随仓库分发（默认 `~/Downloads`，可用 `--dir` / `ANKI_STUDIO_APKG_DIR`），缺失时 SKIP 不失败；`gate.sh --with-apkg` 可并入场景门禁。
  - **修复真实 bug**：`scope_card_css` 遇到以分号结束的 at-rule（`@charset` / `@namespace`）时，会把后面的第一个选择器粘成 at-rule 前缀，导致该规则既不作用域化、也不参与「背面揭开隐藏」。JLPT10k 的模板 CSS 首行正是 `@charset "UTF-8";`。新增状态机区分「选择器区 / 声明区」，并补 2 项 Python 回归。
  - **断言口径修正**：公式里的 `&gt;` / `&nbsp;` 属于前端可解码实体，不再误报；`display:none` 只认声明区，不误报 `[style*='display: none']` 这类选择器。
  - **已知限制（可追踪）**：mhchem `\ce{}`、`\overline` / `\underset` / 嵌套 `\sqrt` 尚未支持（自研迷你 LaTeX 渲染器），记录在 `known_issues.json`，命中降级为 `[WARN]` 并打印原因。彻底解决需改用 KaTeX（含 mhchem 扩展）。
  - **验证**：17 个真实卡组 0 失败（2 个已知限制 WARN）；Python 105 项、`tsc --noEmit`、前端单元 63 项、Bundle 审计、隔离场景冒烟 692/692、打包全部通过。版本 1.4.11 → 1.4.12。

## [v1.4.11] - 2026-11-13

- **[DeepSeek] 修复数学公式里的 HTML 实体字面量（`&nbsp;`），并让 LaTeX 函数名按规范正体渲染**（改 [`frontend/src/utils/mathRenderer.ts`](frontend/src/utils/mathRenderer.ts)；新增 [`tests/frontend/specs/mathRenderer.spec.ts`](tests/frontend/specs/mathRenderer.spec.ts) 5 项断言）：
  - **现象**：PCSI 法语数学卡组的公式显示成字面量 `&nbsp;sin(π/2 - t )`（字段原文是 `[$]&nbsp;sin(\frac{\pi}{2} - t )[/$]`），且 `sin` / `cos` 跟着变量一起斜体。
  - **根因**：`formatLatexExpression` 先对公式做 HTML 转义（`&` → `&amp;`），再塞进 `dangerouslySetInnerHTML`；字段里的 `&nbsp;` 因此变成 `&amp;nbsp;` 被原样显示。
  - **修法**：新增 `decodeMathEntities()`，先把 `&nbsp;` / `&amp;` / `&lt;` / `&gt;` / `&quot;` / 数字实体解码，再统一转义；同时把 `\sin`、`\cos`、`\log`、`\lim` 等 LaTeX 函数名渲染成 `not-italic` 正体。
  - **覆盖范围**：复习、Cmd+K、编辑器、卡片库摘要共用同一个 `renderMathAndRichHtml`，一处修复全部生效。
  - **验证**：前端单元套件用该字段原文断言「不再含 `&nbsp;` 字面量、`π` 与分数结构正确、`\sin` 正体」；前端 63 项、Python 103 项、`tsc --noEmit`、Bundle 审计、隔离场景冒烟 692/692、打包全绿。版本 1.4.10 → 1.4.11。

## [v1.4.10] - 2026-11-13

- **[DeepSeek] 卡面正面 / 背面样式彻底分离：搜索预览与编辑器一并修复（通用问题，不是单卡包）**（改 [`bridge/media_utils.py`](bridge/media_utils.py)、[`bridge/review_service.py`](bridge/review_service.py)、[`bridge/search_service.py`](bridge/search_service.py)、[`frontend/src/components/search/CommandPaletteModal.tsx`](frontend/src/components/search/CommandPaletteModal.tsx)、[`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、`docs/DESIGN_AND_DEV_GUIDELINES.md`；[`tests/test_general_fixes.py`](tests/test_general_fixes.py) 新增 1 项并强化既有断言）：
  - **普遍性实测**：本机 collection 的 36 个卡型里 **10 个**（16,411 / 66,256 张卡，约 **25%**）在正面使用 `display:none` 或 `{{hint}}` 隐藏内容：JLPT10k（10,641）、双类型文法卡组（3,241）、UVBasic-English（997）、Ultimate Geography（978）、Cloze Overlapping（463）等。所以这是通用缺陷，不是柯林斯 / 考研英语某个卡包的问题。
  - **修法（正反双作用域）**：`render_native_card_sides` 现在产出两份作用域 CSS——背面 `.anki-native-card`（`reveal_hidden=True`，揭开隐藏段落）与正面 `.anki-native-card-front`（`reveal_hidden=False`，保留 `display:none`）；`wrap_card_with_styles(..., front=True)` 的正面容器同时挂两个类。两面同屏（Cmd+K 预览）时 display 规则互不覆盖。
  - **搜索 / 预览**：`search_cards` 新增 `cardFrontStyles`（按卡型去重）；`useAppStore` 新增 `cmdKFrontCardStyles` / `libraryFrontCardStyles`；Cmd+K 右侧预览与编辑器预览都改为按面选 CSS（正面保留隐藏、背面揭开）。
  - **规则化**：DESIGN 手册新增红线——任何新增卡面渲染面都必须按面取样式，禁止正反共用一份 CSS。
  - **验证**：真实 collection 上 UVBasic-English 正面 CSS 含 `.anki-native-card-front #ext_collins{display:none}` 且背面不含 `display:none`；Python 103 项、`tsc --noEmit`、前端单元 58 项、Bundle 审计、隔离场景冒烟 692/692、打包全绿。版本 1.4.9 → 1.4.10。

## [v1.4.9] - 2026-11-13

- **[DeepSeek] 词库卡（柯林斯等）正面不再摊开模板默认隐藏的内容**（改 [`bridge/media_utils.py`](bridge/media_utils.py)、[`bridge/review_service.py`](bridge/review_service.py)；[`tests/test_general_fixes.py`](tests/test_general_fixes.py) 新增 5 项断言）：
  - **现象**：`UVBasic-English`（考研英语真题生词 / 柯林斯）复习「`perceive`」这类卡时，原生正面只显示 单词 + 音标 + 真题原句 + 提示入口 + 柯林斯标题栏，Studio 却把 `{{hint::vocab简明}}` 的内容和 `#ext_collins`（柯林斯详解）整段摊在正面。
  - **根因**：模板用 CSS `#ext_collins{display:none}` 与 `{{hint}}` 的 inline `display:none` 把内容藏起来、靠点击/脚本展开。`scope_card_css(reveal_hidden=True)` 会删掉 `display:none`——那是给**背面**揭底用的策略；正面复用了同一份样式表，于是隐藏内容全部可见。
  - **修法**：`build_card_css` 新增 `reveal_hidden` 参数；`NativeRender` 新增 `question_css`；`render_native_card_sides` 同时产出「背面用（揭开隐藏）」与「正面用（保留隐藏）」两份作用域样式表；`sanitize_rendered_card_html` 新增 `reveal_hints` 控制 `{{hint}}` 是否保留 `display:none`。复习服务正面改用 `question_css`，背面逻辑不变。
  - **验证**：真实 collection 副本上该卡正面 CSS 含 `.anki-native-card #ext_collins{display:none}`、hint 保留 inline `display:none`，背面已揭开；Python 102 项、`tsc --noEmit`、前端单元 58 项、Bundle 审计、隔离场景冒烟 692/692、打包全绿。版本 1.4.8 → 1.4.9。

- **[DeepSeek] 构建脚本打包后自动复制到 `~/Downloads`**（改 [`scripts/build_ankiaddon.py`](scripts/build_ankiaddon.py)、[`README.md`](README.md)）：`python3 scripts/build_ankiaddon.py` 打包完成后会打印产物 SHA-256，并把 `.ankiaddon` 复制到 `~/Downloads/anki_modern_os.ankiaddon`（覆盖旧包），省去手工拷贝；`--no-downloads` 可关闭该行为，Downloads 不可写时只警告、不影响打包。发布说明已同步进 README。

## [v1.4.8] - 2026-11-13

- **[DeepSeek] 复习队列改用 Anki 原生 v3 调度器顺序（「同一张卡多出例句」的真凶）+ 沙盒开关文案改为「兼容模式」**（改 [`bridge/review_service.py`](bridge/review_service.py)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、16 个 i18n 字典；[`tests/test_general_fixes.py`](tests/test_general_fixes.py) 新增 7 项队列断言）：
  - **1. 队列顺序与原生逐张一致**：用户反馈「同一个笔记，原生正面只有 1 条例句，Studio 却有 3 条」。用真实 collection 副本复现后确认**不是渲染错误**——Studio 对每张卡的 `frontHtml` 与原生 `card.render_output().question_text` 逐字一致；真凶是 `get_review_queue()` 用 `find_cards()` 自拼队列（card id 升序），而 Anki v3 调度器按 gather / sort order 给出的顺序不同。同一「蓝宝书」牌组下，Studio 先打开 Card 01（文法卡，正面 3 条例句），原生先打开 Card 02（例文卡，正面 1 条例句），用户看到的就是「同一张卡多了例句」。
    现改为：显式数字 `deckId` 时先调 `col.sched.get_queued_cards(fetch_limit)` 取 Anki 真实队列（含每日新卡/复习上限、兄弟卡埋没、筛选牌组顺序），再逐张序列化；`get_queued_cards` 不可用（旧 Anki / 测试桩）时回落旧逻辑；队列为空时**尊重每日配额**，不再回落成无限新卡；无 `deckId` 的旧调用保持整库语义。
  - **2. 沙盒开关文案**：复习界面右上角「原生切换」改为「兼容模式」，新增 i18n 键 `compatMode` 并同步 16 种语言；设置页快捷键说明里的「原生切换」语义不变。
  - **验证**：用真实 `测试账号` collection 副本对比，5 个牌组（ROOT / 文法 / 例文 / N1 叶子）首 8 张卡与 `get_queued_cards()` **逐张 MATCH**；Python 97 项、`tsc --noEmit`、前端单元 58 项、Bundle 审计、隔离场景冒烟 692/692、`npm run build` 与 `.ankiaddon` 打包全部通过。版本 1.4.7 → 1.4.8。

## [v1.4.7] - 2026-11-13

- **[Gemini] 根治背诵界面（`ReviewerView`）丢失模板样式的根因 + 落地 Track B 原生沙盒兼容模式（Anki 本地 HTTP 媒体服务 + `SandboxCardFrame`）并完成 8 大 `.apkg` 双轨全量实测**（[`frontend/src/utils/mathRenderer.ts`](frontend/src/utils/mathRenderer.ts)、[`bridge/media_utils.py`](bridge/media_utils.py)、[`bridge/review_service.py`](bridge/review_service.py)、[`bridge/search_service.py`](bridge/search_service.py)、[`bridge/deck_service.py`](bridge/deck_service.py)、[`bridge/router.py`](bridge/router.py)、[`frontend/src/components/reviewer/SandboxCardFrame.tsx`](frontend/src/components/reviewer/SandboxCardFrame.tsx)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`scripts/build_ankiaddon.py`](scripts/build_ankiaddon.py)、[`tests/test_bridge.py`](tests/test_bridge.py)、[`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
  - **1. 定位并根治「编辑器预览有样式、背诵卡片页面却丢失样式」的三大根因（通用修复）**：
    - **真凶一（`mathRenderer.ts` 将 `<style>` 内的换行替换成 `<br/>`，导致整张样式表在 Chromium 中失效）**：编辑器预览直接将 `editingCardData.backHtml` 塞进 `dangerouslySetInnerHTML`，而 `ReviewerView.tsx` 会经过 `renderMathAndRichHtml(currentCard.backHtml)`。该函数末尾执行了 `html.replace(/\r\n|\r|\n/g, '<br/>')`，把 `scope_card_css` 输出在 `<style>...</style>` 里的每一个换行符都插进了 `<br/>`（变成 `<br/>.anki-native-card .connectiveTag{...}`），导致 Chromium CSS 解析器将所有带 `<br/>` 前缀的选择器当作语法错误直接丢弃！现修改 `renderMathAndRichHtml`：在处理前先提取并保护全部 `<style>...</style>` 块，且对含 `.anki-native-card` 的模板 HTML 禁用 `\n -> <br/>` 全局替换，处理完公式与挖空后再原样拼回 `<style>`。
    - **真凶二（问题面 `frontHtml` 此前只取单字段裸文本，丢弃了 `native.question` 模板结构与 CSS）**：此前仅 `backHtml` 走了 `native.answer` + `wrap_card_with_styles`，而 `frontHtml` 只取 `fields[front_key]` 裸文本，导致蓝宝书 `N1N2N3N4N5`（问题面含 `接続 ①` 与例句框）、`eggrolls-JLPT10k`、`Chinese Grammar Wiki` 等卡包在未翻面时丢失模板排版与样式。现统一在 `review_service.py` 与 `search_service.py` 中：只要 `native.question` 包含模板 HTML 结构且与正面字段匹配，即使用 `wrap_card_with_styles(native.question, native_back_css)` 完整保留问题面模板结构与样式（纯文本字段 `front` 仍保持干净词条供标题/TTS 使用）。
    - **真凶三（`ReviewerView.tsx` 外层容器 `whitespace-pre-wrap` 与固定大字号覆盖）**：当 `frontHtml` / `backHtml` 含 `anki-native-card` 时，自动移除外层容器的 `whitespace-pre-wrap` 与固定 `text-[30px] font-bold`，避免模板缩进变成空行或覆盖模板自身字号。
  - **2. 落地 Track B 原生沙盒兼容模式（最大兼容性方案）**：
    - **本地 HTTP 媒体管线（`get_media_http_base_url`）**：在 `media_utils.py` 中接入 `mw.mediaServer.getPort()`，新增 `render_sandbox_card_sides` 与 `build_sandbox_card_css`，将沙盒模式下的 `<img src>` 与 CSS `@font-face` / `url(...)` 统一改写为本地 HTTP URL，彻底解决 `sandbox="allow-scripts"`（无 `allow-same-origin`）下不透明 origin 无法加载 `file://` 字体与图片的问题。
    - **安全隔离沙盒组件（`SandboxCardFrame.tsx`）**：使用 `<iframe sandbox="allow-scripts" srcDoc={...}>`（严格不加 `allow-same-origin`，隔绝父页面 `window.pycmd` 特权桥），内置：① `window.pycmd` 白名单转发 shim（支持 `ans` 翻面、`ease1..4` 评分、`play:...` 音频重播）；② 翻面就地更新 `#qa` DOM 并重跑脚本（零白闪）；③ `ResizeObserver` + 图片 `load` 自适应高度回传；④ 焦点在 iframe 内时转发 `Space` / `Enter` / `1~4` 快捷键回父页面。
    - **按卡型（Note Type）一键切换并持久化记忆**：在 `ReviewerView.tsx` 顶栏新增原生沙盒模式开关按钮，通过 `toggle_notetype_sandbox` 按 `notetypeId` 写入 `sandbox_notetype_ids` 配置，一次选择永久记住。

- **[DeepSeek] 补前端测试盲区 + 新增运行时 patch 自检 + 同步文档**（新增 [`tests/frontend/`](tests/frontend/README.md)、[`bridge/compat.py`](bridge/compat.py)、[`tests/test_patch_health.py`](tests/test_patch_health.py)；改 [`bridge/router.py`](bridge/router.py)、[`__init__.py`](__init__.py)、[`README.md`](README.md)、[`config.md`](config.md)、`docs/DESIGN_AND_DEV_GUIDELINES.md`、[`tests/scenarios/README.md`](tests/scenarios/README.md)）：
  - **1. 前端单元套件 `tests/frontend/`（58 项，零新增依赖）**：现有门禁只有字符串审计，拦得住「护栏被误删」，拦不住「逻辑算错」。新增 `run.mjs` 复用 `frontend/node_modules` 里 Vite 已装的 esbuild，把 suite 打成 CJS 后由 Node 执行，`react-dom/server` 做叶子组件静态渲染，不需要 vitest/jsdom。覆盖：`themeTokens`（8 强调色 × 3 主题令牌与 CSS 变量契约、OLED/Dark/Light 明度序）、`deckPalette`（5 步轮转、首卡=品牌色、正负索引回绕、**色相偏移 ≤15° 不出族**、不改入参）、`mediaUrl`（编码只做一次、`http/data/blob/file://` 放行、`data-anki-media` 兜底、`<img>` 重写幂等、cloze/`[sound:]` 不被误伤）、`translations`（16 语言别名归一、`pref → Anki → browser` 回退链、RTL、快捷键跨平台、相对时间）、`render`（Logo / SyncStateIcon 四状态 / StreakFlameBackdrop 的静态渲染与 a11y 属性）。已做负向对照确认失败会以非 0 退出。
  - **2. 运行时兼容性自检 `bridge/compat.py`**：所有 patch 都是 `try/except` 包住的私有接口接管，失败时「不崩但静默降级」（用户只会看到原生黄 tooltip/进度弹窗回来了）。新增 `collect_health()` 汇总 Anki 版本（按 `int_version()` 口径换算并与 `manifest.json` 的 `min_point_version` 交叉校验）+ 4 个补丁 + 8 个生命周期钩子的生效状态，`state: ok|degraded`，逐条给出原因；`AnkiModernHost.refresh_patch_health()` 在 `initialize()` 末尾执行，降级时打印 `patch health` 报告，healthy 仅在 `debug_mode` 下打印；新增 IPC action `get_patch_health`（`BridgeRouter` 新增可选 `health_getter`，默认返回 `{}`，不破坏既有构造调用）。
  - **3. 测试**：`tests/test_patch_health.py` 共 20 项，覆盖版本换算边界（`26.09.4→260904`、`2.1.66→20166`）、缺失补丁/必需钩子必须 degraded 且点名、可选钩子缺失不降级、未知/过低版本、`format_health_summary`、Router action 三种情形（注入报告/默认空/health getter 抛异常仍返回结构化解），以及脱离 Anki 运行时 `refresh_patch_health()` 不抛异常。Python 单测 50 → **70**。
  - **4. 文档同步**：`DESIGN_AND_DEV_GUIDELINES.md` 版本对齐 v1.4.6、强调色由「4 套 + 旧色值」更正为代码真实的 **8 套**（`#3076C3` 经典蓝等，并指向 `themeTokens.ts` 为唯一真实源）、补上运行时自检规范、把门禁流水线扩到 6 步并写明「字符串审计 ≠ 算得对」；`README.md` 更新测试命令与兼容性表（新增「运行时自检」行）；`tests/scenarios/README.md` 更正 action 计数（48 个，8 个纯 UI 不适合无头，38/40 已覆盖，点名 `toggle_notetype_sandbox` 与 `get_patch_health` 两个缺口）；`config.md` 补记 `sandbox_notetype_ids`。
  - **验证**：`python3 -m unittest discover -s tests -p "test_*.py"` → 70 OK；`node tests/frontend/run.mjs` → 58 CHECKS PASSED；`node tests/test_frontend_bundle.mjs` → ALL CHECKS PASSED。本次未改动 `frontend/src` 应用代码，故未重建 `web/`，避免覆盖并行开发中的构建产物；`bridge/compat.py` 在下一次打包时会按 `bridge/*.py` 白名单自动进入 `.ankiaddon`。

- **[DeepSeek] 三处通用修复：沙盒样式表不再被振假名清洗误删、搜索/复习统一整页翻面与多模板正面判定、编辑器按卡型注入词库模板 CSS**（改 [`bridge/media_utils.py`](bridge/media_utils.py)、[`bridge/review_service.py`](bridge/review_service.py)、[`bridge/search_service.py`](bridge/search_service.py)、[`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)；新增 [`tests/test_general_fixes.py`](tests/test_general_fixes.py)）：
  - **1. `convert_furigana_to_ruby` 先提取 `<style>` / `<script>` 再清洗**：该函数原本无条件 `STYLE_BLOCK_RE.sub("")`，在沙盒渲染路径上会把模板自带样式表整段删掉——iframe 里只剩无样式裸文本，而因为正文仍然正确，任何只比对正文的测试都发现不了。新增 `preserve_style_blocks` 开关：开启时先把两类块换成占位符，只对正文做振假名转换与 MDX 标记清洗，最后原样拼回；`resolve_media_for_sandbox` 改走该开关，替换掉原先手工 `re.split` 的块保护写法（漏一类块就会复现误删）。
  - **2. 搜索与复习共用整页翻面判定 + 模板优先的正面字段判定**：新增 `resolve_replace_front_on_flip()`（Cloze / IO 统一排除）与 `resolve_front_field_name()`——后者按**这张卡自己的模板** `qfmt` 引用的字段顺序判定正面，跳过 `NoteID` 等元数据，模板不可用时才回落到 `pick_display_field` 的内容比对。`search_service` 新增 `replaceFrontOnFlip` 下发（编辑器/预览拿不到它就会在翻面时重复展示正面），两个服务都以 `card.ord` 指向的模板为判定依据，修掉多模板卡型（日→中 / 中→日）正面串模板的问题。
  - **3. 编辑器按卡型注入词库 `cardStyles`**：搜索接口本就按卡型去重下发模板 CSS（`cardStyles`），但编辑器只渲染字段 HTML、不渲染模板，从卡片库 / Cmd+K 打开的词库卡（柯林斯、蓝宝书等）预览会掉成无样式裸文本。`useAppStore` 新增 `libraryCardStyles`（卡片库搜索结果同样收集），`CardEditorModal` 按 `editingCardData.notetypeId` 取回模板 CSS，注入 `<style>` 并套上 `.anki-native-card > .card` 作用域容器；复习卡反面自带 `<style>` 时保持原有注入方式不变。
  - **4. 进度减负对坏卡健壮（场景门禁暴露的既有 bug）**：`edge` 场景里存在 `ivl`/`due` 越界的卡，Anki 26 的 Rust 后端连 `col.get_card()` 都抛 `IntegralValueOutOfRange`，而 `set_due_date(cids, ...)` 内部要重新读卡——于是**一张坏卡让整批减负抛错**，用户看到「减负失败：None」，几十张正常卡一张都没动。新增 `_filter_schedulable_cids()` 在写入前把调度器读不出来的卡摘出来，正常卡仍走单次批量 `set_due_date`；全部不可调度时明确返回失败且不写回执。**刻意不做「批量失败后逐张重试」**——那会把已部分提交的改期当成成功，破坏崩溃一致性不变量（`test_card_safety_round3` 仍然守着这条线）。
  - **验证**：新增 `tests/test_general_fixes.py` 16 项行为断言（样式块逐字节保留、沙盒脚本不被改写、多模板正面、Cloze/IO 不翻面、搜索接口下发 `replaceFrontOnFlip` 等）与 `tests/test_rescue_robustness.py` 4 项（坏卡摘除、顺序保持、全坏卡失败且不调用调度器），Python 单测 70 → **90** 全绿；`npx tsc --noEmit`、前端单元套件 58 项、Bundle 审计、隔离场景冒烟 **692/692**（含原先失败的 `edge / rescue:amortize`）、`npm run build` 与 `.ankiaddon` 打包全部通过。版本 1.4.6 → 1.4.7。

## [v1.4.6] - 2026-11-12

- **[Gemini] 落地方案「第 1 步」核心架构升级：智能整页翻面 + 3 字段以上编辑器真实字段平铺与空字段折叠 + 渲染文本摘要（`sfld` 仅作兜底）**（[`bridge/media_utils.py`](bridge/media_utils.py)、[`bridge/review_service.py`](bridge/review_service.py)、[`bridge/search_service.py`](bridge/search_service.py)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`tests/test_bridge.py`](tests/test_bridge.py)）：
  - **1. 智能整页翻面（Smart Full-Page Replacement on Flip）**：在 `media_utils.py` 新增 `should_replace_front_on_flip(card, front_plain, full_answer_html)` 与 `render_native_card_sides(..., strip_front_side=...)`，通过模板 `afmt` 是否包含 `{{FrontSide}}` 或渲染答案是否已包含题干正文（兼容 `Chinese Grammar Wiki` 与 `N1N2N3N4N5` 等手写复述正面模板）精确判定是否整页替换；`ReviewService` 下发 `replaceFrontOnFlip` 标志并保留完整答案面，`ReviewerView.tsx` 翻面后自动隐藏上方重复题干与分隔线，实现零重复、贴近原生的翻面切换。
  - **2. 3 字段以上编辑器真实字段平铺与空字段折叠**：`CardEditorModal.tsx` 在新建与 2 字段卡片保持简洁双塔编辑布局，在编辑 ≥3 字段笔记时按卡型真实 `fieldOrder` 顺序直接平铺所有非空字段，并将全部空白字段折叠于「展开更多字段 (N)」按钮下以便按需补填（如 167 字段蓝宝书）；未修改草稿切入预览时直接呈现 `render_output()` 原生渲染结果并尊重 `replaceFrontOnFlip`。
  - **3. 搜索摘要改用渲染文本、`sfld` 仅作兜底**：`SearchService._serialize_library_card` 优先取非元数据模板匹配字段或渲染后 `question_text` 纯文本作为卡片库标题，`sfld`（排序键，如柯林斯 `2005`、蓝宝书 `UUID`）仅在前述均为空时最后兜底。
  - **验证**：新增 `test_33_step1_smart_full_page_flip_and_sfld_fallback`，全部 Python 单测、`tsc --noEmit`、前端构建、`.ankiaddon` 打包与 Bundle 门禁测试 100% 通过。

- **[WorkBuddy] 复核与发版：真实卡包判定分布、编辑器保存路径、已知边界**（不采信自述，全部自己重跑）：
  - **门禁**：49 项 Python 单测、`npx tsc --noEmit`、`npm run build`、Bundle 审计全绿。额外查了编辑器保存路径：`isMultiFieldEdit` 分支按 `noteFieldOrder` 把 `allFieldsMap` **全量**回填进 `mergedFields` 再提交，折叠起来的空字段不会被丢掉——这是「按字段数平铺」最容易出数据事故的地方，确认安全。
  - **整页翻面判定的真实分布**：日语 `eggrolls-JLPT10k` 10,641 张 **100% 由模板 `afmt` 里的 `{{FrontSide}}` 命中**（确定性判定，正是方案第一步想要的）；柯林斯 `UVBasic-English` 997 张 **0 张命中模板、100% 由「答案正文包含正面文本」兜底命中**。柯林斯的答案首行是 `perceive [pə'si:v]}(2005.0) vt.察觉…` 这种内联词条，词与音标都在背面里，所以隐藏上方大标题不丢信息，但**翻面观感会变**：大字主词消失、分隔线消失，整屏让给卡面。这是贴近原生的取舍，已知会变，不是回归。
  - **已知边界（本版不动）**：兜底用的是 `clean_front in ans_plain` 全文包含比对——它在这里的角色是「判重」而非「猜字段」，与之前反对的字段名白名单不是一回事；但若某卡包背面只在例句里顺带提到正面词、并未在开头重述标题，就会误隐藏大标题。真出现反例时把「全文包含」收紧成「答案开头 N 字符内包含」即可，不必回退架构。
  - **中间态说明**：正面目前仍是单字段文本，背面是整张卡，翻面时会从「纯字段」跳到「卡包自己的排版」。这是有意保留的半步，下一步可把正面也换成 `question_text`，彻底不再选字段。
  - 版本号 `1.4.5 → 1.4.6`，`docs/ANKIWEB_LISTING.md` 标题同步，重新打包。

## [v1.4.5] - 2026-11-12

- **[Gemini] 8 大热门第三方 `.apkg` 卡牌库在学习模式、搜索模式与编辑模式下的全面兼容校验与样式修复**（[`bridge/media_utils.py`](bridge/media_utils.py)、[`bridge/review_service.py`](bridge/review_service.py)、[`bridge/search_service.py`](bridge/search_service.py)、[`bridge/edit_service.py`](bridge/edit_service.py)、[`frontend/src/utils/mathRenderer.ts`](frontend/src/utils/mathRenderer.ts)、[`frontend/src/index.css`](frontend/src/index.css)、[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts)、[`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`tests/test_bridge.py`](tests/test_bridge.py)、[`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
  - **校验范围**：以 Anki 原生界面渲染为标准，对下载目录最新的 8 个热门 `.apkg` 卡牌库（`HSK1-6_full_audio_image_and_Vietnamese_meaning_.apkg`、`Chinese_Grammar_Wiki_Study_Deck (1).apkg`、`egg_rollsJLPT_N1N5__v35NO_ENGLISH (1).apkg`、`blank (1).apkg` 成语大全、`N1N2N3N4N5.apkg` 蓝宝书文法、`GRE.apkg` 极品GRE红宝书、`167000.apkg` 考研英语例句、`120.apkg` 高中120文言文实词）进行逐一解包与三模式全链路校验，定位并修复以下 7 类共性及卡包特定渲染问题：
  - **1. 消除背面重复显示正面内容（`{{FrontSide}}` 去重）**：
    - 第三方模板常在 `afmt` 顶部写 `{{FrontSide}}<hr id=answer>`、`<main id="FrontSide">...</main>` 或重复正面 `.hanzi` 块，而 Anki Studio 在复习界面、卡片库与 Cmd+K 预览中上方已常驻展示正面，原样渲染 `answer_text` 会导致正面词条/句子重复出现两次并挤占卡片库 3 行摘要。
    - 在 `media_utils.py` 新增 `strip_front_side_from_answer(answer_html, question_html)`，自动识别并剥离 `<hr id=answer>` 之前的内容、`<main id="FrontSide">` 块、完全匹配的 `question_html` 前缀（如 `GRE.apkg` 与 `Chinese Grammar Wiki` 的 `Translation` 模板）以及重复的 `<div class="hanzi">` 题干块，同时清理 `{{type:...}}` 残留的 `<input id=typeans>` 占位框。
  - **2. 日语振假名 ` 漢字[かな]` 转 `<ruby>` 与题干防剧透**：
    - `egg_rollsJLPT` 与 `N1N2N3N4N5` 在字段内使用 Anki 日语插件语法 ` 漢字[かな]`（如 `一[いち] 敗[ぱい] 塗[と] 地[ち]`、`山田[やまだ] 監督[かんとく]`）。此前直接取原始字段展示时会在正面、卡片库与编辑器预览中直接暴露裸方括号读音。
    - 在后端 `media_utils.py`（`convert_furigana_to_ruby`）与前端 `mathRenderer.ts` 中新增假名专用正则（严格仅匹配假名读音，不误伤英语音标 `[ə'bændən]` 或汉语拼音 `[ài]`），自动转换为 `<ruby>漢字<rt>かな</rt></ruby>`；当模板正面使用 `{{kanji:...}}` 不显示注音时（如 `N1N2N3N4N5` 例句卡），正面自动剥离方括号读音防止提前剧透，翻面后在 `frontAnswerHtml` 中完整呈现 `<ruby>` 振假名。
  - **3. 还原 `egg_rollsJLPT` 脚本动态注入的 `［词性］` / `［例句类型］` 徽标并清理无效装饰栏**：
    - `eggrolls-JLPT10k-v3.5` 将 `{{VocabPoS}}` 与 `{{SentType1..4}}` 写在 `<script>` 中由 `setType()` 动态注入 `［名］`、`［一］`、`［例］`、`［関］`、`［対］`、`［訳］`，且 CSS `.LabelIndent` 预留了 `-3em` 悬挂缩进；直接剥离脚本会导致词性与同反义词标签消失且整段左移悬空。
    - 新增 `_apply_jlpt_script_transforms()` 在剥离 `<script>` 前提取词性与例句类型并注入 `<em lang="ja">［...］</em>`，同时移除卡片顶部不生效的 `.Top` 导航栏与 `.Search` 外部搜索按钮。
  - **4. 修正 `N1N2N3N4N5`（167 字段 26 模板）例句卡正面字段识别与内嵌 `<style>` 污染**：
    - 升级 `pick_display_field()`：忽略 `NoteID`、`Note ID`、`Link`、`Level`、`SubOrder` 等元数据字段，通过 `plain_text_of()` 剥离 `<style>`、`<script>`、`<rt>`、振假名括号与行内格式标签后再与模板正面比对；针对蓝宝书 Card 02~26 例句卡（`class="sentenceexample"`）优先匹配 `Example1..25` 字段，避免误取 `Level`（`N1`）或语法词条 `Word`。
  - **5. 补齐 `Chinese Grammar Wiki` 正面提问提示语与 `HSK1-6` 背面核心释义/表格自适应**：
    - 提取 `CGW-ValidExample` / `CGW-InvalidExample` 正面模板顶部的 `<div class="header">Is this sentence grammatically correct?</div>` 挂在题干上方，避免判断正误卡变成无提示句子；
    - 为 `HSK1-6` 背面自动置顶补齐模板漏写的 `Phiên âm`（拼音）与 `Tiếng Việt`（越南语核心释义），在 `scope_card_css` 中过滤刺眼的 `.card { background-color: green }` 与超长 `min-height`，并在 `index.css` 中为 `.anki-native-card` 与卡片库预览增加 `<table width=2000>` 宽度钳制（`max-width: 100% !important; width: auto !important`）与 `td#I_C img` 行内图标对齐规则。
  - **6. 清洗 `120.apkg` 与 `HSK1-6` 的 MDX 词典序号标记 `` `1` `` / `` `2` ``**：
    - 在 `media_utils.py` 与 `mathRenderer.ts` 中新增 `MDX_INDEX_MARKER_RE`（`` `\d+` ``），消除文言文实词与 HSK 词典字段中残留的 `` `1` ``、`` `2` `` 反引号数字标记。
  - **7. 编辑模式（`CardEditorModal.tsx` / `ReviewerView.tsx` / `edit_service.py`）字段智能匹配与多字段体验优化**：
    - 新增 `pickEditorFrontAndBackKeys` 并扩展 8 卡包正反面字段别名（正面：`单词`、`VocabKanji`、`Mặt trước`、`中文`、`Word` 等；背面：`解释`、`VocabDefSC`、`Tiếng Việt`、`English`、`Explain1` 等），严格跳过 `NoteID`、`Link`、`Level`、`Audio` 等元数据字段与 `音标`、`Pinyin`、`Phiên âm`、`VocabFurigana` 等注音字段，解决打开 `egg_rollsJLPT`、`GRE`、`N1N2N3N4N5`、`Chinese Grammar Wiki` 编辑时正反面落入 `NoteID`、`Link` 或 `音标` 的问题；
    - 优化多字段卡包（如 `N1N2N3N4N5` 167 字段、`egg_rollsJLPT` 36 字段）在编辑弹窗中的附加字段展示：非空字段置顶排列、折叠大量空白占位字段，并对含 HTML 表格/图片或长文本的附加字段自动切换为多行 `<textarea>`。
  - **验证**：新增 `test_32_eight_popular_apkg_models_study_search_edit_compatibility` 与 Bundle 审计 `Item #41`，8 个 `.apkg` 真实数据三模式仿真校验、`npx tsc --noEmit`、`npm run build`、`node tests/test_frontend_bundle.mjs` 与 48 项 Python 单测 100% 通过。

- **[WorkBuddy] 发版收尾：把 `render_native_card_sides` 的注释补回来**（改 [`bridge/media_utils.py`](bridge/media_utils.py)）：
  - 上一条改动把这函数的 docstring 压成了一句“用 Anki 自己的模板引擎渲染正反两面”，顺手删掉的正是「**绝不能传 `browser=True`**」那段——而那是 v1.4.4 花半天才定位到的结论（`browser=True` 会把正面退化成第一个字段的原样文本，`{{FrontSide}}` 跟着塌掉，用户看到的就是一串 uuid）。CHANGELOG 里写着，但改代码的人未必翻到；注释留在出事的那一行才拦得住。
  - 同步把新职责写进去：背面现在还要过 `strip_front_side_from_answer` 剥掉 `afmt` 顶部重复的 `{{FrontSide}}`，否则 Studio 上方已展示的正面会和背面重复一遍。
  - 纯注释改动，48 项单测与前端产物均无变化；本次发版一并处理：版本号 `1.4.4 → 1.4.5`、`docs/ANKIWEB_LISTING.md` 标题同步、重新打包。

## [v1.4.4] - 2026-11-12

- **[WorkBuddy] 日语卡包显示“乱码”：`browser=True` 是降级渲染，正面直接给出一串 uuid**（改 [`bridge/media_utils.py`](bridge/media_utils.py)、[`bridge/review_service.py`](bridge/review_service.py)、[`bridge/search_service.py`](bridge/search_service.py)、[`tests/test_bridge.py`](tests/test_bridge.py)）：
  - **现象**：用户装上 `egg_rollsJLPT_N1N5__v35NO_ENGLISH.apkg`（`eggrolls-JLPT10k-v3.5` 卡型，36 字段，日-中 / 中-日 两个模板）后说“日语好像会显示乱码”。实际不是编码问题，是**正面位置显示了一串裸 uuid**——`469b5ba2-a0bb-11ef-9eca-75d1f1bae144`，背面开头也是同一串，后面的假名汉字部分反倒是对的。
  - **根因一（真正的坑）：`card.render_output(browser=True)` 不是“关掉钩子的同一个渲染”**。v1.4.1 的注释里写着“拿 UVBasic-English 997 张卡比对过，`browser` 取 True/False 输出完全一致”——**这句话是错的**。`browser=True` 走的是浏览器列表那条**降级**路径，`question_text` 会直接退化成“第一个字段的原样文本”，`{{FrontSide}}` 也跟着塌成那一个字段。UVBasic-English 恰好把主词放在第一位，所以退化不可见；换到这个卡包就现原形。同一个模板实测：`browser=True` 正面 **36 字符**，`browser=False` 正面 **18,778 字符**（完整正文）。柯林斯卡两种模式都是 4,126 字符，这也是它一直“看起来没问题”的原因。
  - **根因二：插件一直把 `fields[0]` 当正面**。Anki 的正面是模板算出来的，跟字段顺序无关。这个卡包把 `NoteID` 排在第一位（第二位才是 `VocabKanji`，也就是真正的主词），于是插件亲手把 uuid 摆到了正面。
  - **修法**：`render_native_card_html` 拆成 `render_native_card_sides`，返回 `NativeRender(question, answer, question_audio, answer_audio, css)` 这个 NamedTuple，正反两面都取模板结果；旧函数保留为只取背面的薄包装，调用方不用改签名。渲染一律 `card.render_output()`，**不带任何参数**——Anki 自己的复习界面就是 `card.question()` → `render_output(reload, browser=False).question_and_style()`，这里必须对齐。
  - **正面取哪个字段交给模板判断**：新增 `pick_display_field(fields, rendered_front)`，按字段顺序找第一个“内容真的出现在模板正面里”的字段。注意传入的必须是**净化之后**的正面——原始渲染结果里那段脚本还带着 `{{text:NoteID}}` 替换出来的 uuid，不先净化的话第一个字段会“看起来出现过”，等于白判。
  - **正面只换字段、不换排版**（有意为之）：第一版试过把整段 `native.question` 连同作用域样式塞进正面，出图立刻暴露两个问题——卡包自己的顶栏（`eggrolls-JLPT10k-v3.5::1-N5 … 反馈`）跑到 Studio 的正面区域里，以及背面里的 `{{FrontSide}}` 与正面重复一遍。所以正面仍然只换那一个字段，整张卡的完整排版交给背面呈现。
  - **顺带清掉 `[anki:play:a:0]` 占位符**：Anki 把 `{{VocabAudio}}` 这类音频字段渲染成重播按钮占位符，等着它自己的复习界面换成按钮。插件不复刻那个按钮（音频走 `audioFiles` 自己的播放条），留着就是页面上肉眼可见的一串方括号标记——而这个卡包的每张卡都带语音，等于每张卡都在露。新增 `MEDIA_PLACEHOLDER_RE` 在净化阶段一并删掉。
  - **回归验证**：柯林斯卡包 `sides.answer` 与修复前 `html` 逐字节相等（`True`），样式表在把 `file:///…/c.media/` 归一化之后也完全相同，正面字段解析回 `英语单词`。真机出图对比见 `~/Downloads/anki-studio-jlpt-uuid-check.png`（不入库）：修复前正面是等宽红字 uuid、背面从 uuid 起头；修复后正面是 `高校`，背面假名注音 `こうこう ⓪`、`高中`、`「高等学校」の略`、例句 `妹は高校に通っています` 的 `<ruby>` 振假名与 `妹妹在上高中` 全部正常，无方框字、无占位符。
  - **性能实测**：`render_native_card_sides` 在真实卡包上 **1.02 ms/卡**（100 张 102 ms），18 KB 正文的净化 0.60 ms/卡，仍在可忽略区间。这个卡型的 CSS 有 9,157 字符（Tailwind 式 reset、`@charset "UTF-8"`、三个指向 `_SourceHanSerif{CN,TW,JP}-Medium.otf` 的 `@font-face`、`:lang(ja)`/`:lang(zh-Hans)`/`:lang(zh-Hant)` 分语言字族），走的是 v1.4.2 那套作用域管线，未做特殊处理；v1.4.3 的「按 `notetypeId` 去重」也仍然安全——用户自己的 8 个卡型（公文/申论）只在 `/* */` 注释里提到 `{{Subdeck}}`。
  - **测试**：`test_28` 的第 6 条断言从“必须带 `browser=True`”改成“必须**不带任何参数**”（桩也改成记录 `(args, kwargs)`，断言 `[((), {})]`）。新增 **`test_31_front_falls_back_to_template_when_first_field_is_not_front`**：锁住「`pick_display_field` 会跳过 uuid / 第一个字段本身就是正面时不动它 / 都不匹配时回落第一个字段 / 空字段表返回空串 / 必须先净化再比对 / 两侧渲染与音频与作用域 CSS / 端到端 `start_review` 取模板正面而非 `fields[0]`」七件事。46 → 47 条。

## [v1.4.3] - 2026-11-12

- **[WorkBuddy] Cmd+K 右侧预览也只显示纯文本：模板 CSS 跟着搜索结果一起下发**（改 [`bridge/search_service.py`](bridge/search_service.py)、[`bridge/media_utils.py`](bridge/media_utils.py)、[`frontend/src/components/search/CommandPaletteModal.tsx`](frontend/src/components/search/CommandPaletteModal.tsx)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)、[`frontend/src/index.css`](frontend/src/index.css)、[`tests/test_bridge.py`](tests/test_bridge.py)）：
  - **现象**：1.4.2 修好了背诵界面，但快速搜索（Cmd+K）右栏的卡片预览还是“认字不认样”——柯林斯的色条、词性小标签、真题块全摊成一段同字号文字。根因和 1.4.2 同源：`search_service` 当时只搬了正文，样式表被有意丢掉（“列表页一屏几十张卡各带一份 `<style>` 既浪费也会互相串味”），而右栏恰好是唯一需要样式的消费者。
  - **样式改为按卡型去重下发**：`_serialize_library_card` 新增 `style_sink` 参数，渲染时把 `build_card_css` 的结果 `setdefault` 进一个字典；`search_cards` 最终把这份字典当 `cardStyles` 返回，每张卡另带 `notetypeId` 指回自己。200 条结果里同卡型只占一个键，实测整包只多一份 7 KB 样式表，而不是 200 份。
  - **作用域从 `id` 换成 `class`**：原来用 `#anki-native-card`，一个页面只能存在一张卡；换成 `.anki-native-card` 之后，同一份样式表可以服务多个渲染点（右栏换卡不必重建样式表）。`wrap_card_html` 与 `wrap_card_with_styles` 拆开：前者只套壳，后者才带 `<style>`，复习界面继续用后者（一张卡一份，省一次请求），搜索侧用前者 + 顶层注入一次。
  - **`render_native_card_html` 加了兜底**：整段“取模板渲染结果”的代码都进了 try/except。第三方卡包的 `css` 字段可能是任意脏数据，以前解析炸掉会把**整张卡**从序列化结果里静默丢掉（`_serialize_library_card` 返回 None），现在最差只是这张卡没有样式。顺手加了 `isinstance` 检查，非字符串一律降级。
  - **补掉深色模式的对比度隐患**：卡包模板 CSS 几乎都按 Anki 浅色主题硬编码 `color:#000` / `background:#fff`，极少认 `nightMode`。`.anki-native-card` 现在固定垫一张白纸（`background:#fff; color:#1d1d1f; border-radius:12px`），浅色主题下看不出变化，深色主题下不会出现“深字压深底”。这是**有意与插件主题解耦**：卡面按 Anki 里的样子渲染，外壳跟随插件主题。
  - **验证方式**：把 `Anki.apkg` 解包还原成临时集合（含 60 个媒体文件），对真实 997 张卡跑 `render_native_card_html` 拿到 7,205 字符作用域样式，再在无头 Chrome 里按右栏结构 1:1 复现浅色/深色两套图比对——修复前是纯文本流水，修复后 `perceive` 标题、`vt.察觉`、Vocabulary.com 绿条、Collins 深蓝条与 ★★★★★、带编号的义项块全部还原，深色主题下也没有不可读区域。
  - **新增 `test_30_search_payload_carries_scoped_css_per_notetype`**：锁住「样式按卡型去重 / 卡片带 notetypeId / 列表正文不夹带 `<style>` / 无模板引擎时不凭空造样式」四件事。

## [v1.4.2] - 2026-11-12

- **[WorkBuddy] 回到模板样式：正文搬了、样式没搬，卡包背面变成一坨无样式纯文本**（改 [`bridge/media_utils.py`](bridge/media_utils.py)、[`bridge/review_service.py`](bridge/review_service.py)、[`bridge/search_service.py`](bridge/search_service.py)、[`tests/test_bridge.py`](tests/test_bridge.py)）：
  - **1.4.1 只做对了一半**：字段回来了，但模板 CSS 完全没跟上。用户看到的是 `.section` 的标题色条、`.extension` 的灰底块、`#chinese a.pos_v` 的词性小标签、`#vocab`/`#collins` 的 logo 条全部消失，整张背面塌成一行行同字号文字。而编辑器预览里样式是好的——因为那里走的是插件自己的排版，掩盖了问题。
  - **不能直接把 css 字段塞进 `<style>`**：这批 2016 年的卡包把整段 HTML 写进 css 字段（`</style>` + `<!-- 注释 -->` + `<style>` + 一段 `function toggle()` 的 `<script>`）。原样注入会撑破样式表，尾部片段变成页面上的可见乱码。新增 `extract_model_css_text`：按 `<style>` 块取内容、剥掉注释与残留标签，没有标签时按纯 CSS 处理。
  - **`@import` 就地展开**：`@import url('_collins_c.css')` 指向 `collection.media`，插件的页面是 `file://` 加载的，相对路径解析不到媒体目录。改为读出该文件、展开到最前面再一起作用域化——顺带消除“先闪一下无样式柯林斯”的加载空窗。路径经 `_rewrite_css_urls` 统一改写为 `file:///…/collection.media/…`，`_vocab_logo.png` / `_collins_logo4.png` 两条背景图实测能正常加载。
  - **作用域化**：`scope_card_css` 做一层花括号扫描，把每条选择器都收进 `#anki-native-card` 之下；`@media` / `@supports` 递归处理，`@keyframes` / `@font-face` 原样保留。`body` / `html` / `:root` 前缀直接替换成容器本身，于是 `body{font-size:…}` 变成容器的基准字号而不是全站。正文用 `wrap_card_with_styles` 包成 `#anki-native-card > .card`——里层那个 `class="card"` 不能省，模板 CSS 基本都以 `.card{color/font}` 打底，缺了它深色主题下就是浅色字压在白底卡面上。
  - **`display:none` 一律删掉**：`#ext_collins{display:none}` 这类折叠块本来靠 `onclick="toggle('collins')"` 点开，而脚本不执行、内联事件也已清掉。留着重则内容永远不可达，所以宁可默认展开。这是**有意偏离原生行为**，等量替换的是“内容必须看得到”。
  - **列表页不注入**：卡包库里一屏几十张卡各带一份 `<style>` 既浪费也会互相串味，`search_service` 只取正文。`build_card_css` 加了 `lru_cache`（同一 notetype 只算一次），整队列 100 张从 40 ms 涨到 121 ms 后回落到可接受区间。
  - **验证方式**：从真实卡包生成 `backHtml`，套进模拟深色主题的容器，用无头 Chrome 出图逐项核对——白底 `#english` 标题块、`#chinese` 灰底块、真题块、Vocabulary.com 绿条、Collins 深蓝条与 ★ 星级全部还原，文字无白压白/黑压黑。产物临时图见 `~/Downloads/anki-studio-card-css-check.png`（不入库）。
  - **新增 `test_29_review_back_injects_scoped_model_css`**：锁住「HTML 大杂烩抽纯 CSS / 选择器作用域 / body 前缀替换 / @import 展开 / url 改写 / display:none 清除 / @media 递归 / 包壳与空值降级」八件事。

## [v1.4.1] - 2026-11-12

- **[WorkBuddy] 背诵界面背面只显示一行音标：背面正文改由 Anki 模板引擎渲染**（改 [`bridge/media_utils.py`](bridge/media_utils.py)、[`bridge/review_service.py`](bridge/review_service.py)、[`bridge/search_service.py`](bridge/search_service.py)、[`tests/test_bridge.py`](tests/test_bridge.py)）：
  - **现象**：用户装上 `Anki.apkg`（997 张 `UVBasic-English` 卡，10 字段）后反馈「编辑时拓展字段都在，学习模式的背面却只有一个音标」。定位到 `_serialize_review_card` 里 `back_raw = fields_dict.get(field_keys[1])`——**把「第二个字段」当成了整张背面**。这个卡包的 `fields[1]` 恰好是 `英美音标`，于是 `中文释义 / vocab简明 / vocab扩展 / 真题原句 / 柯林斯星级 / 柯林斯解释` 六个字段全部被丢掉。只要卡包不是「两字段」形态，拓展字段就会这样整段消失，且编辑界面看不出异常，肉眼很难归因。`_extract_structured_fields` 里写死的 `词源 / 例句 / 提示 / 读音` 四个字段名同样不匹配这个卡包，等于第二重漏掉。
  - **修法**：新增 `media_utils.render_native_card_html(card)`，背面一律取 `card.render_output().answer_text`，`{{字段}}`、`{{#字段}}` 条件段、`{{FrontSide}}`、`{{hint:}}` 由 Anki 自己算完。复习队列与卡包库（`search_service._serialize_library_card`）同源改造，两处不再各写一套。取不到模板引擎时（老版本 / 单测桩）安静回落 `fields[1]`，行为与修复前一致。
  - **验证方式**：用 Anki.app 自带的 Python 3.13 + `app_packages` 直接打开解包后的 `collection.anki2`，对真实 997 张卡跑通渲染；再加载改造后的 `review_service` 复算 `backHtml`，确认六个字段全部回到背面、`<script>/<style>/onclick` 均已清除。`UVBasic-English` 逐卡比对确认 `browser` 取 True/False 输出完全一致。
  - **模板 CSS 故意不注入**：该卡包的 `css` 字段起手就是 `</style>` + html 注释 + `<style>` + `@import` + 一段 `function toggle()` 的 `<script>`——塞进 React 会直接撑破样式表，尾巴变成可见乱码；而且那套样式按白底写（`background-color:#fff`），落到深色主题里是白块，`.card / .section` 这类通用类名还会泄漏到全站。**只保留正文结构，视觉交给插件自己的设计系统**，这也是「柯林斯解释」在插件里默认展开的原因（模板原本靠脚本点击折叠，而 `dangerouslySetInnerHTML` 不执行脚本，藏起来就再也点不开）。
  - **三处必须清掉的模板残留**：`<script>`（不执行，且真执行等于让第三方卡包在本插件的特权 WebView 里跑任意 JS，那里面有 pycmd 桥）、`{{hint:}}` 脚手架（`<a class=hint>` 标签 + `display:none` 的内容块，脚本不跑就没有展开入口，改为直接露出内容）、`onclick` 内联事件（点了会抛 ReferenceError）。
  - **`white-space: pre-wrap` 的连带问题**：正文容器为保留纯文本卡的手动换行用了 `pre-wrap`，而模板缩进是成片 `\n\n\n`，直接注入会变成背面上好几行空行。新增 `normalize_rendered_whitespace` 把换行压成一个空格（不是删掉，避免把相邻行内元素粘成 `foobar`）。
  - **Cloze 与原生遮挡卡不走新路径**：`frontAnswerHtml` 已经负责把挖空补全，背面再叠一份完整答案会让同一句话在翻转时出现两次；原生 IO 仍用 `render_native_image_occlusion`。
  - **性能实测**：`render_output` 走 Rust 后端，100 张卡全字段序列化从 40 ms 起（0.40 ms/卡，含原有的 FSRS 预测与 revlog 查询），可以忽略。`browser=True` 只是为了不触发 `card_did_render` 钩子（那是给真正复习界面用的，批量序列化会误伤别的插件）。
  - **新增 `test_28_review_back_uses_native_template_not_second_field`**：锁住「背面含拓展字段 / 正面维持 field[0] / 脏东西清干净 / hint 内容露出 / 音频从 `answer_av_tags` 补回 / `browser=True` / 无引擎时降级」七件事。

- **[WorkBuddy] 仓库转 public 后的收尾：README 补预览图与缺失的测试命令，清掉「仓库还是私有」的过期说明**（改 [`README.md`](README.md)、`docs/ANKIWEB_LISTING.md`、[`tests/WINDOWS_HANDOFF.md`](tests/WINDOWS_HANDOFF.md)）：
  - **README 顶部加了预览 GIF**（复用 `docs/assets/anki-studio-preview.gif`，相对路径引用，GitHub 侧直接渲染），并为「预览图」新增第 4 小节，写明生成脚本与可调参数。
  - **补上 README 漏写的门禁命令**：原来「自动化测试与体检」只列了 `node tests/test_frontend_bundle.mjs`，漏了 `python3 -m unittest discover -s tests`，照文档做的人会漏跑一半测试。现补齐并注明「两组全绿再提交，改完还要 `npm run build`」。
  - **两处「仓库是私有的」已过期**：仓库已于 2026-11-12 转为 public（`github.com/gripet43/anki-studio` 与 raw 直链均匿名可访问，实测 200）。`docs/ANKIWEB_LISTING.md` §3 改为「已公开，上传前确认文件已推送到 main」；`tests/WINDOWS_HANDOFF.md` 的前置条件改为「可直接匿名 clone，推送才需要凭据」。
  - 历史条目（v1.4.0 第 3 点）里「发布前必须转为 public」的表述保留不动——那是当时的记录，事实已在上一条完成。

- **[WorkBuddy] 重做 AnkiWeb 预览 GIF：定位到「JPEG 白噪声污染调色板」这一真凶，并把生成过程脚本化**（改 [`docs/assets/anki-studio-preview.gif`](docs/assets/anki-studio-preview.gif)、新增 [`scripts/build_preview_gif.py`](scripts/build_preview_gif.py)、`docs/ANKIWEB_LISTING.md`）：
  - **起因**：用户反馈旧版预览图「不是很好看」，并补了 4 张 2944×2086 的 macOS 整窗截图（今日概览 / 全局搜索 / 进度减负 / 休假模式，统一构图、纯白外底）。
  - **真凶是 JPEG 的白色噪声，不是缩放**：截图白底带 ±1 色度噪声，中位切分于是把调色板里的 4~6 个名额发给了几乎相同的白。量化后**纯白像素从 58% 掉到 0%**，整片底色被压到 252 一类「脏白」——观感就是整屏发灰、底色带噪点。修法：量化前把 `min(R,G,B) >= 250` 的像素统一拍成 255。修完 GIF 与源图逐点比对，平区域颜色差值为 **(0,0,0)**，全图平均色差 MAE 0.38–0.53。
  - **全局调色板：试了，然后否掉**。本想共用一套调色板避免换帧跳色，实测共用调色板要迁就四帧平均分布，单帧 **MAE 2.32**，而逐帧自适应只要 **0.24**，差一个数量级（纯白直接归零）。硬切播放时每帧独立出现，跳色问题本就不存在，已回退为逐帧自适应量化，并在脚本 docstring 里写明「别再改回去」。
  - **两个 Pillow 坑**：① `Image.quantize(dither=...)` 被静默忽略——A、B 两版像素差异实测为 **0**，要抖动只能走别的路径，但该路径保真度更差，故放弃抖动；② 预模糊是负收益，MAE 从 0.24 涨到 0.60（0.4px）/ 1.32（0.7px），纯粹糊文字，已移除（LANCZOS 缩放本身自带抗锯齿）。
  - **硬切而非淡入**：3 步淡入把体积从 564 KB 顶到 **3.4 MB**，且中间帧是两张图合成的、落在调色板分布之外，量化质量最差。
  - **成图**：**1200×850 / 4 帧 / 11.2 秒 / 564 KB**。旧版是 900×563 / 13 帧 / 1.36 MB——画布大 33%，体积只有 41%。停留时长不占体积，直接给到 2.8 秒一帧。
  - **脚本化**：原来是一次性命令拼的，改不动也复现不了。新增 `scripts/build_preview_gif.py`，`--width / --hold-ms / --fade-steps / --fade-ms / --loop-back` 全参数化，并校验各帧尺寸一致。
  - **已知短板（未解决，已在文档标注）**：四帧里只有首页是亮屏，后三帧是弹窗叠加「压暗 + 高斯模糊」的背景，平均亮度 243.9 → 181.9 / 161.2 / 156.1，纯白占比 58% → 31/18/17%。这是模态层的真实表现，不宜调色补偿；循环时会有「一帧亮、三帧灰」的落差，待补亮屏截图（卡片库 / 复习界面）后替换掉其中一帧。

- **[WorkBuddy] 改写 AnkiWeb Title 策略：从「功能描述优先」改为「各语言母语词串联」，并补 Description 的渲染风险兜底**（改 `docs/ANKIWEB_LISTING.md`）：
  - **原方案被用户判为理解偏差**：上一版推荐 `Anki Studio — immersive desktop workspace · 16 languages`，逻辑是"功能优先、语言数量次要"。用户指出真实意图是——标题里直接排开各语言中「工作室」这个词，让任何语言的读者扫一眼就认出自己的母语词，从而**零成本**得出"这个插件我看得懂"。`16 languages` 是数字，需要读者额外推理一步才转化为信任，效果弱于母语词本身。
  - **现推荐（72 字符，未超 80 上限）**：`Anki Studio · 工作室 · スタジオ · 스튜디오 · Estudio · Atelier · Werkstatt · Студия`。排序按覆盖面：中文（简繁同形）→ 日 → 韩 → 西（葡语 `Estúdio` 仅差一个重音符，可覆盖）→ 法 → 德（荷语 `Werkplaats` 同源可类推）→ 俄（乌克兰语、保加利亚语近似）。
  - **7 个是硬上限**：以 ` · ` 分隔逐个实测，第 8 个词（`Estúdio` 或 `Stüdyo`）会把标题顶到 **82 / 81 字符**，无解。余下 8 字符放不下任何有意义的词。
  - **刻意剔除 `it` 与 `pl`**：这两国语言里「工作室」就是 **Studio**，与标题中已有的英文原词一字不差，列上去只消耗字符、不产生任何新信息——这两国读者本来就已经看懂了。
  - **代价已明示**：标题不再说明功能。这是有意的取舍，功能由 Tags 与 Description 首句承担，而该首句正是列表页正文第一行，往下拉一行即可补上。
  - **备选表整体重测**：旧表里「窄分隔 9 种 = 73」实测应为 **76**，「7 种 + 功能尾巴 = 88」是占位数字且未给出可用写法。现四条备选全部按真实字符串重新测量（窄分隔 9 种 76 / 窄分隔 8 种 65 / 7 种+「桌面工作区」71 / 功能描述优先 56）。
  - **新发现的一处渲染风险，已写进 §5**：对着 Review Heatmap 的线上页面核过，AnkiWeb 一定渲染的是粗体、斜体、链接、图片、无序列表与 `---`；而 `##` 二级标题官网只说「supports Markdown」，没有明文保证。正文 15 处 `## 语言名` 若不被解析会显示成字面井号，故预先写明兜底：批量换成 `**…**`，分隔效果由已有 `---` 承担。这是**待上传后目视确认**的项，不阻塞发布。

## [v1.4.0] - 2026-11-12

- **[WorkBuddy] 上架 AnkiWeb 前的发布整改：manifest 版本语义修正、同步安全性清理、换档案重挂载、许可证与文档补全**（改 [`manifest.json`](manifest.json)、[`scripts/build_ankiaddon.py`](scripts/build_ankiaddon.py)、[`__init__.py`](__init__.py)、[`bridge/vacation_service.py`](bridge/vacation_service.py)、[`config.md`](config.md)、[`README.md`](README.md)，新增 [`LICENSE`](LICENSE)、[`tests/test_release_safety.py`](tests/test_release_safety.py)）：
  - **1. `min_point_version` 从 `26` 改成 `260904`（最危险的一条）**：反汇编本机 Anki 26.9.4 的 `aqt/addons.pyc` 确认，兼容判断就是 `if int_version() < min_point_version: 不兼容`，而 `int_version()` 返回 `YYMMDD` 整数（26.9.4 → `260904`）。原先写的 `26` 让 `260904 < 26` 恒为假，**等于宣称兼容包括 2.1.x 在内的所有版本**——那类用户装上一个依赖 Qt6 与 AnkiWebView 深度接管主窗口的插件必然崩溃，且会直接反映成差评。现按「只在实测通过的版本上声明」定为 `260904`，后续可在旧版实测通过后再下探。
  - **2. 补齐 `human_version`**：Anki 实际读取的 manifest 字段是 `mod / conflicts / min_point_version / max_point_version / branch_index / human_version`，`version` 它并不读。之前缺 `human_version`，插件列表里不显示版本号。现补成 `1.4.0`。
  - **3. `homepage` 从占位 `https://ankiweb.net` 换成仓库地址**：原值会被当作「支持/主页」链接展示，用户点进去回到首页。现指向 `https://github.com/gripet43/anki-studio`——**该仓库目前是私有的，发布前必须转为 public**，否则链接 404。
  - **4. 打包脚本自动盖 `mod` 并对版本字段做校验**：AnkiWeb 靠 `mod` 判断有无新版本，停在旧值等于推不动更新。现在每次打包无条件把 `mod` 刷成当前时间戳；同时拒绝 `min_point_version < 200000`（拦「写成大版本号」这类笔误）与空 `human_version`。两条守卫均做过变异测试确认会真的报错。
  - **5. 删除 5 处同步不安全的裸 SQL 写库**（`bridge/vacation_service.py`）：这些 `UPDATE cards SET due = ...` 绕过 `col.update_card` / `col.sched.set_due_date`，**不会把 `usn` 置为 -1、也不更新 `mod`**，Anki 会认为该行「已同步」，多设备用户会静默丢失这次改期。它们原本是 `set_due_date` 不存在时的兜底分支，在声明了 `min_point_version` 之后已是不可能走到的死代码，故直接移除并在原位留下说明。`deck_service.py` 中的 `ANALYZE` 保留——它只刷新 sqlite 统计信息，不触碰行数据。
  - **6. 换用户档案后重新挂载界面**（`__init__.py`）：原先只订阅 `main_window_did_init`（每次启动触发一次），而档案切换会重建主窗口中央控件、销毁挂在旧父控件下的 webview，导致界面「消失」且再也切不回来。现新增 `profile_did_open` 钩子重挂，并给 `_ensure_webview` 加上**探活 + 重设父控件**：先 `parent()` 探一次，若抛 `RuntimeError`（C++ 侧已销毁）就把缓存置空重建；父控件变了则 `setParent` 对齐。重挂载只在用户本来就处于现代界面时发生，不覆盖「切回原生」的显式选择。
  - **7. 补 `LICENSE`（MIT）**、重写 `config.md`、修正 `README.md` 的过期表述：`config.md` 原先只列 4 套强调色（实际 8 套）、3 种语言（实际 16 种）、漏了 4 个键，而它就是用户在 Anki「配置」界面看到的说明；README 里的「4 款强调色」「Anki 24+」一并订正，并补了兼容性表与许可段落。
  - **8. 新增 `tests/test_release_safety.py`（5 条）**：锁住上述硬事实——`min_point_version` 必须是 `int_version()` 口径、`human_version` 非空、`homepage` 不得是占位值、`bridge/` 内不得出现绕过官方 API 的写库语句（`ANALYZE` 豁免）、`profile_did_open` 与 `main_window_did_init` 两个钩子都在。裸 SQL 守卫做过变异测试（注入一条 `UPDATE cards SET due = 0` 后精确报出 `safety.py:233`）。
  - **未做（有意为之）**：`setWebExports` 未接入。当前前端用 `file://` 加载，在 r4 的 Windows 与 macOS 上均已验证可用；改成 `/_addons/<id>/` 的 HTTP 加载属于行为变更，无法在无 GUI 环境验证，风险大于当期收益。已记录为后续项：一旦未来 Qt 收紧本地文件互访策略，这条会是白屏的根因。
  - **打包结构复验**：`scripts/build_ankiaddon.py` 产出的包顶层无包裹目录、不含 `__pycache__` / `*.pyc` / `meta.json`、随包 `config.json` 已剥离昵称与学习记录，共 30 个运行时文件，符合 AnkiWeb 的接收条件。

- **[WorkBuddy] 修掉 r4 Windows 验版判失败的 A8：文案里写死的快捷键改为按平台注入**（改 [`frontend/src/i18n/translations.ts`](frontend/src/i18n/translations.ts)、[`frontend/src/i18n/locales/`](frontend/src/i18n/locales/)、[`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`frontend/src/components/quick-add/ImageOcclusionEditorModal.tsx`](frontend/src/components/quick-add/ImageOcclusionEditorModal.tsx)、[`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
  - **报告结论**：[`tests/reports/windows-20261112-r4.md`](tests/reports/windows-20261112-r4.md) 里 15 项界面检查 13 项通过，**A8「快捷键与界面提示一致」判失败**，唯一原因是制卡编辑器正面输入框的 placeholder 在 Windows 上仍写 `Cmd+Shift+C`。B3（同步中脉冲、已同步云朵跟随主题色）是沙盒没有 AnkiWeb 凭据导致无法目视，代码层已确认实现，不属缺陷。
  - **同一缺陷的第二处**：排查时发现 `ioEmptyCanvasTitle`（图片遮挡空画布标题）也是写死 `Cmd+V` 的，Windows 上会提示「直接按 Cmd+V 粘贴剪贴板图片」。r4 报告只点到编辑器一处，此处一并修掉。
  - **改法**：两条文案在 16 个语言包里统一改为占位符 `{shortcut}`，由调用点注入 `formatShortcut('Cmd+Shift+C' | 'Cmd+V', envInfo.platform)`——macOS 得 `Cmd+Shift+C`，Windows/Linux 得 `Ctrl+Shift+C`。`CardEditorModal` 的输入框 placeholder 与预览空态两处共用同一个 `clozeShortcutStr`，`ImageOcclusionEditorModal` 用 `pasteShortcutStr`。
  - **刻意不动的两处**：`ioEmptyCanvasSub` 写的是「`Cmd+V / Ctrl+V`」两个平台并列列出，用户自己会对号入座；`settingsShortcutsSub` 是在解释「这里会自动适配 Cmd 与 Ctrl」这一机制本身。两者都已在句中出现 `Ctrl`，不属写死。
  - **守卫（Item #40，6 组断言）**：r4 的根因是「新增文案时漏了平台适配」，只修当前两条必然复发，所以守卫**不针对具体某个键**——扫描全部 16 个语言包，任何一条文案值只要出现 `Cmd` 却不同时出现 `Ctrl` 就判失败，并打印文件:行号:键名。另外断言两条键在每个语言包里都带 `{shortcut}`、`translate()` 的插值实现仍在、以及 `CardEditorModal` 的 2 处调用都真的传入了参数（否则界面会直接显示 `{shortcut}`）。
  - **验证**：① 变异测试——把 32 处 `{shortcut}` 全改回 `Cmd+Shift+C`（模拟「各语言包统一写死」这一 Item #33 抓不到的形态），Item #40 精确报出 32 条位置；② 端到端——esbuild 打包真实 `translations.ts` 后调用 `translate()`，确认 `mac` 得 `Cmd+Shift+C`、`win` 得 `Ctrl+Shift+C`、无裸占位符残留；德语与日语语言包抽验同样带 `{shortcut}`。

- **[WorkBuddy] 统一去掉「问号光标」+ 修正左侧栏「进度减负」在积压时的橙色实心格误读**（改 [`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`frontend/src/components/layout/Sidebar.tsx`](frontend/src/components/layout/Sidebar.tsx)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)）：
  - **1. 三处 `cursor-help`（问号光标）全部回落为默认光标**：帮助性提示靠 `title` 气泡与视觉上的 `?` 图标已经足够表达，光标再变问号属于多余且打断输入的信号——
    - 首页「连续打卡」旁的信息图标（用户指出的这一处）；
    - 首页牌组卡的掌握度百分比热区（刻意保留可点悬停范围，只把 `cursor-help` 换 `cursor-default`，`group/mastery` 悬停反馈不受影响）；
    - 复习界面标签栏的 `+N` 溢出芯片。
    - 复核：`grep -rn "cursor-help\|cursor: help" frontend/src` 返回 0 条。
  - **2. 「进度减负」不再给整格铺 `--status-warning-soft` 底色（触发条件是对的，改的只是呈现方式）**：
    - **现象**：Windows 机器上左下角「休假模式 | 进度减负」分段控件里右格是一块橙色实心格，看起来像「当前选中了进度减负」。
    - **前提澄清（重要，避免下一位助手误判为 bug）**：那台机器**当天未复习卡超过 200 张**，`total_due >= 60` 成立，`hasAvalanche` 为真是**正确行为**，数据层没有问题。本机合集实测为逾期 12 张 / 今天到期 27 张 / 新卡 2 张，`overdue` 与 `total_due` 都不到阈值，所以本机不亮——两台机器的差异来自数据，不是环境 bug。
    - **真正的缺陷在呈现**：该按钮与「休假模式」同处一个 `grid grid-cols-2` 分段容器。容器里某一格被**实心填充**，语义上就等于「这一项当前生效」——而 `hasAvalanche` 表达的是「你积压很多，建议来减负」，是系统检测出的提醒，不是用户自己打开的开关。同一个容器里「休假模式」用实心绿底表示用户真的开启了它，两种含义挤在一套视觉语言里，歧义是必然的（这次就是它把用户引到「默认状态出错」的方向去了）。
    - **改法**：只去掉那层会冒充「选中态」的底色，**保留警告色语义**（积压确实该报警，不该降级成品牌蓝）——有积压时图标与文字走琥珀色 + 实心琥珀圆点，无积压时保持原中性灰（`#9A9CA6` / `#5C5E66`）。
    - **文字色分档的原因**：`--status-warning`（`#CC7A25`）不区分明暗，作为 11px 正文压在浅色底上只有 **3.04:1**（压在 `#FFFFFF` 上 3.29:1），低于小字号 4.5:1 门槛——这是原设计就存在的问题，去掉填充后底色变浅反而更明显。因此浅色用 `#9A5B12`（对 `#F5F6F8` **5.01:1**、对 `#FFFFFF` **5.41:1**）、深色用 `#D98A3C`（对 `#17171C` **6.51:1**）。圆点维持 `bg-[var(--status-warning)]`，1.5px 非文字元素不受该门槛约束。
    - **提示点不再 `animate-pulse`**：积压是持续性状态（可能持续数周），常驻脉冲会长期占据周边视觉。若认为需要更强提醒，可单独把它加回来，与本改动无关。
    - **验证**：用真实 `web/assets/index.css` 以 3× DPR 渲染「改前 / 改后·有积压 / 改后·无积压」× 明暗两套主题共 6 格对照，确认改后不再读作「选中态」、警告感仍在、默认态零变化。

- **[WorkBuddy] 首页牌组卡配色改为「由主题色派生」，不再按位置轮流派发六个写死的色系**（新增 [`frontend/src/utils/deckPalette.ts`](frontend/src/utils/deckPalette.ts)，改 [`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
  - **问题**：后端 `_build_decks_list` 里 `color_idx = len(decks_out) % len(accents)`，把 indigo / blue / emerald / amber / rose / purple 六个色系按牌组顺序轮流发下去；前端再由 `deckAccentToTheme` 把这六个名字映射到主题库里的 indigo / cyan / emerald / amber / rose / violet。**卡片颜色因此与用户选定的主题色完全无关**——选了「经典蓝」，第二张牌组仍是青的、第三张仍是绿的、第四张是橙的，看起来像一套彩虹配色，而不是「我的主题」。
  - **改法**：以 `getAccentScale(accentColor, theme)` 为唯一色源，按牌组在列表中的次序叠加两档很轻的偏移，派生出一整套 `AccentScale` 供卡片使用：
    - **色相**：整族一起偏转，幅度封顶 ±13°。这个量级是实测定的——「经典蓝」h≈212°，+20° 就已经发紫、−20° 已经发青，再大就不再读作同一个主题色，等于把彩虹牌组换个写法装回去。
    - **浅底深度**：只作用于浅色填充（图标底、`学习` 按钮底、进度条浅段）。这些颜色明度都在 95% 上下，**只转色相根本看不出差别**，必须靠「同色相的不同浓淡」分离；深色主题里这些填充是 `rgba()` 半透明，深度改为调 alpha（0.16 → 0.196 / 0.232）。
    - **对比度补偿**：浅底变浓会把压在上面的 `brandText` 吃掉一截——只加深底色时，琥珀第 4 张、经典蓝与雾海蓝第 5 张掉到 3.7:1，低于小字号 4.5:1。让实色令牌（品牌色、文字色）按 0.8 系数跟着一起加深，8 套主题 × 明暗 × 5 档共 80 组全部回到 **4.5:1 以上（最低 4.66:1，中位 6.76:1）**，同时「越靠后越浓」的语义反而更统一。
    - 第 1 张牌组偏移为 0，即完全等于主题色本身：绝大多数用户只有一两个牌组，主牌组始终穿品牌色，第二张起才逐渐分化；第 6 张起回绕。
  - **配色边界**：`brand / brandHover / brandText / brandSoft / brandSoftStrong / brandSurface / brandBorder / brandMutedBar / heatmap[4]` 全部套用同一组偏移，所以一张卡内部的图标底、描边、进度条、悬停按钮永远自洽，不会出现「底是冷调、字是暖调」。
  - **图标不再与颜色耦合**：`deck.accent` 现在**只**决定图标形状（book / code / heart / folder / sparkles / layers），不再决定颜色；变量随之更名为 `deckIconByAccent`，避免下一位助手误以为它还是配色开关。
  - **守卫**：`test_frontend_bundle.mjs` 新增 Item #39（4 条断言）——模板里必须走 `buildDeckScales(accentScale)` 且 `deckScales` 要 memo（否则切主题色不重算）、`deckAccentToTheme` 不得复活、`deckPalette.ts` 内不得出现任何写死的十六进制颜色、色相偏移上限 15°（改回 ±28° 会立刻报「超过 15° 就跑出主题色家族了」）。两条变异测试已验证守卫会真的红。

- **[Gemini] 制卡弹窗与富文本编辑器第二轮深度打磨：单按钮循环预览、图片遮挡整合进工具栏、加粗/斜体状态翻转 Bug 修复与全工具栏 16 国语言本地化**（[`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`frontend/src/components/quick-add/TowerWysiwygEditor.tsx`](frontend/src/components/quick-add/TowerWysiwygEditor.tsx)、[`frontend/src/i18n/translations.ts`](frontend/src/i18n/translations.ts)、[`frontend/src/i18n/locales/`](frontend/src/i18n/locales/)）：
  - **1. 顶栏「查看 ↔ 编辑」单按钮循环切换 + 移除左下角冗余查看按钮 + 图片遮挡整合进编辑器工具栏**：
    - 移除 `CardEditorModal.tsx` 左下角底栏的「查看 (`⌘P`)」按钮，底栏左侧仅保留未保存修改状态提示；
    - 将顶栏右上角原本拆开的「编辑 / 查看」双胶囊合并为**单个循环切换按钮**（编辑态显示「`👁 查看`」，点击进入预览后同一按钮切换为「`✎ 编辑`」，再点即回编辑态）；
    - 将「图片遮挡 / 编辑遮挡框」按钮从弹窗顶栏移入正面 `TowerWysiwygEditor` 的工具栏功能区（与 `[ ... ] 挖空`、`f(x)`、`高亮` 同行排布）。
  - **2. 根治「点击加粗/斜体输入文字后再点取消，按钮仍显示高亮、必须再输一个字才更新」的 Bug**：
    - **根因 A（DOM 祖先或运算覆盖）**：原 `updateActiveFormats()` 使用 `Boolean(findClosestElement(anchor, 'b, strong')) || document.queryCommandState('bold')`。在 `<b>文字|</b>` 末尾点击 `B` 取消加粗时，`document.execCommand('bold')` 已将浏览器待输入加粗开关（`queryCommandState('bold')`）翻转为 `false`，但打下一个字前 `anchorNode` 仍停在 `<b>` 内，导致 `findClosestElement` 恒为 `true` 并掩盖了 `false`；现对 `bold`、`italic`、`orderedList`、`unorderedList` 直接采用 `Boolean(document.queryCommandState(...))` 作为唯一权威状态。
    - **根因 B（`focusAndRestoreSelection` 重置 Range 抹除待输入状态）**：工具栏按钮已通过 `onMouseDown={e.preventDefault()}` 保持编辑器焦点，而原 `focusAndRestoreSelection()` 每次点击仍无条件执行 `sel.removeAllRanges(); sel.addRange(...)`，导致 Chromium 丢弃刚通过 `execCommand` 切换的待输入样式开关（Typing Style Override）；现仅在编辑器未聚焦时恢复选区，并新增 `document.addEventListener('selectionchange', ...)` 实时同步光标移动时的激活态。
  - **3. 工具栏全部提示、下拉菜单与最右侧 `?` 帮助浮窗 100% 本地化（16 国语言 + 平台动态快捷键）**：
    - 在 `translations.ts` 与 14 个 `locales/*.ts` 中补齐 29 个编辑器专属词条（`editorHelpTitle`、`editorToolBold`、`editorClozeBtnLabel`、`editorMarkBtnLabel` 等），彻底清除工具栏 `title`、标题/对齐下拉菜单以及最右侧 `?` 快捷键说明浮窗中的硬编码英文（`WYSIWYG`、`Bold`、`Cloze`、`Exit Cloze`、`Mark` 等），并通过 `formatShortcut(..., envInfo.platform)` 自动适配 macOS (`Cmd`) 与 Windows (`Ctrl`)。
  - **4. 额外深挖并修复的 4 项编辑器体验细节**：
    - **工具栏按钮统一设置 `tabIndex={-1}`**：消除在「正面」按 `Tab` 想跳到「背面」时焦点被迫在工具栏 16 个图标按钮上逐个停留的问题；
    - **标题级别（`P / H1 / H2 / H3`）激活勾选、二次点击退回正文与行末回车自动回 `<p>`**；
    - **空挖空/空高亮按 `Escape` 或切换预览时自动清理空壳**（`serializeFromWysiwyg` 过滤空 `{{c1::}}` 标签）；
    - **编辑区内边距移至 `contentEditable` 自身**，消除四周 16px 内边距点击无法落焦的死区。

- **[Gemini] 制卡富文本编辑器（`TowerWysiwygEditor.tsx`）全链路交互与输入法深度修复**（[`frontend/src/components/quick-add/TowerWysiwygEditor.tsx`](frontend/src/components/quick-add/TowerWysiwygEditor.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、[`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
  - **1. 消除点击「Cloze 挖空」与「Mark 高亮」出现真实 `...` 字符需手动删除的问题**：
    - 移除原先 `selectedText || '...'` 向 DOM 写入真实三个点字符且将光标置于胶囊外的反直觉逻辑；
    - 未选中文本直接点击 `Cloze`（或按 `Cmd+Shift+C`）时，插入带零宽锚点（`\u200B`）与 `data-empty="true"` 的空胶囊，并将光标**直接落入挖空内部**；通过 CSS `.anki-cloze-body[data-empty="true"]::after { content: '...' }` 渲染视觉虚影占位——无需按退格删除任何字符，直接打字即刻替换虚影。若已选中文本再点 `Cloze`，则自动包裹选中词并将光标落于胶囊外右侧。
  - **2. 根治挖空内中文输入法（IME）首字重复两遍的 Bug**：
    - **根因 A**：`.anki-cloze-pill` 原先使用 `display: inline-flex` 搭配子元素 `<span contenteditable="false">c1:</span>`，在 Chromium / QtWebEngine 的 `contentEditable` 中形成原子内联弹性盒边界，导致中文输入法 `compositionstart` / `compositionend` 锚定偏移错乱并将首字提交两次；现改为纯内联 `display: inline` + `box-decoration-break: clone` 并在空胶囊内维持 `\u200B` 文本节点锚点。
    - **根因 B**：`onInput` 原先在拼音合成过程（`isComposing`）中每次按键都触发序列化与外部 `value` 同步，并在清理 `\u200B` 时重建节点打断输入法；现新增 `isComposingRef`（`onCompositionStart` / `onCompositionEnd`），合成期间严禁重置 DOM，且在合成结束后使用 `CharacterData.deleteData()` 原位剔除零宽锚点，100% 保持光标与输入法状态不断裂。
  - **3. 补齐 5 种顺滑退出「挖空 / 高亮」模式的方式（解决一直按空格被困在挖空内的问题）**：
    - 在每个 `.anki-cloze-pill` 与 `<mark>` 右侧始终维护外部文本节点锚点，并在挖空/高亮内支持：① **连按两次空格（Double-Space）**自动删去末尾多余空格并跳出到普通正文；② 按 **`Tab` / `Enter`** 立即跳出胶囊；③ 在胶囊末尾按 **`→`（右方向键）** 跨出胶囊；④ 再次点击工具栏 **`Cloze` / `Mark` 按钮（或 `Cmd+Shift+C`）** 切换跳出；⑤ 鼠标点击胶囊右侧空白区域自动落位至胶囊外。
  - **4. 全面排查并修复编辑器其余 6 项体验缺陷**：
    - **一键退格删除空挖空**：挖空为空时按 `Backspace` / `Delete` 直接整枚移除，不再卡在 `c1:` 前缀上；点击 `c1:` 前缀可循环切换序号（`c1 ↔ c2`）。
    - **`f(x)` 数学公式即点即输**：未选中文本点击 `f(x)` 时不再塞入 `x^2 + y^2 = r^2` 假公式，而是插入 `\(  \)` 并将光标精准定位于括号正中间。
    - **插入表格无废字 + `Tab` 跳格**：插入表格不再预填 `#1/#2/#3` 与满格 `...`，插入后光标直达首格，并支持 `Tab` / `Shift+Tab` 在单元格间顺畅跳转（末格按 `Tab` 自动跳出至表格下方段落）。
    - **引用块（`Quote`）与代码块（`Code`）双向开关与回车退出**：再次点击工具栏按钮或块末空行按 `Enter` 即可退回普通段落 `<p>`。
    - **工具栏实时高亮激活态与字数统计去噪**：光标处于粗体、斜体、列表、引用、代码、挖空、高亮时工具栏对应按钮实时高亮；字数统计自动剔除 `c1:` 前缀与零宽字符。

- **[Gemini] 新建与编辑卡片新增实时交互式「卡片预览」工作台**（[`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`frontend/src/utils/mathRenderer.ts`](frontend/src/utils/mathRenderer.ts)、[`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
  - **1. 顶栏分段切换器 + 底栏快捷入口 + 键盘直达（`⌘P` / `Ctrl+P`）**：
    - 在制卡/改卡弹窗顶栏右侧（图片遮挡按钮左侧）加入轻量二段式分段控件「**✎ 编辑 / 👁 预览**」（当笔记将生成多张子卡片时自动显示 `×N` 计数徽标），并在底栏左侧提供带 `⌘P` 提示的快捷切换按钮，无需挤压原有双塔富文本编辑区空间。
  - **2. 1:1 复刻复习器（Reviewer）质感的沉浸式翻面预览舞台**：
    - 切入预览态后直接呈现与真实学习界面一致的卡片画布、自适应字号阶梯（短词条 `28px–30px` 居中粗体、中等题干 `22px`、长段落/富媒体 `17px–18px` 左对齐）、问题面回忆提示条（`Space` 键或点击卡片任意位置翻转）以及答案面 `.ui-divider-reveal` + `.ui-answer-reveal` 揭晓动效，完整渲染 LaTeX 公式、表格、引用块、本地媒体图片、扩展字段（Additional Fields）与 `#标签`。
  - **3. 多空填空题（`c1` / `c2` / `c3`…）、图片遮挡与正反双向卡（`1 · 正面 → 背面` / `2 · 背面 → 正面`）独立子卡预览**：
    - 升级 `renderMathAndRichHtml(rawHtml, maskClozeAsQuestion, activeClozeOrd)` 支持按指定 `cN` 序号精准遮罩当前问题项（`[...]` 或琥珀色 `? #N`）并在答案面高亮为翠绿，同时将其余非当前序号（`cM, M ≠ N`）自然还原为明文或对应遮挡模式；当存在多个填空序号或选择了「正反双向卡」时，预览栏顶部自动浮现子卡切换胶囊。

- **[WorkBuddy] 测试套件升级至第四轮（Windows r4）口径：补齐旗标数据、排序全键序校验、自定义学习 6 组语义断言与 Item #37**（[`tests/scenarios/builder.py`](tests/scenarios/builder.py)、[`tests/scenarios/scenarios.py`](tests/scenarios/scenarios.py)、[`tests/scenarios/build.py`](tests/scenarios/build.py)、[`tests/scenarios/smoke.py`](tests/scenarios/smoke.py)、[`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)、[`tests/WINDOWS_HANDOFF.md`](tests/WINDOWS_HANDOFF.md)、[`tests/scenarios/README.md`](tests/scenarios/README.md)）：前三轮验证之后新增了排序控件重排、自定义学习三层弹窗、同步云图标、编辑器 Esc 作用域等改动，原有用例已无法覆盖。本轮场景检查项由 **472 → 692**（11 场景，5.1 s），前端产物审计新增第 37 组。
  - **1. 修复「旗标功能从未被真实数据覆盖」的测试空洞（根因级）**：`ScenarioSpec` 新增 `flag_mix: dict[int, float]` 字段，builder 按比例从洗牌后的卡池里切分并真正写入 `cards.flags` 低 3 位，同时把 `flag_dist` 记入场景元数据。此前**全项目没有任何一处写入过 `cards.flags`**——旗标筛选、旗标分面计数、旗标专项特训、7 色旗标选择器全都在「零旗标」的数据上空转，通过与否毫无意义。现 `mixed` 场景挂载 7 色旗标（约 38% 卡片带旗标，实测分布 `{0:267, 1:43, 2:34, 3:26, 4:22, 5:17, 6:13, 7:9}`），其余场景保持零旗标以继续守住「无旗标时不误报」的分支。
  - **2. 排序从「能返回结果」升级为「结果真的有序」**：新增 `run_library_sort_checks()`，覆盖 `search_service` 全部 7 个排序分支（`lapses_desc` / `ivl_asc` / `ivl_desc` / `due_asc` / `stability_asc` / `front_asc` / `newest`），用 `_sort_projection()` 复刻每一条后端排序语义后逐条断言：① `total` 不因排序改变（排序只换顺序、不缩结果集）；② 返回序列在投影上单调；③ 传入未知 `sortBy` 既不报错也不返回空集。
  - **3. 自定义学习 6 组语义断言**：新增 `run_custom_study_preset_checks()`——`custom-study:preview`（各预设「匹配 N 张」必须等于 `min(limit, totalMatched)` 且回传 `isPreviewOnly === true`）、`custom-study:start`（`count` 与 `cardIds` 长度一致、`isPreviewOnly` 原样回显、抽出的卡须真的符合该预设语义）、`custom-study:flag-color`（选 3 号色只能抽到 3 号色）、`custom-study:no-schedule-side-effect`（四次以 `isPreviewOnly=false` 起学后调度快照 diff 必须为 0）、`custom-study:flag-data`（`mixed` 场景必须真的存在带旗标卡，防止这组断言未来再次退化为空转）、`custom-study:deck-scope`（限定牌组时不得混入其它牌组）。
  - **4. 修掉两个由测试自身引入的假失败**：`deck-scope` 最初用 `decks where id > 1 order by id` 取牌组，取到的是「零卡片的父牌组」，且用 `::` 拼子牌组名——而 Anki 原始 SQL 里 `decks.name` 的分层分隔符是 `\x1f`。改为按卡片数降序取牌组、并把 `\x1f` 还原成 `::` 后通过。两处**均为用例 bug，不是产品 bug**。
  - **5. 可复现指纹纳入 `flags`**：`build.py` 的卡片指纹查询增加 `flags` 列，否则旗标数据的差异不会被指纹发现。重建后 `mixed … notes a3c05a62cdc5dca8 cards d3e15ebf22344c23`、`exam … notes 7ef8d9adb02e1583 cards 99535d267aec5dfd`。
  - **6. 前端产物审计新增 Item #37（10 条断言）**：锁定本轮四处视觉改动——卡片库排序控件已脱离筛选胶囊组（`ms-auto` + `aria-haspopup="menu"` + 无 `rounded-full`）且下拉锚定 `end-0`、`SyncStatusPill` 改用 `SyncStateIcon size="sm"` 并无残留 `bg-[#22C55E]`、`SyncStateIcon` 已同步态取 `--brand-text`、`DashboardView` 无 `⌘K` / `<kbd>` 残留、`TowerWysiwygEditor` 的 Esc 监听必须注册在捕获阶段且带 `anyDropdownOpenRef` 前置判断、`StreakFlameBackdrop` 必须保留 `glowGradId` + `<ellipse>`、`.dashboard-hero` 必须保留 `radial-gradient`。后三条专门用于防止「已确认要保留的效果被后一位助手再次误删」。
  - **7. 交接文档同步**：`WINDOWS_HANDOFF.md` 补上「必须先重建场景（旧 `lib\` 零旗标）」的警告、期望值改为 `692 项检查全部通过`、登记 3 项已知缺陷告警、新增 7 组检查说明表、UI 人工核对清单由 8 项扩至 **15 项**（新增火焰暖光晕 / 无快捷键角标 / 云朵主题色 / 排序靠右且不溢出 / 排序真实换序且分隔线仅在筛选时出现 / 表情浮层与 Esc 作用域），并要求额外跑一次 `run.py mixed` 的旗标核对、截图落到 `screenshots/r4/` 以保持 `r3/` 结论有效。

- **[Gemini] 「自定义学习」弹窗（`CustomStudyModal.tsx`）三层信息架构重构与模式专属动态参数收敛**（[`frontend/src/components/study/CustomStudyModal.tsx`](frontend/src/components/study/CustomStudyModal.tsx)、[`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
  - **1. 解决高饱和实心蓝泛滥（Primary Color Overload）**：
    - 原弹窗内同时出现 5 处高饱和实心主色（模式选中图标、错题天数 `7d`、抽卡上限 `30`、特训开关、底部主按钮），导致视觉重心碎裂。
    - 现重构为清晰的 3 级色彩权重：仅底部主行动按钮「**▶ 开始专项特训 (N)**」保留高饱和实心品牌色（Level-1 Primary CTA）；模式卡片与天数胶囊采用柔和品牌色调（Level-2 Tonal，`border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-text)]`）；「本轮抽卡上限」改为 macOS 风格一体化分段滑块轨道（`bg-white dark:bg-[#2A2C38] shadow-2xs`）。
  - **2. 顶栏全局作用域提升 + 模式驱动的动态专属参数（Contextual Controls）**：
    - 将全局前提「**目标牌组**」提升至精简后的顶栏右侧，去除顶栏下冗余长句副标题；
    - 中部配置区严格随所选特训模式切换主控件：「错题集特训」与「提前复习」直出 5 档时间跨度选择器；「旗标 / 标签专项」直出 7 色旗标与 `#标签` 选择器；在其他三个非旗标模式下，将「按旗标 / 标签筛选」收纳进原生 `<details>/<summary>` 渐进式披露折叠栏（有附加筛选时显示数量角标与一键重置），消除原先 9 个旗标按钮常驻霸屏的视觉拥挤。
  - **3. 修正「额外新卡加练」的调度与排序逻辑**：
    - 未学新卡（`ivl=0, lapses=0`）无所谓“失误最多”或“间隔最短”，在「额外新卡加练」模式下将排序选项收敛为合理的「到期/加入顺序」与「随机乱序」，并将该模式下的默认调度开关设为正式计入 FSRS 学习（仍支持手动切换为纯预览），同时补齐 `Escape` 键关闭弹窗支持。

- **[WorkBuddy] 首页顶栏两处视觉收敛：移除搜索框快捷键角标、同步状态绿点改为云端图标**（[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`frontend/src/components/dashboard/SyncStatusPill.tsx`](frontend/src/components/dashboard/SyncStatusPill.tsx)、[`frontend/src/components/common/SyncStateIcon.tsx`](frontend/src/components/common/SyncStateIcon.tsx)）：
  - **搜索框去掉常驻快捷键角标**：删除右上角搜索框内 `⌘K` / `Ctrl K` 的 `<kbd>` 徽标，仅保留放大镜图标与「搜索卡片与牌组」提示文字（容器由 `justify-between` 回归单子元素排布），同时清理因此空置的 `formatShortcut` 导入与 `envInfo.platform` 取值。
  - **同步状态指示器由纯色绿点改为云朵图标**：`SyncStatusPill` 触发区原先的 `bg-[#22C55E]` 圆点复用 `SyncStateIcon`（`size="sm"`，14px 定宽槽位避免状态切换时文字跳动），形状随真实状态变化——已同步 = 云朵、同步完成瞬间 = 对勾、从未同步 = 断云、同步中仍保留橙色脉冲点。配色统一走**主题色**（`var(--brand-text)`，随用户所选强调色变化），与浮窗标题栏、设置页同步卡片三处形态与色彩完全一致。
  - **保留 `StreakFlameBackdrop` 的径向暖光晕与 `.dashboard-hero` 橙色径向底色**：经实机对比确认 Gemini 这版「外焰柔光 + 暖芯 + 右侧暖光晕」的组合优于早期只有剪影的版本，本轮不再回退，双层火苗与新版 `viewBox` 留白一并沿用。

- **[WorkBuddy] 卡片库筛选栏：排序脱离筛选胶囊组，改为右侧独立的「视图属性」控件**（[`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)）：排序与筛选是**交叉维度**（筛选决定「看哪些」，排序只决定「看什么顺序」，不缩小结果集），原先却与状态/难度/旗标/标签/牌组共用同一套带边框胶囊样式并排陈列，层级被抹平。本轮重排：
  - **位置**：移出筛选组，`ms-auto` 顶到该行最右侧，与左侧筛选形成「左：筛选 / 右：视图属性」的二段式结构；匹配计数与排序同组，两者之间用 1px 竖线分隔。
  - **形态**：由带边框胶囊改为**无边框 Ghost 按钮**（仅 hover/展开时给一层极浅底色）——筛选组全员是描边胶囊，唯一的无边框控件自然读作「另一类东西」。
  - **排印**：`排序` 用 11.5px 弱化小字，`·` 分隔符降到 40% 不透明度，当前值用 12px/500 正文色；排序偏离默认时仅将图标与值染成 `var(--brand-text)`，不填充底色，避免又变回「一个被选中的筛选」。
  - **竖线的出现条件**：仅在「匹配 N 张」计数存在时渲染。计数缺席时单独一条竖线会退化成一根无处依附的杂线（已离屏比对 A/B 两版确认）。
  - **下拉方向**：菜单锚点由 `start-0` 改为 `end-0`，避免控件贴右后被面板右侧溢出裁切。

- **[WorkBuddy] 制卡富文本编辑器 Esc 作用域收敛**（[`frontend/src/components/quick-add/TowerWysiwygEditor.tsx`](frontend/src/components/quick-add/TowerWysiwygEditor.tsx)）：下拉浮层（表情/标题/表格/对齐/快捷键说明）的 `Esc` 关闭逻辑原先挂在 `document` 冒泡阶段，会与制卡弹窗自身的 `Esc` 关闭同时命中——表情面板打开时按一次 Esc 会直接触发整窗关闭（脏数据还会弹二次确认）。改为 **捕获阶段 + 仅在有浮层打开时拦截并 `stopPropagation`**，无浮层打开时完全不介入，Esc 正常关闭弹窗。

- **[Gemini] 牌组卡片「学习」按钮二级视觉降阶、学习统计页图表 Hover 浮窗统一与新建卡片编辑器表情选择器修复**（[`frontend/src/index.css`](frontend/src/index.css)、[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`frontend/src/components/stats/StatsView.tsx`](frontend/src/components/stats/StatsView.tsx)、[`frontend/src/components/quick-add/TowerWysiwygEditor.tsx`](frontend/src/components/quick-add/TowerWysiwygEditor.tsx)、[`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
  - **1. 首页牌组卡片「学习」按钮降为第 2 层级（Tonal / Soft Primary）**：
    - 英雄区「`▶ 开始今日学习`」保持全场唯一的**第 1 层级**高饱和实心主按钮（`bg: var(--brand)` + 纯白文字 + 品牌色投影）；
    - 将每张牌组卡片右下角的「`▶ 学习`」（`.deck-study-btn`）由实心纯白字降为**第 2 层级柔和品牌色调按钮**（`background-color: var(--deck-brand-soft)`、`color: var(--deck-brand-text)`、`border: 1px solid color-mix(in srgb, var(--deck-border) 72%, transparent)`，悬停加深至 `var(--deck-brand-soft-strong)`），与左上角牌组图标色调遥相呼应，既不争夺英雄区主按钮的注意力，又在色彩饱和度与边界感上明显高于旁边**第 3 层级**透明描边的「`查看`」按钮（`.deck-view-btn`）。
  - **2. 学习统计页（`StatsView.tsx`）全部图表鼠标 Hover 浮窗与首页 `.dashboard-tooltip` 统一**：
    - 移除「未来 30 天复习负载预测」、「卡片成熟度构成」、「12 周历史记忆留存率」与「24 小时学习活跃分布」四张图表原先使用的浏览器原生 `title` 提示，统一接入与首页热力图/周节奏一致的 `.dashboard-tooltip` 语义化双行浮动卡片（第 1 行次级灰展示日期/时段/分段维度，第 2 行彩色 `tabular-nums` 展示张数、成熟/年轻拆分或记忆准确率），支持鼠标悬停与键盘聚焦双触发，并带左右边界夹紧防溢出。
  - **3. 修复新建卡片富文本编辑器（`TowerWysiwygEditor.tsx`）点击表情无弹窗的问题**：
    - **根因**：工具栏容器设置了 `overflow-x-auto`（根据 CSS 规范强制将 `overflow-y` 计算为 `auto` 形成裁切盒），且外层编辑器容器设置了 `overflow-hidden`，导致高度超过 36px 工具栏的 `absolute top-8` 下拉浮层（表情、标题、表格、对齐、快捷键说明）被 100% 裁切不可见。
    - **修复**：移除工具栏 `overflow-x-auto` 与外层容器 `overflow-hidden`（改为 `flex-wrap` 与顶部独立圆角 `rounded-t-[11px]`），补齐 `toolbarRef.contains` 外部点击判断、多下拉菜单互斥开关（`toggleDropdown`）、`Escape` 关闭以及编辑器光标选区记忆恢复（`savedRangeRef`，即使未先点击编辑区也能自动将表情插入末尾），并将常用制卡表情扩充至 20 枚（5×4 网格）。

- **[Gemini] 首页纵向版式间距与视觉呼吸感优化（遵循 `@modern-web-guidance` 留白与视觉层级规范）**（[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`frontend/src/components/dashboard/StreakFlameBackdrop.tsx`](frontend/src/components/dashboard/StreakFlameBackdrop.tsx)、[`frontend/src/index.css`](frontend/src/index.css)）：
  - **修复顶栏与英雄卡上沿粘连**：移除 [`index.css`](frontend/src/index.css) `.dashboard-header` 原有的 `margin-block: -4px` 负向收缩与半透明吸顶遮罩（避免首屏态把英雄区往上拉并贴近 `11 月 12 日 · 星期四`），并将问候语与日期行距由 `mt-0.5` 提升至 `mt-1.5`。
  - **拉开全页四大区块纵向节奏**：将 `.dashboard-shell` 外围内边距由 `px-5 sm:px-6 lg:px-8 py-5 sm:py-6` 提升至 `px-6 sm:px-8 lg:px-10 py-6 sm:py-8`，纵向区块间距由 `space-y-6`（24px）提升至 `space-y-7 sm:space-y-8`（28px–32px）。
  - **舒展英雄卡内部行距与火焰顶距**：
    - 卡片内边距由 `px-6 sm:px-7 py-5 sm:py-6` 升级为 `px-7 sm:px-9 py-6 sm:py-7`（圆角 `rounded-[24px]`）；
    - 中左三行文案栈（「今日学习进度」/「还剩 N 张 · 预计 M 分钟」/「待复习 X · 新卡 Y」）行距由紧绷的 `space-y-1.5` 拉开为 `mt-2.5` + `mt-3`，使三行总高度与左侧 `104px` 进度圆环自然对齐；
    - 右侧「连续打卡 ⓘ」与「20 天」大数字纵向间距由 `lg:gap-1`（4px）拉开至 `lg:gap-2.5`（10px）；
    - 调整 [`StreakFlameBackdrop.tsx`](frontend/src/components/dashboard/StreakFlameBackdrop.tsx) 高度与 `viewBox`（`h-[138px]`，主火尖下移至 `y=18`），在卡片顶部留出约 `22px` 纯净留白，避免火尖顶到卡片上边框。
  - **优化牌组与统计区内部留白与搜索框展示**：牌组网格与底部图表网格间距统一升级为 `gap-5`，牌组卡片内边距提升至 `px-6 py-5.5`（分段进度条上下间距 `mt-5` / `mt-4.5`），热力图与周节奏卡片升级为 `p-6 sm:p-7` + `my-5` + `pt-4`；右上角搜索框复用既有 `cmdPaletteAriaLabel` 呈现「搜索卡片与牌组」（快捷键角标经复核已于本轮移除，见上方 WorkBuddy 条目）。

- **[Gemini] 首页顶栏与「今日学习进度」英雄区视觉对齐重构**（[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`frontend/src/components/dashboard/SyncStatusPill.tsx`](frontend/src/components/dashboard/SyncStatusPill.tsx)、[`frontend/src/components/dashboard/StreakFlameBackdrop.tsx`](frontend/src/components/dashboard/StreakFlameBackdrop.tsx)、[`frontend/src/index.css`](frontend/src/index.css)）：
  - **顶栏（Header）**：问候语连接符支持中文全角逗号（`晚上好，大馒头`），日期副标统一采用 `11 月 11 日 · 星期三` 中圆点分隔；同步状态改为无外框内联指示器（绿点 `•` + 同步相对时间 + 独立刷新图标 `↻`，悬停仍弹出完整快照详情浮窗）；右侧搜索框以放大镜图标 +「搜索卡片与牌组」提示文字呈现。
  - **英雄区（Hero Card）四栏水平居中布局**：
    1. **左栏进度环**：`104×104` 圆环居中展示已完成张数与 `/ N 张` 总量；
    2. **中左三行文案栈**：第一行「今日学习进度」，第二行大字号「还剩 N 张」+「预计 M 分钟」，第三行由原彩色胶囊沉淀为清爽的纯排印内联可点击统计「`待复习 14 · 新卡 2`」（点击仍直达卡库对应筛选）；
    3. **中右操作按钮组**：由原先压在标题正下方改为在卡片中部偏右水平居中排列（「`▶ 开始今日学习`」+「`⚡ 轻量复习`」+ 带滑块调节图标的「`自定义学习`」）；
    4. **右栏连续打卡与双层暖焰背景**：移除桌面端多余的左侧竖向分割线与底部「最长 N 天」副标（合并至 `ⓘ` 规则浮层内），`19 天` 升级为 `34px` 暖橙粗体数字，搭配 `StreakFlameBackdrop` 新增的双层火苗（外焰 + 暖芯）与右侧径向暖光晕（英雄卡底色同步改为同位置橙色径向淡染，光晕与卡片底色连成一体）。

- **[Gemini] Windows 验版报告第二轮（2026-11-12）3 项新问题修复（深色模式次级文字与图表对比度提升、快捷键清单平台动态适配与二元/四键模式对齐、`get_dashboard` 首屏轻量聚合与统计按需异步加载）**：
  - **问题 1（深色模式下次级文字与图表数值对比度偏低）**（[`frontend/src/index.css`](frontend/src/index.css)、[`frontend/src/utils/themeTokens.ts`](frontend/src/utils/themeTokens.ts)、[`frontend/src/components/stats/StatsView.tsx`](frontend/src/components/stats/StatsView.tsx)、[`frontend/src/components/layout/Sidebar.tsx`](frontend/src/components/layout/Sidebar.tsx)、[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)）：
    - 在 `index.css` 中提亮 `.dark`（`--text-secondary: #B8BAC6`、`--text-muted: #A4A6B4`）与 `.oled`（`--text-secondary: #B4B6C2`、`--text-muted: #9E9FAD`）全局变量；在 `themeTokens.ts` 中提亮深色模式 `indigo`（`#86C2F8 -> #98CCFD`）、`emerald`（`#72D5A1 -> #7EE0AE`）、`cyan`（`#7EC1F8 -> #92CAFA`）的 `brandText` 与 `brandMutedBar`。
    - 在 `StatsView.tsx`、`Sidebar.tsx`、`SettingsModal.tsx` 中将深色次级文字由 `#8E8E93` 提升至 `#A6A8B6` / `#A8AAB8`（在 `#1A1B21` 底色上对比度达 ~6.8:1）；将「12 周历史记忆留存率」柱顶百分比升级为 `text-[10px] font-bold tabular-nums` 且非当周采用高对比度亮白灰 `dark:text-[#D8DAE8]`（当周高亮为 `text-[var(--brand-text)]`），将「真实留存率」26px 大字由深色主填充色 `brandHex` 改为高对比度 `text-[var(--brand-text)]`，并将三张图表底部坐标轴统一接入 `${subText}`，解决 Windows 96 DPI 显示器深色模式下蓝灰字发暗难读的问题。
  - **问题 2（快捷键清单在 Windows 上仍写 `Cmd` 且复习评分键位说明与二元/四键模式不一致）**（[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)）：
    - 在 `SettingsModal.tsx` 中将原本写死的 `<kbd>Cmd + K</kbd>` 与 `<kbd>Cmd + Z</kbd>` 统一改为 `{formatShortcut('Cmd + K', envInfo.platform)}` 与 `{formatShortcut('Cmd + Z', envInfo.platform)}`（Windows/Linux 自动显示 `Ctrl + K` / `Ctrl + Z`）。
    - 将「开始学习」分组快捷键与复习器实际的二元主模式 + `Opt/Alt` 四键 FSRS 模式对齐：「显示答案 / 良好」标注 `Space / Enter / 2`、「重来」标注 `1`、「困难 / 良好 / 简单」标注 `{formatShortcut('Opt + 1~4', envInfo.platform)}`（Windows 显示 `Alt + 1~4`），并在 `ReviewerView.tsx` 中支持 `optionKeyHeld || e.altKey` 同步触发四键评分。
  - **问题 3（`get_dashboard` 大集合耗时优化与消除 `13b9a59` SQL 聚合回退）**（[`bridge/deck_service.py`](bridge/deck_service.py)、[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts)）：
    - **消除 `_build_decks_list` SQL 回退并合并超期扫描**：将 `cards GROUP BY did` 简化为仅计算总数、3 个互斥整数段（`ivl >= 21`、`ivl < 21 and type = 2`、`ivl < 21 and type in (1,3)`）与超期卡数（`queue = 2 and due < ?`），在 Python 端直接推导 `n_new` 与 `weighted_mastered = n_mature * 1.0 + n_review * 0.6 + n_learning * 0.3`，既消除 5 段 `CASE` 重复求值与浮点累加开销，又省去 `get_dashboard` 中原本独立的第二次 `cards` 全表超期扫描。
    - **消除 `_build_heatmap_and_streak` 二次全表扫描**：将连胜历史查询限制为 `WHERE id < start_365_sec * 1000 AND type < 4 AND ease > 0`，直接复用 Query 1 已聚合出的近 365 天活跃日集合 `day_map`，利用 `revlog.id` 主键索引跳过近一年全部复习记录的二次扫描。
    - **首屏 `get_dashboard` 与重型 `get_statistics` 解耦**：`get_dashboard` 默认仅拉取首页所需的牌组、今日进度、365 天热力图与 7 天周节奏（支持 `includeStats=True` 显式内联）；`useAppStore.ts` 在首屏渲染就绪后及切换至「统计分析」视图时异步调用 `refreshStatistics()`（`get_statistics`），在 20,000 卡 / 120,000 条 `revlog` 基准下将 `get_dashboard` SQL 耗时从 `172 ms` 降至 `~13 ms`（提速超 **12×**）。
  - **验证**：新增 [`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs) `Item #36` 门禁，`tsc --noEmit`、前端构建、Bundle 审计与 38 项 Python 单测 100% 通过。

- **[Claude Code] 首页 Quiet Study Studio 视觉收敛**（[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`frontend/src/components/dashboard/SyncStatusPill.tsx`](frontend/src/components/dashboard/SyncStatusPill.tsx)、[`frontend/src/index.css`](frontend/src/index.css)、[`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
  - 将首页卡片、同步胶囊、提示层统一到 semantic surface/elevation token，减少 Light/Dark/OLED 下分散的硬编码背景、边框和阴影。
  - 顶部改为轻量 sticky toolbar；Hero 保留既有学习/同步/休假业务分支和 CTA，仅降低统计 pill 动效噪音、统一进度轨道与连胜层级。
  - 牌组网格改为 `auto-fit + minmax(260px, 1fr)`，热力图增加可控横向视口，分析卡片统一间距与分隔线；保留牌组 accent、熟记度 tooltip、Windows 响应式和 RTL 逻辑定位。
  - 新增 Bundle Item #36 守卫 semantic dashboard class、构建产物 CSS 和共享 tooltip 样式。

- **[Qoder] 牌组卡片二次精修：熟记度改悬停提示 + 移除与进度条重复的中部分隔线**（[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)）：
  - **删除问号按钮，改悬停自动展示**：移除熟记度右侧的 `?` 圆形按钮，将百分比 + 「熟记度」标签整体改为可悬停/可聚焦触发区（`tabIndex=0`、`cursor-help`、`aria-label` 复用 `masteryHintTrigger`、`aria-describedby` 指向弹窗）。鼠标移入即展开说明弹窗，悬停时百分比染上牌组色（`group-hover/mastery:text-[var(--deck-brand)]`）作为交互提示。
  - **防闪烁宽限期**：新增 `hintCloseTimer` ref + `openMasteryHint`/`scheduleCloseMasteryHint`，离开触发区或弹窗后延迟 160ms 收起，进入任一则取消收起——保证从触发区移向弹窗时不闪烁；弹窗补 `role="tooltip"` 与 `id`，并绑定 `onMouseEnter/Leave` 维持悬停；组件卸载清理定时器。键盘聚焦展开、失焦收起，兼顾无障碍。
  - **WCAG 1.4.13 合规**（对照 `interest-triggered-tooltips` 指南）：新增 document 级 `keydown` 监听，悬停/聚焦期间按 `Escape` 即收起（Dismissible，无需移动指针或焦点）；弹窗可悬停（Hoverable）、持续显示至触发移除（Persistent）；不将焦点移入弹窗（避免 WCAG 3.2.1 On Focus 违规）。因 Anki Qt WebEngine 内嵌运行时不支持 native `popover="hint"`/`interestfor`（需多个重型 polyfill），采用满足同等 WCAG 约束的手动实现。
  - **移除中部分隔线**：删去 footer 的 `border-t pt-3.5`（及骨架屏同款分隔线）。原灰色横线与上方全宽进度条形成两条平行横线的视觉重复，去除后仅以留白分隔，进度条成为唯一横向元素，画面更干净。
  - **验证**：浏览器实测悬停展开（`role=tooltip`、内容/几何位置正确、无横向溢出）、移开收起、移入弹窗保持、键盘 focus/blur 开合、`Escape` 收起均正常；问号按钮 0 残留、footer `border-top-width=0`；控制台零报错；`tsc`、Bundle 审计、38 项 Python 单测、`npm run build` 全绿。

- **[Qoder] 首页牌组卡片优雅化重设计（熟记度主角化 + 每牌组独立色彩身份 + 尺寸自适应 footer）**（[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`frontend/src/index.css`](frontend/src/index.css)）：
  - **问题**：旧卡片把图标、名称、熟记度百分比、`?` 与一条 64×4px 迷你进度条全挤在头部一行，进度条配色写死（`#85B7EB`/`#B5D4F4`）不跟随主题；底部「待复习文字 ↔ 按钮」hover 互换导致布局跳动且按钮仅 24px 高；牌组自带的 `accent` 字段未被用于配色，卡片千篇一律。
  - **熟记度主角化**：百分比升级为 18px 粗体 `tabular-nums`（`%` 缩小为次级），下方配 10px「熟记度」标签；迷你条改为**全宽 6px 四段分段进度条**（已熟记/复习中/学习中/新卡），成为卡片视觉锚点，`role="img"` + `aria-label` 保留无障碍语义。
  - **每牌组独立色彩身份**：新增 `deckAccentToTheme` 将牌组 `accent`（indigo/blue/emerald/amber/rose/purple）映射到全局色阶，图标底色、进度条分段、待复习圆点与「学习」按钮统一取该牌组色（`--deck-brand`/`--deck-brand-hover`/`--deck-border` CSS 变量），与全局强调色解耦——全局色仍主导应用 CTA，牌组色仅作用于自身卡片。`deckIconMap` 补齐 rose（星芒）/purple（层叠）两色图标，统一 18px、1.8 描边。
  - **footer 常驻不跳动**：移除 hover 互换，改为左侧「待复习/新卡」圆点指示 + 右侧常驻标准按钮（`btn-secondary` 查看 / `btn-primary` 学习，紧凑 h-7），布局稳定、可发现性更强。
  - **尺寸自适应（容器查询）**：卡片设 `container-type: inline-size`，`@container (max-width: 260px)` 下「查看」收敛为纯图标、隐藏次要的新卡指示，杜绝窄卡 truncation 与溢出；宽卡完整展示。遵循 `card` 指南「按卡片自身可用空间而非视口适配」。
  - **微交互与语义**：hover 上浮 2px + 图标 `scale(1.05)` + 牌组色边框 + 环境投影，统一走 `--dur-base`/`--ease-out` 令牌；卡片根改为 `<article>` + `<h3>` 标题，`focus-within` 高亮，熟记度弹窗图例配色与进度条分段一致。
  - **验证**：Light/Dark/OLED 三主题 × 6 牌组色浏览器实拍确认；窄（216px content）/宽（338px content）容器查询切换无溢出；hover 位移/缩放/边框经计算样式确认；`tsc`、Bundle 审计（含 `Item #35`）、38 项 Python 单测、`npm run build` 全绿。

- **[Gemini] Anki Studio 动效体系整体补齐（A1–A5 统一令牌与死类修复、B1–B2 `usePresence` 离场体系、C1–C4 复习器翻面与切卡动效、D–G 视图/模态/Toast/主题切换/数字滚动、H1–H3 依赖清理与 `Item #35` 门禁）**：
  - **A. 统一动效令牌、6 个死类纯 CSS 补齐与全局无障碍降级**（[`frontend/src/index.css`](frontend/src/index.css)）：
    - 在 `:root` 补齐 `--dur-fast`（`120ms`）、`--dur-base`（`180ms`）、`--dur-slow`（`260ms`）、`--dur-reveal`（`240ms`）、`--dur-draw`（`320ms`）、`--dur-shimmer`（`1.6s`）、`--dur-sweep`（`1.4s`）与 `--ease-out`、`--ease-std` 曲线令牌，收敛全仓散落时长，并将 `.btn-primary` / `.btn-secondary` / `.btn-ghost` 的 `transition: all` 改为显式属性列表。
    - 针对 Tailwind v4 未装 `tailwindcss-animate` 且 `.duration-*` 仅设置 `transition-duration` 导致 `animate-in fade-in`、`slide-in-from-top-4`、`delay-stagger-1/2/3`、`animate-sync-border-flash` 0 命中的根因，以纯 CSS 实现上述动效类与 `ui-fade-in/out`、`ui-enter-top`、`ui-view-enter`、`ui-card-enter`、`ui-answer-reveal`、`ui-divider-reveal`、`sync-border-flash` keyframes；将 `.delay-stagger-1/2/3` 置于 `.animate-sync-reveal` 之后以防简写 `animation:` 重置延迟。
    - 新增全局 `@media (prefers-reduced-motion: reduce)` `0.01ms` 兜底规则，并为 `.animate-skeleton-shimmer` 提供静态淡底降级。
  - **B & E. 通用 `usePresence` 进出场状态机与 7 大模态 / Toast 离场过渡**（[`frontend/src/hooks/usePresence.ts`](frontend/src/hooks/usePresence.ts)、[`CommandPaletteModal.tsx`](frontend/src/components/search/CommandPaletteModal.tsx)、[`SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`CustomStudyModal.tsx`](frontend/src/components/study/CustomStudyModal.tsx)、[`VacationModal.tsx`](frontend/src/components/vacation/VacationModal.tsx)、[`IcuRescueModal.tsx`](frontend/src/components/vacation/IcuRescueModal.tsx)、[`CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`ImageOcclusionEditorModal.tsx`](frontend/src/components/quick-add/ImageOcclusionEditorModal.tsx)、[`DecksView.tsx`](frontend/src/components/decks/DecksView.tsx)、[`App.tsx`](frontend/src/App.tsx)）：
    - 新增 `usePresence(open, exitMs, resetKey)` 钩子管理 `entering -> entered -> leaving` 状态与延迟卸载；各模态保留自身外层 `fixed inset-0` 遮罩节点且不绑定背景点击关闭（严守 `Item #23`），统一实现遮罩 `120ms` 淡入淡出与面板 `180ms` 进场 / `120ms` 离场。
    - `App.tsx` 的 Toast 接入 `usePresence` 并缓存离场文案，新 Toast 顶替旧 Toast 时平滑重置为 `entering` 而不闪退。
  - **C. 复习器翻面揭示、切卡入场与完成页过渡**（[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)）：
    - 翻面答案区包裹 `.ui-answer-reveal`（`180ms` `opacity + translateY(8px)`），分割线接入 `.ui-divider-reveal`（逻辑起点 `inline-start` 的 `scaleX(0->1)`）；卡片容器绑定 `key={currentCard.id}` 与 `.ui-card-enter`（`160ms` 入场）；完成页根节点接入 `.ui-view-enter`（严格不新增或移动任何 Hook，守住 `Item #30`）；评分按钮与顶部进度条收敛至统一令牌且全流程无 `disabled` 阻塞。
  - **D, F & G. 主视图切换、主题/8 强调色 260ms 过渡与英雄区数字滚动**（[`frontend/src/App.tsx`](frontend/src/App.tsx)、[`frontend/src/hooks/useCountUp.ts`](frontend/src/hooks/useCountUp.ts)、[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)）：
    - `<main>` 内层包裹 `<div key={activeTab} className="ui-view-enter ...">` 实现五大主视图切换淡入上浮；`App.tsx` 监听 `[theme, accentColor]`（跳过首帧且不响应语言切换）临时挂载 `260ms` `.theme-switching` 平滑过渡色彩变量；新增 `useCountUp`（`reduced-motion` 下直出终值）并仅绑定首页今日进度完成数与连胜天数。
  - **H. 清理无用依赖与新增 `Item #35` 动效门禁**（[`frontend/package.json`](frontend/package.json)、[`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)）：
    - 从 `frontend/package.json` 移除 0 引用的 `framer-motion`；在 `tests/test_frontend_bundle.mjs` 新增 `Item #35`，强校验编译产物 `web/assets/index.css` 包含核心动效类、令牌与 `prefers-reduced-motion`，并自动扫描 `frontend/src/**/*.tsx` 全部 `animate-*` 类确保产物 100% 命中（经变异测试验证）。

- **[WorkBuddy]** 窗口扩展改为一次性 + 火焰在窄屏隐藏（[__init__.py](__init__.py)、[StreakFlameBackdrop.tsx](frontend/src/components/dashboard/StreakFlameBackdrop.tsx)）：
  - **窗口尺寸保护落持久化标记**：`_did_initial_expand` 原为实例级变量，Anki 每次启动都会重置，导致用户手动调小的窗口每次开机都被拉回 1180×760。现改为从 `get_config()["windowInitialExpandDone"]` 初始化，且**只在真正执行过 resize 时**写入该键；窗口本来就够大的用户不写标记，每次启动检查一次但不做任何 resize，完全无感。
  - **窄屏隐藏火焰**：响应式改版后连胜卡在 `<1024px` 变为底部通栏，原先贴整卡右下角的 142×186 火焰会横向压住「19 天」。给 SVG 加 `hidden lg:block`，宽屏保留背景剪影，窄屏只留干净的连胜区。
  - 验证：1440 / 720 两种宽度实拍确认宽屏火焰仍在、窄屏消失且文字不再被遮挡；`py_compile`、38 项单测、`tsc`、Bundle 审计、前端构建全绿。

- **[Gemini] Windows 验版报告（2026-11-11）8 项问题全量调查与修复**：
  - **问题 1（首次启动 `prefs21.db` 被判定损坏并重建 + 语言确认框）**：定位根因为 [`tests/scenarios/run.py`](tests/scenarios/run.py) 的 `ensure_profile()` 仅写入了 `(PROFILE, pickle.dumps({}))`，缺失 Anki 26 `ProfileManager.loadMeta()` 强依赖的 `'_global'` 元数据行（导致 `pickle.loads(None)` 抛异常触发数据库重建并重置 `firstRun=True`）。现补齐完整 `_global` 字典（含 `ver: 0`、`firstRun: False`、`defaultLang: 'zh_CN'`、`last_run_version: 260904`、`last_loaded_profile_name`、`suppressUpdate: True`）与标准 profile 配置字典；同时将 `sync_addon()` 由 `shutil.rmtree` 整目录删除改为 `shutil.copytree(..., dirs_exist_ok=True)` 增量覆盖同步，避免一次性删除 65+ 个文件触发批量删除拦截，并在 [`tests/scenarios/paths.py`](tests/scenarios/paths.py) 中自动配置 UTF-8 标准输出流解决 Windows 终端默认代码页乱码。
  - **问题 2（默认窗口尺寸 `683×609` / `820×650` 下首页右侧文案一字一行竖排）**：
    - **宿主窗口尺寸自适应**：在 [`__init__.py`](__init__.py) 中新增 `_ensure_comfortable_window_size()`，进入现代工作台时设置最小尺寸保护（`860×600`，切回原生界面时无损还原），并在首次打开且窗口小于 `1040×680`（如 Windows 原生默认 `683×609`）时自动扩展至 `1180×760`（受当前屏幕可用工作区 `availableGeometry` 约束）。
    - **响应式折行与防竖排保护**：重构 [`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx) 顶栏与「今日学习进度」英雄区布局（改为 `flex-col lg:flex-row` 响应式排布，连胜卡在 `< 1024px` 窗口下自动转为底部横向通栏，核心标题/剩余卡数/预计用时/操作按钮补充 `whitespace-nowrap` 与 `min-w-[200px]`，底部热力图与周节奏改为 `col-span-12 xl:col-span-7` / `col-span-12 xl:col-span-5`），确保在 `683px–1280px` 全宽度区间内均无单字竖排。
  - **问题 3 & 问题 4（Windows / QEMU 下 WebView 焦点、重绘覆盖与切到原生界面后无法切回）**：
    - 在 [`__init__.py`](__init__.py) 中将 `_resize_filter` 同时安装到 `mw` 与 `target_parent`（Windows 下的 `mw.centralWidget()`），监听 `Resize`、`Show` 与 `LayoutRequest` 事件，并在 `_on_state_did_reset` 中重新隐藏被 `mw.reset()` 恢复显示的 `mw.toolbar.web` / `mw.web` 并提升 `self.webview.raise_()` 与 `StrongFocus` 焦点。
    - 为 `切换 Anki Studio / 原生界面 (Ctrl+Alt+M)` 显式设置 `Qt.ShortcutContext.ApplicationShortcut` 全局快捷键上下文，并在原生窗口顶部菜单栏（`mw.form.menubar`）直接挂载一级菜单项「`🌟 Anki Studio`」，即使在 QEMU 虚拟机等 WebEngine 鼠标命中异常环境下，也能通过原生菜单栏一键双向切回。
  - **问题 5（`smoke.py` 在 Windows 上因二次 SQLite 连接报 `OperationalError: database is locked` 11/11 全红）**：在 [`tests/scenarios/smoke.py`](tests/scenarios/smoke.py) 中将 `sqlite_count()`、`_sqlite_rows()` 与 `_schedule_snapshot()` 统一改为优先复用已打开的 `self.col.db.scalar()` / `self.col.db.all()`，消除 Windows 按句柄独占锁拒绝同进程第二条 `sqlite3.connect` 连接的问题；同时优化查重检查扫描前 30 条笔记跳过 `dirty` 场景前置空卡。
  - **问题 6（清理 Anki 26 已废弃的 `col.save()` 与 `col.sched.reset()` 调用告警）**：在 [`bridge/vacation_service.py`](bridge/vacation_service.py)、[`bridge/deck_service.py`](bridge/deck_service.py) 与 [`bridge/safety.py`](bridge/safety.py) 中增加 `not hasattr(col, "_backend")` 守卫，在 Anki 26 Rust 后端下不再触发已废弃的 `save()` 与 `reset()` 警告。
  - **问题 7（优化 `get_dashboard` 与 `get_statistics` 大集合性能热点）**：在 [`bridge/deck_service.py`](bridge/deck_service.py) 中将 `_build_decks_list` 的逐牌组 SQL 查询合并为单次 `GROUP BY did` 查询 + 内存子树聚合；将 `_build_weekly_rhythm` 的 7 次循环查询合并为单次 `GROUP BY` 查询；将 `get_statistics` 中 12 周留存率的 12 次循环查询合并为单次 `GROUP BY` 查询；用基于本地时区偏移的纯整数取模运算替代逐行调用 `strftime('%H', ..., 'localtime')`（消除 12 万次 OS 时区锁调用）；将 `trueRetention` 的全表窗口函数排序 `ROW_NUMBER() OVER` 优化为 `GROUP BY cid, day_bucket` + `MIN(id)` 聚合。
  - **问题 8（菜单标注 `Ctrl+P` 不生效）**：在 [`frontend/src/App.tsx`](frontend/src/App.tsx) 中新增 `Ctrl+P` 与 `Cmd+,` / `Ctrl+,` 快捷键映射以切换设置弹窗，并在 [`__init__.py`](__init__.py) 中桥接原生 `mw.form.actionPreferences`（`工具 -> 设置(P) Ctrl+P`），在现代界面激活时直接呼出 Anki Studio 设置中心。
  - **验证**：新增 `test_27_windows_qa_fixes_no_deprecated_save_and_prefs21_schema` 与 Bundle 审计 `Item #34`，`tsc --noEmit`、前端构建、Bundle 审计、38 项 Python 单测与 11 场景 `smoke.py` 全部通过。

- **[WorkBuddy]** 修复侧边栏「设置」齿轮图标残缺（[Sidebar.tsx](frontend/src/components/layout/Sidebar.tsx)）：
  - **根因**：path 里 `a2 2 0 0 1-2-2` 少了一个空格。SVG 允许用负号当分隔符，于是它被解析成 `sweep=1, dx=-2, dy=-2`，而本意是 `dx=+2, dy=-2`——齿轮顶部那一段弧往反方向画，整圈就不闭合，看起来像缺了一块。
  - **修法**：换成 lucide 标准 `settings` 路径（12 齿 + 中心圆），不再手工维护这段坐标。
  - 验证：截图确认齿轮闭合对称；`tsc` 0 错误、Bundle 审计 ALL PASSED、37 项单测通过。

- **[WorkBuddy]** 「自定义学习」入口按钮与弹窗标题统一（[translations.ts](frontend/src/i18n/translations.ts)、[locales/](frontend/src/i18n/locales)）：
  - 按钮原为「自定义学习 / 错题特训」、弹窗标题为「自定义学习与错题集特训」，但点进去是通用自定义学习面板（可按状态 / 难度 / 标签 / 牌组组合筛选，错题集只是其中一个预设），副标题名不副实。两处统一为「自定义学习」。
  - 16 种语言的 `customStudyEntryBtn` / `customStudyModalTitle` 同步去掉副标题（EN: `Custom Study / Cram` → `Custom Study`；DE: `Benutzerdefiniertes Lernen & Fehlertraining` → `Benutzerdefiniertes Lernen`…），避免只有中文变短、其他语言仍拖着一长串。
  - 验证：`tsc` 0 错误、Bundle 审计 ALL PASSED、37 项单测通过、产物 677.04 kB。

- **[WorkBuddy]** 首页三处视觉收敛（[DashboardView.tsx](frontend/src/components/dashboard/DashboardView.tsx)）：
  - **连胜火焰去掉柔化**：`StreakFlameBackdrop` 只保留清晰的火苗剪影——移除 `feGaussianBlur`（`stdDeviation=2`）与底部那层径向光晕，两者叠加会在卡片底边糊出一片橙雾；底部改用渐变自身的 `stop-opacity` 淡出，被卡片圆角裁切时不留硬边。透明度从 0.20 → 0.22（深色 0.28 → 0.30），补偿去掉柔化后的视觉重量。（**已被后续版本取代**：见上方「双层暖焰背景」，改用低不透明度径向光晕 + 双层清晰火苗，实机对比效果更好，`feGaussianBlur` 不再回归。）
  - **移除牌组卡片常驻播放键**：右下角默认不再显示圆形 ▶，只在悬停时出现「查看 / 学习」两个胶囊；给按钮容器补 `min-h-7` 占位，避免悬停瞬间卡片高度抖动。
  - **统计标签并入信息行**：「待复习 / 新卡 / 已完成」三个 pill 从按钮行右侧搬到「预计 N 分钟」后面，与剩余卡数同行展示；按钮行只保留「开始今日学习 / 轻量复习 / 自定义学习」等动作，行动与数据分层更清楚。
  - **连胜数字去图标改色**：去掉「19 天」前面那个 20px 火苗图标，数字本身改为火焰色 `#FF8A00`（与背景火焰渐变中段同色），把「火」的语义从图标交给数字；`天` 与「最长 N 天」保持次级灰，层级仍然清楚。
  - 验证：`tsc --noEmit` 0 错误、Bundle 审计 ALL CHECKS PASSED、产物 677.62 kB。

- **[WorkBuddy]** 语言字典拆包（首包 −392 kB）+ 越南语修正 + `Item #33` 字典守卫（[translations.ts](frontend/src/i18n/translations.ts)、[locales/](frontend/src/i18n/locales)、[App.tsx](frontend/src/App.tsx)）：
  - **拆分**：`translations.ts` 从 8902 行降到 1490 行，14 种语言移到 `i18n/locales/*.ts`，只留 zh-CN / en 两份常驻首包（这两份是最常用、也最不能接受首屏闪烁的）。
  - **懒加载**：新增 `ensureLanguageLoaded` / `isLanguageLoaded`；`App.tsx` 在 `resolvedLang` 变化时按需 `import()` 对应 chunk，加载完成后用 `useReducer` 强制重渲染一次。`translate()` 保持同步，查表顺序 `LAZY_DICTS → DICT → EN → key`，加载失败也只会回落英文、不阻塞渲染。
  - **体积**：主包 **1,070.69 → 678.43 kB**（gzip 288.28 → 179.13 kB）；另出 14 个语言 chunk，每个 25–37 kB（gzip 9.7–11.7 kB），切到该语言时才拉。
  - **越南语修正**：`customStudyPresetMistakesTitle`（"Đặc训"）、`icuNoHistorySub`（"lưu快照"）、`streakRulesTooltipBody`（"chuỗi打卡"）三条中越混杂改为纯越语表述。
  - **守卫**：新增 `Item #33`——16 份字典的 key 集合与中文基准逐一对齐、占位符集合逐键比对、越南语不得出现 CJK 字符。三条断言都做过变异测试（`{n}`→`{N}`、删掉 `backBtn`、塞入汉字），确认会红而不是空跑。
  - 验证：`tsc --noEmit` 0 错误、Bundle 审计 ALL CHECKS PASSED、37 项 Python 单测通过；实测切到日语时懒加载 chunk 正确加载并完成渲染。

- **[WorkBuddy]** 首页与侧边栏四处交互修正（[Sidebar.tsx](frontend/src/components/layout/Sidebar.tsx)、[DashboardView.tsx](frontend/src/components/dashboard/DashboardView.tsx)、[translations.ts](frontend/src/i18n/translations.ts)）：
  - **logo 可点击回首页**：侧边栏左上角 app 图标由装饰性 `<div>` 改为 `<button>`，点击切到「今日概览」。父级挂了 `onMouseDown={startWindowDrag}` 做窗口拖动，按钮上补 `stopPropagation`，否则点击会被拖拽逻辑吃掉。
  - **「管理」右对齐**：`btn-ghost` 自带 `padding: 0 0.625rem` + `height: 2rem`，原先只覆盖 `!px-2`，文字右侧仍留 8px 空白，看起来偏左。改为 `!h-auto !ps-2 !pe-0`，让文字贴内容区右边界（与左侧留白对称）。
  - **侧边栏牌组行悬停双动作**：每行悬停时把待复习数字换成「查看 / 学习」两个图标按钮——查看 → 卡片库并 `searchLibraryDebounced({ deckId })` 过滤到该牌组；学习 → `startReview(deckId)`。移开即复原，静态时不增加视觉噪音。
  - **首页牌组卡片同样处理**：默认仍是一个播放键，悬停后替换为「查看」「学习」两个胶囊按钮（查看为描边次要按钮、学习为品牌色主按钮），行为与侧边栏一致，`stopPropagation` 避免冒泡触发整卡点击。
  - **牌组数量文案去重**：无子牌组时 `topLevelDecks.length === decks.length`，原副标题「N 个主牌组 · 共 N 个牌组」是同义反复。改为该场景只输出一次数量（新增 `decksTotalOnly`），有子牌组时才显示「N 个主牌组 · 共 M 个牌组」。
  - **i18n**：新增 `viewDeckBtn` / `studyDeckBtn` / `decksTotalOnly` 三个键，16 个语言字典全部按字母序补齐（不走英文兜底），满足本轮 `Item #31` 的「组件内零 `isZh` 内联三元」约束。
  - 验证：`tsc --noEmit` 0 错误、Bundle 审计 ALL CHECKS PASSED、37 项 Python 单测通过、`npm run build` 已重建产物。

- **[Gemini] 多语言系统深度重构：组件层 100% 接入 `t()`（清零 474 处 `isZh` 三元表达式）、16 国语言 100% 独立词条覆盖、阿拉伯语 RTL 布局与设置页平铺语言网格**：
  - **1. 组件层彻底消除硬编码 `isZh ? '中文' : 'English'`（解决根本原因）**：重构 [`App.tsx`](frontend/src/App.tsx)、[`Sidebar.tsx`](frontend/src/components/layout/Sidebar.tsx)、[`DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`SyncStatusPill.tsx`](frontend/src/components/dashboard/SyncStatusPill.tsx)、[`LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)、[`CommandPaletteModal.tsx`](frontend/src/components/search/CommandPaletteModal.tsx)、[`ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)、[`DecksView.tsx`](frontend/src/components/decks/DecksView.tsx)、[`StatsView.tsx`](frontend/src/components/stats/StatsView.tsx)、[`CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`ImageOcclusionEditorModal.tsx`](frontend/src/components/quick-add/ImageOcclusionEditorModal.tsx)、[`TowerWysiwygEditor.tsx`](frontend/src/components/quick-add/TowerWysiwygEditor.tsx)、[`CustomStudyModal.tsx`](frontend/src/components/study/CustomStudyModal.tsx)、[`VacationModal.tsx`](frontend/src/components/vacation/VacationModal.tsx)、[`IcuRescueModal.tsx`](frontend/src/components/vacation/IcuRescueModal.tsx)、[`SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`DesignSystemView.tsx`](frontend/src/components/design-system/DesignSystemView.tsx) 与 [`useAppStore.ts`](frontend/src/stores/useAppStore.ts)，将全仓 474 处 `isZh ? ... : ...` 与 `{ zh, en }` 内联三元表达式全部替换为统一 `t(...)` 字典调用，`frontend/src/` 下 `isZh` 残留清零。
  - **2. 16 国语言 100% 自有翻译覆盖率（零 `...EN_DICT` / `...ZH_CN_DICT` 回退混排）**：将 [`frontend/src/i18n/translations.ts`](frontend/src/i18n/translations.ts) 词条库扩展至 **526 个键**，并为全部 16 种官方语言（`zh-CN`、`zh-TW`、`en`、`ja`、`ko`、`es`、`fr`、`de`、`ru`、`pt-BR`、`it`、`ar`、`vi`、`tr`、`pl`、`nl`）提供 **100% 独立原生翻译（共 8,416 条独立词条）**，彻底移除 `...EN_DICT` 与 `...ZH_CN_DICT` 展开回退，杜绝切换德语/法语/日语后弹窗与设置页回退英文的混排问题。
  - **3. 阿拉伯语（`ar`）原生 RTL 从右向左排版支持**：在 [`translations.ts`](frontend/src/i18n/translations.ts) 中新增 `isRtlLanguage()`，在 [`App.tsx`](frontend/src/App.tsx) 中动态同步 `document.documentElement.dir = isRtl ? 'rtl' : 'ltr'`、`document.documentElement.lang` 与根容器 `dir` 属性，并在 [`index.css`](frontend/src/index.css) 及各导航/弹窗组件中采用 CSS 逻辑属性（`border-e`、`ps-*`、`pe-*`、`ms-*`、`me-*`、`start-*`、`end-*`、`text-start`）与 `[dir="rtl"]` 双向文字隔离规则。
  - **4. 设置中心平铺展示全部语言（移除下拉框）**：在 [`SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx) 与 [`DesignSystemView.tsx`](frontend/src/components/design-system/DesignSystemView.tsx) 中彻底移除 `<select>` 语言下拉框，改为 `grid-cols-3 sm:grid-cols-4` 响应式平铺卡片网格，直观展示「自动跟随 Anki」及全部 16 种语言的母语名称、英文名称与激活状态。
  - **5. 验证**：升级 [`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs) `Item #31` 门禁断言（强制校验零 `...EN_DICT` 回退、零 `isZh`、RTL `dir="rtl"` 与无 `<select>` 平铺语言网格），`tsc --noEmit`、前端构建、Bundle 审计与 38 项 Python 单测 100% 通过。

- **[WorkBuddy]** 下线「默写」相关功能：复习界面的自检模式 + 制卡弹窗的默写卡预设（[ReviewerView.tsx](frontend/src/components/reviewer/ReviewerView.tsx)、[CardEditorModal.tsx](frontend/src/components/quick-add/CardEditorModal.tsx)）：
  - **下线理由**：比对目标只取第一个 `{{cN::}}` 或背面首行（截 120 字），多空卡与长答案判不准；LCS 逐字评分只影响显示、不写回调度，对「这一步该评 Again 还是 Good」没有决策价值。另外它的 10 个文案键从未进过字典，界面上一直显示 `typeAnswerModeBtn` 这类原始标识符（已核 HEAD 版本，不是本轮回退）。
  - **删除范围**：`typeAnswerEnabled` / `typeAnswerInput` / `typeAnswerInputRef`；卡片切换时按 `默写` / `type` / `type-answer` 标签与笔记类型名自动开启的 `autoType` 逻辑；`expectedTypeTarget` 与 `typeAnswerDiff` 两个 useMemo（含整套 LCS 动态规划）；工具栏开关按钮、翻面后的逐字对比面板、正面的默写输入框。正面底部保留原有 `recallPrompt` 提示，布局不变。
  - **连带下线制卡预设**：制卡弹窗的「默写卡」（`selectedPreset === 'type_answer'`）一并移除——预设列表项、`NoteCreationPreset` 字面量、`NoteTypeOption.isTypeAnswer`、`typeAnswerMode` 传参、预设标题与背面徽章分支全部清掉；后端 [`edit_service.py`](bridge/edit_service.py) 的 `type_answer_mode` 参数与「自动补 `默写` 标签」逻辑同步删除，[`useAppStore.ts`](frontend/src/stores/useAppStore.ts) 的对应标签注入也一并去掉（`effectiveTags` 直接取 `payload.tags`）。
  - **测试同步**：`test_bridge` 第 3 段由「必定注入默写标签」改为「即使旧调用方仍传 `typeAnswerMode` 也不再注入」；`Item #30` 去掉对已删两个 `useMemo` 的引用，只保留「最后一个 Hook 必须早于会话完成态 return」的位置守卫。
  - **防回归**：`tests/test_frontend_bundle.mjs` 的 `Item #22` 从正向断言改为反向断言（`!typeAnswerEnabled`、`!typeAnswerDiff`，同时要求 `recallPrompt` 仍在），Bundle 审计与 37 项 Python 单测全绿。

- **[WorkBuddy]** 「连续打卡」标题新增计数规则说明浮层（[DashboardView.tsx](frontend/src/components/dashboard/DashboardView.tsx)）：
  - 标题右侧加 14px 灰色 info 图标（`cursor-help`），hover 或键盘聚焦弹出 248px 说明卡，解释连胜的判定口径。
  - **文案严格对齐后端实现**（`deck_service._build_heatmap_and_streak`）：活跃日 = `revlog` 中 `type < 4 AND ease > 0` 的任意一次作答（答错也算）；今天尚无记录时 `cursor` 回退到昨天判定，所以早上打开不会清零；`frozen_dates`（休假冻结日）计入活跃、不断连胜。
  - **不被裁切**：卡片的 `overflow-hidden` 从 `<section>` 移到专管火焰的裁剪层，否则浮层会被卡片圆角切掉；浮层 `z-50`，`group-hover/streak` + `group-focus-within/streak` 双通道触发，键盘可达。

- **[WorkBuddy]** 首页「今日学习进度」卡片新增连胜火焰背景（[StreakFlameBackdrop.tsx](frontend/src/components/dashboard/StreakFlameBackdrop.tsx)、[DashboardView.tsx](frontend/src/components/dashboard/DashboardView.tsx)）：
  - 在卡片右侧「连续打卡 / 最长 N 天」区域铺一层低透明度暖色火焰插画，把「连胜」的意象做成大面积淡背景，而不是只靠 20px 的小火苗图标。
  - **形状**：双尖浅谷的火苗轮廓（谷深约占全高 28%，刻意避开对称双尖的「兔耳感」与单尖的「水滴感」），底部圆弧展开；底部叠一层径向暖光，制造「光从下方升起」。
  - **淡出处理**：`feGaussianBlur(2)` 虚化边缘，渐变最低端 `stop-opacity` 归零——被卡片圆角裁切时不会留下水平硬线（此前一版在卡片底边有明显橙线）。
  - **层叠**：卡片 `<section>` 补 `relative overflow-hidden` 承载背景，中间内容与连胜区块包 `relative z-10`，保证文字、按钮始终在火焰之上；火焰本身 `pointer-events-none` + `aria-hidden`，不参与交互与读屏。
  - **主题**：浅色 0.20、深色 0.28（深底上橙色容易发闷，需略提），色相走 `#FF4D21 → #FF8A00 → #FFB23C`。
  - 验证：在 Vite dev（5173）用无头 Chrome 截图逐版比对形状与浓度，还原 mock 数据后 `tsc`/门禁复核。

- **[WorkBuddy]** 修复快捷搜索（Cmd+K）点「清空」后光标丢失（[CommandPaletteModal.tsx](frontend/src/components/search/CommandPaletteModal.tsx)）：
  - **现象**：首页点开快捷搜索、输入关键词后点「清空」，焦点不在输入框，必须再点一次才能继续输入。
  - **根因**：清空按钮 `onClick` 只调 `appActions.searchCmdKDebounced('')`；`mousedown` 时浏览器把焦点交给按钮，随后 `cmdKQuery` 变空、按钮被 `{cmdKQuery && …}` 条件卸载，焦点落到 `body`，输入框彻底失焦。
  - **修复**：为输入框补 `searchInputRef`；按钮 `onMouseDown` 阻止默认行为（焦点不离开输入框，中文输入法也不被中断），`onClick` 清空后 `searchInputRef.current?.focus()` 显式交还焦点；顺带给按钮补 `aria-label`。
  - **验证**：`tests/test_frontend_bundle.mjs` 新增 `Item #32`，并用变异测试确认有效——删掉 `focus()` 调用后该断言立即失败，恢复后全绿；`tsc --noEmit` 0 错误、Python 单测 37 项通过、`npm run build` 已重建产物。

- **[Gemini] 新增对齐 Anki 官方客户端的 16 国多语言国际化系统（Multi-Language i18n System）**：
  - **16 国语言全量对齐**：对齐 Anki 桌面端核心支持的 16 种官方语言：简体中文（`zh-CN`）、繁體中文（`zh-TW`）、English（`en`）、日本語（`ja`）、한국어（`ko`）、Español（`es`）、Français（`fr`）、Deutsch（`de`）、Русский（`ru`）、Português (Brasil)（`pt-BR`）、Italiano（`it`）、العربية（`ar`）、Tiếng Việt（`vi`）、Türkçe（`tr`）、Polski（`pl`）、Nederlands（`nl`），并支持「跟随 Anki 客户端（`auto`）」自动读取 `anki.lang.current_lang`。
  - **后端语言归一化与本地化**：在 [`bridge/deck_service.py`](bridge/deck_service.py) 中新增 `SUPPORTED_LANG_CODES`、`ANKI_LANG_ALIAS_MAP` 与 `normalize_language_code()`（兼容 `zh_CN`、`zh_TW`、`ja_JP`、`pt_BR` 等 Anki 底层 locale 命名），并为 16 种语言提供原生问候语（`_get_greeting`）、7 日星期短标签（`_get_weekday_short_labels`）与日期格式化（`_format_date_display`）。
  - **前端多语言字典引擎与设置中心选择器**：重构 [`frontend/src/i18n/translations.ts`](frontend/src/i18n/translations.ts)，内置 16 国完整翻译字典（`DICT`）、`SUPPORTED_LANGUAGES` 元数据、浏览器/客户端语言自动探测以及基于 `Intl.RelativeTimeFormat` / `Intl.DateTimeFormat` 的多语言时间格式化；升级 [`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx) 与 [`frontend/src/components/design-system/DesignSystemView.tsx`](frontend/src/components/design-system/DesignSystemView.tsx) 的语言切换卡片，提供 16 国语言下拉选择器与高频语言一键胶囊切换。
  - **验证**：新增 Python 单测 `test_26_multi_language_16_locales_resolution_and_formatting` 与 Bundle 审计 `Item #31`，前端编译、Bundle 审计与 Python 单测全部通过。

- **[WorkBuddy]** 修复复习界面渲染崩溃（React `#310 Rendered more hooks than during the previous render`，[ReviewerView.tsx](frontend/src/components/reviewer/ReviewerView.tsx)）：
  - **根因**：`// Milestone 3` 的 `expectedTypeTarget` 与 `typeAnswerDiff` 两个 `useMemo` 写在 `if (isSessionComplete || !currentCard)` 早退**之后**。进入复习模式时 `reviewQueue` 先为空（渲染完成态，Hook 数量少 2 个），队列异步到达后同一实例再次渲染便多出 2 个 Hook → React 直接抛 #310，整屏被渲染异常兜底页接管。
  - **修复**：将两个 `useMemo` 上移至早退之前（均在内部保留 `!currentCard` / `!expected` 空值守卫），使两条渲染路径的 Hook 数量恒定；`orderedFieldKeys`、`activeFlagNum` 等纯计算仍留在早退之后。
  - **回归守卫**：`tests/test_frontend_bundle.mjs` 新增 `Item #30`，以字符串位置比对断言「ReviewerView 中最后一个 Hook 必须早于会话完成态 return」，并用 `git show HEAD` 的旧版源码验证该断言确实能捕获此缺陷（旧版 18973 > 11919，判定失败）。
  - 验证：`node tests/test_frontend_bundle.mjs` 全绿、Python 单测 36 项全绿、`npm run build` 重新产出 `web/assets`。

- **[Antigravity]** 精简制卡弹窗（[CardEditorModal.tsx](frontend/src/components/quick-add/CardEditorModal.tsx)）冗余连建交互：移除各字段的 `📌 固定` 开关、标签栏的 `📌 连建时保留标签` 开关、顶栏 `已连建 N 张` 徽章以及底部 `保存并继续 +1` 按钮（含对应 `Cmd+Shift+Enter` 分支与 `keepOpen`/pin 状态），更新 [`test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs) `Item #22` 校验规则。

- **[Antigravity]** 优化卡片库（[LibraryView.tsx](frontend/src/components/search/LibraryView.tsx)、[index.css](frontend/src/index.css)、[mathRenderer.ts](frontend/src/utils/mathRenderer.ts)）卡片与表格预览 UI：
  - 新增 `formatCardPreviewHtml`，在保留数学公式、完形填空标签、图片与原生 Image Occlusion（`.anki-io-wrap`）的同时，将多段落/列表块边界规整为单行内流，彻底消除卡片背面预览框文字溢出与底部半字截断；
  - 将背面预览外框（`.library-card-snippet`）与多行截断容器（`.library-card-snippet-body`，`line-clamp: 3` + 块级子元素内联化）解耦，标题应用 `text-wrap: balance`；
  - 为 `.library-card-grid` 与 `.library-card` 引入自适应列宽（`repeat(auto-fill, minmax(min(100%, 254px), 1fr))`）、`subgrid` 行高对齐（`header` / `body` / `footer`）及 CSS 容器查询（`@container library-card-band`），修复底部“到期天数 + 熟练度”与“编辑”按钮重叠加盖问题；
  - 完善无障碍交互：复选框点击热区扩容至 `28x28px` 并补充 `:focus-visible` 聚焦指示与 `aria-pressed`，为每张卡片的“选择 / 编辑”按钮提供带卡片标题的区分性 `aria-label`；表格视图同步启用 `table-fixed` 与单行预览截断。

- **[WorkBuddy + Antigravity] `config.json` 脱敏防泄露与 `answer_card` 计时器修复及协同状态全量恢复**：
  - **历史清理与脱敏打包**（WorkBuddy）：从 15 个提交的 Git 历史中剥离含真实昵称/减负/休假记录的 `config.json`，新增纯净模板 [`config.default.json`](config.default.json)，将 `config.json` 加入 [`.gitignore`](.gitignore)，并调整 [`scripts/build_ankiaddon.py`](scripts/build_ankiaddon.py) 优先读取 `config.default.json` 结合 `PRIVATE_CONFIG_KEYS`（保留 `last_sync_checked_map`）打包。
  - **答题计时器修复**（WorkBuddy）：在 [`bridge/review_service.py`](bridge/review_service.py) `answer_card` 调用 `col.sched.build_answer` 前先执行 `card.start_timer()`，修复 Anki 26 因 `card.timer_started is None` 抛出 `TypeError` 导致答题静默失败且不写 `revlog` 的问题。
  - **全量无损恢复**（Antigravity）：利用 Gemini `08:55` 任务备份、`transcript_full.jsonl` 全量重放与 `12:17` `.ankiaddon` 产物对照，100% 字节级无损恢复 `Item #22`（Gemini）、`Item #23–#28`（Antigravity）与 `io-native` / `start_timer`（WorkBuddy）全部改动，并补齐 `test_25_answer_card_starts_timer_before_build_answer` 单测，Python 单测（36 项）、Bundle 审计与 11 场景 471 项冒烟回归全绿通过。

- **[WorkBuddy] 测试沙盒第二轮：补齐遮挡与极端值场景，并让数据可复现**：
  - **场景扩到 11 个**：新增 `media`（200 卡 + 4 个真实素材 + 5 个孤立文件）、`occlusion`（60 卡全为项目自定义 `.anki-io-wrap` 遮挡，1~3 个矩形、hide-all 与 hide-one 混排）、`io-native`（30 条 Anki 内置 `Image Occlusion`，`{{c1::<svg><rect/>}}</svg>}}` + canvas 渲染）、`edge`（150 卡注入负数与超大 `due`、`ivl` 含 0 与 2147483647）、`dirty`（120 卡注入 3 张空卡、2 组重复笔记、3 个缺失媒体引用、1 条超长字段）。
  - **遮挡两条路径的区别**：Anki 26 原生用 `canvas` + `anki.imageOcclusion.setup()`，而本项目用「Basic 笔记 + `.anki-io-wrap` + `span.anki-io-rect` 包 cloze」的自定义方案。生成器逐字复刻 `buildImageOcclusionHtml` 的结构，否则测到的是另一条渲染路径。
  - **可复现性校验**：`build.py --verify-repro` 生成两份并比对业务指纹（排除 `id`/`mod`/`due` 这些必然变化的时间字段，只比 notes 正文与 `type/queue/ivl/factor/reps/lapses`），`exam` / `occlusion` / `dirty` 两次生成完全一致。
  - **非法数值检查**：所有返回值序列化后不得含 `Infinity` / `NaN`——Python 的 json 会写成非法字面量，前端 `JSON.parse` 会当场抛错；`edge` 场景就是为此准备的。
  - **测试自身暴露并修复的两处缺陷**：① `smoke` 起初只复制 `anki2` 不复制 `.media`，`check_media` 把确实存在的文件误报为缺失；② `dirty` 场景 3 条笔记引用同一个文件名，而 `check_media` 按文件名去重只算 1 个，断言因此失去区分度。

- **[WorkBuddy] 测试沙盒第三轮审查：修正三处会让结论失真的缺陷，业务接口覆盖补到 38/38**：
  - **① 场景 `due` 量纲错误（影响所有场景）**：`builder` 用 Unix 天数（≈20756）写 review 卡的 `due`，而 Anki 的 `due` 是「距 collection 创建日的天数」（≈0–3）。结果是所有复习卡都被视为几万年后到期——「积压场景」里一张积压卡都没有，进度减负与低能量模式永远空跑。改为从 `col.crt` 推算 `today`；修正后 `backlog` 564/564 全部到期、`exam` 86/489、`power` 304/1993。
  - **② 测试环境的配置写入语义与产品不一致**：`smoke.py` 的 `config_writer` 原先整体替换，而 `__init__.py` 的 `write_config` 是 `{**old, **new}` 合并。`rescue_backlog` 只写 receipt 两个键时会连带清掉 `vacation_state`，于是 `undo_rescue` 找不到回执、零 diff 断言假失败。
  - **③ `backlog` 配方方向写反**：`overdue_range=(20, 180)` 是正数（未来到期），改为 `(-180, -20)` 才是逾期。
  - **新增回归链路（117 → 471 项）**：休假 `set_vacation → cancel` 与减负 `rescue_backlog → undo_rescue` 的**逐卡零 diff**、低能量选卡、牌组 `create → rename → delete`、`save_deck_options` 往返、`batch_action` 加标签落 `notes.tags`、`answer_card` 后 revlog 精确 +1。核心断言从「返回 success」升级为「查 sqlite 对得上」。
  - **补齐 13 个此前未覆盖的 action**：`get_review_queue`、`preview/start_custom_study`、`check_duplicate`、`save_preferences`、`end_vacation`、`toggle_bury`、`update_card_inline`、`save_pasted_image`、`undo`、`sync`、`sync_collection`、`delete_cards`，业务接口覆盖率 11 → **38/38**。
  - **门禁有效性验证（变异测试）**：临时让 `render_native_image_occlusion` 直接返回空，`native-io:frontHtml` / `native-io:review` / `native-io:multi-cloze` 三条立即 FAIL；恢复后回到全绿，确认断言不是摆设。
  - **边界处理**：极端 `due` 下 Anki 会把 relearn 卡规范化成 review 卡，`edge` 场景改为只对调度数值做零 diff、`type/queue` 变化记 warning；无到期复习卡的场景跳过减负/低能量并 warn，而不是判失败。

- **[Antigravity] 精简同步胶囊浮窗结构与悬停高亮细节（[SyncStatusPill.tsx](frontend/src/components/dashboard/SyncStatusPill.tsx)）**：
  - 删除同步浮窗右上角状态徽标（`历史快照 / 同步中 / 刚刚对齐 / 未同步`）以及底部操作栏（`立即同步` 与 `设置` 按钮），避免与外层同步按钮重复。
  - 将底部说明文案调整为「`此时间代表上次同步云端时间。如有新的修改，请点击按钮完成同步。`」，同步清理无用主题变量，并补充前端断言覆盖。
  - 移除悬停时左侧状态文字（「上次同步 / 尚未同步」）与 `Y` 快捷键的 `group-hover:text-[var(--brand-text)]` 变蓝样式，仅保留右侧刷新图标在悬停时变蓝高亮；并将图标过渡改为 `motion-safe:transition-[transform,rotate,color]`（Tailwind v4 `rotate-180` 映射到独立的 CSS `rotate` 属性，缺 `rotate` 会导致悬停 180° 旋转动画消失）。

- **[Antigravity] 修复点击「立即同步」后同步胶囊状态/时间未更新的生命周期与 `col.ls` 回写覆盖 Bug**：
  - **问题根因**：
    1. **Anki `NO_CHANGES` 不更新数据库 `col.ls`**：当本地与 AnkiWeb 均无变更时，Anki 原生同步以 `NO_CHANGES` 结束，只触发 `gui_hooks.sync_did_finish`，而**不会修改 SQLite `col.ls`**；随后前端 `initFromAnki(true)` 拉取 `get_dashboard()` 又读回 40 分钟前的旧 `col.ls`，把刚设置的“刚刚”覆盖回旧时间。
    2. **`initFromAnki(true)` 强行清零 `syncJustFinished`**：静默刷新直接把 `syncJustFinished: false` 写入状态，导致 `✓ 同步完成` 瞬时态在几百毫秒内被掐断。
    3. **异步时序与异常缺失**：`syncCollection()` 使用固定 2200ms 定时器而非等待真实的 `anki:sync-finished` 事件；未登录 `AnkiWeb`（`pm.sync_auth()` 为空）或发生 `handle_sync_error` 异常时无法准确区分真实完成、登录拦截与失败状态；且 `_on_sync_did_finish` 连发 `sync-finished` 与 `collection-updated` 导致双次并发刷新。
  - **修复内容**：
    - 后端 [__init__.py](__init__.py) 与 [scripts/build_ankiaddon.py](scripts/build_ankiaddon.py)：拦截 `aqt.sync.handle_sync_error` 识别真实同步异常；在 `_on_sync_did_finish` 校验 `col.ls > 0` 后，将本次验证时间按 profile 持久化到私有配置键 `last_sync_checked_map` 并透传 `synced` / `syncedAt` / `error`。
    - 后端 [bridge/deck_service.py](bridge/deck_service.py) 与 [bridge/router.py](bridge/router.py)：`get_dashboard` 在 `col.ls > 0` 时合并 `max(col.ls, last_sync_checked_map[profile])`（未同步库 `col.ls == 0` 仍严格保持 `0`）；`action_sync` 检测 `pm.sync_auth()` 与媒体后台同步状态并标记 `asyncPending` / `requiresLogin`。
    - 前端 [frontend/src/stores/useAppStore.ts](frontend/src/stores/useAppStore.ts)、[frontend/src/App.tsx](frontend/src/App.tsx) 与 [frontend/src/components/dashboard/SyncStatusPill.tsx](frontend/src/components/dashboard/SyncStatusPill.tsx)：引入 `sessionVerifiedSyncTs` 与 `handleNativeSyncFinished` 协调真实完成事件，静默刷新保留 `syncJustFinished` 与单调最新验证时间戳，跳过 `source === 'sync'` 的重复刷新，并确保胶囊 `effectiveNow` 不因 `nowTick` 采样滞后出现偏差。
  - **验证**：新增 Python 单测 `test_23_sync_no_changes_checked_timestamp_and_requires_login` 与前端审计断言 Item #28，前端编译、Bundle 审计及 Python 单测全部通过。

- **[WorkBuddy] 修复原生 Image Occlusion 卡片只显示 SVG 黑框、底图完全丢失的问题**：
  - **现象**：打开任何来自 Anki 官方界面或他人分享 `.apkg` 的 `Image Occlusion` 卡片，列表与复习界面都只显示若干半透明黑色矩形，原图不出现，卡片标题是一串 SVG 源码。
  - **根因**：`search_service._serialize_library_card` 与 `review_service` 都按 `fields[0]` 取正文，而原生遮挡笔记的字段顺序是 `Occlusion`（SVG 覆盖层）、`Image`（底图）、`Header`、`Back Extra`、`Comments`。于是 SVG 被当成正文直出，`Image` 从未参与渲染。插件也没有实现原生模板里的 `canvas` + `anki.imageOcclusion.setup()`——但即便实现也无效：React 的 `dangerouslySetInnerHTML` 不执行 `<script>`。
  - **修复**：在 [`bridge/media_utils.py`](bridge/media_utils.py) 新增 `render_native_image_occlusion(note)`，把 `Occlusion` 里 `{{cN::<svg><rect …/></svg>}}` 的 viewBox 坐标（0–100）直接当作百分比，生成 `.anki-io-wrap` + `span.anki-io-rect`，复用项目既有的静态遮罩渲染链路；底图取 `Image` 字段，答案面返回原图。`search_service` 与 `review_service` 在取字段前先尝试该函数，命中则整体替换 front/back，未命中回落原逻辑；列表标题回落到 `Header`，不再把 SVG 源码当标题。
  - **验证**：`io-native` 场景 12 项冒烟全通过（`native-io:frontHtml` 与 `native-io:review` 分别守住列表与复习两条路径）；新增单测 `test_22_native_image_occlusion_renders_static_masks`（含 0 尺寸矩形丢弃、非遮挡笔记回落）；34 项 Python 单测与 Bundle 审计全绿。

- **[Antigravity] 按「方案 B + Modern Web Guidance」重构同步状态胶囊与同步设置页语义体验**：
  - **问题根因**：原先 [SyncStatusPill.tsx](frontend/src/components/dashboard/SyncStatusPill.tsx) 与 [SettingsModal.tsx](frontend/src/components/settings/SettingsModal.tsx) 在历史同步后恒定展示带光晕的实心绿色圆点及「已同步 (XX分钟前) / 实时同步」，容易误导用户以为处于实时在线一致状态，忽略了同步时间点新旧的相对性。
  - **改动内容**：
    - 新增形状语义清晰的共享图标组件 [SyncStateIcon.tsx](frontend/src/components/common/SyncStateIcon.tsx)：仅在同步刚完成的瞬时态短暂展示绿色对勾，常态历史同步展示**中性云朵图标**，从未同步展示**斜杠云朵图标**，同步中展示 **motion-safe 旋转环**（符合 `color` / `accessibility` 不单独依赖颜色区分状态的原则）。
    - 重构 [translations.ts](frontend/src/i18n/translations.ts)：文案由「已同步 / 已是最新」修正为事实陈述「上次同步 · 40分钟前」与「历史快照」，并采用原生 `Intl.RelativeTimeFormat({ numeric: 'auto', style: 'narrow' })` 与语义化 `<time dateTime={...}>` 输出相对/绝对时间戳。
    - 升级 [SyncStatusPill.tsx](frontend/src/components/dashboard/SyncStatusPill.tsx)、[index.css](frontend/src/index.css) 与 [SettingsModal.tsx](frontend/src/components/settings/SettingsModal.tsx)：移除冗余 `title`、为飞出信息卡补充键盘焦点（`onFocusCapture`/`onBlurCapture`）与 `Escape` 关闭支持（满足 WCAG 1.4.13），并在 `@media (prefers-reduced-motion: no-preference)` 下补齐微动画与减少动态效果兜底，同时在 `tests/test_frontend_bundle.mjs` 新增 Item #27 校验。

- **[Antigravity] 修复首页点击「进度减负」默认打开历史记录标签页的问题**：
  - **问题根因**：`frontend/src/components/layout/Sidebar.tsx` 点击「进度减负」按钮时会在存在 `recentReceipt` 且无积压警报时强制传入 `'history'` 打开 `IcuRescueModal`，且 `frontend/src/components/vacation/IcuRescueModal.tsx` 在 `totalDue === 0 && rescueHistory.length > 0` 时也将初始 `activeTab` 回退为 `'history'`。
  - **修复内容**：移除侧边栏按钮的自动跳转历史记录分支，统一调用 `appActions.openIcuModal('rescue')`；同时简化 `IcuRescueModal.tsx` 初始标签判断为仅在显式请求 `store.icuModalTab === 'history'` 时进入历史记录，默认始终展示「减负方案」（执行减负/撤销后及手动点击标签切换仍保留在历史记录页）。并在 `tests/test_frontend_bundle.mjs` 新增 Item #26 回归断言。

- **[WorkBuddy] 新增与真实数据完全隔离的用户场景测试沙盒（`tests/scenarios/`）**：
  - **背景**：此前所有验证都跑在真实 collection 上，而该库只有 2 个牌组、2 种笔记类型、0 张隐藏卡。日常路径能测通，但多牌组嵌套、Cloze/图片遮挡、标签体系、积压、状态混杂、空库、大集合性能等问题一次都覆盖不到。多人协作下更需要一套「不碰用户数据」的验证环境。
  - **技术底座（已实测）**：Anki 26.9.4 自带完整 `anki` Python 包（`/Applications/Anki.app/Contents/Resources/app_packages`，含 `_rsbridge.so`，CPython 3.13），系统 Python 直接 import 即可创建真实 collection，无需 pip 安装或伪造 schema。生成分三段：① 官方 API 建牌组/笔记/卡片并关闭 → ② 标准库 `sqlite3` 直写 `due`/`queue`/`type`/`ivl`/`factor`/`revlog` → ③ 重新用官方 API 打开复验卡片数与队列分布。
  - **隔离模型**：沙盒固定在 `~/Anki-Test-Env`，用 `Anki -b <沙盒>/base -p 测试账户` 启动，与 `~/Library/Application Support/Anki2` 无交集。三条硬规则：启动必须带 `-b`（无裸启动路径）；插件目录用 **rsync 复制而非软链**（软链会让插件写入的 `config.json` 穿透回开发目录）；首次同步时剥离 `config.json` 的 `custom_nickname` / `last_rescue_receipt` / `vacation_state` / `vacation_history` / `vacation_frozen_dates`，测试环境不携带真实信息。
  - **新增文件**：[`tests/scenarios/guard.py`](tests/scenarios/guard.py)（路径守卫，`assert_sandboxed` 解析软链后校验，越界直接抛 `IsolationError`）、[`builder.py`](tests/scenarios/builder.py)（四段式生成器，支持媒体素材与脏数据注入，固定 seed 可复现）、[`scenarios.py`](tests/scenarios/scenarios.py)（8 个场景配方）、[`build.py`](tests/scenarios/build.py)（生成 CLI）、[`smoke.py`](tests/scenarios/smoke.py)（无 GUI 冒烟回归）、[`run.sh`](tests/scenarios/run.sh)（同步副本→备份现场→切库→启动）、[`gate.sh`](tests/scenarios/gate.sh)（一键门禁）、[`verify_isolation.py`](tests/scenarios/verify_isolation.py)（6 项隔离自检）、[`README.md`](tests/scenarios/README.md)。
  - **场景矩阵（11 个）**：`empty`（0 卡空态）、`newbie`（100 卡全新）、`exam`（~800 卡 / 三层牌组 / Basic+Cloze / 30% 新卡 / 标签 / 复习历史，回归主力）、`backlog`（600 卡全逾期）、`mixed`（暂停/隐藏/学习/重学混排）、`power`（3000 卡 / 8 牌组 / 3 笔记类型）、`media`（200 卡 + 4 个真实 PNG/MP3 素材 + 5 个孤立文件）、`occlusion`（60 卡全部为项目自定义 `.anki-io-wrap` 遮挡结构）、`io-native`（30 条 Anki 内置 `Image Occlusion` 笔记，`{{c1::<svg>}}` + canvas 渲染）、`edge`（150 卡注入负数与超大 `due`、`ivl` 含 0 与 2147483647）、`dirty`（120 卡注入空卡、重复笔记、缺失媒体、超长字段）。
  - **该场景直接促成了一次产品修复**：`io-native` 场景暴露了原生遮挡卡只显示 SVG 黑框、底图丢失的问题。起初以 `warning` 挂起（详见下条机制），确认根因后已按文首条目修复，warning 随之升级为正式断言 `native-io:frontHtml` / `native-io:review`，列表与复习两条路径都守住。
  - **已知缺陷机制（保留）**：`smoke.py` 的 `runner.warn()` 把「产品确实不支持」与「测试失败」区分开——前者不计入退出码，但每次运行都会汇总打印，避免「全绿 = 功能完整」的错觉。当前无未认领项。
  - **图片遮挡场景的口径修正**：动手前先探明 Anki 26 原生 Image Occlusion 走 `canvas` + `anki.imageOcclusion.setup()`，而本项目走的是「Basic 笔记 + `.anki-io-wrap` + `span.anki-io-rect` 包 cloze」的自定义方案，两者不同。生成器逐字复刻 `buildImageOcclusionHtml` 的结构；实测确认**后端已消费 cloze 并注入遮罩样式**，因此断言写成「cloze 必须已被消费」而非「保留 cloze」——后者会把正确行为判成失败。
  - **自动回归（`smoke.py`）**：不启动 GUI，把 `BridgeRouter` 直接接到场景 collection 上，跑前端真实会调的 action 并断言。读路径覆盖 `get_dashboard` / `get_statistics` / `search_cards` / `get_deck_options` / `get_vacation_status` / `get_preferences`；维护路径在 dirty 场景断言 `check_db` 完整性为 ok、`check_empty_cards` 至少检出注入数、`check_media` 至少检出注入的缺失数；遮挡路径断言 `data-io-mode` / `data-io-rect` / 遮罩样式 / 图片 `file://` 齐备且 cloze 已消费；写路径直接查 sqlite 验证 `set_card_flag` 的 flags 低三位、`toggle_suspend` 的 queue=-1、`quick_add` 的卡片数 +1，不相信返回值自报成功。所有返回值额外过一遍非法数值检查（出现 `Infinity` / `NaN` 即失败，因为前端 `JSON.parse` 会抛错）。全部在 `state/smoke/` 副本上跑，11 场景 115 项约 3.6 秒。另加 `gate.sh` 五步门禁（隔离自检 → 补场景 → 可复现性 → 冒烟回归 → 可选项目门禁）。
  - **可复现性校验**：`python3 build.py --verify-repro <场景>` 会生成两份并比对业务指纹（排除 `id` / `mod` / `due` 这些必然变化的时间字段，只比 notes 正文与 `type/queue/ivl/factor/reps/lapses`）。`exam` / `occlusion` / `dirty` 实测两次生成指纹完全一致。

- **[Antigravity] 修复卡片库/复习预览可见图片但点开编辑显示破图图标的 Bug，并完善编辑器与数据库之间的媒体路径双向往返标准化**：
  - **问题根因**：Anki 卡片字段（以及原生理卡、图片遮挡模板 `ImageOcclusionEditorModal`）在 `notes.flds` 中以相对文件名保存图片（如 `<img src="paste-xxx.png">`）。此前 [`search_service.py`](bridge/search_service.py) 与 [`review_service.py`](bridge/review_service.py) 仅在生成展示用 `frontHtml` / `backHtml` 时将其改写为 `file:///.../collection.media/...`（因此列表与搜索预览正常显示图片），而下发给编辑弹窗的原始 `fields` 仍保留相对路径；WebView 文档根路径为插件 `web/index.html`，导致 [`CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`TowerWysiwygEditor.tsx`](frontend/src/components/quick-add/TowerWysiwygEditor.tsx) 与 [`ImageOcclusionEditorModal.tsx`](frontend/src/components/quick-add/ImageOcclusionEditorModal.tsx) 加载相对路径时全部 404 破图。
  - **后端媒体基础路径与双向规范化**：
    - 提取共享模块 [`bridge/media_utils.py`](bridge/media_utils.py)（提供 `get_media_dir`、`get_media_base_url`、`resolve_media_img_src_for_webview` 与 `normalize_media_html_for_storage`），复用并消除 `search_service` / `review_service` 中的重复图片正则逻辑，支持相对文件名、带空格/中文文件名、无引号 `src` 与携带 `data-anki-media` 的跨机失效 `file://` 兜底修复，且严格跳过 `data-src` 与 `{{c1::...}}` / `[sound:...]`。
    - [`bridge/deck_service.py`](bridge/deck_service.py) 在 `envInfo`（`get_dashboard` / `get_preferences`）中注入当前集合媒体库根目录 URI `mediaBaseUrl`。
    - [`bridge/edit_service.py`](bridge/edit_service.py) 在 `quick_add_card` 与 `update_card_inline` 写入 SQLite 前，将属于当前 `collection.media` 的 `file://` 图片地址自动归一化为标准相对文件名，确保兼容 Anki 原生界面、AnkiWeb 云同步与移动端。
  - **前端编辑态解析**：新增 [`frontend/src/utils/mediaUrl.ts`](frontend/src/utils/mediaUrl.ts)（含从 `frontHtml`/`backHtml` 反推 `collection.media` 路径的二次兜底），并在 [`CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`TowerWysiwygEditor.tsx`](frontend/src/components/quick-add/TowerWysiwygEditor.tsx) 与 [`ImageOcclusionEditorModal.tsx`](frontend/src/components/quick-add/ImageOcclusionEditorModal.tsx) 打开编辑、晚到同步及遮挡应用时自动解析显示 `file://` 媒体图片，同时保持 `originalSnapshot` 与脏检查准确。

- **[Antigravity] 修复卡片库筛选下拉计数与实际结果不一致的 Bug，并消除顶部副标题重复计数文案**：
  - **数字不一致根因修复**：
    - **后端全量分面统计**：在 [`bridge/search_service.py`](bridge/search_service.py) 中新增 `_get_collection_total()` 与 `_compute_facet_counts()`，通过单次 SQLite 全表扫描（单测环境平滑回退 `col.get_card()`）结合跨维度过滤查询，随 `search_cards` 下发真实的全库总卡片数 `collectionTotal` 与按其它激活条件交叉统计的 `facetCounts`（覆盖 `statusCounts`、`difficultyCounts`、`flagCounts`、`tagCounts` 与 `tagAllCount`），彻底解决此前前端仅基于分页第 1 页（前 200 条）`libraryCards` 统计导致下拉框显示「已暂停 2」而点击筛选后实际匹配 `47` 张的偏差，且批量操作后统一刷新全库计数与分面状态。
    - **真实总数不被筛选覆盖**：修复此前 `search_cards` 返回 `"total": len(cids)` 被筛选条件（如 `已暂停`）覆盖后覆盖写入 `libraryTotalCount`，导致「总卡片」变成筛选子集数量（`47 张总卡片`）的问题；保持原有 `"total"` 向后兼容的同时，前端 [`useAppStore.ts`](frontend/src/stores/useAppStore.ts) 改为绑定 `collectionTotal` 与 `libraryFacetCounts`。
  - **消除重复显示文案**：调整 [`translations.ts`](frontend/src/i18n/translations.ts) 与 [`LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx) 顶部副标题 `librarySub` 为简洁准确的「**共 {total} 张卡片 · {decks} 个牌组**」（英文 `{total} total cards · {decks} decks`），移除原先在标题下与过滤栏右侧（`{n} 张符合条件`）重复出现的「当前匹配 X 张」，且仅在存在实际收敛筛选条件时在过滤栏右侧展示符合条件数量。

- **[Antigravity] 禁止弹窗点击外部灰色遮罩误触关闭，仅保留弹窗自身关闭按钮/Esc 关闭，并补全全局搜索弹窗关闭符号**：
  - **全量弹窗遮罩防误触**：移除 [`CommandPaletteModal.tsx`](frontend/src/components/search/CommandPaletteModal.tsx)、[`SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)、[`CustomStudyModal.tsx`](frontend/src/components/study/CustomStudyModal.tsx)、[`DecksView.tsx`](frontend/src/components/decks/DecksView.tsx)（牌组选项弹窗）、[`CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)、[`ImageOcclusionEditorModal.tsx`](frontend/src/components/quick-add/ImageOcclusionEditorModal.tsx)、[`VacationModal.tsx`](frontend/src/components/vacation/VacationModal.tsx) 与 [`IcuRescueModal.tsx`](frontend/src/components/vacation/IcuRescueModal.tsx) 外层 `fixed inset-0` 灰色遮罩上的点击关闭事件，彻底杜绝鼠标移出或误点弹窗周边灰色区域导致内容丢失或面板意外关闭的问题（`Esc` 快捷键与弹窗内明确关闭/取消按钮继续保留）。
  - **全局搜索弹窗关闭符号拆分**：修复 [`CommandPaletteModal.tsx`](frontend/src/components/search/CommandPaletteModal.tsx) 原先顶部右侧 `✕` 仅在有搜索词时显示且点击只清空搜索文字、不关闭弹窗的交互冲突——在弹窗右上角常驻明确的 `✕` 关闭按钮（绑定关闭面板并标注 `关闭 (Esc)`），并将输入框右侧原有清空功能拆分为独立的「**清空 / Clear**」文本胶囊按钮，避免图标语义混淆。

- **[Antigravity] 全局搜索预览面板新增「复制正面」与「复制背面」悬浮快捷按钮**：
  - **交互与样式细节**：在 [`CommandPaletteModal.tsx`](frontend/src/components/search/CommandPaletteModal.tsx) 右侧卡片预览区的「卡片正面」和「卡片背面」区域右上角分别新增「**复制正面**」与「**复制背面**」按钮，基于 Tailwind `group/front` 与 `group/back` 实现**仅当鼠标悬停对应区域（或键盘聚焦内部）时淡入显示**、默认隐身且不引起布局抖动的优雅交互；点击复制后保留 2 秒按钮内嵌绿色「已复制」状态反馈，移除多余的全局成功 Toast 弹窗（仅在复制失败时提示）。
  - **多行文本保真**：新增 `extractCopyableText()` 辅助函数，在点击复制时通过安全 DOMParser 将卡片 HTML 中的换行与段落结构完整保留为纯文本（如保留选项 A/B/C/D 分行），共享同一套 `renderCopyButton()` 组件与防错位定时器管理。


- **[Gemini] 新增三大高阶原生能力：制卡增强套件（模板选择/防重预警/连续制卡与字段固定）、卡片库高阶管理（多维排序/批量查找替换/批量删标）、复习拼写默写检验模式（Type-in-the-Answer）**：
  - **1. 制卡增强套件（Card Creation Power Suite）**：
    - **后端**：在 [`bridge/edit_service.py`](bridge/edit_service.py) 与 [`bridge/router.py`](bridge/router.py) 中新增 `get_note_types`（枚举集合内全部 Note Types 及其自定义字段序列）、`check_duplicate`（实时检索 `notes` 表 `sfld` 与首字段，毫秒级识别重复词条并支持 `excludeNoteId` 排除自身）以及升级 `quick_add`（支持指定 `modelId`、开启 `createReverseCard` 一键生成正反双向卡片、开启 `typeAnswerMode` 自动附加 `#默写` 标签及写入自定义扩展字段 `fields`）。
    - **前端**：在 [`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx) 中新增：① **笔记类型与制卡模式选择器**（支持 `问答题 Basic`、`正反双向卡 Basic + Reversed (2张)`、`拼写默写卡 Basic (type in the answer)`、`填空题 Cloze` 及集合内任意多字段自定义模板）；② **实时防重预警横幅**（输入正面词条时自动检测重复卡片，并支持一键「在卡库中查看」）；③ **字段固定图钉（`📌 固定`）与连续制卡按钮（`保存并继续 +1` / `Cmd+Shift+Enter`）**，固定后的字段或标签在连续建卡时自动保留，大幅提速批量制卡流。
  - **2. 卡片库高阶管理（Library Multi-Sort, Batch Find & Replace, Batch Tag Removal）**：
    - **后端**：在 [`bridge/search_service.py`](bridge/search_service.py) 中为 `search_cards` 新增 `sortBy` 多维排序参数（支持 `default`、`lapses_desc` 失误最多、`due_asc` 到期最早、`ivl_asc` 间隔最短、`ivl_desc` 间隔最长、`stability_asc` 熟练度最低、`front_asc` 词条 A→Z、`newest` 最新创建），并在 `_serialize_library_card` 中下发真实 `lapses` 与 `dueRaw`；在 `batch_action` 中新增 `removeTag`（批量移除指定标签）与 `findReplace`（支持按 `all` / `front` / `back` 字段范围及 `ignoreCase` 批量查找替换文本）。
    - **前端**：在 [`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx) 与 [`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts) 中新增「排序」下拉胶囊、表格视图可点击排序表头，以及底部批量操作栏的「移除标签」（含已选卡片高频标签一键点选移除）与「查找替换」交互面板。
  - **3. 复习拼写输入比对模式（Type-in-the-Answer 默写检验与逐字差异高亮）**：
    - 在 [`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx) 顶部工具栏新增「⌨️ 默写 (Type)」开关（当卡片带有 `#默写` / `#type-answer` 标签或属于 Type 类模板时自动开启）。问题面提供原生级默写输入框（按 `Enter` 直接提交并翻面），答案面基于 LCS 动态规划算法逐字比对用户输入与标准答案（填空卡自动提取 `{{cN::答案}}` 词条，问答卡提取背面核心释义），以翠绿（匹配）、玫红删除线（多写/错字）、琥珀下划线（漏写）直观呈现拼写差异与匹配度百分比。
  - **验证**：新增 `test_19_note_types_duplicate_sort_find_replace` 与 Bundle 审计 Item #22，全部 Python 单测、`tsc --noEmit`、前端构建与 Bundle 审计 100% 通过。

- **[Antigravity] 极简打卡副标题：移除连续打卡卡片中的「本周 X / 7」提示**：
  - 在 [`translations.ts`](frontend/src/i18n/translations.ts) 与 [`DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx) 中简化连续打卡卡片副标，移除容易引起理解歧义的「· 本周 X / 7」，保持清爽极简的「**最长 {longest} 天**」（英文对齐为 `Best {longest}d`），使打卡卡片聚焦在当前连续天数与个人最长历史纪录上。


- **[Antigravity] 优化完成今日学习待办时的庆贺文案**：
  - 在 [`translations.ts`](frontend/src/i18n/translations.ts) 中将今日所有牌组待办学完后的主标题文案 `allClearedTitle` 由「今日待办已全部清空！」更新为「**恭喜你已完成全部牌组的学习！**」（英文同步对齐为 `Congratulations! All decks completed!`），视觉呈现更加亲和振奋。


- **[Antigravity] 全链路真云端同步态对齐与本地数据加载解耦（Truth-in-Syncing & Reconcile Architecture）**：
  - **1. 根因彻底清查与虚假同步修复**：
    - 查明原生界面与现代界面切换、冷启动或刷新时界面错误显示「正在从云端同步...」、「集合与云端已完全同步」及胶囊显示「已同步 (刚刚)」的根本原因：此前 [`bridge/deck_service.py`](bridge/deck_service.py) 中的 `get_dashboard()` 每次被调用时均硬编码 `"syncedAt": int(time.time() * 1000)`，导致前端误认为刚刚发生了一次完整的 AnkiWeb 云端同步。
    - 在 [`bridge/deck_service.py`](bridge/deck_service.py) 中新增 `_get_last_sync_timestamp(col)`，穿透读取 Anki 官方 SQLite `col` 表真正的 `ls` 字段（最后一次与 AnkiWeb 双向同步完成的真实微秒/毫秒时间戳）；若从未配置或未同步过则真实返回 `0`。
  - **2. 文案真实化：彻底解耦「本地卡库加载」与「AnkiWeb 云端同步」**：
    - 在 [`DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`DecksView.tsx`](frontend/src/components/decks/DecksView.tsx)、[`StatsView.tsx`](frontend/src/components/stats/StatsView.tsx) 中纠正误导性文案：本地 SQLite 数据读取与 FSRS 留存率计算期间准确提示「正在加载本地卡库与 FSRS 记忆调度...」/「正在从本地卡库计算 FSRS 记忆留存与预测曲线...」，数据就绪后提示「数据就绪 · 本地卡库已更新」；仅在真正触发 AnkiWeb 同步时提示「正在与 AnkiWeb 云端同步...」。
  - **3. 状态胶囊精准真态显示与未同步态兜底**：
    - 重构 [`SyncStatusPill.tsx`](frontend/src/components/dashboard/SyncStatusPill.tsx) 与 [`translations.ts`](frontend/src/i18n/translations.ts)：当 `lastSyncedTimestamp === 0` 时，呈现中性灰状态点与「尚未同步」文案，气泡悬浮窗标明「从未同步 · 暂无云端同步记录」，并在气泡底部明确注明「本地修改已实时自动保存至 SQLite。点击立即同步即可与 AnkiWeb 云端双向对齐」；当有真实同步记录时，准确呈现「已同步 (1小时前)」及真实时间戳（如 `2026-11-10 20:25:37`）。
  - **4. 原生切换复习队列多端对齐（Review Queue Reconciliation）**：
    - 在 [`useAppStore.ts`](frontend/src/stores/useAppStore.ts) 的 `initFromAnki()` 中增加校验：若用户在复习做题状态下切换至原生 Anki 并在原生中做完了卡片，返回现代界面时自动调用 `start_review` 重新获取最新到期队列；若卡片已全部完成，平滑切换为恭喜完成庆贺屏幕，彻底杜绝已学卡片二次作答或状态不同步问题。
  - **5. 自动化测试保障**：
    - 在 [`tests/test_bridge.py`](tests/test_bridge.py) 中补齐真实 `col.ls` 读取与 `synced: False` 零时间戳兜底双向单测，30 项 Python 核心单测、12 项卡片安全单测及前端 bundle 审计全部 100% 通过。

- **[Antigravity] 遵循现代 Web 规范全面审查并优化新功能 UI (Modern Web Guidance & Accessibility Polish)**：
  - **1. 文本与徽章色彩对比度升级 (WCAG 1.4.3 Contrast Minimum)**：
    - 全局次级文字 `subText` 从静态 `#8E8E93`（浅色模式白底对比度仅 3.0:1）升级为响应式语义类 `text-[#636366] dark:text-[#8E8E93]`，浅色模式对比度提升至 **5.1:1**（深色模式保持 4.6:1），使 [`DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`StatsView.tsx`](frontend/src/components/stats/StatsView.tsx) 与 [`LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx) 中所有的副标题、说明文字与数据格全线达到 WCAG AA 4.5:1 硬门禁。
    - [`LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx) 中已搁置（Buried）状态徽章文本优化为 `text-[#555558] dark:text-[#A1A1A6]`，在浅色底色与深色底色下对比度分别达 5.5:1 和 5.8:1，并将卡片卡头圆点统一归正为中性灰 `#8E8E93`。
  - **2. 交互控件键盘焦点与靶区尺寸优化 (WCAG 2.4.7 Focus Visible & 2.5.8 Target Size)**：
    - 主界面看板「待复习」、「新卡」、「已完成」3 枚可点击微胶囊设置 `min-h-[30px]`（确保大于 24x24px 目标尺寸规范），并配置 `:focus-visible:outline-2 outline-offset-2` 专用焦点环，装饰性圆点注入 `aria-hidden="true"` 避免读屏器冗余朗读。
    - 做题界面抽屉内「搁置卡片」、「暂停卡片」与「删除卡片」三向独立操作按钮全面注入标准 `:focus-visible` 焦点样式与确认删除无障碍标签。
  - **3. 高级统计图表与数据条语义化支持 (WCAG 1.1.1 Non-text Content & 4.1.2 Name, Role, Value)**：
    - 成熟度多段堆叠条注入 `role="img"` 与全量百分比汇总 `aria-label`，各状态分段配置中英双语语义化悬浮 `title`。
    - 答题按钮分布横向进度条注入 `role="progressbar"`、`aria-valuenow`、`aria-valuemin` 与 `aria-valuemax`。
    - 留存率曲线与 24 小时活跃分布柱状图增加 `tabIndex={0}`、`role="img"` 及键盘悬停感知支持。
  - **验证**：全部 30 项 Python 单测通过，Bundle 审计（含 Guardrails 与 UX 门禁）100% 通过，`npx tsc --noEmit` 零类型报错，Vite 打包成功。

- **[Gemini] 新增图片遮挡制卡工作台（Image Occlusion Studio）与导入/导出及系统维护工具（Import/Export & Maintenance）**：
  - **1. 可视化图片遮挡制卡与复习渲染（Image Occlusion）**：
    - **后端与渲染引擎**：在 [`bridge/review_service.py`](bridge/review_service.py)、[`bridge/search_service.py`](bridge/search_service.py) 与 [`frontend/src/utils/mathRenderer.ts`](frontend/src/utils/mathRenderer.ts) 中新增 `.anki-io-wrap` 与 `.anki-io-rect` 百分比遮罩图层解析器，底层直接复用 Anki 原生 Cloze 挖空序号（`{{c1::...}}`、`{{c2::...}}`）自动拆分为独立子卡片。支持「隐藏全部 · 猜当前（`hide-all`）」与「仅隐藏当前（`hide-one`）」两种模式：问题面将当前提问区域渲染为高对比度琥珀色目标遮罩（`? #N`），答案面切换为半透明翠绿高亮边框并无损揭示原图文字。
    - **前端可视化画布工作台**：新增 [`frontend/src/components/quick-add/ImageOcclusionEditorModal.tsx`](frontend/src/components/quick-add/ImageOcclusionEditorModal.tsx) 并集成至 [`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx) 顶部工具栏，支持选择本地图片或直接按 `Cmd+V` 粘贴截图、鼠标左键拖拽绘制遮挡框、拖拽微调位置、修改卡组编号（如将多处标签同设为 `c1` 联动提问）、撤销/删除遮挡框，以及在编辑已有图片遮挡卡片时无损回读全部遮挡矩形。
  - **2. 导入/导出（`.apkg` / `.colpkg`）与系统维护工具（System Maintenance）**：
    - **后端**：在 [`bridge/deck_service.py`](bridge/deck_service.py) 与 [`bridge/router.py`](bridge/router.py) 中新增 `trigger_native_import`（唤起 Anki 原生 `.apkg` / `.colpkg` / 文本导入向导）、`trigger_native_export`（唤起原生牌组与集合备份导出向导）及 `run_maintenance` 诊断清理引擎（涵盖 `check_db` SQLite `PRAGMA quick_check` 完整性校验与 `ANALYZE` 索引优化、`check_empty_cards` / `clean_empty_cards` 空白卡与缺失挖空序号子卡扫描清理、`check_media` / `clean_unused_media` `collection.media` 未引用冗余文件与缺失引用比对清理）。
    - **前端**：在 [`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx) 新增「数据与维护」标签页，并在 [`frontend/src/components/decks/DecksView.tsx`](frontend/src/components/decks/DecksView.tsx) 顶部工具栏提供「导入 / 导出与维护」一键入口。
  - **验证**：新增 `test_18_image_occlusion_and_maintenance_tools` 与 Bundle 审计 Item #21，全部 Python 单测、`tsc --noEmit`、前端构建与 Bundle 审计 100% 通过。

- **[Gemini] 新增三大原生核心能力：牌组预设与核心调度参数（Deck Options）、7 色旗标系统（Flags）、自定义学习与错题集抽卡特训（Custom Study / Cram）**：
  - **1. 牌组预设与核心调度参数（Deck Options & FSRS Retention）**：
    - **后端**：在 [`bridge/deck_service.py`](bridge/deck_service.py) 与 [`bridge/router.py`](bridge/router.py) 中新增 `get_deck_options`、`save_deck_options`、`_serialize_deck_options` 及步长解析器（支持 `30s`、`1m`、`10m`、`1h`、`1d` 等格式双向转换），支持按牌组读取与持久化每日新卡上限（`newPerDay`）、每日最大复习数（`revPerDay`）、FSRS 目标记忆留存率（`desiredRetention` `0.70–0.97`）、学习步长（`learningSteps`）、遗忘重学步长（`relearningSteps`）与顽固卡失误阈值（`leechThreshold`），并在 `get_dashboard` 的每个牌组对象上直接下发 `options` 摘要。
    - **前端**：在 [`frontend/src/components/decks/DecksView.tsx`](frontend/src/components/decks/DecksView.tsx) 中新增每日限额与 FSRS 留存率胶囊及「牌组预设与核心调度参数」配置弹窗（采用主参数直出 + 高级步长 `<details>`/`<summary>` 渐进式披露，保持界面清爽）。
  - **2. 7 色旗标系统（7-Color Flags）**：
    - **后端**：在 [`bridge/edit_service.py`](bridge/edit_service.py) 中新增 `set_card_flag`（兼容 `col.set_user_flag_for_cards` 与 `card.flags` 位运算更新）；在 [`bridge/search_service.py`](bridge/search_service.py) 中支持 `flag` 过滤（`all` / `flagged` / `0`~`7`）、卡片 `flags` 序列化及批量操作 `batch_action(setFlag)`。
    - **前端**：在 [`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts) 中定义 `ANKI_FLAG_PALETTE`（红/橙/绿/蓝/粉/青/紫 7 色语义与色板）；在 [`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx) 中集成 `Cmd+1`~`Cmd+7`（或 `Ctrl+1`~`7`）一键标旗、`Cmd+0` 清除旗标、顶部旗标下拉选择器、卡片正面旗标徽章与右侧属性抽屉 7 色圆点；在 [`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx) 中新增旗标筛选下拉菜单（含各色卡片计数）、卡片旗标徽章与底部悬浮栏批量标旗操作。
  - **3. 自定义学习 / 错题集抽卡特训（Custom Study & Mistake Drills）**：
    - **后端**：在 [`bridge/review_service.py`](bridge/review_service.py) 中新增 `preview_custom_study` 与 `start_custom_study`，支持 4 大核心模式：① **错题集重练（`mistakes`）**（自动检索过去 $N$ 天 `revlog` 中 `ease = 1` 的遗忘卡片及高频 `lapses > 0` 错题）、② **旗标/标签专练（`flagged`）**、③ **考前突击/提前复习（`ahead`）**、④ **今日新卡加练（`extra_new`）**，支持按失误次数、最短间隔、随机乱序或到期顺序排序，并支持切换「纯特训刷题（不改动原 FSRS 排期）」与「正式计入调度」。
    - **前端**：新增 [`frontend/src/components/study/CustomStudyModal.tsx`](frontend/src/components/study/CustomStudyModal.tsx)，实时预览符合条件的卡片数量，并在 [`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)、[`frontend/src/components/decks/DecksView.tsx`](frontend/src/components/decks/DecksView.tsx) 与 [`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx) 提供一键启动入口。
  - **验证**：新增 `test_17_deck_options_flags_and_custom_study` 与 Bundle 审计 Item #20，全部 Python 单测、`tsc --noEmit`、前端构建与 Bundle 审计 100% 通过。

- **[WorkBuddy] 卡片安全第 3 轮：工业级验证、崩溃一致性与恢复提示**：
  - **背景**：环境未安装 `hypothesis` / `coverage` / `pytest`，且不擅自往系统 Python 装包。采用**渐进增强**：标准库实现始终运行、提供等价能力；可选依赖装上后自动叠加更严格的检查，CI 永不静默跳过。新增 [`tests/requirements-dev.txt`](tests/requirements-dev.txt) 说明升级方式。
  - **harness 扩展**：`SyntheticCollection` 支持 `db_path` 文件型数据库与 `from_file()` 重连；`SafetyEnv.from_files()` 可从持久化 DB + JSON 配置重建完整环境（默认仍为 `:memory:`，隔离性断言改为逐行检查所有 `sqlite3.connect` 不含硬编码真实路径）。
  - **新增 [`tests/test_card_safety_round3.py`](tests/test_card_safety_round3.py) 4 项**：
    1. **故障注入**：在批量改期执行到第 3 张卡时 `commit()` 已落盘的部分写入后抛注入异常，验证不返回假成功、逐卡回滚到操作前零 diff、ticket 标记 `rolled_back`（3 组 seed）。
    2. **`SIGKILL` 崩溃一致性**：spawn 真实子进程，在 `finish_ticket(done)` 前 `os.kill(pid, SIGKILL)`；父进程验证 `PRAGMA integrity_check = ok`、ticket 仍为 `pending`、receipt 快照完整，重启后下一次 IPC 自动 reconcile 并全字段零 diff、ticket 变 `recovered`。
    3. **状态化随机序列 + 反例收缩**：10 组固定种子 × 24 步（共 240 步，11 类含非法 deckId / 畸形 query / 未知 actionType 的操作），每步校验卡集合、笔记哈希、revlog 只增；失败时自动删除步骤收缩到最短复现序列并打印。安装 Hypothesis 后额外跑 40 组 `@given` 属性搜索与自动 shrinking。
    4. **写路径覆盖率门禁**：标准库 `trace` + AST 统计可执行行，对 `bridge/safety.py` 设 ≥70%、`bridge/vacation_service.py` 设 ≥35% 硬门禁；明确标注这是**行覆盖**，branch 覆盖需 `coverage.py`（命令已写入 requirements-dev.txt）。
  - **恢复提示**：`vacation_service.safety_warning()` 改为「一次消费」语义（成功恢复也提示，且只提示一次）；`action_get_dashboard` 通过 `safetyWarning` 字段下发；[`pycmd.ts`](frontend/src/bridge/pycmd.ts) 补 `SafetyWarning` 类型，[`useAppStore.ts`](frontend/src/stores/useAppStore.ts) 的 `initFromAnki` 用既有 toast 提示「已自动恢复 N 张卡片」或「需人工检查」，不新增常驻 UI 元素。
  - **验证**：28 项 Python 单测 OK、Bundle 审计 Item #19、`tsc --noEmit`、`npm run build` 全部通过。
  - **明确边界**：本轮仍是行覆盖而非 branch 覆盖；未做持续 fuzzing / 多进程并发写压力；崩溃恢复为「恢复快照后提示」，未做 UI 级的手动确认/忽略交互。

- **[WorkBuddy] 卡片安全第 2 轮：应用级安全壳 + 减负撤销零 diff**：
  - **起点**：第 1 轮把 `rescue_backlog → undo_rescue` 的差距钉成基线（seed=0 下 25/60 张卡 `due` 被拍平到今天）。本轮修复后该基线按设计主动失败，提示升级为零 diff 断言。
  - **新增 [`bridge/safety.py`](bridge/safety.py)**：① `capture_schedule` / `restore_schedule` / `verify_restoration` —— 逐卡快照 11 个调度字段、经 `col.update_card` 精确回写、逐字段校验；② `begin_undo_group` / `end_undo_group` —— 使用 Anki 官方 `add_custom_undo_entry` + `merge_undo_entries`，解决逐卡 `update_card` 产生 N 个 undo 条目导致用户无法整体撤销；③ `try_native_backup` —— `create_backup(force=False)` 尊重 Anki 自身备份间隔，任何失败都不阻断主流程；④ `quick_integrity_check` —— 只读 `PRAGMA quick_check`；⑤ 操作票 `begin_ticket` / `finish_ticket` / `reconcile_pending_ticket` —— pending 票代表上次进程中断，按 receiptId 找回快照并校验 checksum 后自动恢复。
  - **接入**：[`bridge/vacation_service.py`](bridge/vacation_service.py) 的 `rescue_backlog` 在改期前拍快照并落 pending 票，异常时自动回滚并标记 `rolled_back`，成功时先写 receipt（含 `scheduleSnapshot` 与 safety 元数据）再关闭票；`undo_last_rescue` 改为逐卡精确回写 + `verify_restoration` 自检，校验不通过直接返回失败并保留原状，旧回执无快照时才降级为不带 `!` 的 `"0"`；`set_vacation` / `cancel_vacation` 接入原生 undo 合并与节流备份。[`bridge/router.py`](bridge/router.py) 在每次分发前统一做崩溃恢复，`action_get_dashboard` 暴露 `safetyWarning`。
  - **测试**：`test_04` 升级为零 diff 断言（4 组随机集合，校验快照、`verification.exact`、ticket done）；新增 `test_07`（undo 合并 / 节流备份 / 完整性检查确实被调用）与 `test_08`（模拟进程在 `finish_ticket` 前死亡，下一次 IPC 调用自动把卡片恢复到操作前）。harness 补齐原生 API 测试替身。
  - **实测**：24 项单测 OK；减负平摊 → 撤销从「25/60 张卡 `due` 变动」变为 **0 变动**，全字段零 diff。
  - **本轮明确不做**（第 3 轮）：Hypothesis 状态机、故障注入、`kill -9` 崩溃一致性、写路径 branch coverage 门禁、`safetyWarning` 的前端展示。
  - **验证**：24 项 Python 单测、Bundle 审计 Item #17 / #18、`tsc --noEmit`、`npm run build` 全部通过。

- **[WorkBuddy] 卡片安全第 1 轮：零 diff round-trip 测试框架落地**：
  - **背景**：全量审计量化出 33 个写库 / 写配置调用点、16 个测试 / 190 条断言，但显式事务、前置备份、崩溃恢复、全库快照与不变式断言均为 0。参照 SQLite 官方测试体系（4 套独立 harness、100% branch / MC-DC、故障注入后必跑 `PRAGMA integrity_check`、每个 bug 必须配能复现的测试）与 Anki 官方 API（`create_backup` / `fix_integrity` / `add_custom_undo_entry` / `merge_undo_entries`）设计分层防御；本轮落地 L0 不变式 + L4 golden-master round trip。
  - **新增文件**：[`tests/safety_harness.py`](tests/safety_harness.py)（完全隔离的内存合成卡库，唯一的 `sqlite3.connect` 为 `:memory:`，绝不解析用户真实 collection；字段级 `snapshot` / `compare`；对比业务列并排除 `mod` / `usn` 避免时间戳假失败；revlog 只增不减不变式；`SafetyEnv` 驱动真实 `BridgeRouter` 与 services）、[`tests/test_card_safety.py`](tests/test_card_safety.py)（6 项）。
  - **6 项测试**：① harness 隔离性 ② 元测试：故意改 `flds` / 改 `due` / 删卡 / 删复习历史，快照引擎必须全部检出（验证测试套件本身有效）③ 12 组随机集合 × 60 张卡的 `set_vacation → cancel_vacation` 零 diff（cards / notes / revlog / deck limits 逐字段）④ `rescue_backlog → undo_rescue` 底线安全 + 显式锁定「due 被拍平」已知差距 ⑤ 8 组固定种子 × 12 步随机操作序列，每步校验卡片 ID 集合、笔记内容哈希、revlog 历史 ⑥ 所有写操作 revlog 只增不减。
  - **框架首次运行即产出实证**：休假撤销路径零 diff（上一轮加的逐卡快照回写确实生效）；减负撤销路径确认「不丢卡、不改笔记、不删历史」，但 `due` 未逐卡还原（现有 `undo_last_rescue` 用 `set_due_date(cids, "0")` 把卡片统一拍平到今天）。该差距已作为**可追踪基线**钉在测试里，第 2 轮修复后必须改为零 diff 断言。
  - 顺带给 `test_bridge.py` 增加 `tearDown` 关闭 sqlite 连接，消除测试输出中的 ResourceWarning。
  - **本轮明确不做**（后续轮次）：操作票 + 前置强制备份、Anki 原生 undo 合并、`fix_integrity` 提交后自检、Hypothesis 状态机、故障注入、`kill -9` 崩溃一致性、写路径 branch coverage 门禁。
  - **验证**：22 项 Python 单测 OK（原 16 + 新 6，0.22s，无告警）、Bundle 审计 Item #17、`tsc --noEmit`、`npm run build` 全部通过。

- **[WorkBuddy] 全量产品审计与批量 Bug 修复（4 区域调研 → 计划 → 修复）**：
  - **调研**：并行审查 Python 后端 / 前端状态与 IPC / 全部 UI 组件 / 运行时与构建配置，共收集 45 条候选，逐条回查源码后确认 31 条成立，剔除 14 条误报、纯文档滞后与设计取舍。按「数据安全 → 假成功 → 功能错误 → 显示与发布」分四批修复，本次落地 23 项。
  - **P0 数据安全**：
    1. `get_or_reconstruct_receipt()` 原先在 `get_dashboard` / `get_vacation_status` 的**只读路径**里，把「未来 7 天正常到期卡」推断成被平摊卡片，捏造 `canUndo: True` 回执并写回配置；用户点撤销会把无关卡片全部拉回今天。现改为只返回 `rescue_backlog` 真实生成、带 `rescheduledCids` 的回执，读路径零写入。
    2. `undo_last_rescue()` 增加回执来源校验，拒绝旧版捏造的 `rescue_active` 等回执。
    3. `rescue_backlog()` 查询由裸 `is:due` 改为 `is:due is:review`：Anki 的 Set Due Date 会把 learning/new 卡转成 review 卡并改写间隔，与「保留间隔」承诺相反。
    4. `_build_deck_search_clause()` 在 deckId 解析失败时不再静默返回空串（那会把牌组级操作降级成全库重排），改为返回必然空集的哨兵子句。
    5. `write_config()` 不再把运行时状态双写回 `config.json`（该文件是插件默认配置/schema 模板），只写 `mw.addonManager.writeConfig`。
    6. `build_ankiaddon.py` 打包时对 `config.json` 做洁净化，剥离 `last_rescue_receipt` / `vacation_state` / `vacation_history` / `vacation_frozen_dates` / `custom_nickname` 等私有字段，杜绝真实卡片原文随发布包外泄。
  - **P1 假成功与状态链路**：
    7. `answer_card()` 的 `except Exception: pass` 会让未落库的评分返回 `answered: True`；现返回 `answered: False` + `error`。
    8. `search_cards()` 查询异常时不再降级 `find_cards("")` 把整库当筛选结果，改为返回空结果集 + `error`。
    9. `batch_action()` 未知 `actionType`、无 collection、无有效卡片 ID 一律返回 `success: False`；`resetProgress` 异常不再吞掉。
    10. `edit_service.py` 三处 `col is None` 分支不再伪造 `saved/created: True` 与时间戳假 ID。
    11. `action_sync()` 仅在原生同步确实被触发时才返回 `synced: True`。
    12. `pycmd.ts` 超时与空响应由 `resolve({})` 改为 `reject`，让所有调用方的 catch 与成功校验真正生效。
    13. `initFromAnki()` 校验 dashboard 结构完整性，避免超时得到的 `{}` 写入残缺状态树导致白屏。
    14. `syncCollection()` 不再在 `syncPromise` 上吞掉 rejection；失败时保留旧时间戳、显示「同步失败」而非「已同步」。
    15. `rescueBacklog` / `undoRescue` / `startLowEnergySession` 统一校验 `success !== true`。
    16. `App.tsx` 的 `onSyncFinished` 先复位 `syncing` 再走冷启动 guard，修复 `syncing` 永久卡 true 导致同步按钮死锁。
    17. `__init__.py` 补注册 `sync_will_start` hook（此前 `_on_sync_will_start` 是死代码，同步期间前端无「同步中」状态）。
  - **P2 交互与显示**：
    18. `ReviewerView` 键盘白名单补 `contentEditable` 判断，修复复习中打开卡片编辑器后空格/数字被当作翻卡与评分；同时补上常规复习下的 `Esc` 退出。
    19. `CardEditorModal` 初始化 effect 去掉 `decks` 依赖，后台刷新不再静默清空未保存草稿。
    20. `CardEditorModal` 保存时不再向非中文字段模型注入 `正面` / `背面` 键污染笔记结构。
    21. `IcuRescueModal` 存证改用真实 `lostCards`（>0 标红）与 `rescheduledCount`，移除硬编码的「丢失 0 / 间隔 100%」；`dayDistribution` 补空态兜底防止展开崩溃。
  - **P3 构建与运行时**：
    22. `build_ankiaddon.py` 排除判断改用相对路径 `rel.parts`（原先绝对路径的任一上级目录名命中 `frontend` / `tests` 等会静默产出无前端资源的包），并在打包后强制校验 `web/index.html` 存在。
    23. `__init__.py` 切换快捷键按平台统一为单一 `QKeySequence`（macOS `Meta+Alt+M` = ⌃⌥M，其它 `Ctrl+Alt+M`），删除会双重触发的重复 `QShortcut`。
  - **本次明确未纳入（需独立架构设计，硬塞进一轮会引入新缺陷）**：跨 Profile 状态隔离（需按 profile 分键改造全部状态读写）、monkey patch 完整还原与 hook 去重（需生命周期管理）、并发请求序号与 `loadMore` 分页竞态（需重构 `initFromAnki` 与 debounce）、批量操作多视图状态一致性、前端 i18n 全量化、0ms 骨架主题注入、`manifest.json` 版本 / `mod` 发布对齐、连胜计算负偏移 CAST 取整（需真实数据实测）、`undo_last_action` 全局撤销栈语义、图表 X 轴刻度与休假规则文案硬编码。
  - **修改文件**：`bridge/vacation_service.py`, `bridge/review_service.py`, `bridge/search_service.py`, `bridge/edit_service.py`, `bridge/router.py`, `__init__.py`, `scripts/build_ankiaddon.py`, `frontend/src/bridge/pycmd.ts`, `frontend/src/stores/useAppStore.ts`, `frontend/src/App.tsx`, `frontend/src/components/reviewer/ReviewerView.tsx`, `frontend/src/components/quick-add/CardEditorModal.tsx`, `frontend/src/components/vacation/IcuRescueModal.tsx`, `tests/test_bridge.py`, `tests/test_frontend_bundle.mjs`。
  - **验证**：新增 `test_16_full_audit_no_fake_success_or_fabricated_receipt`（只读路径零写入、捏造回执被拒、评分失败、异常查询不返全库、未知批量操作、无集合时全部写操作不伪造成功）与 Bundle 审计 Item #16；16 项 Python 单测、Bundle 审计、`tsc --noEmit`、`npm run build` 全部通过；实际打包 14 个运行时文件，校验含 `web/index.html` 且 `config.json` 无私有字段残留。

- **[WorkBuddy] 对齐 Anki 官方统计：新增答题按钮分布、真实留存率与日均负载**：
  - **调研对照**：官方 Statistics 窗口含 Future Due / Calendar / Reviews / Card Counts / Review Time / Review Intervals / Card Ease / Card Stability / Card Difficulty / Card Retrievability / Hourly Breakdown / Answer Buttons / True Retention Table。本插件已覆盖 Future Due（30 天预测）、Calendar（首页热力图）、Card Counts（成熟度分布）、Hourly Breakdown（24 小时分布）及近似的 Reviews / Retention。本次补齐三项「官方有、我们没有、且对备考排期与制卡质量有直接决策价值」的指标。
  - **新增指标**：
    1. `answerButtons`：近 1 年 Again / Hard / Good / Easy 作答分布，按复习前间隔（`lastIvl >= 21` 为成熟卡）拆分通过率，用于发现 Again 过高（卡片表述问题）或 Easy 过多（间隔过保守）。
    2. `trueRetention`：严格采用官方口径 —— `ROW_NUMBER() OVER (PARTITION BY cid, day)` 只取每张卡每天首次复习，Again 记失败、Hard / Good / Easy 记通过，分别给出近 30 天 / 全部历史的年轻卡、成熟卡与总体留存率，可直接对照 FSRS 目标留存率。旧版 SQLite 不支持窗口函数时优雅降级为空值，不影响其它统计。
    3. `dailyLoad`：Σ(1 / 间隔)，与官方 Future Due 的 Daily Load 同公式（间隔不足 1 天按 1 计），展示在预测卡片副标题，回答「平均每天要复习多少张」。
  - **前端**：[`frontend/src/components/stats/StatsView.tsx`](frontend/src/components/stats/StatsView.tsx) 新增第三行两张卡片（四按钮横向分布条 + 分层通过率；真实留存率双区间数字格）；[`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts) 与 [`frontend/src/data/mockData.ts`](frontend/src/data/mockData.ts) 同步补齐类型与空状态。
  - **明确未纳入**：FSRS 三图（稳定性 / 难度 / 可提取性）依赖 `cards.data` 的 FSRS 状态、与 Anki 版本强耦合且易算错误导；Card Ease 在 FSRS 下意义下降；Review Intervals 与长周期 Review Time 的决策价值低于以上三项，且已有热力图 / 周节奏近似覆盖。
  - **修改文件**：[`bridge/deck_service.py`](bridge/deck_service.py), [`frontend/src/bridge/pycmd.ts`](frontend/src/bridge/pycmd.ts), [`frontend/src/data/mockData.ts`](frontend/src/data/mockData.ts), [`frontend/src/components/stats/StatsView.tsx`](frontend/src/components/stats/StatsView.tsx), [`tests/test_bridge.py`](tests/test_bridge.py), [`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs)。
  - **验证**：新增 `test_15_official_statistics_metrics`（同卡当天二次复习只计首次、`type=4` 改期日志不污染、Daily Load 公式）与 Bundle 审计 Item #15；15 项 Python 单测、`tsc --noEmit`、Bundle 审计与 `npm run build` 全部通过。

- **[WorkBuddy] 回退「首页右上角搜索框重构」**：
  - **原因**：用户试用后确认「真输入框 + 回车 / 搜索按钮跳转卡片库」的体验不如原方案，决定恢复原交互。
  - **回退范围**：[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx) 完整恢复原有的 Cmd+K 面板入口（`<button>` 伪输入框 + `formatShortcut('Cmd K')` 角标 + `showShortcutHints` 控制），移除真输入框 `homeSearchQuery` / `homeSearchRef` / `submitHomeSearch` 与 `data-no-drag` 逻辑；同步撤销 [`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs) 的 Bundle 审计 Item #14。卡片库关键词检索、Cmd+K 全局指令台与本轮的休假配置修复均不受影响。
  - **验证**：`DashboardView.tsx` 与 `test_frontend_bundle.mjs` 已逐字恢复至 `aa692bf` 版本（`git diff HEAD` 为空）；`tsc --noEmit`、14 项 Python 单测、Bundle 审计与 `npm run build` 全部通过。

- **[WorkBuddy] 修复「休假已撤销但首页热力图仍显示连胜冰冻」的旧配置残留**：
  - **原因定位**：上一轮引入顶层 `vacation_frozen_dates` 后，`effective_frozen_dates()` 为兼容旧配置，在顶层字段缺失时回退读取 `vacation_state.frozen_dates`；而修复前的 `cancel_vacation()` 从不清理该字段，导致 2026-11-10 10:39 已撤销的休假仍在 `config.json` / `meta.json` 中留下 `['2026-11-10']`。热力图据此把今天标为 `isStreakFrozen`，悬浮提示显示「休假连胜冰冻保护中」。该问题与 `vacation.isActive` 无关（侧栏已正确显示非休假态），且重启 Anki 也不会消失，因为脏数据来自回退逻辑本身。
  - **修复措施**：旧配置回退分支增加 `cancelled_at` 判断 —— 已撤销的休假不提供任何连胜保护，直接返回空集合；仍在生效 / 已正常结束的旧休假保持原有回退行为。不改动用户配置中的历史记录，避免影响正在运行的 Anki 与 AnkiWeb 同步。
  - **修改文件**：[`bridge/vacation_service.py`](bridge/vacation_service.py), [`tests/test_bridge.py`](tests/test_bridge.py)。
  - **验证**：新增 `test_14_legacy_cancelled_vacation_has_no_heatmap_freeze`（复刻旧配置形状、断言热力图零冰冻格、生效中的旧休假保护不回退）；14 项 Python 单测、前端 Bundle 审计、`npm run build` 与 `tsc --noEmit` 全部通过。

- **[WorkBuddy] 修复答题界面工具抽屉因 `isZh` 未定义导致的运行时崩溃**：
  - **原因定位**：[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx) 第 1226 / 1228 / 1239 行的「搁置卡片 / 暂停卡片」按钮使用了 `isZh`，但组件内从未定义（上一位助手新增该工具抽屉时遗漏）。Vite/esbuild 不做类型检查，因此 `npm run build` 仍能通过，而渲染该区域时会抛 `ReferenceError: isZh is not defined`；`npm run lint`（`tsc --noEmit`）报 3 个 `TS2304`。
  - **修复措施**：在组件 `useAppStore()` 解构之后补一行 `const isZh = resolvedLang === 'zh-CN';`，与文件内其余中英文判断口径完全一致；未改动任何文案、按钮行为或视觉样式。
  - **修改文件**：[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)。
  - **验证**：`npx tsc --noEmit` 退出码 0（零错误）；13 项 Python 单测、前端 Bundle 审计与 `npm run build` 全部通过。

- **[WorkBuddy] 休假模式状态机三处逻辑错误修复（过期不收敛 / 连胜冰冻生命周期 / 撤销破坏记忆间隔）**：
  - **原因定位**：
    1. 自动过期判定只写在 `get_vacation_status()`（[`bridge/vacation_service.py`](bridge/vacation_service.py)），而前端整个 `frontend/src` 从不调用该 action，只读 `get_dashboard()`；后者在 `end_date` 过期后仅把 `remainingDays` 置 0，仍返回 `isActive=True` 且不写回配置。结果 `vacation_state.active` 永远为真，主界面卡在全画布休假视图、侧栏显示「休假中 · 0d」、弹窗因 `isAlreadyActive` 隐藏「开启休假」按钮。自动过期若被触发，还会经 `end_vacation()` 把按期结束误标为「提前结束」。
    2. `frozen_dates` 挂在每次都被整体重建的 `vacation_state` 上：`cancel_vacation()` 撤销后原样保留，热力图与连胜算法继续把这些日期算作已打卡；反向 `set_vacation()` 又会抹掉上一次休假的冰冻日期，导致历史连胜在旧休假日断开。
    3. `cancel_vacation()` 与 `undo_last_rescue()` 使用 `set_due_date(cids, "0!")`。Anki 官方手册明确「不带 `!` 才 rescheduled without changing their current interval」，带 `!` 会改写间隔，与注释/UI 承诺的「保留 FSRS 间隔、原样复原」正好相反；且 `shifted_cids` 只存 ID，撤销只能把所有卡片拍平到今日。
  - **修复措施**：
    1. 新增 `VacationService.reconcile_expired_vacation()`，由 [`bridge/router.py`](bridge/router.py) 的 `handle_pycmd()` 在分发**任何** action 前统一收敛；[`bridge/deck_service.py`](bridge/deck_service.py) 的 `get_dashboard()` 另加显示层兜底（过期即 `isActive=False / remainingDays=0`）；`end_vacation()` 按 `reason=auto_expired` 将历史标为 `completed` 而非 `ended_early`。
    2. 新增顶层累积配置 `vacation_frozen_dates` 与纯函数 `effective_frozen_dates()`：开启时追加本次区间，撤销时精确移除本次区间，按期/提前结束保留；`get_dashboard()`、`get_vacation_status()`、`_build_heatmap_and_streak()` 全部改读该字段，并兼容旧配置回退。
    3. 开启休假时快照每张卡的 `due/ivl/queue` 至 `shifted_card_snapshot`，撤销时经 `col.update_card()` 逐张精确回写（保持同步安全的 mod/usn）；无快照的旧数据回退到 `set_due_date(cids, "0")`。`undo_last_rescue()` 同步去除 `!`。
    4. `set_vacation()` 增加防重入：已有生效休假时返回 `success=False`，避免把已冻结为 0 的新卡限额误存为「原始值」；[`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts) 的 `setVacation` 对失败结果不再误报成功 toast。
  - **修改文件**：[`bridge/vacation_service.py`](bridge/vacation_service.py), [`bridge/deck_service.py`](bridge/deck_service.py), [`bridge/router.py`](bridge/router.py), [`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts), [`tests/test_bridge.py`](tests/test_bridge.py)。
  - **验证**：新增 `test_13_vacation_expiry_revert_and_freeze_integrity`（过期收敛与历史状态、防重入、逐张排程回写、冰冻日期增删、`!` 后缀禁令）；13 项 Python 测试、前端 Bundle 审计与 `npm run build` 全部通过。

- **[Antigravity] 彻底纠正「已暂停 (Suspended)」与「已搁置 (Buried)」状态混淆及系统全链路重构**：
  - **原因定位**：
    1. 概念与文案倒置：此前在 Reviewer 暂停卡片时错误提示「已挂起卡片并跳过本轮复习」，将永久性移出学习队列的「暂停 (Suspend)」与推迟至次日恢复的「搁置 (Bury)」严重混淆，且使用了非标黑话「挂起」。
    2. 检索污染：`search_service.py` 筛选 `new` (`is:new`) 与 `review` (`is:review -is:due`) 时未排除 `-is:suspended -is:buried`，因 Anki 底层卡片暂停后仍保留原有卡片类型（`type=0` 或 `type=2`），导致已暂停/搁置卡片被混入待学卡片库；`review_service.py` 中抽取新卡时也同样因未排除而拉入了被暂停的新卡。
    3. 能力缺失与统计账目偏差：缺少原生的 `toggle_bury`（搁置/取消搁置）桥接与卡库批量取消搁置操作；成熟度统计未统计 `queue in (-2, -3)` 导致总卡片数对不上。
  - **修复措施**：
    1. **术语全量归正**：全界面彻底清除「挂起/已挂起」，规范对齐 Anki 官方标准：`已暂停 (Suspended)` 与 `已搁置 (Buried)`。
    2. **检索与会话绝对去污染**：在 [`bridge/search_service.py`](bridge/search_service.py) 中将 `due`、`new`、`review` 统一追加 `-is:suspended -is:buried`，确保各状态绝对互斥精准；在 [`bridge/review_service.py`](bridge/review_service.py) 中严格封堵暂停/搁置卡片流入复习队列。
    3. **补齐原生搁置/取消搁置能力**：在 [`bridge/edit_service.py`](bridge/edit_service.py) 与 [`bridge/router.py`](bridge/router.py) 中新增 `toggle_bury`（直连 `col.sched.bury_cards / unbury_cards`）；在 [`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx) 工具抽屉中独立提供「搁置卡片 (推迟至明日)」、「暂停卡片 (长期移出)」与「删除卡片」三向独立操作；在卡库批量操作栏中，对选中的已搁置卡片支持一键「取消搁置 (Unbury)」。
    4. **统计看板对齐**：在 [`bridge/deck_service.py`](bridge/deck_service.py) 与 [`frontend/src/components/stats/StatsView.tsx`](frontend/src/components/stats/StatsView.tsx) 中新增 `buried` 独立统计指标与灰色标记条，与 Anki 官方 Rust 统计规范 100% 对齐。
    5. **单测防护**：在 [`tests/test_bridge.py`](tests/test_bridge.py) 中补充 `toggle_bury`、`batch_action(bury/unbury)` 以及状态互斥断言，全部 12 项测试与前端 Bundle 审计 100% 通过。
  - **修改文件**：[`bridge/search_service.py`](bridge/search_service.py), [`bridge/review_service.py`](bridge/review_service.py), [`bridge/edit_service.py`](bridge/edit_service.py), [`bridge/deck_service.py`](bridge/deck_service.py), [`bridge/router.py`](bridge/router.py), [`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts), [`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx), [`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx), [`frontend/src/components/stats/StatsView.tsx`](frontend/src/components/stats/StatsView.tsx), [`frontend/src/i18n/translations.ts`](frontend/src/i18n/translations.ts), [`tests/test_bridge.py`](tests/test_bridge.py)。

- **[Antigravity] 修复连续打卡「本周活跃天数」统计口径跨周污染的 Bug**：
  - **原因定位**：连续打卡卡片副标题中的「本周 {active} / {total}」指标此前在 [`bridge/deck_service.py`](bridge/deck_service.py) 中直接采用滚动 7 天窗口（`range(7)` 即今天及过去 6 天），而非自然周（周一至周日）的已过天数。当用户拥有较长连续打卡（如 18 天打卡）并在周二查看时，滚动 7 天将上周三至周日的打卡天数全部计入，导致周二仅过两天却出现「本周 7 / 7」的逻辑荒谬。
  - **修复措施**：
    1. 改为严格基于当前自然周（ISO 周一为起点，`weekday_idx = today_date.weekday()`）计算自周一至今日的已发生天数范围（`range(weekday_idx + 1)`）。
    2. 遍历本周已过天数，检查当天复习记录（`day_map`）或休假冻结记录（`frozen_dates`），周二在周一与周二均打卡的情况下准确呈现「本周 2 / 7」，周日全勤时呈现「本周 7 / 7」。
    3. 在 [`tests/test_bridge.py`](tests/test_bridge.py) 中加入 `weekActiveDays <= weekday + 1` 的自然周上限断言测试，12 项测试全部通过。
  - **修改文件**：[`bridge/deck_service.py`](bridge/deck_service.py), [`tests/test_bridge.py`](tests/test_bridge.py)。

- **[Antigravity] 主界面看板状态胶囊交互化与卡库联动筛选**：
  - **主界面胶囊按钮化**：将英雄区「待复习」、「新卡」、「已完成」3枚原本仅用于展示的标签重构为可点击的交互式微胶囊（`hover:opacity-85 hover:scale-[1.02] active:scale-95 cursor-pointer`）。
  - **卡库直连与筛选注入**：点击「待复习」自动切换至卡库并应用 `status: 'due'` 过滤；点击「新卡」自动切换并应用 `status: 'new'` 过滤；点击「已完成」自动切换并应用 `status: 'completed'`（底层直连 Anki `rated:1` 检索语义），卡库状态下拉列表同步增设「今日已完成」选项与状态标记。
  - **修改文件**：[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx), [`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx), [`frontend/src/stores/useAppStore.ts`](frontend/src/stores/useAppStore.ts), [`bridge/search_service.py`](bridge/search_service.py), [`tests/test_bridge.py`](tests/test_bridge.py)。

- **[Antigravity] 设置中心主题色卡片极简重构**：
  - 将原「现代 SaaS 强调色系统」卡片标题精简为标准「主题色」（Theme Color）。
  - 彻底移除标题下方多余的选中说明（如「当前选中：经典蓝 · Anki Studio 官方固定品牌色」）以及右上角色阶预览胶囊组件，标题直连 8 色选择栅格，视觉极致轻盈。
  - 修改文件：[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)。

- **[Antigravity] 全局弹窗冗余快捷键提示与占位元素降噪清理**：
  - **搜索面板（CommandPaletteModal）**：移除搜索栏右侧多余的 `Esc` 按键胶囊，清除底部「↑↓ 导航 · ↵ 在编辑器中修改 · Esc 关闭」快捷键提示条，结果统计数字保持右对齐。修改文件：[`frontend/src/components/search/CommandPaletteModal.tsx`](frontend/src/components/search/CommandPaletteModal.tsx)。
  - **系统设置（SettingsModal）**：移除左上角标题下方的系统版本徽标（`macOS · 26.09.4`），移除左侧导航底部的「完成 (Esc)」按钮，在弹窗右上角增设统一标准 `✕` 关闭按钮。修改文件：[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx)。
  - **进度减负（IcuRescueModal）**：移除底部常驻的「执行后将自动生成可逆存证并归档」解释文案，操作按钮自适应右对齐。修改文件：[`frontend/src/components/vacation/IcuRescueModal.tsx`](frontend/src/components/vacation/IcuRescueModal.tsx)。
  - **卡片编辑器（CardEditorModal）**：移除底部「支持 Cmd+V 粘贴截图 · Cmd+Enter 保存 · Esc 取消」常驻快捷键文本，仅保留未保存修改状态警告，界面彻底回归干净纯粹。修改文件：[`frontend/src/components/quick-add/CardEditorModal.tsx`](frontend/src/components/quick-add/CardEditorModal.tsx)。

- **[Antigravity] 侧栏底部工具胶囊对称重构与设置中心强调色栅格去截断优化**：
  - **侧边栏底部胶囊优化**：修复「休假模式」与「进度减负」按钮左右不对称的伪 Tab 切换错觉。消除正常状态下减负按钮因历史存证可撤销而被强制上色（`bg-[var(--brand-soft)]`）导致的视觉倾斜，规范两项工具的默认静止态（均采用无底色微动卡片、居中排版 `justify-center gap-1.5` 与对齐图标）；将休假激活态（`休假中 · Xd`）与待办洪峰警告态（`animate-pulse`）作为唯一的高亮分支；依循现代 Web 最佳实践补充 `role="toolbar"` 与焦点环无障碍支持。修改文件：[`frontend/src/components/layout/Sidebar.tsx`](frontend/src/components/layout/Sidebar.tsx)。
  - **强调色栅格去截断与官方标识**：针对偏好设置中心「现代 SaaS 强调色系统」中按钮文字被长英文字段截断的问题（如 `经典蓝 · S...`），在 [`frontend/src/utils/themeTokens.ts`](frontend/src/utils/themeTokens.ts) 中为 8 套主题引入短标题系统（`shortNameZh` / `shortNameEn`），中文展示为纯粹的三字名称（如 `经典蓝`、`松石绿`、`雾海蓝`），彻底消除 `...` 截断；为官方固定品牌色（经典蓝 `#3076C3`）附加「官方」专属微标签；依循表单无障碍实践补充 `role="radiogroup"`、`role="radio"` 与 `aria-checked` 语义。修改文件：[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx), [`frontend/src/components/design-system/DesignSystemView.tsx`](frontend/src/components/design-system/DesignSystemView.tsx)。
- **[Gemini] 修复 `revlog` 统计口径受 `set_due_date` 改期日志（`type=4, ease=0`）污染的严重 Bug**：
  - **原因定位**：Anki 在调用 `col.sched.set_due_date()`（如执行「进度减负」平摊或「休假模式」顺延/恢复卡片）时，会在 `revlog` 表中写入 `type = 4`（手动改期，`ease = 0, time = 0`）的记录。此前 `get_dashboard()`、`get_statistics()`、`_build_heatmap_and_streak()`、`_build_weekly_rhythm()` 与 `_serialize_review_card()` 查询 `revlog` 时未过滤 `type < 4 AND ease > 0`，导致：
    1. 每次休假顺延或进度减负改期的卡片行（如 100 条改期记录）被误计入「今日已完成卡片数」（如实际复习 22 张 + 100 条改期日志 = 虚高显示已完成 122 / 161 张）；
    2. 12 周留存率曲线与热力图准确率将 `ease = 0` 的改期记录计入总分母且算作未通过（分子 `ease > 1` 为 0），导致本周真实留存率（`84.4%`）被异常拉低至 `46.5%`。
  - **修复措施**：在 [`bridge/deck_service.py`](bridge/deck_service.py) 与 [`bridge/review_service.py`](bridge/review_service.py) 所有复习统计 SQL 中严格限定 `type < 4 AND ease > 0`，并在 [`tests/test_bridge.py`](tests/test_bridge.py) 中新增 50 条 `type = 4, ease = 0` 日志注入的防污染断言测试。
- **[Gemini] 休假模式生效态全画布极简视图重构**：
  - 当开启休假模式（`dashboard.vacation.isActive === true`）时，将 [`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx) 主内容区切换为全画布极简休假视图（放松插画 + `享受你的假期 ^_^` 主标题 + 单行轻量状态提示 + `休假设置 / 结束` 与 `查看看板` 按钮），并修复 [`frontend/src/components/layout/Sidebar.tsx`](frontend/src/components/layout/Sidebar.tsx) 底部休假按钮激活态文字截断。
- **[Antigravity] 官方品牌 Logo 与经典蓝视觉系统正式确立**：
  - 正式集成等轴测对折知识棱柱（Open Knowledge Prism）作为 Anki Studio 官方标志。
  - 创建独立像素级矢量组件 [`frontend/src/components/common/AnkiStudioLogo.tsx`](frontend/src/components/common/AnkiStudioLogo.tsx)，右侧面采用用户指定的官方经典蔚蓝 `#3076C3`（反面/输出），左侧面采用同色系柔和淡蓝 `#A1C1E4`（正面/输入）。
  - 全面更新侧边栏品牌区域 [`frontend/src/components/layout/Sidebar.tsx`](frontend/src/components/layout/Sidebar.tsx)、设置中心关于视图 [`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx) 以及 0ms 首帧骨架 [`frontend/index.html`](frontend/index.html)。
  - 品牌色固定为用户指定的官方经典蓝（Studio Blue `#3076C3` / `rgb(48, 118, 195)`），完成 12 阶色阶重新标定，同步更新 [`config.json`](config.json)、[`meta.json`](meta.json)、[`__init__.py`](__init__.py) 与 [`themeTokens.ts`](frontend/src/utils/themeTokens.ts)。

---

## [v1.3.0] - 2026-11-10

### 进度减负 (Schedule Relief) 极简重构与状态线收敛
- **[Antigravity] 弹窗架构 2-Tab 化与存证整合**：
  - 将原「减负方案」、「存证与回退」、「历史记录」3个复杂入口收敛为标准 2-Tab 结构：`[减负方案]` 与 `[历史记录]`。
  - 将卡片流向明细、未来每日排布图表和抽检卡片样本完整内嵌至历史记录详情中，消除重复弹窗。
  - 修改文件：[`frontend/src/components/vacation/IcuRescueModal.tsx`](frontend/src/components/vacation/IcuRescueModal.tsx)
- **[Antigravity] 严格单次撤销不变式 (Single-Undo Invariant)**：
  - 确立“仅允许撤销最近一次减负（`index === 0`）”的安全红线。
  - 历史更早记录自动归档为不可撤销状态，防止多次嵌套操作导致卡片排程时序错乱。
  - 修改文件：[`bridge/vacation_service.py`](bridge/vacation_service.py), [`frontend/src/components/vacation/IcuRescueModal.tsx`](frontend/src/components/vacation/IcuRescueModal.tsx)
- **[Antigravity] 界面极简降噪与时间线重构**：
  - 标题精简为纯文本「进度减负」，去除标题下方冗余的解释段落。
  - 历史记录每条卡片的主标题改为执行时间戳（如 `2026-11-09 21:35`，Mono 等宽加粗字体），操作详情下沉为副标题。
  - 移除主界面侧边栏「进度减负」按钮旁的小圆点提示。
  - 移除弹窗「历史记录」Tab 按钮及卡片内多余的小绿点。
  - 历史记录默认全部折叠（`expandedId: null`），点击「详情 ▾」按需展开，降低视觉压迫感。
  - 修改文件：[`frontend/src/components/vacation/IcuRescueModal.tsx`](frontend/src/components/vacation/IcuRescueModal.tsx), [`frontend/src/components/layout/Sidebar.tsx`](frontend/src/components/layout/Sidebar.tsx)
- **[Antigravity] 休假模式标题规范**：
  - 统一主标题为「休假模式」，去除副标题长句解释，增加「剩 N 天」状态胶囊。
  - 修改文件：[`frontend/src/components/vacation/VacationModal.tsx`](frontend/src/components/vacation/VacationModal.tsx), [`frontend/src/i18n/translations.ts`](frontend/src/i18n/translations.ts)
- **[Gemini] 全链路回归与边界条件测试套件**：
  - 在 [`tests/test_bridge.py`](tests/test_bridge.py) 中新增 `test_12_regression_and_edge_cases_guardrails`，覆盖：
    1. IPC Router 容错（非法前缀、畸形 JSON、未知 Action 优雅报错）；
    2. 低能量模式牌组 ID 解析与卡片提取上限控制；
    3. `quick_add` 多重填空 `{{c3::...}}` 解析支持；
    4. 批量操作（打标签、删除）在包含不存在卡片 ID 时的容错隔离；
    5. 连续多次减负操作下的单次撤销不变式验证；
    6. Collection 为空（切换 Profile 时）的优雅降级。
  - 修改文件：[`tests/test_bridge.py`](tests/test_bridge.py)

---

## [v1.2.0] - 2026-11-09

### 9 大核心体验升级 (9 Core UX Enhancements)
- **[Gemini & Antigravity] 云端同步按钮强化**：
  - 新增相对时间显示（如「刚刚同步」、「2分钟前」）与绝对时间悬浮 Tooltip。
  - 同步过程中图标 360° 旋转微动效，同步成功后平滑复位。
  - 修改文件：[`frontend/src/components/dashboard/SyncStatusPill.tsx`](frontend/src/components/dashboard/SyncStatusPill.tsx), [`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)
- **[Gemini & Antigravity] 仪表盘视觉降噪**：
  - 移除仪表盘右上角多余的铃铛通知图标。
  - 修改文件：[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)
- **[Gemini & Antigravity] 热力图与周节奏浮动 Tooltip**：
  - 26×7 学习热力图悬浮展示「日期 + 星期 + 复习卡片数 + 记忆准确率」。
  - 7 天周节奏柱状图悬浮展示「复习卡片数 + 学习时长（分钟）」。
  - 纯 CSS + 绝对定位无感渲染，零布局抖动（Zero CLS）。
  - 修改文件：[`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)
- **[Gemini & Antigravity] Cmd+K 快捷指令搜索台 (Command Palette)**：
  - 采用左 5 列列表、右 7 列即时预览的分栏布局。
  - 改为点击选定预览（去除鼠标滑过误触切换），并支持一键复制卡片内容。
  - 修改文件：[`frontend/src/components/search/CommandPaletteModal.tsx`](frontend/src/components/search/CommandPaletteModal.tsx)
- **[Gemini & Antigravity] 人机工学答题操作栏 (Ergonomic Reviewer Bar)**：
  - 固定底部高度 `58px`，未翻面时为 `560px` 宽度的居中大按钮。
  - 二元答题模式下采用 `170px` 重来 (Again) + `374px` 记住 (Good) 的不对称比例，大幅降低视线焦点移动损耗。
  - 修改文件：[`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)
- **[Gemini & Antigravity] 全界面深浅模式矩阵**：
  - 完善 Light、Dark、OLED 三重色彩规范，消除答题界面与卡片编辑器的色差。
  - 修改文件：[`frontend/src/utils/themeTokens.ts`](frontend/src/utils/themeTokens.ts), [`frontend/src/components/reviewer/ReviewerView.tsx`](frontend/src/components/reviewer/ReviewerView.tsx)
- **[Gemini & Antigravity] 设计系统调试入口收口**：
  - 移除侧边栏显式的「设计规范」导航项，改为调试模式下可用（连击版本号或 `Ctrl+Shift+D` 激活）。
  - 修改文件：[`frontend/src/components/layout/Sidebar.tsx`](frontend/src/components/layout/Sidebar.tsx)
- **[Gemini & Antigravity] 卡片库自定义标签下拉筛选**：
  - 实现独立的 `TagSelectDropdown`，支持标签实时搜索与卡片数量统计。
  - 修改文件：[`frontend/src/components/search/LibraryView.tsx`](frontend/src/components/search/LibraryView.tsx)
- **[Gemini & Antigravity] 统一设置中心与三层原生防迷失安全网**：
  - 合并用户信息与偏好设置，集成 `Ctrl+Opt+M` 全局快捷键、原生菜单项与顶部工具栏胶囊。
  - 修改文件：[`frontend/src/components/settings/SettingsModal.tsx`](frontend/src/components/settings/SettingsModal.tsx), [`__init__.py`](__init__.py)
- **[Gemini & Antigravity] 自动化审计脚本**：
  - 引入 [`tests/test_frontend_bundle.mjs`](tests/test_frontend_bundle.mjs) 自动化校验打包与代码护栏。

---

## [v1.1.0] - 2026-11-09

### 认知减压与科学调度引擎 (Vacation & Anti-Burnout Engine)
- **[Gemini & Antigravity] 事前休假模式 (Vacation Mode)**：
  - 新增新卡冻结（保存并在休假结束后无损还原配额）。
  - 到期卡片平移顺延（保留原有 FSRS 记忆间隔权重）。
  - 连胜天数冰冻（Streak Freeze），在打卡热力图上标记为冰冻态并桥接连续记录。
  - 修改文件：[`bridge/vacation_service.py`](bridge/vacation_service.py), [`frontend/src/components/vacation/VacationModal.tsx`](frontend/src/components/vacation/VacationModal.tsx)
- **[Gemini & Antigravity] 进度平摊与削峰填谷 (Backlog Amortization)**：
  - 支持将积压卡片按天均匀打散至未来 1~N 天，或整体后延 N 天。
  - 建立操作存证生成机制，计算卡片总数前后校验与零丢失凭据。
  - 修改文件：[`bridge/vacation_service.py`](bridge/vacation_service.py), [`frontend/src/components/vacation/IcuRescueModal.tsx`](frontend/src/components/vacation/IcuRescueModal.tsx)
- **[Gemini & Antigravity] 低能量微习惯模式 (Low Energy Mode)**：
  - 一键智能筛选熟练度最高的 15 张成熟到期卡片，快速通关打卡，维护习惯闭环。
  - 修改文件：[`bridge/vacation_service.py`](bridge/vacation_service.py), [`frontend/src/components/dashboard/DashboardView.tsx`](frontend/src/components/dashboard/DashboardView.tsx)

---

## [v1.0.0] - 2026-11-08

### 初始发布与基础架构 (Initial Release & Core Architecture)
- **沉浸式 macOS 风格窗口容器**：
  - 支持无缝融入原生交通灯、自定义区域拖拽及双击窗口缩放。
  - 修改文件：[`__init__.py`](__init__.py), [`frontend/src/utils/windowDrag.ts`](frontend/src/utils/windowDrag.ts)
- **0 毫秒启动与防白屏机制**：
  - Qt 视图背景色提前预注入 + HTML 骨架预挂载，消除闪白。
  - 修改文件：[`__init__.py`](__init__.py), [`frontend/index.html`](frontend/index.html)
- **Python Bridge IPC 通信中心**：
  - `BridgeRouter` 统一路由 `modern_anki:{action, data}` 请求，并分发至各 service 模块。
  - 修改文件：[`bridge/router.py`](bridge/router.py), [`bridge/deck_service.py`](bridge/deck_service.py), [`bridge/review_service.py`](bridge/review_service.py), [`bridge/search_service.py`](bridge/search_service.py), [`bridge/edit_service.py`](bridge/edit_service.py)
- **现代化前端设计系统**：
  - 基于 React 18 + TypeScript + Tailwind CSS，构建高质感 Apple HIG 风格界面。
  - 集中式单一状态树（`useSyncExternalStore`）。
  - 4 级按钮体系、365 天学习热力图与 7 天复习节奏可视化。
