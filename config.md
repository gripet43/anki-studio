# Anki Studio — Add-on Configuration

本页说明 `config.json` 中每一项的含义。多数选项在 **Anki Studio 设置界面**里点选即可，
无需手改本文件；此处列出是为了透明可查、以及在界面出问题时手动恢复。

## 常用选项

- `theme`：`"auto"` | `"light"` | `"dark"`
  主题模式。`"auto"` 跟随系统浅色 / 深色外观自动切换；历史配置中的 `"oled"` 会自动兼容迁移为 `"dark"`。
- `accent_color`：`"indigo"` | `"emerald"` | `"cyan"` | `"rose"` | `"amber"` | `"teal"` | `"violet"` | `"slate"`
  品牌强调色，共 8 套。首页牌组卡片的配色也由这一项派生（同色系内的深浅变化，不会串色）。
- `language`：`"auto"` 或 `"zh-CN"` `"zh-TW"` `"en"` `"ja"` `"ko"` `"es"` `"fr"` `"de"` `"ru"` `"pt-BR"` `"it"` `"ar"` `"vi"` `"tr"` `"pl"` `"nl"`
  界面语言，共 16 种。`"auto"` 跟随 Anki 客户端的界面语言。
- `custom_nickname`：首页问候语中显示的名字。留空则使用当前 Anki 用户档案名。
- `auto_launch_modern_ui`：`true` / `false`
  Anki 启动时是否自动进入 Anki Studio。设为 `false` 则停留在原生界面，需要手动切换。
- `auto_play_front_audio`：`true` / `false`（默认 `false`）
  学习卡片显示正面时是否自动播放正面音频。
- `auto_play_back_audio`：`true` / `false`（默认 `true`）
  学习卡片翻面显示答案时是否自动播放背面音频；若背面没有独立音频，则回退重播正面音频。

## 切换与快捷键

- `toggle_shortcut`：在 Anki Studio 与原生 Anki 之间切换的快捷键，默认 `"Ctrl+Alt+M"`
  （macOS 上显示为 `Ctrl+Opt+M`）。除快捷键外还有两处常驻入口：顶部菜单栏的
  `Anki Studio` 菜单，以及原生工具栏上的彩色胶囊按钮。
- `show_shortcut_hints`：`true` / `false`
  是否在界面上显示快捷键提示。默认关闭。
- `show_illustrations`：`true` / `false`（默认 `true`）
  是否在首页问候、复习边角、完成页、空状态与支持弹窗中展示伴读小猫插画（全套 8 种配色默认开启，可在「设置 → 外观」中随时关闭）。
- `continuous_card_creation`：`true` / `false`（默认 `false`）
  新建卡片时是否默认开启「连续制卡」：添加成功后保留制卡窗口并清空正文，
  保留当前牌组、卡型与标签，方便连续录入。

## 界面状态

- `collapsed_deck_ids`：首页牌组列表中处于折叠状态的牌组 ID 数组。由界面自动维护，
  一般不需要手动修改。
- `sidebar_collapsed`：`true` / `false`（默认 `false`）
  左侧主导航栏是否收起为紧凑图标栏（`72px`）。点击侧边栏顶部的缩放按钮或按 `Cmd+\`（Windows / Linux 为 `Ctrl+\`）后由界面自动保存。
- `compat_mode`：`true` / `false`（默认 `false`）
  全局原生沙盒兼容模式开关（`card_render_mode: "native"` 时启用）。默认关闭，采用新版「Studio 极简统一排版（Track A）」；开启后所有复习、预览与制卡场景统一在隔离 iframe 沙盒中以原生 Anki 模板渲染，保证复杂脚本 / 特殊模板开箱 100% 还原。历史版本用户升级后会通过 `render_mode_v2_migrated`（默认 `true`）一次性平滑迁移至默认精排模式，之后手动切换将永久记住选择。
- `card_render_mode`：`"native"` | `"minimal"`（默认 `"minimal"`）
  显式记录当前卡片渲染策略：`"minimal"` 为 Studio 极简统一排版，`"native"` 为原生保真沙盒渲染。
- `render_mode_v2_migrated`：`true` / `false`（默认 `true`）
  标记是否已完成向新版默认精排模式（Track A）的一次性迁移；内部状态字段，无需手动修改。
- `sandbox_notetype_ids`：历史按卡型记录的兼容模式 ID 数组（保留用于向后兼容与升级迁移，一般不需要手动修改）。
- `review_dock_position`：`"bottom"` | `"side"`（默认 `"bottom"`）
  学习页面操作栏位置。设为 `"side"` 时，控制区与评分按钮会固定在右侧栏，让左侧卡片阅读区域获得接近全屏高度的纵向阅读空间。
- `review_font_family`：`"default"` | `"sans"` | `"serif"` | `"mono"`（默认 `"default"`）
  学习卡片正文字体族覆盖（通过 `col.config` 跨端同步，仅在默认精排模式下生效）。
- `review_line_height`：`"compact"` | `"normal"` | `"relaxed"`（默认 `"normal"`）
  学习卡片正文行高档位（通过 `col.config` 跨端同步）。
- `review_text_align`：`"auto"` | `"left"` | `"center"`（默认 `"auto"`）
  学习卡片正文对齐方式（通过 `col.config` 跨端同步；`"auto"` 尊重卡片模板默认对齐）。
- `review_card_paper_style`：`"note"` | `"cotton"` | `"grid"` | `"clean"`（默认 `"note"`）
  常规学习卡片纸面材质（Track A 精排与选择题适用；兼容沙盒 Track B 与禅模式保持豁免）。`clean` 为默认（极简纯色）、`note` 为拟真便签再生纸碎四槽位循环、`cotton` 为细腻棉绒和纸、`grid` 为三槽位点阵手账。
- `review_swipe_gestures`：`false` | `true` | `"auto"`（默认 `false`：全新安装全平台默认关闭，可在「设置 → 答题设置」按需开启；旧版本升级用户 `meta.json` 中保留的历史 `"auto"` 会延续原行为——macOS 默认开启，Windows / Linux 默认关闭，避免影响已有使用习惯）
  学习页面触控板双指滑动快捷手势开关（未翻面下拉翻面、翻面后左右滑动评分）。关闭后仅保留常规上下滚动与按钮/键盘操作。
- `review_swipe_left_action` / `review_swipe_right_action`：`"again"` | `"hard"` | `"good"` | `"easy"`（默认左滑 `"again"`、右滑 `"good"`）
  自定义学习页面翻面后双指左滑与右滑各自对应的评分动作（支持四档评分，左右可独立选择相同或不同动作）。
- `mcq_shuffle_options`：`true` / `false`（默认 `true`）
  单选 / 多选题卡片复习时是否确定性随机打乱选项顺序（自动保护「以上皆是 / 以上均正确 / All of the above」等末尾固定项；可在「设置 → 答题设置」开关）。
- `review_feedback_sound`：`true` / `false`（默认 `false`）
  选择题作答后是否播放离线轻音效提示（默认关闭保持书房安静，可在「设置 → 答题设置」开启；禅模式静音态下始终静默）。
- `card_audio_volume`：`0` ~ `100`（默认 `100`，控制卡片朗读音频播放音量）
- `review_feedback_sound_volume`：`0` ~ `100`（默认 `60`，控制答对、答错及牌组完成学习提示音音量）
- `show_review_rating_toast`：`true` / `false`（默认 `true`，控制普通复习模式下评分后是否显示顶部提示）
- `show_review_milestones`：`true` / `false`（默认 `true`，控制普通复习进度条 25%/50%/75% 微里程碑节点与角落小猫 Coco 静默呼应；禅模式下始终静默）
- `zen_sound_enabled`：`true` / `false`（默认 `true`）
  禅模式仪式与触感音效开关（燃香、颂钵、法鼓、和纸翻面与落卡声），与环境声景独立控制。
- `zen_sfx_volume` / `zen_ambience_volume`：`0.0` ~ `1.0`（默认 `0.5`）
  禅模式仪式音效与背景环境声景的独立音量。
- `zen_ambience`：`"silent"` | `"rain"` | `"wind"` | `"warmth"`（默认 `"silent"`）
  禅模式可选离线环境声景（静默 / 檐雨 / 松风 / 暖寂），退出禅模式时淡出、再次进入时自动恢复。
- `support_prompt`：`{"status": "idle", "prompt_count": 0, "last_prompted_at": 0, "last_version": ""}`
  AnkiWeb 支持引导弹窗的全局状态（跨所有 Anki 用户档案共享，含 `status` / `prompt_count` / `last_prompted_at` / `last_version` 及可选活跃计数 `active_days` / `last_active_date` / `core_action_count`）；记录用户确认已赞、不再提醒、冷却重提（最多 3 次）或问题反馈迁移版本触发条件。
- `last_seen_whats_new_id`：`""`（默认空字符串）
  最近一次查看的「新版亮点（What's New）」版本开屏弹窗 ID（全局配置，跨 Anki 用户档案共享）；首次启动或版本升级且该值不匹配当前亮点 ID 时自动展示一次，之后也可随时在「设置 → 关于」中手动重温。
- `onboarding_completed_id`：`""`（默认空字符串）
  首次启动新手引导（First-Launch Onboarding）完成状态（全局配置，跨 Anki 用户档案共享）：`""` 表示未初始化的干净安装包、`"pending"` 表示全新安装待完成引导、`"legacy"` 表示由旧版本升级的存量用户自动免打扰豁免、`"v1"` 表示已完成引导；完成后也会同步写入当期 `last_seen_whats_new_id` 避免连续弹窗，并在「设置 → 关于」提供随时重温入口。
- `quick_guide_seen`：`false`（默认 `false`）
  侧边栏底部 `?`「常用功能速查」按钮的一次性红点提示是否已读（全局配置，跨 Anki 用户档案共享）；首次打开速查面板后自动置为 `true` 并永久隐藏红点。

## 匿名使用统计（可选）

- `analytics_enabled`：`true` / `false`（默认 `true`）
  是否上报匿名使用计数。只包含：启动、日活、复习会话张数区间、功能使用计数，
  以及版本 / 系统 / Anki 版本 / 界面语言 / 国家地区代码 / 时区偏移 / 一个随机安装 ID 的哈希。
  **不包含**卡片内容、牌组名、标签、搜索词或任何 AnkiWeb 账号信息。可在
  设置 → 关于中随时关闭。
- `analytics_endpoint`：默认内置官方端点
  （`https://anki.63096039.xyz/v1/events`）。
  设为空字符串会**完全停止上报**；也可以换成自己的 Cloudflare Worker 或
  大陆云函数，协议保持一致（见 `scripts/analytics-worker/`）。
- `analytics_install_id` / `analytics_queue` / `analytics_marks`：
  运行时自动维护（随机安装 ID、失败重试队列、每日去重标记），无需手动修改。

## 开发者选项

- `debug_mode`：`true` / `false`
  关闭错误静默并输出更详细的日志。正常使用请保持 `false`。
- `dev_server_url`：默认 `"http://localhost:5173"`
  仅供前端开发调试。只有在同时设置环境变量 `ANKI_MODERN_DEV_SERVER=1` 且
  `debug_mode` 为 `true` 时才会生效，正式使用时无需关心。

---

> 减负回执、休假记录、卡片快照等运行时数据保存在 Anki 的插件配置存储
> （`meta.json`）中，**不会**出现在随插件分发的 `config.json` 里，也不会随插件更新丢失。
