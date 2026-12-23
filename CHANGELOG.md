# 更新日志 CHANGELOG

本文件记录 v2.15.1 起的版本变更；v2.15.0 及更早版本见 [README.md](README.md#版本)。版本号遵循语义化版本（SemVer）。

## [v2.18.2] - 2026-12-23

### 移除
- **撤销「切换 AA 官方口径」按钮**：站内「智能分 × 每任务成本」横轴用的就是 AA 官方 API 的每任务成本（`artificial_analysis_intelligence_index_cost.cost_per_task.total_cost`，上一快照 110 条配置中 107 条逐条一致、0 条不一致），美元原值按固定汇率 6.7 折成人民币，再按每模型仅最高档／每榜前 30／起评 ≥30 呈现——与 AA 官方的差别只在折算与筛选，不在数据源，因此不需要切换。v2.18.1 的按钮、`costMode` / `costChart` / `passesOfficial` / `syncCostMode` 状态与 `#cost-mode` 控件、`body.cost-aa` 与 `.aux-open[aria-pressed]` 样式全部移除（v2.18.1 从未推送上线，故用新版本号而非改写历史）。

### 变更
- **币种标志统一为 RMB**：默认人民币时所有带币种的英文单位一律写 `RMB`（`Cost per Task (RMB)`、`Official Price (RMB)`、`Official Price (per 1M tokens · RMB)`、`Blended Price (per 1M tokens · RMB)`），不再出现「人民币数值 + USD 标志」或 CNY 混用；只有工具条切到美元才显示 `USD`。成本图副标题写明横轴取自 AA 官方字段 `cost_per_task.total_cost`（美元原值 × 固定汇率 6.7 折人民币）。
- 十项全能面板里 UP 主实测的 API 成本行单独标注「（美元）」，与本站人民币口径区分。
- 口径区 v2.18.1 条目改写为 v2.18.2 条目；v2.9.0 条目不再写死 `Cost per Task (USD)`。

### 未改动
- 数据与口径完全不变：快照仍 `20261223T071019Z`（AA Intelligence Index v5.1），AA API 826 配置、有分 110 配置／47 模型、公开榜 42/42、AIHOT 49＋四分类 49/49/49/49、图像 87／视频 44、Epoch SimpleQA Verified 1.2.0 同档连接 26 配置／26 模型、Vectara 120 行；AA-Omniscience 仍「上游改版·暂不可用」；`open_conflicts` 0、`open_unresolved` 为空。
- 成本图 30 点／8 前沿、事实图 22 点／11 前沿、十项全能 36 行／36 ranked／10 类／13 题／39 零分对；七榜编号 1–7 不变。

### 验收
- 45 项管道测试＋32 项核心测试＋65 项本地浏览器断言（console 零错误，含「人民币态 `#panel-cost` 内 `USD`／`CNY` 出现 0 次」与「`#cost-mode` 数量 0」）＋8 视图几何审计（cross=0／tb=0、无滚动）全绿；离线版 19 项资源内联、0 缺失。
- 本地 commit；2026-12-24 00:01（Asia/Shanghai）由本地 gh 推送上线（定时任务 query 同步为 v2.18.2）。

## [v2.18.1] - 2026-12-23

### 修复
- **十项全能数据源切到已发布站点**：上游仓库 `main` 分支的 `website/topics/decathlon/data/*` 与 `meta/tasks_meta.json` 落后于线上（`scores.updated` 仍 2026-12-19、无 Claude Opus 5.6）。抓取改为 **gh-pages 分支** `decathlon/data/{scores,models,tasks,zeros}.json`（与 octathlon.wendystars.com 线上逐字节一致，SHA256 已核对：scores `86447BA35AC6`／models `129B06462851`／zeros `7227557B33FA`／tasks `7BCA0E08B070`）；raw key 由 `tasks_meta` 改为 `tasks`，旧快照仍兼容（loader 自动映射）。快照现含 **36 个模型（36 个全部已排名）**、10 类、13 题、39 个零分对；**Claude Opus 5.6 以 89.9 分列第 2**（Opus 5.5 62.9 第 11；榜首 GPT 6.3 Astra 92.1）。
- **十项全能新增「上游标注（评分员备注）」**：详情区展示 `task_info` 里的中文异常说明与来源（21 个模型带备注，如 Opus 5.6 的 `math-olympiad` 标 `source: manual`、`anomaly: with fallback`）；十三题 tooltip 补「限时 N 分钟／标准评判题／主动设计题」；上游缺 `rank` 时按总分降序补名次（同分同名次）；面板头注明「数据取自已发布站点（gh-pages 分支，与线上逐字节一致）」。

### 变更
- **成本图单位随币种联动**：轴标题与表头英文小字不再写死 `Cost per Task (USD)`，默认显示 `Cost per Task (RMB)`，切美元变 `(USD)`；「折算价 ¥/M」同步变 `$/M`。
- **成本图新增「切换 AA 官方口径」按钮**：默认仍是站内口径（人民币折算、每模型仅最高档、每榜前 30、起评线 ≥30，本快照 30 点／8 前沿）；按下切到 AA 官方口径——美元原值不折算、全部思考档配置入图（**107 个配置**）、不设起评线、不取前 30，按全配置重算帕累托前沿（**16 个前沿配置**），并置灰起评线／仅最高档／计价币种控件；再按一次切回站内口径。
- 数据快照刷新至 `20261223T071019Z`（AA Intelligence Index v5.1）：AA API 826 配置、公开榜 **42/42**（上一快照 40/40）、有分 110 配置／47 模型、模型页证据 110/110；AIHOT 49＋四分类 49/49/49/49；图像 87／视频 **44**（上一快照 43）；Epoch SimpleQA Verified 1.2.0 同档连接 26 配置／26 模型；Vectara 120 行。
- 事实图默认点 21→22、前沿 11 不变；成本图站内 30 点／8 前沿、AA 官方 107 点／16 前沿。
- 测试随版本同步：`core.test.mjs` 29→32 项（币种单位标签、AA 官方口径按钮、十项全能抓取源与上游标注）；`test_pipeline_v2.py` 42→45 项（已发布站点结构／上游标注／名次补齐、旧 `tasks_meta` 兼容、loader 映射）；`validate_browser.mjs` 56→67 项断言（币种联动 3 项、AA 官方口径 4 项、Opus 5.6 与上游标注 3 项、事实图 22 点）。

### 未改动
- 站内每任务成本 `ct` 仍直接取 AA 官方 API `artificial_analysis_intelligence_index_cost.cost_per_task.total_cost`；站内与 AA 官方的差别只在固定汇率 6.7 折算、每模型仅最高档、每榜前 30、起评线 ≥30，AA 官方口径按钮只是把这四项还原。（**该按钮已在 v2.18.2 撤销，且 v2.18.1 从未推送上线。**）
- 口径逻辑、图表、筛选与交互均不变；AA-Omniscience 仍为「上游改版·暂不可用」；`open_conflicts` 0、`open_unresolved` 为空。

### 验收
- 45 项管道测试＋32 项核心测试＋67 项本地浏览器断言（console 零错误）＋8 视图几何审计（cross=0／tb=0、无滚动）全绿；离线版 19 项资源内联、0 缺失。
- 本地 commit；2026-12-24 00:01（Asia/Shanghai）由本地 gh 推送上线（定时任务 query 已同步为 v2.18.1）。

## [v2.18.0] - 2026-12-23

### 新增
- **第 2 榜「AI 十项全能」（AI Decathlon）**：接入 B 站 UP 主 Wendy 的 AI All-Round Bench（MIT，仓库 `Wendystar0628/AI-All-Round-Bench`，站点 octathlon.wendystars.com/decathlon）。抓取脚本新增 4 个 raw 文件（`scores` / `models` / `tasks_meta` / `zeros`），单源失败写 meta、构建侧降级空态。快照含 36 个模型（35 个已排名 + 1 个 testing）、10 类、13 题、39 个零分对（38 个有上游原因，1 个上游未记录）。
- **七个榜按重要度编号 1–7**：1 智能分 × 每任务成本 · 2 AI 十项全能 · 3 AIHOT 评分 × 折算价 · 4 事实准确率 × 每任务成本 · 5 智能分 × 每任务时间 · 6 智能分 × TTFT · 7 智能分 × TTFAT；选项卡带编号徽标，口径区新增「七个榜的编号」说明。
- 十项全能面板：左列排名条形（logo／名称／厂商·参测 harness·思考档／总分条／分数，有零分的模型带红色「N 个 0 分」标记），右列详情（参测 harness、测试日期、完成题数、标准题与设计题均分、十类分项、十三题分项、零分原因、UP 主实测成本、口径注记）；搜索／厂商／国家筛选有效，起评线／思考档／折算价／币种／国产开源开关不适用并在面板上写明。零分类型标签取自上游中文 i18n（未交付／跑不起来／结果不对／未达门槛／违反规定／其他），未收录代码原样显示。
- 三道解析闸门：类别／题目数 ≠ 10／13、已排名模型 <20、总分越界即停止发版。

### 变更
- 数据快照刷新至 `20261222T164907Z`（AA Intelligence Index v5.1）：AA API 827 配置、有分 110 配置／47 模型、公开榜 40/40、模型页证据 110/110；AIHOT 49＋四分类 49/49/49/49；图像 87／视频 43；Epoch SimpleQA Verified 1.2.0 同档连接 26 配置／26 模型；Vectara 120 行。
- 事实图默认点由 20 增至 21、前沿配置由 10 增至 11（同档连接配置 25→26）；验收期望值与口径文案同步更新。
- 测试随版本同步：`core.test.mjs` 27→29 项（选项卡顺序与编号断言、十项全能面板与口径断言）；`test_pipeline_v2.py` 39→42 项（十项全能合成 fixture、面板存在性与一致性）；`validate_browser.mjs` 43→56 项断言。

### 未改动
- 口径、图表、筛选与交互逻辑均不变；AA-Omniscience 仍为「上游改版·暂不可用」；`open_conflicts` 0、`open_unresolved` 为空。
- 十项全能不是帕累托斩杀线，不参与任何支配计算，也不与 AA 智能分混排；上游未收录的模型（如 Claude Opus 5.6）不显示、不补 0。

### 验收
- 42 项管道测试（含临时副本从 raw 重建逐字节一致、无 ResourceWarning）＋29 项核心测试＋56 项本地浏览器断言（console 零错误）＋8 视图几何审计（cross=0／tb=0、无滚动）全绿；面板截图目视核对通过。
- 本地 commit；约定 2026-12-24 00:01（Asia/Shanghai）由本地 gh 推送上线。

## [v2.17.0] - 2026-12-23

### 新增
- 数据快照刷新至 `20261222T085031Z`（AA Intelligence Index v5.1）：AA API 827 配置、有分 110 配置／47 模型、公开榜 40/40；AIHOT 49＋四分类 49/49/49/49；图像 87／视频 43；Epoch SimpleQA Verified 1.2.0 同档连接 25 配置／25 模型；Vectara 120 行。
- AIHOT 新入 `Claude Opus 5.6`、`Claude Sonnet 5.6`，移出 `Ling-3.2-flash`、`ERNIE-5.5-Flash-Preview`；Claude Opus 5.6 以 65 分登顶。

### 变更
- 视频榜 43 条与上一快照 `20261222T034224Z` 逐行一致，无新增／无下榜／无 Elo 变动；Kling 4.5 Preview 与 Seedance 2.6 仍无 AA 文生视频分数。
- AA 侧 `Ling 3.2 Flash` 每任务成本 $1.05→$4.2；24 个配置 output speed 漂移 ≤0.5 tok/s；`open_conflicts` 由 1 降为 0，`open_unresolved` 为空。
- 合并 v2.15.1：保留页脚《AI 图鉴》互链、7 项入库产物一致性与可复现重建校验、构建脚本 `with` 关闭文件修复；取代未单独上线的 v2.16.0。

### 未改动
- 口径、图表、筛选与交互逻辑均不变；AA-Omniscience 仍为「上游改版·暂不可用」。

### 验收
- 39 项管道测试＋27 项核心测试＋43 项本地浏览器断言（console 零错误）＋8 视图几何审计（cross=0／tb=0）全绿。

## [v2.15.1] - 2026-12-22

### 新增
- 页脚新增指向《AI 图鉴》的轻耦合互链：在线版 <https://zhoujinq.github.io/ai-atlas/> 与仓库 <https://github.com/zhoujinq/ai-atlas>。文案：看底层模型能力/价格榜留在本页；看具体 AI 工具怎么选、什么时候别用 → 《AI 图鉴》。
- 桌面端（≥961px）页脚允许换行，互链独占一行，原有页脚信息保持单行；移动端沿用原有换行。
- README 顶部补充《AI 图鉴》双向互链说明。

### 未改动
- 数据快照 `20261220T180247Z`（AA Intelligence Index v5.1）、口径、图表、筛选与交互逻辑均不变；仅版本号字段随发版升为 v2.15.1。
- 两仓独立建仓、独立版本，互链仅为页面链接，无代码或数据依赖。
