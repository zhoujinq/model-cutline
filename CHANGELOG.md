# 更新日志 CHANGELOG

本文件记录 v2.15.1 起的版本变更；v2.15.0 及更早版本见 [README.md](README.md#版本)。版本号遵循语义化版本（SemVer）。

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
