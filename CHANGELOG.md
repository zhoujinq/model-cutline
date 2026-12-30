# 更新日志 CHANGELOG

本文件记录 v2.15.1 起的版本变更；v2.15.0 及更早版本见 [README.md](README.md#版本)。版本号遵循语义化版本（SemVer）。

## [v2.23.0] - 2026-12-30

### 新增
- **每任务成本三档计价切换**：第 1 榜「智能分 × 每任务成本」、第 4 榜「事实准确率 × 每任务成本」和榜单表上方新增「API 计价」「$20/月订阅折算价」「$200/月订阅折算价」三个按钮，默认 API 计价，默认行为与 v2.22.0 一致。切换后图上散点与前沿、横轴说明、右侧「斩杀线上配置」清单、悬浮提示、模型详情和榜单「每任务成本」列同步重算，并标出「当前计价」。时光机仍显示当时的 API 成本；「AIHOT评分 × 折算价」与图像、视频价格不参与切换。
- **倍率口径（2026-12-30 锁定）**：海外旗舰 Claude、GPT、Gemini 在 $20/月档 ÷25、$200/月档 ÷50。Kimi 按最新主力 K3.2 Flash 实测（199 元/月 ≈ 500 元 API 额度）两档统一 ÷2.5。DeepSeek 没有订阅套餐，始终按 API 原价。智谱 ÷6.1 / ÷9.3、千问 ÷5.8 / ÷6.4、MiniMax ÷2.3 / ÷2.3，按 2026-12-25 国内 Token Plan 调研各家独立取值。Ling 3.3 Flash（InclusionAI）等未测算倍率的厂商保持 API 价。

### 测试
- Node 62/62、Python 120/120 通过；无头 Chrome 线上版与离线版、桌面 1440×900 与移动 390×844 三档切换共 364 项检查全部通过（0 控制台报错、0 失败请求、0 横向溢出），v2.22.0 主榜默认折叠、固定四分位评分与 Ling 3.3 Flash 参考区保持不变。

## [v2.22.0] - 2026-12-29

### 新增
- **《赛博斗蛐蛐主榜》固定四分位换算评分规则**：以 2026-12-29 快照 23 个正式模型为固定基准，将十项全能、AA 智能分、AIHOT 各自的 `[0, Q1, Q2, Q3, 100]` 分段线性映射到 `[0, 25, 50, 75, 100]`，再按 60% / 20% / 20%（整数权重 3:1:1）精确合成并在最终仅舍入一次（`score100`）。消除三榜原始分离散度悬殊造成的排名失真与参考区错位：`Gemini 4 Neon`（76.90，第 4）领先 `GPT 6.2 Sol`（74.43，第 6）2.47 分；参考区 `Ling 3.3 Flash`（35.00）高于仅靠 AIHOT 基线的 `Claude Opus 4.8`（23.56）。JS（`src/core.js`）与 Python（`src/robustness.py`）双端整数内核逐字节一致。
- **主榜默认折叠与按钮展开交互**：默认仅显示「名次」「模型」「作者主观评分」三列与克制提示，不直接摊开三榜来源与公式；点击「查看评分规则与参考榜单」按钮后展开固定四分位规则说明与三榜原始分明细，再次点击即可收起。
- **相对顺序锚点硬门**：`robustness.py` 新增 `CRICKET_PAIR_ANCHORS`（断言 `Gemini 4 Neon` 严格高于 `GPT 6.2 Sol`）以及前两名禁止并列校验；`build_data_v2.py` 支持 `tpt_drift_ack` 对人工核实的跨周滚动窗口刷新进行审计放行。

### 优化
- **首屏体积与图片加载提速**：将全部 18 个厂商 SVG logo 直接内联为 `window.__ASSETS__` data URI（消除首屏 17+ 次独立图片请求，新设备无缓存秒绘）；线上 `index.html` 改为按需懒加载 `timemachine/*.json`，HTML 体积从 1.59 MB 降至 418 KB（-74%）；隐藏图表选项卡改为切换时按需渲染（离线版仍保留全量内联，双击可用）。
- **移动端响应式适配**：全视图移动端顶栏选项卡统一支持横向平滑滚动；主榜收起态 3 列自适应 390px 窄屏无横向溢出，展开态 6 列支持表内顺滑横滑；补齐触控目标高度。

### 数据
- 刷新 `20261229T080727Z` 快照：AA Intelligence Index v5.1.1 补入国产开源模型 `Ling 3.3 Flash`（InclusionAI，智能分 41、每任务成本 $4.58、每任务时间 17.0 分钟），全量 118 个有分配置 / 48 个去重模型、0 缺失模型页。
- AIHOT 恢复实时抓取（`2026-12-29`，49 行，`status: fresh`），不再沿用 12-23 回退快照。
- 人工核实并记录 2 处 AA 5 日滚动窗口每任务时间刷新：`Muse Glimmer 1.5 Xhigh`（308.1m→6.2m）、`Muse Wonder Max`（17.5m→7.6m）。

### 测试
- Python 120/120 通过（含 75 行跨语言 SHA-256 逐字节一致校验）、Node 53/53 通过（含节点、舍入中点、单调性、非法值拒绝、AA 最高档优先）、无头 Chrome 桌面 1440×900 与移动 390×844（线上 + 离线、无缓存）全 11 视图 E2E 全部通过（0 报错、0 失败请求、0 独立图片 HTTP 请求、0 横向溢出）。

## [v2.21.0] - 2026-12-27

### 新增
- **《赛博斗蛐蛐主榜》**：新选项卡，默认首屏；深链 `#cricket`。原 1–7 榜、时光机、榜单、口径保留，编号不变。折算价沿用 v2.20.2 的 93:6:1，不参与主榜计分。
- 综合分＝十项全能 × 0.60 + AA 智能分 × 0.20 + AIHOT × 0.20（原始分加权）。
- 缺项不补 0：按已有来源重新归一权重，并标注缺少的来源。正式名次只给三榜齐全的 23 个模型；其余 51 个缺项模型放在折叠的「参考区（缺项）」。
- 三源名称匹配只认显式别名：Gemini 4 Helium＝Gemini Helium，Hy4＝Tencent Hy4，ERNIE 5.5 Flash＝ERNIE 5.5 Flash Preview。
- 新增 `src/test_cricket_main_board.py`。

### 修复
- 正式榜人数骤降、锚点名次错误、AA 列顺序变化或声明的智能分存档缺失均会阻止写出。AIHOT 综合榜和四个分类榜整组回退，页头、主榜与口径页展示实际日期和 `stale/fallback`。
- 同名模型核对厂商，折算价榜按最高 AA 智能分判断起评线。第 5 榜补上已登记的 Gemini 4 Helium 别名，速度为 368.9 tok/s，AA 智能分为 55。
- 主榜收起不适用的筛选项，移动端优先展示名次、模型与综合分。修正模板数据转义和浏览器验收的首屏、版本、日期与前沿计数。

### 数据
- AA Intelligence Index v5.1 → v5.1.1。公开榜 7 行：DeepSeek V4.1 Flash 1214 38→40、Gemini 4 Hydrogen 50→51、Kimi K3.2 Flash 43→44、Ling 3.2 Flash 29→30、Mistral 5 Nano 33→34、Step 5 36→37、SubQ Savant 1.5 37→38。另有 5 个非公开档整数分变动：DeepSeek V4.1 Flash 1214 high 36→37、Grok 4.7 high 33→34、MiniMax-M4 low 37→38、Muse Ember 1.1 xhigh 35→36、Muse Wonder high 36→37。锚点 Opus 5.6＝65、Fable 5.2＝62、GPT-6.3 Astra＝61 不变。
- 110 个有分配置中，98 个可用 2026-12-25 存档 `aa_board_v511.html.gz` 逐项核实。Claude Opus 5.5、Claude Sonnet 5.5、DeepSeek V4.1 Flash 1017、Muse Glimmer 共 12 个配置沿用 12-23 的 v5.1 分数，单独标记。免费 API 需要 key，本次未重抓；成本、速度、每任务时间沿用 2026-12-23。新页面的每任务时间列有较大刷新（如 Muse Glimmer 1.5 xhigh 308.1→10.7），为不改动第 5 榜，`aa_board.html.gz` 仍用 2026-12-23 页面。页面新增有分配置 GPT-6.3 Astra (Persistent)（60.7）未纳入。
- 十项全能更新到 2026-12-23：37 个模型，新增 Claude Sonnet 5.6（76.6，第 5）。
- AIHOT：2026-12-25 程序抓取返回 403，沿用 2026-12-23 的 49 行快照，元数据标注 `stale/fallback` 和 `snapshot: 2026-12-23`。

### 测试
- 时光机「12-20 期 vs 今天」交叉校验的最大差上限由 1.0 放宽到 3.0：v5.1.1 让个别配置真实变动约 2.3 分；中位差 ≤0.5 的约束不变。

## [v2.20.2] - 2026-12-25

### 变更
- 默认折算价口径「本站」的 Token 占比，由原先折中假设的 **80 : 13 : 7** 改为真实 Agent 用量实测的 **93 : 6 : 1**（缓存输入 : 未缓存输入 : 输出）。实测口径：基于 30 天约 1.96 万次真实 Agent 调用、19.1 亿 token 实测：缓存输入 93.3% / 未缓存输入 5.7% / 输出 1.0%。
- 同步更新：`src/core.js` 的 `RATIOS.p80`（权重、下拉框标签、说明文字）、站内口径区「折算价」默认公式、README 折算价表与说明；内部键名 `p80` 保留，默认选中项不变。
- 其余四套口径（综合 7:2:1、编程 97:2:1、科研 0:1:3、问答 0:3:1）与价格数据不变；历史离线版文件保留当时的 80:13:7。
- 影响：默认口径下各模型折算价整体下降，越依赖缓存的用量越接近缓存价。

### 闸门
- `core.test.mjs` 默认折算价用例改为 93:6:1 并断言权重与标签。

## [v2.20.1] - 2026-12-25

### 变更
- **开源口径改为「权重已公开可下载 或 官方亲口承诺开源」**（v2.19.2 的「权重已公开才算」由此废止）。承诺态只认官方一手来源——官方技术报告 / 官方发布说明 / 官方仓库 README / 官方博客；第三方媒体、榜单或传闻一律不算。据此 `OPEN_OVERRIDE` 加回 `'minimax m4': 1`，并新增 `OPEN_PROMISED` 登记表：承诺态必须登记官方一手来源，未登记不得进 override（`core.test.mjs` 逐键校验、`test_pipeline_v2.py` 校验承诺键必在 override 记 1）。MiniMax-M4 的官方一手依据：官方技术报告 arXiv:2612.11484 自述 open-weight；官方 GitHub 仓库 MiniMax-M4 的 README 写明「We will release the weights soon」；官方发布博客称安全评估完成后数周内放权重（2026-12-03）。权重状态：截至 2026-12-23 可核记录，Hugging Face 仍无 M4 权重仓库（2026-12-25 直抓 HF 接口三次失败，未能直接复核）；权重公开、AA 模型页翻成 Open weights 后该 override 可删。
- 开源集与前沿变化：AA 侧 MiniMax-M4 的 max（43.0 分／每任务 $1.91）与 low（37.0 分／$1.49）两行均记开源，开源定源 `override 6／AA 模型页 104`，`open_conflicts` 0、`open_unresolved` 为空；43.0 分档开源前沿由 Kimi K3.1 Pro（每任务 $4.59）换成更便宜的 MiniMax-M4。十项全能 36 行开源行数 10 → 11（国产仍 15 行）。时光机 12-06、12-13、12-20 三周的开源标记按「沿用站内口径」重算（历史周分数与成本原样不动；已知局限：时光机的开源标记不是当周事实）。

### 修复
- README 与 CHANGELOG 里 v2.20.0 插入时丢掉的换行：README 两条要点被并成一行、CHANGELOG 的 `## [v2.19.2]` 标题前缺空行。
- 复现性闸门暴露的构建顺序问题：口径改动后必须先 `timemachine_build.py` 重算历史周、再 `build_site_v2.py` / `build_offline.py`，否则入库 `index.html` 里嵌的还是旧的时光机开源标记（本版已按此顺序重建，`--check` 18 周一致）。

### 闸门
- TDD：先改红用例（`core.test.mjs` 开源口径契约、`test_pipeline_v2.py` 三项、`validate_browser.mjs` 开源态断言翻转 + 新增「线上数据 MiniMax-M4 记为开源」），确认红（core 38/39、pipeline 3 项红）后改实现；全绿：core 39/39、pipeline 53/53、`test_timemachine` 36/36、`timemachine_build.py --check` 18 周一致、浏览器 **108 项断言**（console 0 错误）、9 视图几何审计 cross=0／tb=0。

## [v2.20.0] - 2026-12-24

### 新增
- **第 5 榜子榜「智能分 × 平均速度」**：把「2 AI 十项全能」UP 主实测的**总平均速度（tok/s）**接进第 5 榜。第 5 榜面板头新增一键切换按钮「每任务时间 ⇄ 平均速度」（默认仍是每任务时间；切过去横轴 AA 智能分、纵轴平均速度对数刻度，角标「越右上越好」；再点一次切回）。
- **数据匹配**：`build_data_v2.py` 新增 `join_allround_speed()`，给十项全能每行补 `tps`（上游 `cost.tps` **原值**，不改算、不跨行借用）、`i`（该模型在 AA 的**最高智能分**，同名多配置取最高档，与站内默认「每模型仅最高档」同口径）、`ai_e`／`ai_id`／`ai_n`／`ai_src`（命中的 AA 档位、行 id、名称、匹配方式），统计写回 `allround.counts.speed`。匹配顺序与 v2.19.1 开源标记一致：全名相同 > AA 侧带厂商前缀时尾词相同且厂商一致 > 全名是唯一一条 AA 名前缀且厂商一致；**歧义或未命中一律留 None，不补 0、不借用别的模型**。本快照 36 行中 34 行有速度、25 行命中智能分（name 23／tail 1／prefix 1）、可入图 23 点（起评 ≥30 后入图 20 点）。
- 子榜悬浮提示给出「AA 智能分（最高档 xx）· 平均速度 tok/s · 十项全能总分 · 参测 harness · 总 token」，点芯片回落到它匹配的那条 AA 行详情（`openModel` 认 `r<N>` 前缀）；子榜不适用思考档筛选（十项全能行的档位是 UP 主的 harness 档），面板口径说明写明「横轴取最高档，与本次实测档位未必同档」。

### 修复
- 子榜纵轴刻度只出纯数字、单位交给轴标题与数据标签（`y.fmt` 与 `y.valFmt` 拆开），避免「100 tok/s」这类刻度标签压住左侧竖排轴标题。

### 闸门
- TDD：先落红用例（`test_pipeline_v2.py` 新增 `TestAllroundSpeedJoin` 3 项 + `TestAllroundSpeedSnapshot` 1 项；`core.test.mjs` 新增 v2.20.0 源码契约 1 项；`validate_browser.mjs` 新增 11 项行为断言：默认仍是每任务时间、切换按钮存在且按压态正确、一键切到平均速度、入图点数与数据一致、坐标轴与口径说明、无内部滚动、悬浮提示、点芯片开 AA 详情、Esc 关闭、一键切回），确认红（core 38/39、pipeline 4 项红）后改实现；实现中暴露并修掉两个真问题：`panelId` 写成 `time` 导致 `renderChart` 拿到 null 面板、纵轴刻度带单位压住轴标题；另把 v2.19.0「时光机按图取源」那条契约断言从字面串改为意图断言（`tm: TM.rows` 仍在、不得出现 `tm: D.aa`）。全绿：core 39/39、pipeline 53/53、`test_timemachine` 36/36、`timemachine_build.py --check` 18 周一致、浏览器 **107 项断言**（console 0 错误）、9 视图几何审计 cross=0／tb=0、移动端 390 宽切换两态均无横向溢出。

## [v2.19.2] - 2026-12-24

### 变更
- **开源口径收紧：权重已公开可下载才算开源，承诺开源但权重未放不算。** 据此撤掉 v2.9.0 给 `MiniMax-M4` 加的 `OPEN_OVERRIDE`（当时口径是「承诺即算开源」），M4 回到 AA 模型页主源（12-23 快照 Proprietary；截至 12-22 Hugging Face 仍无 M4 权重仓库）；新增 `'glm 5.4': 1`（智谱 2026-12-23 23:49 官方开放 GLM-5.4 权重，AA 页快照未跟上；AA 页转 Open weights 后该条可删）。`Kimi K3.1 Pro`／`Kimi K3`／`MiniMax-M3` 保持开源（权重均已在 Hugging Face），`Qwen4 Max` 保持闭源。
- 开源前沿变化：M4（max 43.0）退出开源集，GLM-5.4（max 37.0／每任务 $6.62）进入；十项全能 36 行里 M4 转闭源、GLM-5.4 转开源，开源行数仍为 10。开源定源 `override 4／AA 模型页 106`，`open_conflicts` 0、`open_unresolved` 为空。

### 修复
- 时光机 12-06、12-13、12-20 三周的开源标记按「沿用站内口径」重算（`timemachine_build.py` 重建后 `--check` 18 周一致）；历史周的分数与成本原样不动。**已知局限**：时光机的开源标记沿用当前站内口径、不是当周事实——GLM-5.4 在 12-20 周显示为开源，而权重实际 12-23 才放出。

### 闸门
- TDD：先落三条红用例（`core.test.mjs` 源码契约：`OPEN_OVERRIDE` 不得含 `'minimax m4': 1`、须含 `'glm 5.4': 1`、源码须带 `2026-12-24`；`test_pipeline_v2.py` 数据契约：M4 → 0 且十项全能同步、GLM-5.4 → 1 且十项全能同步、K3.1 Pro 保持 1；`validate_browser.mjs` 行为断言：开源态不含 MiniMax-M4、含 GLM-5.4、线上数据 GLM-5.4 记为开源），确认红后改实现；旧口径断言（v2.9.0 的 `test_open_override_minimax_m4_m3`、v2.19.1 的十项全能 M4 断言）按新口径改写。全绿：core 38/38、pipeline 49/49、`test_timemachine` 36/36、`timemachine_build.py --check` 18 周一致、浏览器 96 项断言（console 0 错误）、9 视图几何审计 cross=0／tb=0、时光机冒烟 27/27。

## [v2.19.1] - 2026-12-24

### 修复
- **十项全能面板的「国产模型」「开源模型」开关点了没反应**：行数据缺 `cn`／`o` 字段（36 行全为 null），渲染层 `arPasses()` 只看厂商／国家／搜索，面板头还写着「本榜不适用…国产开源开关」。现在 `build_data_v2.py` 给每行补齐：国产取本榜上游 `region=cn`（与本榜「国家」筛选同口径）；开源优先取站内 AA 行已定源结果（同名；AA 侧带厂商前缀时尾词相同且厂商一致才算，如 `Hy4` ↔ `Tencent Hy4`），未命中再走 `is_open()` 定源链（override > AIHOT > Qwen Max/Plus 守卫 > 家族兜底）。`app.js` 的 `arPasses()` 增加 `state.cn`／`state.open` 两条判断；面板头改为「本榜不适用起评线 / 思考档 / 折算价 / 币种；搜索、厂商、国家、国产、开源筛选有效」。当前 36 行中国产 15 行、开源 10 行。
- 上游十项全能原始数据只有 `region`／`vendor`，没有开源字段，所以开源标记一律走站内定源，不自行推断：仅前缀相同的 `ERNIE 5.5 Flash`（AA 侧为 `ERNIE 5.5 Flash Preview`）不合并，按原链判为闭源。

### 闸门
- TDD：先落三条红用例（`core.test.mjs` 源码契约、`test_pipeline_v2.py` 数据契约、`validate_browser.mjs` 行为断言：打开国产只剩国产行、打开开源只剩开源行、关闭后恢复全量、面板头不再写「国产开源开关不适用」），再改实现；改完全绿——core 37/37、pipeline 46/46、`test_timemachine` 36/36、`timemachine_build.py --check` 18 周一致、浏览器 93 项断言（console 0 错误）、9 视图几何审计 cross=0／tb=0、时光机冒烟 27/27。

## [v2.19.0] - 2026-12-24

### 新增
- **斩杀镜时光机（只做第 1 榜「智能分 × 每任务成本」）**：「时光机」选项卡复用第 1 榜同一张图、同一套筛选与斩杀线清单，逐周回放 **2026-08-23 起 18 个周日**的 AA 榜单真实历史快照，外加「今天」共 19 个周芯片；默认落在最近历史周（12-20）。元信息给出该期存档时间、配置／有分／模型／≥30 分／有成本计数与中国、美国各自最高分及分差；历史行点开走时光机专用详情（「本期快照分数」「官方价格」「AA 实测速度与成本」与该期 Wayback 存档页外链），不污染主视图 `D.aa`。深链 `#tm`、`#tm-<周日>`（如 `#tm-2026-08-23`）、`#tm-today`。
- **时光机数据层**：`src/timemachine_fetch.py`（Wayback 抓取，24 档存档 `src/data/raw/timemachine/<ts>.html.gz` + `manifest.json`）→ `src/timemachine_build.py`（闸门 + 去重 → `timemachine/<周>.json` ×18 + `index.json`）；解析逻辑在 `src/timemachine_lib.py`，人工注记在 `src/data/timemachine_notes.json`（如 10-25 尖峰）。闸门：配置数 ≥250、有智能分 ≥60、有每任务成本 ≥30；去重键 `id → slug → name`（不用 `release.slug`）；按「带数值智能分的非弃用配置数 + 配置总数」判断某档是否完整。
- 新增 `src/test_timemachine.py`（36 项）；`core.test.mjs` 32→36 项（时光机契约）；`validate_browser.mjs` 65→88 项断言（含离线版时光机深链与 data URI 映射）。

### 修复
- **Wayback 时间戳格式化**：`timemachine_fetch.py` 对 14 位 ts 的小时／分钟下标原用 9:11／11:13（那是 16 位 stamp 的下标），产出 `2026-08-23 25:51 UTC`；改为 8:10／10:12 后 18 周 `captured` 就地修正（08-23 现为 `2026-08-23 02:55 UTC`、12-20 为 `2026-12-20 01:14 UTC`），重建周文件后 `--check` 18 周全部一致。
- **离线版体积**：旧 `build_offline.py` 对每处 `assets/...` 逐处内联，18 周数据下同一张 logo 出现 2731 次、离线版涨到 9066 KB；改为按行遮罩数据区（`^window\.__(?:DATA|TM)__\s*=\s*\{.*\};\s*$`），静态区仍逐处内联，数据区每个不同路径只内联一次写进 `window.__ASSETS__`，`app.js` 新增 `assetSrc()` 取用。离线版 2077 KB、0 缺失、映射 18 个数据区资源。
- **图表面板显隐**：`#panel-tm-chart` 此前永不 hidden，导致 `.panel:not([hidden])` 枚举在图像／视频类别下误判到时光机面板；改为随视图显隐（`setView` 置 `tmc.hidden = v !== 'tm'`，`setCat` 媒体分支置 hidden），模板初始即带 `hidden`。
- **CRLF 归一**：仓库 `core.autocrlf=true` 下，Python 文本模式重写会把源文件变成 CRLF，并静默改写已发布离线版（logo data URI 多出 `DQo=`）。`build_site_v2.py`／`build_offline.py` 改为 `newline=''` 读入并归一为 LF，**写出保持平台默认换行**（Windows CRLF／Linux LF，与各平台 git checkout 一致——强制 LF 会让「重建产物与入库文件逐字节一致」这条闸门在 Windows 上失败），`build_offline.py` 对 `.svg` 先 CRLF→LF 再 base64，使 data URI 与工作区换行无关；已发布 v2.18.2 离线版已 `git checkout` 逐字节恢复，v2.19.0 离线版 17 个 logo data URI 与已发布版完全一致（仅多 1 个历史周独有 logo）。`core.test.mjs` 相关断言改为换行符无关。

### 变更
- 版本位点 v2.19.0；`VIEWS` 增加 `tm`，新增 `parseHash` 支持 `#tm` / `#tm-<周日>` / `#tm-today`；`build_site_v2.py` 注入 `__TM_JSON__` 与 `__NTM__`；模板新增 `.tm-bar/.tm-weeks/.tm-chip/.tm-meta/.tm-notes` 样式与 `#f-maker{max-width:190px}`（工具条高度在 1490／1280 宽下稳定 67／68px）。
- README「看什么」表把两处仍写「美元」的横轴改为「默认人民币，可切美元」，与 v2.18.2 的 RMB 口径一致。

### 数据（18 周 Wayback 快照；今天档复用主视图数据）
| 周日 | 存档时间（UTC） | Wayback ts | 配置 | 有分 | 模型 | ≥30 分 | 有成本 | 中国最高 | 美国最高 | 分差 |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-08-23 | 2026-08-23 02:55 | 20260823025514 | 271 | 263 | 217 | 95 | 109 | Kimi K3（max）59.70 | Claude Opus 5（max）63.05 | 3.35 |
| 2026-08-30 | 2026-08-30 03:14 | 20260830031414 | 279 | 271 | 224 | 100 | 117 | Kimi K3（max）59.70 | Claude Opus 5（max）63.05 | 3.35 |
| 2026-09-06 | 2026-09-06 02:57 | 20260906025728 | 298 | 290 | 231 | 85 | 53 | Kimi K3（max）50.23 | Claude Fable 5.1（max）56.76 | 6.53 |
| 2026-09-13 | 2026-09-13 03:02 | 20260913030223 | 301 | 297 | 210 | 70 | 111 | GLM-5.3（max）44.86 | Claude Fable 5.1（max）53.37 | 8.51 |
| 2026-09-20 | 2026-09-20 03:02 | 20260920030217 | 272 | 268 | 214 | 58 | 96 | Qwen3.8 Max (0902) 45.42 | Claude Fable 5.1（max）53.35 | 7.93 |
| 2026-09-27 | 2026-09-27 03:02 | 20260927030228 | 269 | 265 | 208 | 59 | 102 | MiMo-V2.6-Pro 46.32 | Claude Opus 5.5（max）57.62 | 11.30 |
| 2026-10-04 | 2026-10-04 03:03 | 20261004030321 | 263 | 259 | 206 | 60 | 107 | MiMo-V2.6-Pro 46.32 | Claude Opus 5.5（max）57.62 | 11.30 |
| 2026-10-11 | 2026-10-11 01:02 | 20261011010254 | 267 | 262 | 205 | 66 | 113 | MiMo-V2.6-Pro 46.32 | Claude Opus 5.5（max）57.62 | 11.30 |
| 2026-10-18 | 2026-10-18 03:05 | 20261018030539 | 273 | 268 | 211 | 71 | 120 | MiMo-V2.6-Pro 46.32 | Claude Opus 5.5（max）57.62 | 11.30 |
| 2026-10-25 | 2026-10-25 01:02 | 20261025010259 | 272 | 266 | 212 | 70 | 117 | Kimi K3.1 Pro 55.09 | Claude Opus 5.5（max）57.62 | 2.53 |
| 2026-11-01 | 2026-11-01 01:03 | 20261101010321 | 275 | 86 | 42 | 43 | 81 | Kimi K3.1 Pro 46.00 | Gemini 4 Carbon（high）59.43 | 13.43 |
| 2026-11-08 | 2026-11-08 01:03 | 20261108010321 | 282 | 99 | 50 | 49 | 92 | Kimi K3.1 Pro 46.45 | Gemini 4 Carbon（high）60.03 | 13.58 |
| 2026-11-15 | 2026-11-15 08:18 | 20261115081836 | 290 | 113 | 58 | 55 | 105 | Kimi K3.1 Pro 46.45 | Claude Fable 5.2（max）64.56 | 18.11 |
| 2026-11-22 | 2026-11-22 01:03 | 20261122010336 | 288 | 126 | 69 | 57 | 110 | Kimi K3.1 Pro 46.45 | Claude Fable 5.2（max）64.56 | 18.11 |
| 2026-11-29 | 2026-11-29 01:05 | 20261129010554 | 292 | 127 | 70 | 58 | 112 | Kimi K3.1 Pro 46.55 | Claude Fable 5.2（max）64.77 | 18.22 |
| 2026-12-06 | 2026-12-06 01:03 | 20261206010336 | 293 | 127 | 74 | 61 | 111 | MiniMax-M4 46.70 | Claude Fable 5.2（max）64.77 | 18.07 |
| 2026-12-13 | 2026-12-13 01:05 | 20261213010528 | 301 | 140 | 78 | 70 | 121 | MiniMax-M4（max）46.70 | Claude Fable 5.2（max）64.77 | 18.07 |
| 2026-12-20 | 2026-12-20 01:14 | 20261220011406 | 309 | 94 | 41 | 61 | 92 | Kimi K3.1 Pro 43.06 | Claude Fable 5.2（max）61.62 | 18.56 |

「今天」档：配置 110／有智能分 110／有每任务成本 109／≥30 分 76；中国最高 MiniMax-M4（max）43.0、美国最高 Claude Opus 5.6（max）65.0，分差 22.0。

### 验收
- `node --test src/core.test.mjs` 36/36、`python -m unittest test_pipeline_v2` 45/45、`python -m unittest test_timemachine` 36/36、`python timemachine_build.py --check` 18 周一致、`node src/validate_browser.mjs` 88 项断言全过（console 零错误、版本位点 v2.19.0）、9 视图几何审计（cost/price/time/ttft/ttfat/fact/image/video/tm 全部 cross=0／tb=0、文档不超出视口、图表区无内部滚动）、时光机冒烟 27/27；离线版 2077 KB、静态内联 2 处、映射 18 个数据区资源、0 缺失。
- 本地 `timemachine` 分支提交后快进合并回 `main`；**未推送上线**（本轮范围为本地版）。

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
