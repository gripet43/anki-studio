# Anki Studio

![Anki Studio](docs/assets/brand-banner.png)

**[English](#english) · [简体中文](#简体中文) · [AnkiWeb Add-on (`1071937836`)](https://ankiweb.net/shared/info/1071937836) · [Zen Mode Video Demo](https://youtu.be/g6Fx8M_FuNA)**

---

<a id="english"></a>

> A quiet desktop workspace for Anki with paper-styled cards, Zen Mode, FSRS analytics, multi-goal pacing, and Easy Days scheduling. No mini-games, XP bars, or streak penalties — only a calm hand-drawn cat companion (Coco) you can hide in Settings. Works with official AnkiWeb sync and 16 interface languages.

![Anki Studio Showcase — Today Workspace, Zen Mode & Paper Styles](docs/assets/showcase-triptych.png)

[![Watch Anki Studio Zen Mode Demo on YouTube](docs/assets/zen-demo-video-card.png)](https://youtu.be/g6Fx8M_FuNA)

![Anki Studio Interactive Preview](docs/assets/anki-studio-preview.gif)

## Quick Install

1. Open Anki (**26.09.4 or later** on macOS, Windows, or Linux).
2. Go to **Tools → Add-ons → Get Add-ons...**
3. Enter add-on code: **`1071937836`**
4. Restart Anki.

> **Return to Classic Anki:** Press `Ctrl+Opt+M` (macOS) / `Ctrl+Alt+M` (Windows & Linux), or use the toolbar and Tools menu entry.

---

## Highlights (v1.8–v1.11)

- **Card Paper Styles (`v1.11`)** — Four surfaces for regular review cards: **Default** (clean canvas), **Sticky Note** (layered colored paper stack), **Cotton Washi**, and **Dot Grid**. Tuned for both light and dark modes; switch from the `Aa` menu or Settings.
- **Native Windows & Dialogs (`v1.9` / `v1.11`)** — Open Anki's native Browser, Deck Options, Statistics, Add, Preferences, Add-ons, and Note Types directly from Studio via subtle `Native ↗` links. An independent native single-card editor supports third-party add-ons such as HyperTTS, AwesomeTTS, AnkiHub, and Image Occlusion.
- **Easy Days & Multi-Goal Pacing (`v1.8` / `v1.11`)** — Vacation shifts and Schedule Relief automatically follow Anki's native Easy Days weekday weights. Track multiple exam countdowns with live daily new-card recommendations and a 7-day workload peak notice on the Dashboard.
- **Full-Stage Scratchpad (`v1.9`)** — Press `Cmd/Ctrl+D` during review to write over cards with pen, highlighter, and eraser tools while still scrolling the card underneath.
- **Upgraded FSRS Analytics (`v1.9`)** — Switch between **7d / 30d / 90d / All** periods, compare decks side by side in the Deck Health table, and export 2× PNG achievement cards (ticket or polaroid style).
- **Single & Multiple Choice + AI Card Maker (`v1.9`)** — Built-in interactive MCQ templates work across AnkiMobile, AnkiDroid, and AnkiWeb without add-on lock-in. Export the offline card-maker skill from Settings to turn notes or PDFs into installable `.apkg` decks.
- **Unified Coco Companion & Quiet Milestones (`v1.8` / `v1.10`)** — All 8 color palettes share the same hand-drawn monochrome cat companion (Coco), with gentle 25% / 50% / 75% progress bar milestones. Every illustration can be turned off in Settings.

---

## Workspace Overview

### Today Dashboard & Multi-Goal Planning
Collapsible sidebar (`Cmd/Ctrl+\`), daily goal ring, streak tracker, `26×7` activity heatmap, weekly rhythm with average baseline, custom circular avatar cropping and rotation, per-deck drag ordering, multi-goal exam countdowns, and a 4-step interactive onboarding flow.

### Reviewer & Paper Controls
Switch between bottom and full-height **right-hand dock** layouts. Adjust card font family, line height, text alignment, stage width, and content scale (`70%–150%`, synced across devices). Includes offline **KaTeX** math rendering, **75%–500% pan-and-zoom image lightbox**, independent front/back audio auto-play switches, auto-focus on typed-answer (`#typeans`) cards, **30-minute Snooze (`S`)**, customizable **trackpad swipe gestures** (macOS on by default; Windows/Linux optional), and unified undo (`Cmd/Ctrl+Z`).

### Zen Mode (`Cmd/Ctrl+Shift+Z`)
A quiet Washi paper study room without numbers or FSRS intervals. Light a virtual stick of sandalwood incense, hear a synthesized singing-bowl chime, and review beside a 15-minute burning incense timer with offline ambient soundscapes (*Eaves rain, Pine wind, Warm stillness*).

### Burnout Protection
Freeze new cards and shift due dates during breaks (**Vacation Mode**), distribute overdue backlogs evenly across *N* days (**Schedule Relief** with local undo snapshots), or pick a 10–15 card **Light Session** on low-energy days. Both tools follow Anki's native **Easy Days** rules.

### Card Library & Custom Study
Filter across decks, tags, flags, difficulty, and status; bulk edit, suspend, bury, move, reset, or delete. Launch filter-free **Custom Study** sessions directly from selected or filtered cards while preserving FSRS scheduling and learning steps. Global **Compatibility Mode** handles script-heavy templates (such as `Enhanced Cloze`, `Cloze Overlapping`, and Image Occlusion) without modifying your notes, and suggests switching when Studio detects complex scripts.

---

## Screenshots

| Today Dashboard (Studio Blue · Goals & Coco) | Sage Forest Theme (Warm Paper · Tinted Coco) |
|---|---|
| ![Dashboard Studio Blue](docs/assets/screenshots/01-dashboard.png) | ![Dashboard Sage Forest](docs/assets/screenshots/08-dashboard-sage.png) |

| Reviewer (Sticky Note Paper & Progress Milestones) | Reviewer Scratchpad (Dot Grid & KaTeX) |
|---|---|
| ![Reviewer Sticky Note](docs/assets/screenshots/02-reviewer.png) | ![Reviewer Scratchpad](docs/assets/screenshots/09-reviewer-scratchpad.png) |

| Card Library (Faceted Grid & Native Browser Link) | FSRS Analytics (Dark Mode · Period Switcher) |
|---|---|
| ![Card Library](docs/assets/screenshots/03-library.png) | ![FSRS Stats](docs/assets/screenshots/04-stats-dark.png) |

| Schedule Relief (Easy Days Respect) | Vacation Mode |
|---|---|
| ![Schedule Relief](docs/assets/screenshots/05-relief.png) | ![Vacation Mode](docs/assets/screenshots/05-vacation.png) |

| Zen Mode Courtyard | Zen Mode Review (15-Min Incense Timer) |
|---|---|
| ![Zen Mode Courtyard](docs/assets/screenshots/06-zen-home.png) | ![Zen Mode Review](docs/assets/screenshots/07-zen-review.png) |

---

## Compatibility, Safety & Privacy

- **Anki Requirement**: **Anki 26.09.4 or later** (`min_point_version: 260904`, Qt6 / Python 3.13) on macOS, Windows, and Linux.
- **Official Anki APIs**: All writes go through Anki's Python API (`col.update_card`, `col.sched.*`), so FSRS scheduling and **AnkiWeb sync** stay intact.
- **Per-Profile Isolation**: Avatars, nicknames, deck ordering, and workspace settings stay isolated per Anki profile.
- **16 Interface Languages**: English, 简体中文, 繁體中文, 日本語, 한국어, Deutsch, Français, Español, Italiano, Português (Brasil), Русский, Nederlands, Polski, Türkçe, Tiếng Việt, and العربية (including RTL).
- **Privacy**: Card contents, deck names, tags, and search queries never leave your device. Optional anonymous usage counters can be disabled in **Settings → About**, or routed to a self-hosted endpoint (`scripts/analytics-worker/`).
- **AI Disclosure**: Most of the code was written with AI under the author's direction, and verified through automated tests plus manual review on real decks across macOS and Windows.

---

<a id="简体中文"></a>

## 简体中文

> 为 Anki 打造的桌面学习工作区，包含卡片纸面风格、禅模式、FSRS 统计、多目标倒计时与原生轻松日排期。没有小游戏、经验条或惩罚机制，仅保留一只可在设置中关闭的手绘伴读小猫 Coco。与官方 AnkiWeb 同步兼容，支持 16 种界面语言。

### 安装

1. 打开 Anki（**26.09.4 及以上**，macOS / Windows / Linux）。
2. 前往 **工具 → 插件 → 获取插件...**
3. 输入插件代码：**`1071937836`**
4. 重启 Anki。

> 按 `Ctrl+Opt+M`（macOS）或 `Ctrl+Alt+M`（Windows / Linux），或通过顶部工具栏与工具菜单，可切回原版 Anki。

### 近期更新（v1.8–v1.11）

- **卡片纸面风格（`v1.11`）**：提供**默认**（纯色画布）、**拟真便签**（彩纸层叠）、**棉绒和纸**与**点阵手账** 4 种纸面，适配浅色与深色模式，可在复习顶栏 `Aa` 或设置中切换。
- **打开原生窗口（`v1.9` / `v1.11`）**：通过克制的 `原生 ↗` 链接直接打开原生浏览器、牌组选项、统计、添加卡片、偏好、插件与笔记类型窗口；独立原生单卡编辑器可配合 HyperTTS、AwesomeTTS、AnkiHub 与图片遮挡等插件使用。
- **轻松日与多目标倒计时（`v1.8` / `v1.11`）**：休假与进度减负自动遵循 Anki 原生轻松日（Easy Days）权重；首页支持多考试目标对比、建议每日新卡计算与未来 7 天复习高峰提示。
- **复习草稿纸（`v1.9`）**：复习时按 `Cmd/Ctrl+D` 开启透明草稿纸，支持画笔、荧光笔与橡皮擦，并保留卡片滚动。
- **FSRS 统计与成就卡片（`v1.9`）**：支持 **近 7 天 / 近 30 天 / 近 90 天 / 全部** 周期切换、全部牌组健康度对比表，以及 2× PNG 票根/拍立得打卡卡片导出。
- **单选 / 多选题与 AI 制卡 Skill（`v1.9`）**：内置交互式选择题模板，不依赖插件也可在 AnkiMobile / AnkiDroid / AnkiWeb 使用；可在设置导出离线制卡 Skill，将笔记或 PDF 编译为 `.apkg` 牌组。
- **统一伴读小猫与进度里程碑（`v1.8` / `v1.10`）**：8 套配色共用同一套手绘单色小猫 Coco（默认纯白经典蓝，其余 7 色配轻纸感底色），进度条在 25% / 50% / 75% 处提供轻量节点反馈，均可在设置中关闭。

### 核心功能

- **今日工作台**：可收起侧边栏（`Cmd/Ctrl+\`）、每日目标圆环、连续打卡、`26×7` 热力图、本周节奏与均值基线、头像裁切旋转、牌组拖拽排序、4 步交互式新手引导。
- **复习与排版控制**：支持底部 / 右侧全高控制栏双布局、字体/行距/对齐与 `70%–150%` 缩放跨端同步、离线 **KaTeX** 公式、**75%–500% 图片缩放灯箱**、正反面独立自动播音开关、拼写输入卡自动聚焦、**30 分钟跳过（`S`）**、可自定义触控板滑卡手势（macOS 默认开启，Windows / Linux 可选）及全局撤销（`Cmd/Ctrl+Z`）。
- **禅模式（`Cmd/Ctrl+Shift+Z`）**：隐藏待学数字与 FSRS 间隔的和纸复习空间。点燃虚拟檀香，伴随合成颂钵声与 15 分钟燃香计时，提供纯离线环境声（檐雨 / 松风 / 暖寂）。
- **防倦怠守护**：**休假模式**冻结新卡并后移到期日、保护连胜；**进度减负**将逾期卡均匀分配到 *N* 天（内置快照撤销）；低能量日可选 10–15 张轻量队列。
- **卡片库与自定义学习**：按牌组、标签、旗标、难度与状态筛选，支持批量编辑、暂停、搁置、移动、重置进度与删除；可直接基于筛选或选定卡片开启不创建筛选牌组的自定义学习，完整保留 FSRS 与学习步；全局兼容模式处理脚本卡型、Enhanced Cloze 与图片遮挡，检测到复杂模板时给出切换提示。

### 兼容性、安全与隐私

| 项 | 说明 |
|---|---|
| Anki 版本 | **26.09.4 及以上**（`min_point_version: 260904`，Qt6 / Python 3.13） |
| 操作系统 | macOS、Windows、Linux |
| 数据安全 | 全部写操作走 Anki 官方 Python API，保持 FSRS 与 **AnkiWeb 同步** 完整 |
| 档案隔离 | 头像、昵称、牌组顺序与界面偏好按 Anki Profile 隔离保存 |
| 界面语言 | 16 种语言（含阿拉伯语 RTL） |
| 隐私 | 卡片内容、牌组名、标签与搜索词不会离开设备；可选匿名计数可在「设置 → 关于」关闭，或指向自建端点（`scripts/analytics-worker/`） |

本项目采用 [MIT License](LICENSE)，问题反馈与建议请提交至 [GitHub Issues](https://github.com/gripet43/anki-studio/issues)。
