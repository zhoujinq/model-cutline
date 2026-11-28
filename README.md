# 模型斩杀线 model-cutline

只用第三方评测机构自己实测的成绩，厂商自报分数不计。把「智能 × 成本」「评分 × 折算价」「智能 × 时间」画成帕累托阶梯斩杀线，**直接把线上的模型列出来**：这一档预算能买到的最高分，这一档智能能买到的最快速度。

- 项目预览：<https://zhoujinq.github.io/model-cutline/>
- 项目介绍（站内说明区）：<https://zhoujinq.github.io/model-cutline/#method>
- 代码仓库：<https://github.com/zhoujinq/model-cutline>
- 当前版本：**v2.0.0** ｜ 数据快照：2026-11-28 02:57 UTC（AA Intelligence Index **v5.0.2**）

## 看什么

| 图 | 横轴 | 纵轴 | 回答的问题 |
|---|---|---|---|
| 成本斩杀线 | 每任务成本（美元，对数） | AA 智能指数 | 同样的钱，谁更聪明 |
| 评分斩杀线 | 折算价（¥/百万 Token，对数） | AIHOT 评分 | 同样的分，谁更便宜 |
| 时间斩杀线 | AA 智能指数 | 每任务时间（分钟，对数） | 谁既聪明又快 |
| 首 Token | AA 智能指数 | TTFT（秒，对数） | 聪明的模型里谁响应快 |
| 首答案 | AA 智能指数 | TTFAT（秒，对数） | 等待花在思考还是排队 |

每张图＝按纵轴前 30 个配置 ∪ 全量数据的帕累托前沿；阶梯线横平竖直，右侧清单列出线上每个拐点配置；线外＝被支配（同预算有更高评分，或同评分有更低价格/更短时间）。另附可排序明细表、搜索、国产/开源筛选。

## 口径

- **AA 智能指数 / 每任务成本 / TTFT / TTFAT / 输出速度**：Artificial Analysis 统一实测（免费 API 中位数与每任务加权成本），厂商自报不计。
- **每任务时间**：AA 榜单页公开实测分钟数；仅公开集配置有值（本快照 54 条），无值不入时间图、不置前。
- **AIHOT 评分**：卡兹克 AIHOT 综合榜，只计第三方实测，各领域折算后按权重加总：编程 38%、科研 19%、专业办公 19%、知识问答 14%、真人盲选 10%（权重与折算归 AIHOT）。50 分为参照模型平均，每 15 分约一个标准差。
- **分差不到 3 分时，换一组评测可能换位。**
- **折算价**（默认本站口径，可切换）：

  | 口径 | 缓存 : 输入 : 输出 | 假设 |
  |---|---|---|
  | 本站（默认） | 80 : 13 : 7 | 日常办公 / 轻 Agent 混合 |
  | 综合 | 7 : 2 : 1 | AIHOT 综合 / 专业办公 |
  | 编程 | 97 : 2 : 1 | Agent 连续写代码 |
  | 科研 | 0 : 1 : 3 | 难题思考算输出 |
  | 知识问答 | 0 : 3 : 1 | 问答 / 创作 |

  公式 `(w缓存×缓存价 + w输入×输入价 + w输出×输出价) ÷ Σw`，价格取 AIHOT 同日人民币价。80:13:7 是本站自定义折中口径，**不是实测账单，也不是 AIHOT 官方比例**；7:2:1 可复现 AIHOT 榜原价（如 DeepSeek V4.1 Flash 1017 ≈ ¥0.61）。
- **收录粒度**：按配置（推理档 Max/Xhigh/Low 分开比），本快照 158 条有分配置 / 86 个模型；AIHOT 50 个模型。

## 复现与测试

```bash
AA_API_KEY=你的AA免费key python src/fetch_v2.py   # 抓 AA API + AA 榜单页 + AIHOT，gzip 落盘 src/data/raw/<快照>/
python src/build_data_v2.py                      # 合并 + 闸门校验 -> src/data/latest.json
python src/build_site_v2.py                      # 模板 + core.js + app.js + 数据 -> index.html
node --test src/core.test.mjs                    # 斩杀线/折算价/刻度 算法测试
cd src && python -m unittest test_pipeline_v2    # 解析器/合并/闸门测试
```

解析闸门：AA 榜单页 <50 行、AIHOT <40 行、榜单匹配率 <80%、API 有分配置 <100 任一触发即报错退出，**不静默空榜**（v1 事故复盘）。原始响应 gzip 随仓库保存，快照可复现。

## 目录

```
index.html              单文件站点（构建产物，GitHub Pages 直接服务）
assets/                 Maple Mono woff2（数字/等宽）
src/core.js             纯算法：帕累托、阶梯路径、折算价、前N、刻度
src/core.test.mjs       node:test 算法测试
src/app.js              渲染层：五图、清单、明细表、筛选、浮层
src/_template_v2.html   页面壳与暖纸视觉
src/fetch_v2.py         抓取（需 AA_API_KEY 环境变量）
src/build_data_v2.py    解析合并 + 闸门
src/test_pipeline_v2.py 解析器单元测试
src/build_site_v2.py    组装单文件（JSON 注入转义 </）
src/data/               latest.json + 版本化快照 + raw gzip
src/_template.html 等   v1 遗留脚本，仅参考
```

## 版本

- **v2.0.0**（2026-11-28）：数据升级 AA v5.0.2；五图固定呈现 + 每图「斩杀线上」清单；收录宇宙扩到 API 全量有分配置；重写管道加闸门与 23 项测试；修复空值置前、帕累托并列漏算、JSON 注入与转义；暖纸视觉、移动端横滑图表。
- v1.1.0：暖纸视觉重版（数据与口径未动）。
- v1.0.0：六指标切换单页站，85 条 AA 配置 + 30 条 AIHOT。

## 版权与声明

数据版权归 Artificial Analysis 与 AIHOT 所有；本站只做可视化与口径折算，不构成选型建议。折算价为假设用量下的估算，不是实测账单。