# Anki Studio — Agent 开发与设计规则

本仓库为 **Anki Studio**（`anki_modern_os`）Anki 插件源码。

## 核心手册与动工前必读规则（Read Before Edit）

在开始任何新开发任务、出方案或修改代码**之前**，必须先按任务类型实际读取对应手册的相关章节，确认无冲突后再动工：

| 任务范围 | 动工前必先读取 |
|---|---|
| 视觉样式、色彩/主题氛围、组件、布局/Z-Index、动效、文案与 16 语种 / RTL | [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md) |
| 快捷键、弹窗与浮层流转、嵌套 Esc、异步状态/报错/Toast/确认门槛、多账号或跨日交互 | [`docs/INTERACTION.md`](docs/INTERACTION.md) |
| 新增/修改 Python 桥接（`bridge/`）、持久化配置/Profile 隔离、宿主补丁、测试或打包发布 | [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) |
| 新功能开发或跨前后端/多模块改动 | 上述三册相关章节均须先核对后再动手 |

> 若本次改动新增或变更了设计 Token、快捷键、弹窗层级、Bridge Action 或配置项，完成后同步更新对应手册以保持文档与代码一致。

## 硬性工程与 UI 红线（门禁自动拦截）

除遵守上述手册外，以下 7 条红线在任何改动中均不得违背：

1. **色彩与主题**：优先使用 `frontend/src/index.css` 与 `frontend/src/utils/themeTokens.ts` 的语义 CSS 变量；小字状态色使用 `--status-*-text`（WCAG AA ≥ 4.5:1）；官方默认强调色 `indigo` 保持纯中性画布，全主题默认开启伴读小猫插画（可在设置中随时关闭）；牌组配色由 `deckPalette.ts` 单色源派生。
2. **禁止原生 `title=`**：所有悬浮提示必须使用 `<Tooltip>`（`compact` / `chart`）或 `<HoverCard>`，禁止在 JSX 中编写原生 `title=` 属性（仅 `<iframe>` 例外）。
3. **事件目标安全**：`frontend/src/utils/domTarget.ts` 之外严禁直接调用 `.closest(`，统一使用 `getClosestFromTarget` / `isTypingTarget`。
4. **弹窗与层级**：独立子弹窗优先使用原生 `<dialog>`（`showModal()`，不重复写 `role="dialog"` / `aria-modal`）；弹窗均需 `.modal-contain-scroll`；嵌套弹窗需避免按一次 `Esc` 同时关闭父弹窗；严格遵守 `docs/DESIGN_SYSTEM.md` 的 Z-Index 层级（`--z-tooltip: 9500`，`z-[9999]` 仅限全局 Toast）。
5. **16 语种与 RTL**：任何新增或修改的用户可见文案必须同步更新 `frontend/src/i18n/translations.ts` 及 `frontend/src/i18n/locales/` 下全部 16 种语言；布局必须使用逻辑方向属性（`ms-/me-/ps-/pe-/start-/end-/text-start/border-s`）以适配阿拉伯语 RTL。
6. **无障碍与动效**：可交互元素提供 `focus-visible` 焦点环；纯图标按钮必须带 `aria-label` + `<Tooltip>`；尊重 `prefers-reduced-motion: reduce` 与 `forced-colors: active`；避免 `transition-all`。
7. **Anki 生态与 SSR 安全**：挖空序列化必须通过 `wysiwygField.ts` 保留 `innerHTML`；表格内联样式（`editorTable.ts`）不得引用 `isDark`；工具函数与浮层组件必须守卫 `window` / `document` 以通过同步 SSR 单测；涉及用户状态/外观的本地配置须按 Anki Profile 隔离（`bridge/profile_config.py`）。
8. **伴读小猫「Coco」视觉红线（严禁自由发挥）**：新增或修改任何小猫插画前，**必须先读取 [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md) §2.6 并视觉查看基准图**（`greeting-unified-2x.png`、`celebration-unified-2x.png`）。Coco 必须严格保持：**稚拙黑墨简笔手绘风（非圆润二次元/萌系矢量）、比脸更宽的超大圆框眼镜（直镜腿、禁卷曲镜腿）、极小纯黑豆豆眼、呆萌不笑的倒 V 嘴（`^`）**——**严禁画成笑脸（`ω` / `w` / 上扬微笑嘴）、严禁大三角鼻或二次元蓬松毛球造型**。产出必须经视觉人工/模型复核并转为 **4-bit 索引透明蒙版 PNG（ColorType 3）** 的 `1x`/`2x` 资源，严禁直接塞入未核验的 32-bit RGBA 大图。
9. **新功能必配匿名埋点与看板同步**：凡新增用户可见功能入口或核心界面偏好开关，必须按 [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) §4.4 同步补齐独立 `feature_use` 埋点（禁止混入语义不同的旧事件）或 `daily_active` 偏好快照，并在 [`scripts/analytics-worker/worker.js`](scripts/analytics-worker/worker.js) 补齐中文名与聚合展示，通过 `node tests/test_analytics_worker.mjs` 守卫校验。

## 构建与回归验收

前端或桥接改动完成后，请同步重建产物并运行门禁（已内置全量设计规范门禁：禁用阻塞原生弹窗、原生 `<dialog>` 语义、Z-Index 层级、RTL 逻辑方向、灰幕防误关、无 `debugger`/`console.log`、构建产物新鲜度及 `config.json` 隐私洁净校验）：

```sh
export PATH="$HOME/Library/Application Support/AnkiProgramFiles/.venv/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
# 日常开发一键门禁（含 tsc + 前端单测 + 设计/产物门禁 + Python 单测 + 场景冒烟）
./tests/scenarios/gate.sh --with-project

# 正式打包发版门禁（先重建 .ankiaddon 并同步 ~/Downloads，再执行 --release 哈希一致与无旧包残留校验）
python3 scripts/build_ankiaddon.py
./tests/scenarios/gate.sh --release
```

打包产物约定：`python3 scripts/build_ankiaddon.py` 必须按 `manifest.json` 的 `human_version` 输出带版本号的文件名 `anki_modern_os-v{version}.ankiaddon`（禁止无版本号命名），并同步复制一份到用户真实 `~/Downloads/` 目录；`tests/test_frontend_bundle.mjs --release` 会强制校验包内核心文件 SHA-256 与工作区完全一致、根目录无过期旧版本包残留，且 `~/Downloads/` 副本哈希一致。
