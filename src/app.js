/* 模型斩杀线 v2 · 渲染层：单屏选项卡视图（与 core.js 同模块拼接，无 import） */
const D = window.__DATA__;
const META = D.meta;
const FACT_META = META.factuality || {};
const state = { q: '', cn: false, open: false, pm: 'p80', view: 'cricket', minI: true, minScore: 30,
                maker: 'all', country: 'all', eff: 'all', topOnly: true, cur: 'cny', cat: 'llm',
                speed: false,
                bill: 'api',    // v2.23.0 订阅计价：api 默认；m20 = $20/月订阅折算价；m200 = $200/月订阅折算价
                ckDetails: false,
                ckView: 'table',    // v2.26.0 主榜视图：table=榜单（默认），cutline=斩杀线
                boardView: { cost: 'cutline', allround: 'cutline', price: 'cutline', fact: 'cutline', time: 'cutline', ttft: 'cutline', ttfat: 'cutline' },   // v2.27.0 第 2–8 榜视图，默认斩杀线
                boardSort: {},      // v2.27.0 第 2–8 榜「榜单」表格各自的排序
                filtersOpen: false, // v2.26.0 「更多筛选」默认收起   // v2.20.0 第 5 榜子榜：false=每任务时间，true=平均速度（十项全能 UP 主实测）
                sort: { k: 'i', dir: -1 } };
const AH = META.sources.aihot || {};
const AUDIT = META.robustness || {};
const AA_VERSION = (META.sources.aa_board || {}).index_version || '未标注';
const AA_INDEX = (AUDIT.aa || {}).index_sources || {};
const AA_PRIOR = new Set(AA_INDEX.prior_slugs || []);
const AA_LABEL = 'v' + AA_VERSION + (AA_PRIOR.size ? ' + v' + AA_INDEX.prior_version : '');
const aaVersion = slug => AA_PRIOR.has(slug) ? AA_INDEX.prior_version : AA_VERSION;
const AH_STALE = [AH.status, AUDIT.aihot_status].includes('stale/fallback');
const AH_DATE = AH.snapshot || AUDIT.aihot_snapshot || (AH_STALE ? '日期未知' : ckDate(META.stamp));
const AH_SOURCE = AH_STALE ? `AIHOT 抓取失败，沿用 ${AH_DATE} 快照（stale/fallback）` : `AIHOT 快照 ${AH_DATE}`;
const AA_I = new Map(bestPerModel(D.aa, modelKey, d => d.i).map(d => [modelKey(d), d.i]));

/* 厂商品牌分组（v2.4.0 下拉用品牌名：ChatGPT/智谱/Kimi/千问…；同厂别名合并） */
const MAKER = {
  OpenAI: ['openai', 'ChatGPT'], Anthropic: ['anthropic', 'Anthropic'], Google: ['google', 'Gemini'],
  DeepSeek: ['deepseek', 'DeepSeek'], 'Z AI': ['zai', '智谱'], 'Z.ai': ['zai', '智谱'],
  Kimi: ['moonshot', 'Kimi'], 'Moonshot AI': ['moonshot', 'Kimi'], Alibaba: ['alibaba', '千问'],
  MiniMax: ['minimax', 'MiniMax'], StepFun: ['stepfun', '阶跃'], Xiaomi: ['xiaomi', 'MiMo'],
  Tencent: ['tencent', '混元'], Baidu: ['baidu', '文心'], xAI: ['xai', 'Grok'], SpaceXAI: ['xai', 'Grok'],
  Meta: ['meta', 'Llama'], NVIDIA: ['nvidia', 'Nemotron'], IBM: ['ibm', 'Granite'],
  Mistral: ['mistral', 'Mistral'], Upstage: ['upstage', 'Solar'], InclusionAI: ['inclusionai', 'Ling'],
  ByteDance: ['bytedance', '豆包'], '01.AI': ['01ai', 'Yi']
};
const groupOf = c => (MAKER[c] || [nk(c) || 'other'])[0];
const labelOf = c => (MAKER[c] || [null, c])[1] || c;

/* v2.5.0 计价币种：默认人民币；AA 源美元、AIHOT 源人民币，按固定汇率 6.7 统一到所选币种 */
const curSym = () => CUR_SYM[state.cur];
const cv = (v, from) => convPrice(v, from, state.cur);
const moneyCur = (v, from) => num(v) ? curSym() + fmt.money(cv(v, from)) : '—';
const curName = () => state.cur === 'cny' ? '人民币' : '美元';
const curCode = () => state.cur === 'cny' ? 'RMB' : 'USD';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* v2.19.0 离线版资源映射：build_offline.py 把每个 logo 只内联一次放进 window.__ASSETS__，
   避免同一张 svg 在 18 周历史数据里被重复内联上千次（离线版从 9 MB 回到 2.8 MB）。线上无此映射时原样返回。 */
const assetSrc = p => (p && window.__ASSETS__ && window.__ASSETS__[p]) || p;

/* v2.9.0 指标英文名（与单位直接取 AA 榜单页官方表头，避免歧义）；中文名下的小灰字
   v2.18.1：带币种的英文名不再写死 USD，改为随工具条币种联动（默认人民币 → RMB） */
const EN = {
  i: 'AA-Intelligence Index', get ct() { return 'Cost per Task (' + curCode() + ')'; }, tpt: 'Time per Task (min)',
  ttft: 'Time to First Token (s)', ttfat: 'Time to First Answer Token (s)',
  sc: 'AIHOT Score', get pr() { return 'Blended Price (per 1M tokens, ' + curCode() + ')'; }, t: 'Output Speed (tok/s)',
  e2e: 'End-to-End (s)', cov: 'Evaluation Coverage',
  eloImg: 'AA Image Arena Elo', eloVid: 'AA Video Arena Elo',
  get imgPrice() { return 'Price per Image (' + curCode() + ')'; },
  get vidPrice() { return 'Price per Minute of Video (' + curCode() + ')'; },
  accuracy: 'SimpleQA Verified Accuracy (%)', omniAccuracy: 'AA-Omniscience Accuracy (%)',
  omniNet: 'AA-Omniscience Net Score'
};
const en = s => `<span class="en-sub">${esc(s)}</span>`;
/* v2.18.1：图表标题/坐标轴英文可写成函数，渲染时求值（用于随币种联动） */
const enOf = v => (typeof v === 'function' ? v() : (v || ''));

const CHARTS = [
  { id: 'cost', src: 'aa', title: '智能分 × 每任务成本', titleEn: () => 'AA-Intelligence Index × Cost per Task (' + curCode() + ')', tier: 'budget',
    x: { f: 'ct', better: 'low', log: true, label: () => `每任务成本（${curName()} · 对数刻度）`, en: () => 'Cost per Task (' + curCode() + ')', fmt: v => moneyCur(v, 'usd') },
    y: { f: 'i', better: 'high', log: false, label: 'AA 智能分', en: 'AA-Intelligence Index', fmt: fmt.score },
    sub: () => subscriptionAxisLead('cost', state.bill) + '。阶梯线右下方的配置被支配：同样的钱买不到更高的分。',
    good: { c: 'tl', t: '越左上越好', s: '更便宜 · 更聪明' } },
  { id: 'fact', src: 'fact', title: '事实准确率 × 每任务成本', titleEn: () => 'SimpleQA Verified Accuracy × Cost per Task (' + curCode() + ')', tier: 'budget',
    x: { f: 'ct', better: 'low', log: true, label: () => `每任务成本（${curName()} · 对数刻度）`, en: () => 'Cost per Task (' + curCode() + ')', fmt: v => moneyCur(v, 'usd') },
    y: { f: 'accuracy', better: 'high', log: false, label: '事实准确率（%）', en: 'SimpleQA Verified Accuracy (%)', fmt: v => fmt.score(v) + '%' },
    sub: () => 'Epoch SimpleQA Verified v' + ((FACT_META.epoch || {}).version || '未收录') + ' · 答对题数 ÷ 1,000；' + subscriptionAxisLead('fact', state.bill) + '，AA 智能分仅用于筛选与选最高档。同档连接，未参评不补 0；95% 为饱和提示。',
    good: { c: 'tl', t: '越左上越好', s: '更便宜 · 更准确' } },
  { id: 'price', src: 'aihot', title: 'AIHOT评分 × 折算价', titleEn: () => 'AIHOT Score × Blended Price (per 1M tokens, ' + curCode() + ')', tier: 'budget',
    x: { f: 'price', better: 'low', log: true, label: () => `折算价（${curSym()}/百万 Token · 对数刻度）`, en: () => 'Blended Price (per 1M tokens, ' + curCode() + ')', fmt: v => moneyCur(v, 'cny') },
    y: { f: 'sc', better: 'high', log: false, label: 'AIHOT评分', en: 'AIHOT Score', fmt: fmt.score },
    sub: () => `${AH_SOURCE}。折算价采用「${RATIOS[state.pm].label}」，按每百万 Token 估算。`,
    good: { c: 'tl', t: '越左上越好', s: '更便宜 · 分更高' } },
  { id: 'time', src: 'aa', title: '智能分 × 每任务时间', titleEn: 'AA-Intelligence Index × Time per Task (min)', tier: 'speed',
    x: { f: 'i', better: 'high', log: false, label: 'AA 智能分', en: 'AA-Intelligence Index', fmt: fmt.score },
    y: { f: 'tpt', better: 'low', log: true, label: '每任务时间（分钟 · 对数刻度）', en: 'Time per Task (min)', fmt: fmt.min },
    sub: '看谁既聪明又快：阶梯线左上方的配置被支配。每任务时间仅榜单页公开配置有实测。',
    good: { c: 'br', t: '越右下越好', s: '更聪明 · 更快' } },
  { id: 'ttft', src: 'aa', title: '智能分 × 首 Token 延迟', titleEn: 'AA-Intelligence Index × Time to First Token (s)', tier: 'speed',
    x: { f: 'i', better: 'high', log: false, label: 'AA 智能分', en: 'AA-Intelligence Index', fmt: fmt.score },
    y: { f: 'ttft', better: 'low', log: true, label: 'TTFT（秒 · 对数刻度）', en: 'Time to First Token (s)', fmt: fmt.sec },
    sub: '发请求到收到第一个 token，含排队、网络与输入处理——反映服务健不健康。',
    good: { c: 'br', t: '越右下越好', s: '更聪明 · 响应更快' } },
  { id: 'ttfat', src: 'aa', title: '智能分 × 首答案延迟', titleEn: 'AA-Intelligence Index × Time to First Answer Token (s)', tier: 'speed',
    x: { f: 'i', better: 'high', log: false, label: 'AA 智能分', en: 'AA-Intelligence Index', fmt: fmt.score },
    y: { f: 'ttfat', better: 'low', log: true, label: 'TTFAT（秒 · 对数刻度）', en: 'Time to First Answer Token (s)', fmt: fmt.sec },
    sub: '推理模型思考完才吐出首答案；和 TTFT 分开看，才知道等待花在思考还是排队。',
    good: { c: 'br', t: '越右下越好', s: '更聪明 · 首答案更快' } }
];

/* v2.20.0 第 5 榜子榜：智能分 × 平均速度。
   纵轴取「2 AI 十项全能」UP 主实测的平均速度（上游 cost.tps 原值，13 题合计口径，非本站 AA 口径）；
   横轴取该模型在 AA 的最高智能分（同名配置取最高档）——本次实测的 harness 档位未必同档，面板与提示都写明。
   与「每任务时间」共用第 5 榜面板，靠面板头按钮一键互换。 */
const SPEED = { id: 'speed', panelId: 'panel-time', src: 'allround', title: '智能分 × 平均速度',
  titleEn: 'AA-Intelligence Index × Average Speed (tok/s)', tier: 'speed', noEff: true, tierFmt: fmt.score,
  x: { f: 'i', better: 'high', log: false, label: 'AA 智能分', en: 'AA-Intelligence Index', fmt: fmt.score },
  y: { f: 'tps', better: 'high', log: true, label: '平均速度（tok/s · 对数刻度）', en: 'Average Speed (tok/s)', fmt: fmt.min, valFmt: v => fmt.min(v) + ' tok/s' },
  sub: () => (D.allround && D.allround.status)
    ? '十项全能上游缺失（' + D.allround.status + '）：' + (D.allround.error || '') + '；本子榜空态，不拿旧值补位。'
    : '纵轴＝十项全能 UP 主实测的平均速度（上游 cost.tps 原值，非 AA 口径）；横轴＝该模型在 AA 的最高智能分（同名取最高档，与本次实测档位未必同档）。未收录不入图、不补 0；不适用思考档。',
  good: { c: 'tr', t: '越右上越好', s: '更聪明 · 更快' } };

/* v2.23.0 订阅计价：只折算每任务成本图（第 1 榜、第 4 榜）；时光机保留当时的 API 每任务成本。 */
function costForBill(d, ch) {
  const v = d.ct;
  if (!ch) return v;   // v2.26.0：时光机的每任务成本同样跟随订阅档
  return subscriptionCost(v, d.c, state.bill);
}
function xval(d, ch) {
  // v2.26.0：折算价榜同样按订阅档倍率折算
  if (ch.id === 'price') { const v = blendPrice(d, state.pm); return v == null ? v : subscriptionCost(v, d.c, state.bill); }
  if (ch.x.f === 'ct') return costForBill(d, ch);
  return d[ch.x.f];
}
function yval(d, ch) { return d[ch.y.f]; }
/* v2.6.0 类别管道：图像/视频 Arena（Elo × 官方单价），无思考档/起评线概念 */
const MEDIA = {
  image: { id: 'image', src: 'image', title: '图像 Elo × 每张图价格', titleEn: () => 'AA Image Arena Elo × Price per Image (' + curCode() + ')', tier: 'budget',
    x: { f: 'price', better: 'low', log: true, label: () => `每张图价格（${curName()} · 对数刻度）`, en: () => 'Price per Image (' + curCode() + ')', fmt: v => moneyCur(v, 'usd') },
    y: { f: 'elo', better: 'high', log: false, label: 'AA 图像 Elo', en: 'AA Image Arena Elo', fmt: fmt.score },
    sub: 'AA Image Arena 人类盲投 Elo；价格按 AA 收录官方 API 价折算每张图（$/1k imgs ÷ 1000）。无 API 者不入图。',
    good: { c: 'tl', t: '越左上越好', s: '更便宜 · Elo 更高' } },
  video: { id: 'video', src: 'video', title: '视频 Elo × 每分钟视频价格', titleEn: () => 'AA Video Arena Elo × Price per Minute of Video (' + curCode() + ')', tier: 'budget',
    x: { f: 'price', better: 'low', log: true, label: () => `每分钟视频价格（${curName()} · 对数刻度）`, en: () => 'Price per Minute of Video (' + curCode() + ')', fmt: v => moneyCur(v, 'usd') },
    y: { f: 'elo', better: 'high', log: false, label: 'AA 视频 Elo', en: 'AA Video Arena Elo', fmt: fmt.score },
    sub: 'AA Video Arena 人类盲投 Elo；价格按 AA 收录官方 API 价（$/min 生成视频）。无 API 者不入图。',
    good: { c: 'tl', t: '越左上越好', s: '更便宜 · Elo 更高' } }
};
const isMedia = ch => ch && (ch.src === 'image' || ch.src === 'video');
function passes(d, ch) {
  if (isMedia(ch)) {   // 媒体类别只认厂商/国家/搜索；无 AA 智能分，起评线不适用
    if (state.maker !== 'all' && groupOf(d.c) !== state.maker) return false;
    if (state.country !== 'all' && (d.country || 'other') !== state.country) return false;
    if (state.q) {
      const q = state.q.toLowerCase();
      if (!((d.n || '').toLowerCase().includes(q) || (d.c || '').toLowerCase().includes(q) ||
            labelOf(d.c).toLowerCase().includes(q))) return false;
    }
    return true;
  }
  const i = num(d.i) ? d.i : AA_I.get(modelKey(d));
  // 任一收窄筛选开启时起评线让位筛选范围（沿用国产/开源的拍板逻辑）
  const scoped = state.cn || state.open || state.maker !== 'all' || state.country !== 'all' || state.eff !== 'all' || !!state.q;
  if (!gatePass(i, state.minI, scoped, state.minScore)) return false;
  if (state.cn && !d.cn) return false;
  if (state.open && !d.o) return false;
  if (state.maker !== 'all' && groupOf(d.c) !== state.maker) return false;
  if (state.country !== 'all' && (d.country || 'other') !== state.country) return false;
  if (state.eff !== 'all' && !(ch && ch.noEff) && (d.e || '') !== state.eff) return false;   // v2.20.0：十项全能行的档位是 UP 主的 harness 档，子榜不吃思考档筛选
  if (state.q) {
    const q = state.q.toLowerCase();
    if (!((d.n || '').toLowerCase().includes(q) || (d.c || '').toLowerCase().includes(q) ||
          labelOf(d.c).toLowerCase().includes(q))) return false;
  }
  return true;
}
function points(ch) {
  if (ch.src === 'cricketcut') return cricketCutlineRows();
  if (ch.src === 'arcut') return allroundCutlineRows();
  const src = { aa: D.aa, fact: D.facts || [], aihot: D.aihot, image: D.image || [], video: D.video || [],
                tm: TM.rows, allround: (D.allround && D.allround.models) || [] }[ch.src];   // v2.19.0：时光机按图取源，历史行不污染主视图的 D.aa
  let arr = src.filter(d => passes(d, ch)).map(d => ({ ...d, _x: xval(d, ch), _y: yval(d, ch) }))
            .filter(p => num(p._x) && num(p._y))
            .filter(p => (!ch.x.log || p._x > 0) && (!ch.y.log || p._y > 0));
  if ((ch.src === 'aa' || ch.src === 'fact' || ch.src === 'tm') && state.topOnly) {   // 默认每模型只留最高思考档；关掉开关则全档入图
    arr = bestPerModel(arr, p => nk(p.n) + '|' + nk(p.c), p => p.i);
  }
  return arr;
}

/* ---------- 坐标 ---------- */
/* v2.10.0：SVG 保持完整比例填满 .sheet；x 轴中英文均在 520 高的 viewBox 内，不再依赖面板滚动。 */
const W = 980, H = 520, ML = 66, MR = 48, MT = 18, MB = 58;
const IW = W - ML - MR, IH = H - MT - MB;
function scaleLog(vs) {
  const lo = Math.min(...vs) * 0.75, hi = Math.max(...vs) * 1.35;
  const a = Math.log10(lo), b = Math.log10(hi);
  return { lo, hi, ticks: logTicks(lo, hi), pos: v => (Math.log10(v) - a) / (b - a) };
}
function scaleLin(vs) {
  const mn = Math.min(...vs), mx = Math.max(...vs), pad = (mx - mn || 1) * 0.08;
  const lo = Math.max(0, mn - pad), hi = mx + pad;
  return { lo, hi, ticks: linTicks(lo, hi, 6), pos: v => (v - lo) / (hi - lo) };
}

function badges(d) {
  return (d.cn ? '<span class="badge cn">国产</span>' : '') + (d.o ? '<span class="badge o">开源</span>' : '') +
         (num(d.i) && d.i < state.minScore ? `<span class="badge low">&lt;${state.minScore}</span>` : '');
}

function renderChart(ch, animate) {
  const panel = document.getElementById(ch.panelId || (ch.id === 'tm' ? 'panel-tm-chart' : (isMedia(ch) ? 'panel-media' : 'panel-' + ch.id)));
  const pts = points(ch);
  const aux = ch.id === 'fact' ? '<button class="aux-open" id="aux-open" type="button">辅助测评</button>' : '';
  /* v2.20.0 第 5 榜面板头的子榜切换：每任务时间 ⇄ 平均速度（十项全能 UP 主实测 tok/s） */
  const modeSeg = (ch.id === 'time' || ch.id === 'speed')
    ? `<div class="seg seg-mode" id="time-mode" role="group" aria-label="第 5 榜纵轴口径">` +
      `<button type="button" data-mode="time" aria-pressed="${!state.speed}">每任务时间</button>` +
      `<button type="button" data-mode="speed" aria-pressed="${state.speed}">平均速度</button></div>` : '';
  let sub = typeof ch.sub === 'function' ? ch.sub() : ch.sub;
  if (ch.id === 'fact' && pts.length) {
    const maxAccuracy = Math.max(...pts.map(p => p._y));
    if (maxAccuracy >= 90) sub += ` 当前最高 ${fmt.score(maxAccuracy)}%，接近 95%：区分度下降。`;
  }
  const head = (aux || modeSeg) ? `<div class="chart-head chart-tools">${aux}${modeSeg}</div>` : '';
  if (!pts.length) {
    panel.innerHTML = head + `<div class="sheet"><svg viewBox="0 0 ${W} ${H}"><text x="${W / 2}" y="${H / 2}" text-anchor="middle" class="tick">当前筛选下没有可用数据；未收录不补 0</text></svg></div><aside class="front-list"></aside>`;
    return;
  }
  const top = topN(pts, p => p._y, ch.y.better === 'high' ? 'desc' : 'asc', 30);
  const fr = pareto(top.map(p => ({ ...p, x: p._x, y: p._y })), ch.x.better, ch.y.better);
  const frIds = new Set(fr.map(p => p._id));
  const shown = top;                        // 斩杀线只统计每榜前 30 个模型
  const sx = ch.x.log ? scaleLog(pts.map(p => p._x)) : scaleLin(pts.map(p => p._x));
  const sy = ch.id === 'fact' ? scaleLin(pts.map(p => p._y).concat(95)) : (ch.y.log ? scaleLog(pts.map(p => p._y)) : scaleLin(pts.map(p => p._y)));
  const X = v => ML + sx.pos(v) * IW;
  const Y = v => MT + (1 - sy.pos(v)) * IH;

  let g = `<rect x="${ML}" y="${MT}" width="${IW}" height="${IH}" fill="var(--accent-soft)" opacity=".38"/>`;
  sx.ticks.forEach(t => {
    g += `<line x1="${X(t)}" y1="${MT}" x2="${X(t)}" y2="${MT + IH}" class="grid-line"/>` +
         `<text x="${X(t)}" y="${MT + IH + 18}" text-anchor="middle" class="tick">${esc(ch.x.fmt(t))}</text>`;
  });
  sy.ticks.forEach(t => {
    g += `<line x1="${ML}" y1="${Y(t)}" x2="${ML + IW}" y2="${Y(t)}" class="grid-line"/>` +
         `<text x="${ML - 8}" y="${Y(t) + 3.5}" text-anchor="end" class="tick">${esc(ch.y.fmt(t))}</text>`;
  });
  const xLab = typeof ch.x.label === 'function' ? ch.x.label() : ch.x.label;
  g += `<text x="${ML + IW / 2}" y="${H - 25}" text-anchor="middle" class="axis-title">${esc(xLab)}</text>` +
       `<text x="${ML + IW / 2}" y="${H - 11}" text-anchor="middle" class="axis-en">${esc(enOf(ch.x.en))}</text>`;
  g += `<text transform="translate(12 ${MT + IH / 2}) rotate(-90)" text-anchor="middle" class="axis-title">${esc(ch.y.label)}</text>` +
       `<text transform="translate(26 ${MT + IH / 2}) rotate(-90)" text-anchor="middle" class="axis-en">${esc(enOf(ch.y.en))}</text>`;

  if (ch.id === 'fact' && sy.lo <= 95 && sy.hi >= 95) {
    const ry = Y(95);
    g += `<line x1="${ML}" y1="${ry}" x2="${ML + IW}" y2="${ry}" class="sat-line"/>` +
         `<text x="${ML + IW * 0.58}" y="${Math.max(MT + 12, ry - 7)}" text-anchor="middle" class="sat-label">95% 饱和提示 · 接近时看区分度与档位</text>`;
  }

  const path = stepPath(fr, X, Y, ML, ML + IW);
  g += `<path d="${path.head}" class="front-line"/><path d="${path.tail}" class="front-line"/>`;
  g += `<path d="${path.solid}" class="front-line" id="front-${ch.id}" stroke-dasharray="none"/>`;

  const valFmt = ch.y.valFmt || ch.y.fmt;   // v2.20.0：刻度只留数字（单位在轴标题），数据标签/清单可带单位
  const chip = (p, on) => {
    const s = on ? 34 : 18, r = on ? 10 : 6, cx = X(p._x), cy = Y(p._y);
    const low = num(p.i) && p.i < state.minScore;
    const inner = p.logo
      ? `<image href="${esc(assetSrc(p.logo))}" x="${cx - s * 0.32}" y="${cy - s * 0.32}" width="${s * 0.64}" height="${s * 0.64}" opacity="${on ? 1 : 0.5}"/>`
      : `<text x="${cx}" y="${cy + s * 0.17}" text-anchor="middle" class="mono-init" fill="${esc(safeColor(p.color))}" opacity="${on ? 1 : 0.6}">${esc((p.c || '?').slice(0, 1))}</text>`;
    return `<g class="chip${on ? ' front' : ''}" data-id="${esc(p._id)}" data-ch="${ch.id}" data-c="${esc(p.c)}" data-mk="${esc(groupOf(p.c))}" data-country="${esc(p.country || 'other')}" data-e="${esc(p.e || '')}" tabindex="0" role="button" ` +
           `aria-label="${esc(p.n)} ${esc(p.e || '')} ${esc(ch.x.fmt(p._x))} ${esc(valFmt(p._y))}">` +
           `<rect x="${cx - s / 2}" y="${cy - s / 2}" width="${s}" height="${s}" rx="${r}" fill="${p.logoDark ? 'var(--ink)' : 'var(--surface)'}" ` +
           `stroke="${on ? (low ? 'var(--danger)' : 'var(--accent)') : 'var(--line)'}" stroke-width="${on ? 2 : 1}" ${on && low ? 'stroke-dasharray="4 3"' : ''} opacity="${on ? 1 : 0.62}"/>` +
           inner + `</g>`;
  };
  shown.forEach(p => { g += chip(p, frIds.has(p._id)); });

  const scoreOf = p => (ch.id === 'fact' || ch.id === 'ckcut') ? p._y : ((ch.y.f === 'i' || ch.y.f === 'sc') ? p._y : p._x);
  const labeled = labelBins(fr, scoreOf, 2);
  const placed = [];
  const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  shown.forEach(p => {           // 芯片占位也参与碰撞，标签绝不压点
    const s = frIds.has(p._id) ? 34 : 18, cx = X(p._x), cy = Y(p._y);
    placed.push([cx - s / 2 - 2, cy - s / 2 - 2, cx + s / 2 + 2, cy + s / 2 + 2]);
  });
  const chipBox = p => { const s = 34, cx = X(p._x), cy = Y(p._y);
    return [cx - s / 2 - 2, cy - s / 2 - 2, cx + s / 2 + 2, cy + s / 2 + 2]; };
  /* 方向角标：锈红斜箭头+"越X越好"，放在"好"的那个角，并参与碰撞避让 */
  const gd = ch.good, tl = gd.c === 'tl', tr = gd.c === 'tr';
  const factTop = ch.id === 'fact' && tr;   // 仅右上方向角标移出绘图区；成本×准确率图与其他预算图一致放左上角
  const gx = tl ? ML : ML + IW, gy = (tl || tr) ? MT : MT + IH;
  const ax = gx + (tl ? 54 : -54), ay = factTop ? MT - 6 : gy + ((tl || tr) ? 54 : -54);
  const bx = gx + (tl ? 14 : -14), by = factTop ? MT - 34 : gy + ((tl || tr) ? 14 : -14);
  g += `<defs><marker id="ah-${ch.id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--danger)"/></marker></defs>` +
       `<line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="var(--danger)" stroke-width="2" marker-end="url(#ah-${ch.id})"/>`;
  const tx = tl ? ML + 64 : ML + IW - 64, anch = tl ? 'start' : 'end';
  const ty = factTop ? 14 : ((tl || tr) ? MT + 28 : MT + IH - 32);
  g += `<text x="${tx}" y="${ty}" text-anchor="${anch}" class="good-dir">${esc(gd.t)}</text>` +
       `<text x="${tx}" y="${ty + 16}" text-anchor="${anch}" class="good-sub">${esc(gd.s)}</text>`;
  placed.push([Math.min(ax, bx) - 5, Math.min(ay, by) - 5, Math.max(ax, bx) + 5, Math.max(ay, by) + 5]);
  placed.push(tl ? [tx - 2, ty - 14, tx + 104, ty + 22] : [tx - 106, ty - 14, tx + 2, ty + 22]);
  labeled.forEach(p => {
    const cx = X(p._x), cy = Y(p._y);
    const val = valFmt(p._y) + ' · ' + ch.x.fmt(p._x);
    const w = Math.max(p.n.length * 6.4, val.length * 6.0) + 10, h = 30;
    const cands = [
      [cx + 22, cy - h / 2, 'right'], [cx - 22 - w, cy - h / 2, 'left'],
      [cx - w / 2, cy - 52, 'above'], [cx - w / 2, cy + 22, 'below'],
      [cx - w / 2, cy - 84, 'above'], [cx - w / 2, cy + 54, 'below'],
      [cx + 22, cy - 46, 'right'], [cx - 22 - w, cy - 46, 'left'],
      [cx + 22, cy + 16, 'right'], [cx - 22 - w, cy + 16, 'left']
    ];
    for (const [x0, y0, side] of cands) {
      const box = [x0 - 2, y0 - 2, x0 + w + 2, y0 + h + 2];
      if (box[0] < ML - 6 || box[2] > W - 4 || box[1] < MT - 6 || box[3] > MT + IH + 6) continue;
      if (placed.some(b => hit(box, b))) continue;
      placed.push(box);
      const cb = chipBox(p);
      const lx = side === 'right' ? x0 : side === 'left' ? x0 + w : cx;
      const ly = side === 'above' ? y0 + h : side === 'below' ? y0 : cy;
      const ex = side === 'right' ? cb[2] : side === 'left' ? cb[0] : cx;
      const ey = side === 'above' ? cb[1] : side === 'below' ? cb[3] : cy;
      if (Math.abs(lx - ex) + Math.abs(ly - ey) > 26)
        g += `<line x1="${ex}" y1="${ey}" x2="${lx}" y2="${ly}" stroke="var(--muted)" stroke-width="1" opacity=".55" class="lead"/>`;
      const tx = side === 'left' ? x0 + w : side === 'right' ? x0 : cx;
      const anch = side === 'left' ? 'end' : side === 'right' ? 'start' : 'middle';
      g += `<text x="${tx}" y="${y0 + 12}" text-anchor="${anch}" class="flab">${esc(p.n)}</text>` +
           `<text x="${tx}" y="${y0 + 26}" text-anchor="${anch}" class="fval">${esc(val)}</text>`;
      break;
    }
  });

  /* 右侧清单：按 2 分档分组，档内列全部前沿配置 */
  const bins = new Map();
  fr.forEach(p => {
    const b = Math.floor(scoreOf(p) / 2);
    if (!bins.has(b)) bins.set(b, []);
    bins.get(b).push(p);
  });
  const tierHtml = [...bins.entries()].sort((a, b) => b[0] - a[0]).map(([b, list]) => {
    const best = list.reduce((m, p) => scoreOf(p) > scoreOf(m) ? p : m, list[0]);
    const gate = ch.tier === 'budget' ? '≤ ' + ch.x.fmt(best._x) : '≥ ' + ch.x.fmt(best._x);
    const items = list.sort((a, c) => scoreOf(c) - scoreOf(a)).map(p =>
      `<li data-id="${esc(p._id)}" tabindex="0" role="button" title="点击查看模型详情">${badges(p)}<span class="nm">${esc(p.n)}${p.e ? ' <span class="vv">' + esc(p.e) + '</span>' : ''}</span>` +
      `<span class="vv">${esc(valFmt(p._y))} · ${esc(ch.x.fmt(p._x))}</span></li>`).join('');
    const tierFmt = ch.tierFmt || ch.y.fmt;   // v2.20.0：分档标题用横轴（智能分）的格式，子榜纵轴带 tok/s 单位
    const tierTitle = ch.id === 'fact' ? tierFmt(scoreOf(best)) + ' 准确率档' : tierFmt(scoreOf(best)) + ' 分档';
    return `<div class="tier"><div class="tier-head"><span class="t">${esc(tierTitle)}</span>` +
           `<span class="v">${esc(gate)}</span></div><ul>${items}</ul></div>`;
  }).join('');

  const auditRows = ch.id === 'fact' ? (D.fact_audit || []) : [];
  const auditHtml = auditRows.length ? `<details class="fact-audit"><summary>未入图 / 未参评说明（${auditRows.length}）</summary>` +
    `<p>旧 task version 另排除 ${(FACT_META.version_exclusions || []).length} 条，绝不混排。</p><ul>` +
    auditRows.slice(0, 60).map(x => `<li><b>${esc(x.aa_model || x.epoch_model || '未匹配条目')}</b><span>${esc(x.reason)}</span></li>`).join('') +
    `</ul>${auditRows.length > 60 ? '<p>仅列前 60 条；完整原因见快照 fact_audit。</p>' : ''}</details>` : '';
  const qualityRule = ch.id === 'fact' ? '各档预算能买到的最高事实准确率' :
                      (ch.tier === 'budget' ? '各档预算能买到的最高分' : '各档智能分能买到的最快速度');
  panel.innerHTML = head +
    `<div class="sheet"><svg id="svg-${ch.id}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(ch.title)}散点与帕累托前沿">${g}</svg>` +
    `<div class="swipe-hint">窄屏可横向滑动图表</div></div>` +
    `<aside class="front-list"><h3>斩杀线上 ${fr.length} 个配置</h3>` + billModeTag(ch) +
    `<p class="rule">${qualityRule}；入图 ${shown.length} 个模型（每榜前 30${(ch.src === 'aa' || ch.src === 'fact' || ch.src === 'tm') ? (state.topOnly ? '、每模型仅最高思考档' : '、全思考档') : ''}），线外 ${shown.length - fr.length} 个被支配。</p>` +
    tierHtml + auditHtml + `</aside>`;

  if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const el = document.getElementById('front-' + ch.id);
    if (el && el.getTotalLength) {
    const len = el.getTotalLength();
    el.style.strokeDasharray = len;
    el.style.strokeDashoffset = len;
    el.getBoundingClientRect();
    el.style.transition = 'stroke-dashoffset 1.1s ease-out';
    el.style.strokeDashoffset = '0';
    }
  }
}

/* ---------- 全量榜单（AA 与 AIHOT 按模型名合并） ---------- */
const AIHOT_BY_NAME = new Map(bestPerModel(D.aihot, modelKey, d => d.sc).map(d => [modelKey(d), d]));
function tableRows() {
  const base = D.aa.filter(d => passes(d, null));
  const rows = (state.topOnly ? bestPerModel(base, d => nk(d.n) + '|' + nk(d.c), d => d.i) : base).map(d => {
    const a = AIHOT_BY_NAME.get(modelKey(d));
    return { ...d, ct: subscriptionCost(d.ct, d.c, state.bill), sc: a ? a.sc : null, pr: a && blendPrice(a, state.pm) != null ? subscriptionCost(blendPrice(a, state.pm), d.c, state.bill) : null,
             cn: d.cn || (a && a.cn), o: d.o || (a && a.o) };
  });
  const seen = new Set(rows.map(modelKey));
  D.aihot.filter(d => passes(d, null)).forEach(a => {
    if (seen.has(modelKey(a))) return;
    rows.push({ ...a, i: null, ct: null, tpt: null, ttft: null, ttfat: null, t: null,
                pr: blendPrice(a, state.pm) == null ? null : subscriptionCost(blendPrice(a, state.pm), a.c, state.bill) });
  });
  return rows;
}
function renderTable() {
  const st = state.sort;
  const rows = tableRows();
  const val = d => st.k === 'n' ? d.n : (st.k === 'e2e' ? d.t : d[st.k]);
  const sorted = [...rows].sort((a, b) => {
    const va = val(a), vb = val(b);
    const na = va == null || va === '', nb = vb == null || vb === '';
    if (na !== nb) return na ? 1 : -1;           // 空值永远排最后
    if (na && nb) return 0;
    const c = typeof va === 'string' ? va.localeCompare(vb, 'zh') : va - vb;
    return c * st.dir;
  });
  const cell = (d, k) => {
    if (k === 'n') return esc(d.n) + (d.e ? `<span class="eff">${esc(d.e)}</span>` : '') + ' ' + badges(d);
    if (k === 'pr') return num(d.pr) ? moneyCur(d.pr, 'cny') : '<span class="null">—</span>';
    if (k === 'ct') return num(d.ct) ? moneyCur(d.ct, 'usd') : '<span class="null">—</span>';
    if (k === 'tpt') return num(d.tpt) ? fmt.min(d.tpt) : '<span class="null">—</span>';
    if (k === 'ttft' || k === 'ttfat') return num(d[k]) ? fmt.sec(d[k]) : '<span class="null">—</span>';
    if (k === 'e2e') return num(d.t) ? fmt.min(d.t) : '<span class="null">—</span>';
    if (k === 'i' && num(d.i) && AA_PRIOR.has(d.slug)) return fmt.score(d.i) + ' <small>v' + esc(aaVersion(d.slug)) + '</small>';
    if (k === 'sc' || k === 'i') return num(d[k]) ? fmt.score(d[k]) : '<span class="null">—</span>';
    return esc(d[k]);
  };
  document.getElementById('tbody').innerHTML = sorted.map(d =>
    `<tr data-id="${esc(d._id)}" tabindex="0" role="button" title="点击查看模型详情">` + ['n', 'i', 'ct', 'tpt', 'sc', 'pr', 'ttft', 'ttfat', 'e2e'].map(k =>
      `<td class="${k === 'n' ? '' : 'num-c'}">${cell(d, k)}</td>`).join('') + '</tr>').join('');
  document.getElementById('tcount').textContent = `${sorted.length} 个配置（AA 与 AIHOT 合并）`;
  document.querySelectorAll('#tbl thead th').forEach(th => {
    const k = th.dataset.k;
    th.tabIndex = 0;
    th.setAttribute('aria-sort', st.k === k ? (st.dir === -1 ? 'descending' : 'ascending') : 'none');
    th.onclick = () => {
      if (st.k === k) st.dir = -st.dir; else { st.k = k; st.dir = -1; }
      renderTable();
    };
  });
}

/* ---------- 模型详情弹层（点芯片 / 右侧清单 / 榜单行；照 AIHOT 点按看详情的交互） ---------- */
const EV_LABEL = { code: '编程', agent: '智能体', eng: '工程', econ: '经济',
                   fin: '金融会计', med: '医疗健康', law: '法律', ops: '战略运营' };
/* v2.5.0 AIHOT 分类子分（权重来自卡兹克评分标准；真人盲选 10% 无独立公开页） */
const CATW = { coding: ['编程', 38], reasoning: ['科研', 19], professional: ['专业办公', 19], knowledge: ['知识问答', 14] };
const modal = document.getElementById('modal');
const mcard = document.getElementById('modal-card');
let lastFocus = null;
let lastModalId = null;
function openModel(id) {
  if (/^t\d{8}-\d{4}$/.test(String(id || ''))) {   // v2.19.0 时光机历史行（_id 形如 t20260823-0001）
    const t = TM.rows.find(x => x._id === id);
    if (t) { openTmModel(t); return; }
  }
  let a = D.aa.find(x => x._id === id);
  if (!a && /^r\d+$/.test(String(id || ''))) {   // v2.20.0 第 5 榜子榜：十项全能行（_id 形如 r12）回落到它匹配的那条 AA 行
    const r = ((D.allround && D.allround.models) || []).find(x => x._id === id);
    if (r && r.ai_id) a = D.aa.find(x => x._id === r.ai_id);
  }
  let fc = (D.facts || []).find(x => x._id === id || (a && x._id === 'f' + a._id));
  if (!a && fc) a = D.aa.find(x => x._id === fc._id.slice(1));
  if (a && !fc) fc = (D.facts || []).find(x => x._id === 'f' + a._id);
  const ah = a ? AIHOT_BY_NAME.get(modelKey(a)) : D.aihot.find(x => x._id === id);
  const md = (D.image || []).concat(D.video || []).find(x => x._id === id);
  const d = a || ah || md;
  if (!d) return;
  lastModalId = id;
  if (md) {   // v2.6.0 媒体类别弹层：Elo + 样本 + 官方单价 + 外链
    const sym = curSym();
    const plain = v => num(v) ? fmt.money(v) : '—';
    const cell = (k, v) => `<div class="m-cell"><span class="k">${k}</span><span class="v">${v}</span></div>`;
    const isImg = (D.image || []).some(x => x._id === id);
    let h = `<div class="m-head">` +
      (md.logo ? `<span class="m-logo${md.logoDark ? ' dark' : ''}"><img src="${esc(assetSrc(md.logo))}" alt=""></span>`
               : `<span class="m-logo"><span class="mono-init" style="color:${esc(safeColor(md.color))}">${esc((md.c || '?').slice(0, 1))}</span></span>`) +
      `<div><div class="m-name" id="m-name">${esc(md.n)}</div>` +
      `<div class="m-sub">${esc(md.c)}${md.rel ? ' · ' + esc(md.rel) + ' 上线' : ''} ${badges(md)}</div></div>` +
      `<button id="m-close" aria-label="关闭详情">×</button></div>`;
    h += `<div class="m-sec"><h4>权威榜单分数${en('Authoritative Leaderboard Scores')}</h4><div class="m-big">` +
      cell('AA ' + (isImg ? '图像' : '视频') + ' Elo' + en(isImg ? EN.eloImg : EN.eloVid), fmt.score(md.elo)) +
      cell('盲投样本' + en('Blind Votes'), md.samples == null ? '—' : esc(md.samples)) + `</div></div>`;
    h += `<div class="m-sec"><h4>官方价格（${curName()}）${en('Official Price (' + curCode() + ')')}</h4><div class="m-grid">` +
      cell((isImg ? '每张图 ' + sym + en(EN.imgPrice) : '每分钟视频 ' + sym + en(EN.vidPrice)), plain(cv(md.price, 'usd'))) + `</div>` +
      `<p class="m-note">AA 收录官方 API 价：图像 $/1k imgs ÷ 1000、视频 $/min；按固定汇率 1 美元 = 6.7 人民币折算为${curName()}。无 API 者显示 —。</p></div>`;
    const links = [];
    if (safeUrl(md.web)) links.push(`<a href="${esc(safeUrl(md.web))}" target="_blank" rel="noopener noreferrer">厂商官网</a>`);
    links.push(`<a href="https://artificialanalysis.ai/${isImg ? 'image' : 'video'}/leaderboard/${isImg ? 'text-to-image' : 'text-to-video'}" target="_blank" rel="noopener noreferrer">AA ${isImg ? '图像' : '视频'}榜</a>`);
    h += `<div class="m-sec"><h4>链接</h4><div class="m-links">${links.join('')}</div></div>`;
    h += `<p class="m-foot">快照 ${esc(META.stamp)} · <a href="#method" id="m-method">口径与数据来源</a> · Esc 或点遮罩关闭</p>`;
    mcard.innerHTML = h;
    if (modal.hidden) lastFocus = document.activeElement;
    modal.hidden = false;
    document.body.classList.add('modal-open');
    tip.hidden = true;
    document.getElementById('m-close').focus();
    return;
  }
  const usd = a && Array.isArray(a.pr) ? a.pr : null;
  const cell = (k, v) => `<div class="m-cell"><span class="k">${k}</span><span class="v">${v}</span></div>`;
  const money = (v, cur) => num(v) ? cur + fmt.money(v) : '—';
  const plain = v => num(v) ? fmt.money(v) : '—';   // 标签已带币种符号时用，避免 $$ 双符号
  const sym = curSym();
  let h = `<div class="m-head">` +
    (d.logo ? `<span class="m-logo${d.logoDark ? ' dark' : ''}"><img src="${esc(assetSrc(d.logo))}" alt=""></span>`
            : `<span class="m-logo"><span class="mono-init" style="color:${esc(safeColor(d.color))}">${esc((d.c || '?').slice(0, 1))}</span></span>`) +
    `<div><div class="m-name" id="m-name">${esc(d.n)}${d.e ? ' <span class="vv">' + esc(d.e) + '</span>' : ''}</div>` +
    `<div class="m-sub">${esc(d.c)}${d.rel ? ' · ' + esc(d.rel) + ' 上线' : ''} ${badges(d)}</div></div>` +
    `<button id="m-close" aria-label="关闭详情">×</button></div>`;
  h += `<div class="m-sec"><h4>官方价格（每百万 Token · ${curName()}）${en('Official Price (per 1M tokens · ' + curCode() + ')')}</h4><div class="m-grid">`;
  if (usd) h += cell('缓存命中 ' + sym + en('Cache Hit'), plain(cv(usd[0], 'usd'))) + cell('输入 ' + sym + en('Input'), plain(cv(usd[1], 'usd'))) +
                cell('输出 ' + sym + en('Output'), plain(cv(usd[2], 'usd'))) + (num(usd[3]) ? cell('缓存写入 ' + sym + en('Cache Write'), plain(cv(usd[3], 'usd'))) : '');
  if (ah) h += cell('缓存输入 ' + sym + en('Cache Input'), plain(cv(ah.cache, 'cny'))) + cell('输入 ' + sym + en('Input'), plain(cv(ah.inp, 'cny'))) + cell('输出 ' + sym + en('Output'), plain(cv(ah.out, 'cny')));
  if (!usd && !ah) h += cell('价格' + en('Price'), '未收录');
  h += `</div>` +
       (usd && ah ? `<p class="m-note">美元源为 AA 官方 API，人民币源为 AIHOT 收录的官方人民币价（${esc(AH_DATE)}）；按固定汇率 1 美元 = 6.7 人民币统一折算为${curName()}。</p>`
        : usd ? `<p class="m-note">美元源为 AA 官方 API；按固定汇率 1 美元 = 6.7 人民币折算为${curName()}。</p>`
        : ah ? `<p class="m-note">人民币源为 AIHOT 收录的官方人民币价（${esc(AH_DATE)}）；按固定汇率 1 美元 = 6.7 人民币折算为${curName()}。</p>` : '') + `</div>`;
  h += `<div class="m-sec"><h4>权威榜单分数${en('Authoritative Leaderboard Scores')}</h4><div class="m-big">`;
  if (a) h += cell('AA 智能分 v' + esc(aaVersion(a.slug)) + en(EN.i), fmt.score(a.i));
  if (ah) h += cell('AIHOT评分' + en(EN.sc), fmt.score(ah.sc)) + (ah.cov != null ? cell('评测覆盖' + en(EN.cov), esc(ah.cov) + ' 项') : '');
  if (fc) h += cell('事实准确率' + en(EN.accuracy), fmt.score(fc.accuracy) + '%') +
                cell('Epoch 档位' + en('Epoch Reasoning Effort'), esc(fc.epoch_effort || '未标档'));
  if (!a && !ah) h += cell('分数', '未收录');
  h += `</div>`;
  if (fc) h += `<p class="m-note">Epoch SimpleQA Verified v${esc(fc.epoch_version)} · 答对题数 ÷ 1,000；评测 ${esc(fc.epoch_date)}。${fc.join_rule === 'same-effort' ? 'AA 与 Epoch 同档连接。' : 'AA 未标档，取 Epoch 最高档并明示。'}</p>`;
  if (a && a.ev) {
    const bars = Object.entries(EV_LABEL).filter(([k]) => num(a.ev[k])).map(([k, lab]) =>
      `<div class="m-bar"><span>${lab}</span><span class="track"><span class="fill" style="width:${Math.max(2, Math.min(100, a.ev[k]))}%"></span></span><span class="v">${fmt.score(a.ev[k])}</span></div>`).join('');
    if (bars) h += bars + `<p class="m-note">子指数取自 AA 接口，更新时间可能早于智能分。</p>`;
  }
  h += `</div>`;
  if (ah && ah.cats) {
    const cb = Object.entries(CATW).filter(([k]) => num(ah.cats[k])).map(([k, [lab, w]]) =>
      `<div class="m-bar"><span>${lab} ${w}%</span><span class="track"><span class="fill" style="width:${Math.max(2, Math.min(100, ah.cats[k]))}%"></span></span><span class="v">${fmt.score(ah.cats[k])}</span></div>`).join('');
    if (cb) h += `<div class="m-sec"><h4>AIHOT 分类子分${en('AIHOT Category Sub-scores')}</h4>` + cb +
      `<p class="m-note">权重：编程 38%、科研 19%、专业办公 19%、知识问答 14%、真人盲选 10%（无独立公开页，未列）。子分与综合榜同快照。</p></div>`;
  }
  if (a) h += `<div class="m-sec"><h4>AA 实测速度与成本${en('AA Measured Speed & Cost')}</h4><div class="m-grid">` +
    cell('每任务成本' + en(EN.ct), moneyCur(subscriptionCost(a.ct, a.c, state.bill), 'usd')) + cell('每任务时间' + en(EN.tpt), num(a.tpt) ? fmt.min(a.tpt) + ' min' : '—') +
    cell('TTFT' + en(EN.ttft), num(a.ttft) ? fmt.sec(a.ttft) + ' s' : '—') + cell('TTFAT' + en(EN.ttfat), num(a.ttfat) ? fmt.sec(a.ttfat) + ' s' : '—') +
    cell('输出速度' + en(EN.t), num(a.t) ? fmt.min(a.t) + ' tok/s' : '—') + cell('端到端' + en(EN.e2e), num(a.e2e) ? fmt.sec(a.e2e) + ' s' : '—') +
    `</div></div>`;
  const links = [];
  if (safeUrl(d.web)) links.push(`<a href="${esc(safeUrl(d.web))}" target="_blank" rel="noopener noreferrer">厂商官网</a>`);
  if (a && a.slug) links.push(`<a href="https://artificialanalysis.ai/models/${esc(encodeURIComponent(a.slug))}" target="_blank" rel="noopener noreferrer">AA 模型页</a>`);
  if (ah && ah.slug) links.push(`<a href="https://aihot.news/leaderboard/${esc(encodeURIComponent(ah.slug))}" target="_blank" rel="noopener noreferrer">AIHOT 详情</a>`);
  if (fc) links.push(`<a href="https://epoch.ai/benchmarks/simple-qa-verified" target="_blank" rel="noopener noreferrer">Epoch 方法页</a>`);
  if (links.length) h += `<div class="m-sec"><h4>链接</h4><div class="m-links">${links.join('')}</div></div>`;
  h += `<p class="m-foot">快照 ${esc(META.stamp)} · <a href="#method" id="m-method">口径与数据来源</a> · Esc 或点遮罩关闭</p>`;
  mcard.innerHTML = h;
  if (modal.hidden) lastFocus = document.activeElement;
  modal.hidden = false;
  document.body.classList.add('modal-open');
  tip.hidden = true;
  document.getElementById('m-close').focus();
}
/* v2.19.0 时光机历史行详情：只展示该期存档里有的字段，不与今天的 AIHOT / Epoch 混排 */
function openTmModel(d) {
  const m = TM.meta || {};
  const cell = (k, v) => `<div class="m-cell"><span class="k">${k}</span><span class="v">${v}</span></div>`;
  const plain = v => num(v) ? fmt.money(v) : '—';
  const sym = curSym();
  const usd = Array.isArray(d.pr) ? d.pr : null;
  const when = TM.week === 'today' ? '今天（站内最新快照）' : (m.week || '') + ' 周日存档 ' + (m.captured || '');
  let h = `<div class="m-head">` +
    (d.logo ? `<span class="m-logo${d.logoDark ? ' dark' : ''}"><img src="${esc(assetSrc(d.logo))}" alt=""></span>`
            : `<span class="m-logo"><span class="mono-init" style="color:${esc(safeColor(d.color))}">${esc((d.c || '?').slice(0, 1))}</span></span>`) +
    `<div><div class="m-name" id="m-name">${esc(d.n)}${d.e ? ' <span class="vv">' + esc(d.e) + '</span>' : ''}</div>` +
    `<div class="m-sub">${esc(d.c)}${d.rel ? ' · ' + esc(d.rel) + ' 上线' : ''} ${badges(d)}</div></div>` +
    `<button id="m-close" aria-label="关闭详情">×</button></div>`;
  h += `<div class="m-sec"><h4>本期快照分数${en('Snapshot Scores')}</h4><div class="m-big">` +
    cell('AA 智能分' + en(EN.i), fmt.score(d.i)) +
    cell('每任务成本' + en(EN.ct), moneyCur(d.ct, 'usd')) +
    `</div><p class="m-note">${esc(when)}。${TM.week === 'today' ? '' : '历史页面未标注 AA 指数版本号，分数只在本期可比；'}原样展示，不做修正。</p></div>`;
  h += `<div class="m-sec"><h4>官方价格（每百万 Token · ${curName()}）${en('Official Price (per 1M tokens · ' + curCode() + ')')}</h4><div class="m-grid">`;
  if (usd && usd.some(num)) {
    h += cell('缓存命中 ' + sym + en('Cache Hit'), plain(cv(usd[0], 'usd'))) + cell('输入 ' + sym + en('Input'), plain(cv(usd[1], 'usd'))) +
         cell('输出 ' + sym + en('Output'), plain(cv(usd[2], 'usd'))) + (num(usd[3]) ? cell('缓存写入 ' + sym + en('Cache Write'), plain(cv(usd[3], 'usd'))) : '');
  } else h += cell('价格' + en('Price'), '该期存档未收录');
  h += `</div><p class="m-note">美元源为该期 AA 榜单页存档收录的官方 API 价；按固定汇率 1 美元 = 6.7 人民币折算为${curName()}。</p></div>`;
  h += `<div class="m-sec"><h4>AA 实测速度与成本${en('AA Measured Speed & Cost')}</h4><div class="m-grid">` +
    cell('每任务成本' + en(EN.ct), moneyCur(d.ct, 'usd')) + cell('每任务时间' + en(EN.tpt), num(d.tpt) ? fmt.min(d.tpt) + ' min' : '—') +
    cell('TTFT' + en(EN.ttft), num(d.ttft) ? fmt.sec(d.ttft) + ' s' : '—') + cell('TTFAT' + en(EN.ttfat), num(d.ttfat) ? fmt.sec(d.ttfat) + ' s' : '—') +
    cell('输出速度' + en(EN.t), num(d.t) ? fmt.min(d.t) + ' tok/s' : '—') +
    `</div></div>`;
  const links = [];
  if (safeUrl(d.web)) links.push(`<a href="${esc(safeUrl(d.web))}" target="_blank" rel="noopener noreferrer">厂商官网</a>`);
  if (d.slug) links.push(`<a href="https://artificialanalysis.ai/models/${esc(encodeURIComponent(d.slug))}" target="_blank" rel="noopener noreferrer">AA 模型页（今天）</a>`);
  if (safeUrl(m.url)) links.push(`<a href="${esc(safeUrl(m.url))}" target="_blank" rel="noopener noreferrer">该期 Wayback 存档页</a>`);
  if (links.length) h += `<div class="m-sec"><h4>链接</h4><div class="m-links">${links.join('')}</div></div>`;
  h += `<p class="m-foot">${esc(when)} · <a href="#method" id="m-method">口径与数据来源</a> · Esc 或点遮罩关闭</p>`;
  mcard.innerHTML = h;
  if (modal.hidden) lastFocus = document.activeElement;
  modal.hidden = false;
  document.body.classList.add('modal-open');
  lastModalId = d._id;   // 切币种时按同一行重算
  tip.hidden = true;
  document.getElementById('m-close').focus();
}
function openAux() {
  const pct = v => num(v) ? fmt.score(v) + '%' : '—';
  const hhem = [...(D.vectara || [])].sort((a, b) => a.n.localeCompare(b.n, 'en'));
  const omni = [...(D.omniscience || [])].sort((a, b) => a.n.localeCompare(b.n, 'en'));
  const hhemRows = rows => rows.map(x => `<tr><td>${esc(x.n)}</td><td>${pct(x.hallucination)}</td>` +
    `<td>${pct(x.answer)} ${x.low_answer ? '<span class="badge low">&lt;90% 警示</span>' : ''}</td>` +
    `<td>${pct(x.consistency)}</td><td>${num(x.avg_words) ? fmt.score(x.avg_words) : '—'}</td></tr>`).join('');
  const hhemMeta = FACT_META.vectara || {}, omniMeta = FACT_META.omniscience || {};
  let h = `<div class="m-head"><div><div class="m-name" id="m-name">辅助测评</div>` +
    `<div class="m-sub">三个口径分开展示 · 不合成指标 · 不与主图混排</div></div><button id="m-close" aria-label="关闭辅助测评">×</button></div>`;
  h += `<section class="aux-sec" id="aux-hhem"><h3>Vectara HHEM · 摘要忠实度</h3>` +
    `<p>现行 ${esc(hhemMeta.corpus || '7,700+')} 篇语料 / ${esc(hhemMeta.model || 'HHEM-2.3')} · 榜单日期 ${esc(hhemMeta.updated || '未收录')}${safeUrl(hhemMeta.url) ? ` · <a href="${esc(safeUrl(hhemMeta.url))}" target="_blank" rel="noopener noreferrer">官方原始榜</a>` : ''}</p>` +
    `<p>幻觉率 = 100 − 事实一致率，按被评测摘要计算；Answer Rate 是成功产出摘要的文档占比。两者必须同看，低回答率可能美化幻觉率。</p>` +
    `<p class="aux-warn">本站提示线：Answer Rate &lt;90%（只警示，不剔除、不改分）；按模型名排序，不做跨厂商名次。小模型与老模型可能优于旗舰，属正常现象。</p>`;
  if (hhem.length) h += `<input class="aux-search" id="hhem-q" type="search" placeholder="筛模型名…" aria-label="筛选 Vectara 模型">` +
    `<div class="aux-table-wrap"><table class="aux-table"><thead><tr><th>模型</th><th>幻觉率</th><th>Answer Rate</th><th>事实一致率</th><th>平均摘要词数</th></tr></thead><tbody id="hhem-body">${hhemRows(hhem)}</tbody></table></div>`;
  else h += `<div class="aux-empty">未收录或抓取失败；不使用旧表补位。</div>`;
  h += `</section>`;
  h += `<section class="aux-sec" id="aux-omni"><h3>AA-Omniscience${omni.length ? ' ' + esc(omniMeta.version || 'v1.1') : ''}</h3>` +
    `<p>Accuracy = 100 × 答对数 ÷ N；Net Score = 100 × (答对数 − 答错数) ÷ N。N 为当次评测题数；公开 300 题＋私密 2,700 题，重复评测后取均值。${safeUrl(omniMeta.url) ? ` <a href="${esc(safeUrl(omniMeta.url))}" target="_blank" rel="noopener noreferrer">AA 官方页</a>` : ''}</p>` +
    `<p>只展示 Accuracy 与 Net Score；Net Score 为负表示答错多于答对。按模型名排序，不与 Epoch / Vectara 合成或换算。</p>`;
  if (omni.length) h += `<div class="aux-table-wrap"><table class="aux-table"><thead><tr><th>模型</th><th>Accuracy</th><th>Net Score</th></tr></thead><tbody>` +
    omni.map(x => `<tr><td>${esc(x.n)}</td><td>${pct(x.accuracy)}</td><td>${num(x.net) ? fmt.score(x.net) : '—'}</td></tr>`).join('') + `</tbody></table></div>`;
  else h += `<div class="aux-empty">${omniMeta.status
    ? esc(omniMeta.status) + '：' + esc(omniMeta.error || '') + '不使用旧表补位，不展示其他版本或其他指标代替。'
    : '未收录或抓取失败；不展示其他版本或其他指标代替。'}</div>`;
  h += `</section><section class="aux-sec" id="aux-self"><h3>[自测] 厂商自测事实错误率</h3>` +
    `<div class="aux-empty">未收录：尚无可复核的原始发布与统一口径。response-level 与 claim-level 不混排，不与第三方同榜，不用于跨厂商排名。</div></section>`;
  h += `<p class="m-foot">快照 ${esc(META.stamp)} · Esc 或点遮罩关闭</p>`;
  if (modal.hidden) lastFocus = document.activeElement;
  mcard.innerHTML = h;
  modal.hidden = false;
  document.body.classList.add('modal-open');
  lastModalId = null;
  tip.hidden = true;
  const q = document.getElementById('hhem-q');
  if (q) q.addEventListener('input', () => {
    const needle = q.value.trim().toLowerCase();
    document.getElementById('hhem-body').innerHTML = hhemRows(hhem.filter(x => x.n.toLowerCase().includes(needle)));
  });
  document.getElementById('m-close').focus();
}
function closeModal() {
  modal.hidden = true;
  lastModalId = null;
  document.body.classList.remove('modal-open');
  if (lastFocus && document.contains(lastFocus) && lastFocus.focus) lastFocus.focus();
}
document.addEventListener('click', e => {
  const c = chipOf(e);
  if (c) { openModel(c.dataset.id); return; }
  const li = e.target.closest ? e.target.closest('.front-list li[data-id]') : null;
  if (li) { openModel(li.dataset.id); return; }
  const tr = e.target.closest ? e.target.closest('#tbody tr[data-id]') : null;
  if (tr) { openModel(tr.dataset.id); return; }
  if (e.target.closest && e.target.closest('#aux-open')) { openAux(); return; }
  if (e.target.closest && (e.target.closest('#m-close') || e.target.closest('#m-method') || e.target.classList.contains('modal-back'))) closeModal();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !modal.hidden) { closeModal(); return; }
  const c = chipOf(e);
  if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openModel(c.dataset.id); return; }
  if (e.key === 'Enter' || e.key === ' ') {
    const li = e.target.closest ? e.target.closest('.front-list li[data-id]') : null;
    if (li) { e.preventDefault(); openModel(li.dataset.id); return; }
    const tr = e.target.closest ? e.target.closest('#tbody tr[data-id]') : null;
    if (tr) { e.preventDefault(); openModel(tr.dataset.id); return; }
    const th = e.target.closest ? e.target.closest('#tbl thead th[data-k]') : null;
    if (th) { e.preventDefault(); th.click(); return; }
  }
  const tab = e.target.closest ? e.target.closest('.viewbar .vtab[role="tab"]') : null;
  if (tab && (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End')) {
    const tabs = [...document.querySelectorAll('.viewbar .vtab[role="tab"]')];
    const idx = tabs.indexOf(tab);
    if (idx >= 0) {
      e.preventDefault();
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1
        : (idx + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      tabs[next].focus();
      tabs[next].click();
    }
  }
});

/* ---------- 提示浮层 ---------- */
const tip = document.getElementById('tip');
function showTip(node) {
  const ch = CHARTS.find(c => c.id === node.dataset.ch) || MEDIA[node.dataset.ch] ||
             (node.dataset.ch === 'tm' ? TMCH : null) || (node.dataset.ch === 'speed' ? SPEED : null) ||
             (node.dataset.ch === 'ckcut' ? CKCUT : null) || (node.dataset.ch === 'arcut' ? ARCUT : null);   // v2.27.0：主榜与十项全能斩杀线也要有悬停提示
  if (!ch) return;
  const src = ch.src === 'aa' ? D.aa : ch.src === 'fact' ? (D.facts || []) :
              ch.src === 'aihot' ? D.aihot : ch.src === 'tm' ? TM.rows :
              ch.src === 'allround' ? ((D.allround && D.allround.models) || []) : (D[ch.src] || []);
  const d = (ch.src === 'cricketcut' || ch.src === 'arcut')
    ? (ch.src === 'cricketcut' ? cricketCutlineRows() : allroundCutlineRows()).find(x => x._id === node.dataset.id)
    : src.find(x => x._id === node.dataset.id);
  if (!d) return;
  const line = (k, v) => `<dt>${k}</dt><dd>${esc(v)}</dd>`;
  const effTxt = d.e || d.effort || '';   // v2.20.0：十项全能行的档位在 effort 字段
  let h = `<div class="t-name">${esc(d.n)}${effTxt ? ' · ' + esc(effTxt) : ''}</div>` +
          `<div class="t-eff">${esc(d.c)}</div><dl>`;
  if (ch.src === 'cricketcut') {
    h += line('综合评分（作者主观评分）', Number(d._y).toFixed(2)) +
         line('93:6:1 折算价' + (state.bill !== 'api' ? '（' + subscriptionModeLabel(state.bill) + '）' : ''), moneyCur(d._x, 'cny')) +
         line('上线日期', d.rel || '—');
  } else if (ch.src === 'arcut') {
    h += line('AI 十项全能总分', fmt.score(d._y)) +
         line('93:6:1 折算价' + (state.bill !== 'api' ? '（' + subscriptionModeLabel(state.bill) + '）' : ''), moneyCur(d._x, 'cny')) +
         line('上线日期', d.rel || d.tested || '—');
  } else if (ch.src === 'aa' || ch.src === 'tm') {
    h += line('智能分' + en(EN.i), fmt.score(d.i)) +
         line('每任务成本' + en(EN.ct), moneyCur(costForBill(d, ch), 'usd')) +
         line('每任务时间' + en(EN.tpt), num(d.tpt) ? fmt.min(d.tpt) + ' min' : '—') +
         line('TTFT / TTFAT' + en('Time to First Token / First Answer Token (s)'), (num(d.ttft) ? fmt.sec(d.ttft) : '—') + ' / ' + (num(d.ttfat) ? fmt.sec(d.ttfat) : '—') + ' s') +
         line('输出速度' + en(EN.t), num(d.t) ? fmt.min(d.t) + ' tok/s' : '—') +
         (ch.src === 'tm' ? line('快照周' + en('Snapshot Week'), TM.week === 'today' ? '今天' : TM.week) : '');
  } else if (ch.src === 'fact') {
    h += line('事实准确率' + en(EN.accuracy), fmt.score(d.accuracy) + '%') +
         line('每任务成本' + en(EN.ct), moneyCur(costForBill(d, ch), 'usd')) +
         line('AA 智能分（仅筛选）' + en(EN.i), fmt.score(d.i)) +
         line('Epoch 档位' + en('Epoch Reasoning Effort'), d.epoch_effort || '未标档') +
         line('连接规则' + en('Cross-source Join Rule'), d.join_rule === 'same-effort' ? 'AA / Epoch 同档' : 'AA 未标档 → Epoch 最高档') +
         line('Epoch 版本 / 日期' + en('Task Version / Evaluation Date'), 'v' + d.epoch_version + ' / ' + String(d.epoch_date || '—').slice(0, 10));
  } else if (isMedia(ch)) {
    h += line((ch.src === 'image' ? '图像' : '视频') + ' Elo' + en(ch.src === 'image' ? EN.eloImg : EN.eloVid), fmt.score(d.elo)) +
         line('盲投样本' + en('Blind Votes'), d.samples == null ? '—' : d.samples) +
         line((ch.src === 'image' ? '每张图价格' : '每分钟视频价格') + en(ch.src === 'image' ? EN.imgPrice : EN.vidPrice), moneyCur(d.price, 'usd'));
  } else if (ch.src === 'allround') {
    h += line('AA 智能分' + en(EN.i), num(d.i) ? fmt.score(d.i) + (d.ai_e ? '（最高档 ' + d.ai_e + '）' : '') : '—') +
         line('平均速度' + en('Average Speed (tok/s)'), num(d.tps) ? fmt.min(d.tps) + ' tok/s' : '—') +
         line('十项全能总分' + en('AI Decathlon Total'), num(d.total) ? fmt.score(d.total) : '—') +
         line('参测 harness' + en('Harness'), d.agent || '—') +
         line('总 token' + en('Total Tokens'), d.cost && num(d.cost.tokens) ? (d.cost.tokens / 1e6).toFixed(1) + 'M' : '—');
  } else {
    h += line('AIHOT评分' + en(EN.sc), fmt.score(d.sc)) +
         line('缓存/输入/输出' + en('Cache / Input / Output'), moneyCur(d.cache, 'cny') + ' / ' + moneyCur(d.inp, 'cny') + ' / ' + moneyCur(d.out, 'cny')) +
         line('折算价（' + RATIOS[state.pm].label + '）' + en(EN.pr), moneyCur(blendPrice(d, state.pm) == null ? null : subscriptionCost(blendPrice(d, state.pm), d.c, state.bill), 'cny')) +
         line('评测覆盖' + en(EN.cov), d.cov == null ? '—' : d.cov + ' 项');
  }
  if (ch.src !== 'cricketcut' && ch.src !== 'arcut' && !isMedia(ch)) h += line('上线日期', d.rel || '—');
  tip.innerHTML = h + '</dl>';
  tip.hidden = false;
  const r = node.getBoundingClientRect();
  const tw = tip.offsetWidth, thh = tip.offsetHeight;
  let x = r.left + r.width / 2 - tw / 2, y = r.top - thh - 10;
  x = Math.max(8, Math.min(innerWidth - tw - 8, x));
  if (y < 8) y = r.bottom + 10;
  y = Math.max(8, Math.min(innerHeight - thh - 8, y));
  tip.style.left = x + 'px'; tip.style.top = y + 'px';
}
const chipOf = e => (e.target.closest ? e.target.closest('g.chip, tr.tm-row') : null);   // v2.28.0：早期周没有每任务成本时的排名表行也支持悬停与点开详情
document.addEventListener('mouseover', e => { const c = chipOf(e); if (c) showTip(c); });
document.addEventListener('mouseout', e => { if (chipOf(e)) tip.hidden = true; });
document.addEventListener('focusin', e => { const c = chipOf(e); if (c) showTip(c); });
document.addEventListener('focusout', e => { if (chipOf(e)) tip.hidden = true; });

/* ---------- v2.18.0 AI 十项全能（AI Decathlon）：第 2 榜，非帕累托，按排名原样展示 ---------- */
const AR = D.allround || { models: [], categories: [], tasks: [], counts: {} };
const arState = { id: null };
/* 零分类型标签与释义取自上游站点 i18n（website/topics/decathlon/src/i18n/zh/zeros.json），未收录的代码原样显示 */
const AR_KIND = { none: '未交付', crash: '跑不起来', wrong: '结果不对', slow: '未达门槛', rule: '违反规定', other: '其他' };
const AR_KIND_NOTE = { none: '没写出答案或作品，或只交了空壳、草稿', crash: '交了，但编译失败、崩溃、超时或启动卡死',
  wrong: '能运行，但输出错误，没有一项判对', slow: '结果对，但没达到计分门槛',
  rule: '用了题目禁止的工具或做法', other: '原因见评分员备注' };
const arPasses = d => {
  if (state.cn && !d.cn) return false;      // v2.19.1：国产/开源开关在本面板生效
  if (state.open && !d.o) return false;
  if (state.maker !== 'all' && groupOf(d.c) !== state.maker) return false;
  if (state.country !== 'all' && (d.country || 'other') !== state.country) return false;
  if (state.q) {
    const q = state.q.toLowerCase();
    if (!((d.n || '').toLowerCase().includes(q) || (d.c || '').toLowerCase().includes(q) ||
          labelOf(d.c).toLowerCase().includes(q))) return false;
  }
  return true;
};
const arVal = v => (num(v) ? fmt.score(v) : '—');
const arMoney = v => (!num(v) ? '—' : v >= 1000 ? v.toFixed(0) : v >= 100 ? v.toFixed(1) : v.toFixed(2));
const arBar = (label, v, tip) =>
  `<div class="ar-bar"${tip ? ` title="${esc(tip)}"` : ''}><span class="lb">${esc(label)}</span>` +
  `<span class="track"><span class="fill" style="width:${num(v) ? Math.max(0, Math.min(100, v)) : 0}%"></span></span>` +
  `<span class="v">${arVal(v)}</span></div>`;
function arDetail(d) {
  const cats = (AR.categories || []).map(c => arBar(c.short || c.name || c.key, d.cats ? d.cats[c.key] : null, c.brief)).join('');
  const tasks = (AR.tasks || []).map(t => arBar(t.short || t.key, d.tasks ? d.tasks[t.key] : null,
    [t.brief, t.min ? '限时 ' + t.min + ' 分钟' : '', t.kind === 'design' ? '主动设计题' : (t.kind === 'standard' ? '标准评判题' : '')].filter(Boolean).join(' · '))).join('');
  const kv = [];
  if (d.agent) kv.push(['参测 harness', d.agent + (d.effort ? ' · ' + d.effort : '')]);
  if (d.tested) kv.push(['测试日期', d.tested]);
  if (d.rel) kv.push(['模型发布', d.rel]);
  if (num(d.done)) kv.push(['完成题数', d.done + ' / ' + ((AR.tasks || []).length || 13)]);
  const kinds = d.kinds || {};
  if (num(kinds.standard)) kv.push(['标准题均分', fmt.score(kinds.standard)]);
  if (num(kinds.design)) kv.push(['设计题均分', fmt.score(kinds.design)]);
  const zeros = (d.zeros || []).map(z => {
    const t = (AR.tasks || []).find(x => x.key === z.t);
    const kind = z.kind ? (AR_KIND[z.kind] || z.kind) : '';
    const note = z.kind ? (AR_KIND_NOTE[z.kind] || '') : '';
    return `<div class="ar-zero"><div class="t">${esc((t && (t.short || t.key)) || z.t)} · 0 分${kind ? '（' + esc(kind) + '）' : ''}</div>` +
           `<div class="r"${note ? ` title="${esc(note)}"` : ''}>${esc(z.zh || '上游未记录原因')}</div></div>`;
  }).join('');
  const c = d.cost || {}, costRows = [];
  const notes = (d.notes || []).map(n => {   // v2.18.1：上游 task_info 标注（手动补分来源 / 评分员异常说明）原样展示
    const t = (AR.tasks || []).find(x => x.key === n.t);
    const parts = [];
    if (n.source) parts.push('来源 ' + n.source);
    (n.anomalies || []).forEach(a => parts.push(a));
    return `<div class="ar-zero"><div class="t">${esc((t && (t.short || t.key)) || n.t)} · 上游标注</div>` +
           `<div class="r">${esc(parts.join('；') || '（上游未附文字说明）')}</div></div>`;
  }).join('');
  if (num(c.cny)) costRows.push(['订阅额度折算', '¥' + arMoney(c.cny)]);
  if (num(c.api_usd)) costRows.push(['按 API 价折算（美元）', '$' + arMoney(c.api_usd)]);
  if (num(c.tokens)) costRows.push(['总 token', (c.tokens / 1e6).toFixed(1) + 'M']);
  if (num(c.tps)) costRows.push(['平均速度', fmt.score(c.tps) + ' tok/s']);
  if (c.plan) costRows.push(['订阅套餐', c.plan]);
  const dl = rows => `<dl class="ar-kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
  return `<h3>${esc(d.n)}</h3>
    <p class="rule">${esc(d.c)} · 总分 <b class="num">${arVal(d.total)}</b>${d.rank ? ' · 第 ' + esc(d.rank) + ' 名' : ''}${d.status && d.status !== 'ranked' ? ' · ' + esc(d.status) : ''}</p>
    ${kv.length ? dl(kv) : ''}
    <div class="ar-sec"><h4>十类分项（各占 10%）</h4>${cats}</div>
    <div class="ar-sec"><h4>十三题分项</h4>${tasks}</div>
    ${notes ? `<div class="ar-sec"><h4>上游标注（评分员备注）</h4>${notes}</div>` : ''}
    ${zeros ? `<div class="ar-sec"><h4>零分 / 拒答原因</h4>${zeros}</div>` : ''}
    ${costRows.length ? `<div class="ar-sec"><h4>UP 主实测成本（非本站 AA 口径）</h4>${dl(costRows)}</div>` : ''}
    <p class="ar-note">口径：13 题 / 10 类各占 10%；7 道标准题由 GPT 6.1 Sol 判分，6 道主动设计题由 Sol 打分并建议 Claude Opus 5.5 独立实评后取平均。UP 主自述：仅供娱乐，不衡量模型综合能力。</p>`;
}
function renderAllround() {
  const panel = document.getElementById('panel-allround');
  if (!panel) return;
  if (AR.status) {   // 上游缺失：空态说明，绝不拿旧值补位
    panel.innerHTML = `
      <div class="aux-empty">${esc(AR.error || '上游数据缺失，本周不展示；不拿旧值补位。')}</div>`;
    return;
  }
  const rows = (AR.models || []).filter(arPasses);
  const ranked = rows.filter(d => num(d.total)).sort((a, b) => (a.rank || 999) - (b.rank || 999));
  const testing = rows.filter(d => !num(d.total));
  if (!arState.id || !rows.some(d => d.id === arState.id)) arState.id = ranked.length ? ranked[0].id : null;
  const cur = rows.find(d => d.id === arState.id) || null;
  const head = '';
  const rowHtml = d => {
    const sel = d.id === arState.id;
    const logo = d.logo
      ? `<span class="ar-logo${d.logoDark ? ' dark' : ''}"><img src="${esc(assetSrc(d.logo))}" alt=""></span>`
      : `<span class="ar-logo"><span class="mono-init">${esc((d.c || '?').slice(0, 1))}</span></span>`;
    const meta = [d.c, d.agent, d.effort].filter(Boolean).join(' · ');
    const zn = (d.zeros || []).length;
    return `<button type="button" class="ar-row${sel ? ' on' : ''}" data-id="${esc(d.id)}" aria-pressed="${sel}">` +
      `<span class="ar-rank num">${esc(d.rank || '—')}</span>${logo}` +
      `<span class="ar-name">${esc(d.n)}` +
      `${zn ? `<span class="ar-zbadge" title="该模型有 ${zn} 道题 0 分，点开看原因">${zn} 个 0 分</span>` : ''}` +
      `<span class="ar-meta">${esc(meta)}</span></span>` +
      `<span class="ar-track"><span class="ar-fill" style="width:${Math.max(0, Math.min(100, d.total))}%"></span></span>` +
      `<span class="ar-val num">${fmt.score(d.total)}</span></button>`;
  };
  const list = ranked.map(rowHtml).join('') +
    (testing.length ? `<div class="ar-testing">测试中（未计分）：${testing.map(d => esc(d.n)).join('、')}</div>` : '');
  panel.innerHTML = head +
    `<div class="sheet"><div class="ar-list">${list || '<div class="ar-testing">当前筛选下没有模型。</div>'}</div></div>` +
    `<div class="front-list">${cur ? arDetail(cur) : '<p class="rule">当前筛选下没有模型。</p>'}</div>`;
}
/* v2.20.0 第 5 榜子榜切换：面板头按钮在「每任务时间」与「平均速度」之间互换，只重画这一张面板 */
document.getElementById('panel-time').addEventListener('click', e => {
  const b = e.target.closest ? e.target.closest('#time-mode [data-mode]') : null;
  if (!b) return;
  const want = b.dataset.mode === 'speed';
  if (state.speed === want) return;
  state.speed = want;
  if (boardMode('time') === 'table') renderBoardTable('time');
  else renderChart(state.speed ? SPEED : CHARTS.find(c => c.id === 'time'), false);
});
document.getElementById('panel-allround').addEventListener('click', e => {
  const b = e.target.closest ? e.target.closest('.ar-row') : null;
  if (!b) return;
  arState.id = b.dataset.id;
  renderAllround();
});

/* ---------- v2.19.0 斩杀镜时光机：每周一档历史快照（只做第 1 榜「智能分 × 每任务成本」） ---------- */
const TMX = window.__TM__ || { index: [], weeks: {} };
const TM = { week: 'today', rows: [], meta: {}, list: [] };
TM.list = (TMX.index || []).map(w => ({ week: w.week, captured: w.captured, diff_days: w.diff_days, file: w.file }))
  .concat([{ week: 'today', captured: '', diff_days: 0 }]);
TM.week = TM.list.length > 1 ? TM.list[TM.list.length - 2].week : (TM.list[0] ? TM.list[0].week : 'today');   // 默认打开最近一个历史周
const round2 = v => Math.round(v * 100) / 100;
const tmStamp = s => (s && String(s).length >= 13)
  ? `${String(s).slice(0, 4)}-${String(s).slice(4, 6)}-${String(s).slice(6, 8)} ${String(s).slice(9, 11)}:${String(s).slice(11, 13)} UTC`
  : String(s || '');
/* 「今天」不落周文件，直接复用站内最新快照 D.aa（与第 1 榜同一份数据） */
function tmToday() {
  const rows = D.aa;
  const best = cc => {
    const p = rows.filter(r => (r.country || 'other') === cc && num(r.i));
    if (!p.length) return null;
    const b = p.reduce((m, x) => x.i > m.i ? x : m, p[0]);
    return { n: b.n, e: b.e, c: b.c, i: round2(b.i), ct: b.ct };
  };
  const cn = best('cn'), us = best('us');
  const iv = ((META.sources || {}).aa_board || {}).index_version;
  return {
    meta: {
      week: 'today', ts: META.stamp, captured: tmStamp(META.stamp), diff_days: 0, url: null, index_version: iv || null,
      counts: { population: rows.length, rows: rows.length,
                models: new Set(rows.map(r => nk(r.n) + '|' + nk(r.c))).size,
                ge30: rows.filter(r => num(r.i) && r.i >= 30).length,
                with_cost: rows.filter(r => num(r.ct)).length },
      best: { cn, us, gap: cn && us ? round2(us.i - cn.i) : null },
      cost_shape: 'flat',
      notes: ['今天是站内最新快照（AA 指数 ' + AA_LABEL + '）；历史周的指数版本可能不同，跨周横比仅供参考。']
    },
    aa: rows
  };
}
const TM_PENDING = new Map();
function tmWeekMeta(week) { return TM.list.find(w => w.week === week) || null; }
function tmLoadWeek(week) {
  if (week === 'today') return Promise.resolve(tmToday());
  const cached = (TMX.weeks || {})[week];
  if (cached && Array.isArray(cached.aa)) return Promise.resolve(cached);
  const entry = tmWeekMeta(week);
  if (!entry || !entry.file) return Promise.resolve(null);
  if (TM_PENDING.has(week)) return TM_PENDING.get(week);
  const p = fetch(entry.file).then(r => {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }).then(data => {
    if (!TMX.weeks) TMX.weeks = {};
    TMX.weeks[week] = data;
    TM_PENDING.delete(week);
    return data;
  }).catch(() => {
    TM_PENDING.delete(week);
    return null;
  });
  TM_PENDING.set(week, p);
  return p;
}
function tmSet(week) {
  const src = week === 'today' ? tmToday() : (TMX.weeks || {})[week];
  if (!src || !Array.isArray(src.aa)) return false;
  TM.week = week; TM.rows = src.aa; TM.meta = src.meta || {};
  return true;
}
const TMCH = { id: 'tm', src: 'tm', title: '时光机 · 智能分 × 每任务成本',
  titleEn: () => 'Time Machine · AA-Intelligence Index × Cost per Task (' + curCode() + ')', tier: 'budget',
  x: CHARTS[0].x, y: CHARTS[0].y, good: CHARTS[0].good,
  sub: () => {
    const m = TM.meta || {};
    if (TM.week === 'today') {
      return '今天：站内最新快照（AA 指数 ' + AA_LABEL +
        '）。横轴即 AA 官方 API 的 cost_per_task.total_cost（美元原值按固定汇率 6.7 折成人民币）；阶梯线右下方的配置被支配。';
    }
    return '历史快照：Wayback 存档 ' + (m.captured || '') + '（' + (m.week || TM.week) + ' 周日' +
      (m.diff_days ? ' ±' + m.diff_days + ' 天内最近一档' : '当天') + '），只读不改；横轴为该期存档里的 AA 每任务成本（美元原值按固定汇率 6.7 折成人民币）。' +
      '历史页面未标注 AA 指数版本号，分数只在本周内可比，跨周横比仅供参考。';
  } };
/* v2.28.0 默认露出的日期：最近 4 个周日全部显示；更早的月份每月只显示第一个周日；「今天」始终显示。
   当前选中的若是被收起的周日，也临时露出来，方便看出正在看哪一天。 */
const TM_MORE = { open: false };
function tmDefaultWeeks() {
  const sundays = TM.list.filter(w => w.week !== 'today').map(w => w.week);
  const visible = new Set(sundays.slice(-4));
  const seenMonth = new Set();
  sundays.slice(0, Math.max(0, sundays.length - 4)).forEach(w => {
    const m = w.slice(0, 7);
    if (!seenMonth.has(m)) { seenMonth.add(m); visible.add(w); }
  });
  return visible;
}
function tmChip(w, extra) {
  return `<button type="button" class="tm-chip${w.week === TM.week ? ' on' : ''}${extra || ''}" data-week="${esc(w.week)}" aria-pressed="${w.week === TM.week}" ` +
    `title="${esc(w.week === 'today' ? '今天：站内最新快照' : w.week + ' 周日 · 存档 ' + (w.captured || ''))}">${esc(w.week === 'today' ? '今天' : w.week.slice(5))}</button>`;
}
function tmMorePanel() {
  const visible = tmDefaultWeeks();
  const months = new Map();
  TM.list.filter(w => w.week !== 'today').forEach(w => {
    const m = Number(w.week.slice(5, 7));
    if (!months.has(m)) months.set(m, []);
    months.get(m).push(w);
  });
  const rows = [...months.entries()].map(([m, ws]) =>
    `<div class="tm-more-row"><span class="tm-more-month">${m}月</span><div class="tm-more-days">` +
    ws.map(w => `<button type="button" class="tm-chip tm-day${w.week === TM.week ? ' on' : ''}${visible.has(w.week) ? '' : ' tm-folded'}" data-week="${esc(w.week)}" ` +
      `aria-pressed="${w.week === TM.week}" title="${esc(w.week + ' 周日' + (visible.has(w.week) ? ' · 默认显示' : ' · 默认收起'))}">${esc(w.week.slice(8))}</button>`).join('') +
    `</div></div>`).join('');
  const today = TM.list.find(w => w.week === 'today');
  return `<div class="tm-more" id="tm-more" role="group" aria-label="全部周日快照，按月分组">` +
    `<div class="tm-more-head"><b>全部周日快照</b><span>日期为当月几号；虚线框是默认收起的周日</span>${today ? tmChip(today) : ''}</div>` +
    rows + `</div>`;
}
function renderTmBar() {
  const bar = document.getElementById('tm-bar');
  if (!bar) return;
  const m = TM.meta || {}, c = m.counts || {}, b = m.best || {};
  const i = TM.list.findIndex(w => w.week === TM.week);
  const visible = tmDefaultWeeks();
  const shown = TM.list.filter(w => w.week === 'today' || visible.has(w.week) || w.week === TM.week);
  const chips = shown.map(w => tmChip(w, !visible.has(w.week) && w.week !== 'today' ? ' tm-picked' : '')).join('');
  const hiddenCount = TM.list.filter(w => w.week !== 'today' && !visible.has(w.week)).length;
  const activeHidden = TM.week !== 'today' && !visible.has(TM.week);
  const moreBtn = hiddenCount ? `<button type="button" class="tm-chip tm-more-btn${TM_MORE.open ? ' open' : ''}${activeHidden ? ' has-pick' : ''}" data-tm-more aria-expanded="${TM_MORE.open}" aria-controls="tm-more">` +
    `更多日期${activeHidden ? ' · ' + esc(TM.week.slice(5)) : ''}<span class="tm-more-caret" aria-hidden="true">${TM_MORE.open ? '▴' : '▾'}</span></button>` : '';
  const who = x => x ? `${esc(x.n)}${x.e ? ' <span class="vv">' + esc(x.e) + '</span>' : ''} <b class="num">${fmt.score(x.i)}</b>` : '—';
  const head = TM.week === 'today'
    ? `<span><b>今天</b> · 站内最新快照 ${esc(tmStamp(META.stamp))}</span>`
    : `<span><b>${esc(m.week || TM.week)}</b>（周日）· Wayback 存档 ${esc(m.captured || '')}${m.diff_days ? ' · 偏离该周日 ' + esc(m.diff_days) + ' 天' : ''}</span>`;
  const n = v => (v == null ? '—' : esc(v));
  const counts = `<span>配置 <b class="num">${n(c.population)}</b> · 有智能分 <b class="num">${n(c.rows)}</b> · 有每任务成本 <b class="num">${n(c.with_cost)}</b> · ≥30 分 <b class="num">${n(c.ge30)}</b></span>`;
  const tops = `<span>中国最高 ${who(b.cn)} · 美国最高 ${who(b.us)}</span>`;
  const notes = (m.notes || []).map(x => `<li>${esc(x)}</li>`).join('');
  const link = safeUrl(m.url) ? `<a href="${esc(safeUrl(m.url))}" target="_blank" rel="noopener noreferrer">看该期存档页</a>` : '';
  bar.innerHTML = `<div class="tm-weeks" role="group" aria-label="选择周快照">${chips}${moreBtn}</div>` +
    (TM_MORE.open && hiddenCount ? tmMorePanel() : '') +
    `<div class="tm-meta">${head}${counts}${tops}<span class="tm-nav">` +
    `<button type="button" data-tm-nav="prev"${i <= 0 ? ' disabled' : ''}>◀ 上一周</button>` +
    `<button type="button" data-tm-nav="next"${i < 0 || i >= TM.list.length - 1 ? ' disabled' : ''}>下一周 ▶</button>${link}</span></div>` +
    (notes ? `<ul class="tm-notes">${notes}</ul>` : '');
  const on = bar.querySelector('.tm-weeks .tm-chip.on');
  if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'center' });
}
/* v2.28.0：早期存档（AA 当时尚未公布每任务成本）不画散点，改为按智能分排名的真实清单，不用价格或总成本冒充横轴 */
function renderTmNoCost() {
  const panel = document.getElementById('panel-tm-chart');
  if (!panel) return;
  const rows = TM.rows.filter(d => passes(d, TMCH) && num(d.i)).slice().sort((a, b) => b.i - a.i || String(a.n).localeCompare(String(b.n)));
  const price = v => num(v) ? fmt.money(cv(v, 'usd')) : '—';
  const body = rows.map((d, k) => {
    const pr = Array.isArray(d.pr) ? d.pr : [];
    const lg = d.logo ? `<img src="${esc(assetSrc(d.logo))}" alt="" decoding="async">` : '';
    return `<tr class="tm-row" data-id="${esc(d._id)}" data-ch="tm" tabindex="0" role="button" title="点击查看模型详情">` +
      `<td class="num">${k + 1}</td><td><span class="tm-rank-model">${lg}<b>${esc(d.n)}</b>${d.e ? ' <span class="vv">' + esc(d.e) + '</span>' : ''}</span></td>` +
      `<td>${esc(d.c || '')}${badges(d)}</td><td class="num">${esc(fmt.score(d.i))}</td>` +
      `<td class="num">${esc(price(pr[1]))}</td><td class="num">${esc(price(pr[2]))}</td><td class="num">${esc(d.rel || '—')}</td></tr>`;
  }).join('');
  panel.innerHTML = `<div class="tm-nocost"><h3>时光机 · ${esc(TM.week)} 周日 · 智能分排名</h3>` +
    `<p>该期 Wayback 存档里 AA 尚未公布「每任务成本」，所以这一周不画「智能分 × 每任务成本」散点和斩杀线；` +
    `下面按该期真实智能分排名列出 ${rows.length} 个配置（当前筛选下），价格为该期存档收录的官方 API 价（每百万 Token，${esc(curName())}）。不用价格或总评测成本冒充每任务成本。</p>` +
    (rows.length ? `<div class="tbl-wrap"><table class="tm-rank"><thead><tr><th class="num">排名</th><th>模型</th><th>厂商</th><th class="num">智能分</th>` +
      `<th class="num">输入价</th><th class="num">输出价</th><th class="num">上线日期</th></tr></thead><tbody>${body}</tbody></table></div>`
      : '<p>当前筛选下没有可用数据；未收录不补 0</p>') + `</div>`;
}
function tmHasCost() { return TM.rows.some(d => num(d.ct)); }
function renderTm(animate) {
  if (!tmSet(TM.week)) tmSet('today');
  renderTmBar();
  if (!tmHasCost() && TM.rows.length) { renderTmNoCost(); return; }
  renderChart(TMCH, animate);
}
function tmGo(week, step) {
  if (step) {
    const i = TM.list.findIndex(w => w.week === TM.week), j = i + step;
    if (i < 0 || j < 0 || j >= TM.list.length) return;
    week = TM.list[j].week;
  }
  const apply = () => {
    if (!tmSet(week)) return;
    syncFilters();
    const hash = '#tm-' + TM.week;
    if (location.hash !== hash) history.replaceState(null, '', hash);
    tip.hidden = true;
    renderTm(false);
  };
  if (tmSet(week)) { apply(); return; }
  tmLoadWeek(week).then(data => { if (data && state.view === 'tm') apply(); });
}
/* 切视图 / 换周时按当前数据源重建厂商与思考档下拉（历史周的厂商集合与今天不同） */
function syncFilters() {
  const tm = state.cat === 'llm' && state.view === 'tm';
  const src = state.cat !== 'llm' ? (D[state.cat] || []) : (tm ? TM.rows : D.aa.concat(D.aihot));
  const groups = [...new Map(src.map(d => d.c).filter(Boolean).map(c => [groupOf(c), labelOf(c)])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], 'zh'));
  if (state.maker !== 'all' && !groups.some(([k]) => k === state.maker)) state.maker = 'all';
  makerSel.innerHTML = '<option value="all">全部厂商</option>' +
    groups.map(([k, lab]) => `<option value="${esc(k)}"${k === state.maker ? ' selected' : ''}>${esc(lab)}</option>`).join('');
  const base = tm ? TM.rows : D.aa;
  const effs = ['max', 'xhigh', 'high', 'medium', 'low', 'non-reasoning'].filter(v => base.some(d => d.e === v));
  if (state.eff !== 'all' && !effs.includes(state.eff)) state.eff = 'all';
  effSel.innerHTML = '<option value="all">全部档位</option>' +
    effs.map(v => `<option value="${v}"${v === state.eff ? ' selected' : ''}>${v}</option>`).join('');
}
document.getElementById('tm-bar').addEventListener('click', e => {
  const more = e.target.closest ? e.target.closest('[data-tm-more]') : null;
  if (more) { TM_MORE.open = !TM_MORE.open; renderTmBar(); const b = document.querySelector('[data-tm-more]'); if (b) b.focus({ preventScroll: true }); return; }
  const chip = e.target.closest ? e.target.closest('.tm-chip') : null;
  if (chip) { tmGo(chip.dataset.week); return; }
  const nav = e.target.closest ? e.target.closest('[data-tm-nav]') : null;
  if (nav) tmGo(null, nav.dataset.tmNav === 'prev' ? -1 : 1);
});


/* ---------- v2.22.0 《赛博斗蛐蛐主榜》：默认只展示作者主观评分，点按钮展开规则与三榜来源 ---------- */
const CK_LABEL = { allround: '十项全能', aa: 'AA 智能分', aihot: 'AIHOT' };
const ckNum = v => (typeof v === 'number' && isFinite(v)) ? v.toFixed(1) : '—';
function ckDate(stamp) {
  const s = String(stamp || '');
  return s.length >= 8 ? (s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8)) : '—';
}
function ckOob(val, idx) {
  if (typeof val !== 'number' || !isFinite(val)) return '';
  const [lo, hi] = CRICKET_BASE_RANGE[idx];
  return (val < lo || val > hi) ? '<span class="ck-oob" title="超出基准样本范围">外</span>' : '';
}

/* v2.26.0 主榜「斩杀线」：纵轴＝主榜综合评分（作者主观评分），横轴＝AIHOT 93:6:1 折算价（人民币），
   订阅档按与其他榜完全相同的 subscriptionCost 倍率折算。只画正式主榜模型，国产/开源开关同样生效。 */
const CK_AIHOT = (() => {
  const m = new Map();
  for (const a of D.aihot || []) {
    const mk = cricketKey(a.n), ck = makerKey(a.c), k = mk ? JSON.stringify([mk, ck]) : '';
    if (!k) continue;
    const prev = m.get(k);
    if (!prev || (isValidCricketVal(a.sc) && (!isValidCricketVal(prev.sc) || a.sc > prev.sc))) m.set(k, a);
  }
  return m;
})();
const CKCUT = { id: 'ckcut', panelId: 'panel-cricket', src: 'cricketcut', title: '赛博斗蛐蛐主榜 · 斩杀线', tier: 'budget',
  x: { f: 'pr', better: 'low', log: true, label: () => `93:6:1 折算价（${curName()} / 百万 Token · 对数刻度）`, en: () => 'Blended Price 93:6:1 (per 1M tokens, ' + curCode() + ')', fmt: v => moneyCur(v, 'cny') },
  y: { f: 'score', better: 'high', log: false, label: '综合评分（作者主观评分）', en: 'Main Board Score', fmt: v => Number(v).toFixed(2) },
  good: { c: 'tl', t: '越左上越好', s: '更便宜 · 更聪明' } };
function cricketCutlineRows() {
  const board = cricketBoard(AR.models || [], D.aa || [], D.aihot || []);
  return board.official.filter(d => (!state.cn || !!d.cn) && (!state.open || !!d.o)).map(d => {
    const a = CK_AIHOT.get(d.key);
    const base = a ? blendPrice(a, 'p80') : null;
    const pr = base == null ? null : subscriptionCost(base, d.c, state.bill);
    const aa = d.aa_slug ? (D.aa || []).find(x => x.slug === d.aa_slug) : null;
    return { ...d, pr, _id: aa ? aa._id : (a ? a._id : ''), _x: pr, _y: d.score100 / 100, e: d.aa_e || '' };
  }).filter(d => num(d._x) && d._x > 0 && num(d._y));
}
function renderCricketCutline(panel) {
  panel.classList.remove('ck-expanded');
  renderChart(CKCUT, false);
}

/* v2.27.0 第 3 榜「AI 十项全能」斩杀线：纵轴＝十项全能总分，横轴＝AIHOT 93:6:1 折算价（人民币），
   与主榜斩杀线同一套价格与订阅倍率；只画既有十项全能总分、又能在 AIHOT 找到有效折算价的模型。 */
const ARCUT = { id: 'arcut', panelId: 'panel-allround', src: 'arcut', title: 'AI 十项全能 · 斩杀线', tier: 'budget', noEff: true,
  x: { f: 'pr', better: 'low', log: true, label: () => '93:6:1 折算价（' + curName() + ' / 百万 Token · 对数刻度）', en: () => 'Blended Price 93:6:1 (per 1M tokens, ' + curCode() + ')', fmt: v => moneyCur(v, 'cny') },
  y: { f: 'total', better: 'high', log: false, label: 'AI 十项全能总分', en: 'AI Decathlon Total', fmt: v => fmt.score(v) },
  good: { c: 'tl', t: '越左上越好', s: '更便宜 · 更强' } };
function allroundCutlineRows() {
  return (AR.models || []).filter(arPasses).filter(d => num(d.total)).map(d => {
    const a = CK_AIHOT.get(modelKey(d));
    const base = a ? blendPrice(a, 'p80') : null;
    const pr = base == null ? null : subscriptionCost(base, d.c, state.bill);
    return { ...d, pr, _id: d._id, _x: pr, _y: d.total, e: '' };
  }).filter(d => num(d._x) && d._x > 0 && num(d._y));
}

/* v2.27.0 第 2–8 榜的「榜单 / 斩杀线」视图 */
const BOARD_VIEWS = ['cricket', 'cost', 'allround', 'price', 'fact', 'time', 'ttft', 'ttfat'];
function boardMode(v) {
  if (v === 'cricket') return state.ckView === 'cutline' ? 'cutline' : 'table';
  return (state.boardView && state.boardView[v]) || 'cutline';
}
function chartForView(v) {
  const c = CHARTS.find(x => x.id === v);
  return c && c.id === 'time' && state.speed ? SPEED : c;
}
function renderBoardTable(v) {
  const panel = document.getElementById('panel-' + v);
  const ch = chartForView(v);
  if (!panel || !ch) return;
  panel.classList.remove('chart');
  panel.classList.add('ck-board');
  const pts = points(ch);
  // 斩杀线状态与同榜斩杀线图一致：每榜前 30 个里的帕累托前沿
  const top = topN(pts, p => p._y, ch.y.better === 'high' ? 'desc' : 'asc', 30);
  const frIds = new Set(pareto(top.map(p => ({ ...p, x: p._x, y: p._y })), ch.x.better, ch.y.better).map(p => p._id));
  const yHigh = ch.y.better === 'high';
  const scoreOf = p => yHigh ? p._y : p._x;     // 能力分
  const metricOf = p => yHigh ? p._x : p._y;    // 成本 / 时间
  const scoreLabel = yHigh ? ch.y.label : ch.x.label;
  const metricLabel = yHigh ? ch.x.label : ch.y.label;
  const clean = s => String(typeof s === 'function' ? s() : s).replace(/（[^）]*）/g, '').trim();
  const scoreFmt = yHigh ? (ch.y.valFmt || ch.y.fmt) : (ch.x.valFmt || ch.x.fmt);
  const metricFmt = yHigh ? (ch.x.valFmt || ch.x.fmt) : (ch.y.valFmt || ch.y.fmt);
  const byScore = [...pts].sort((a, b) => scoreOf(b) - scoreOf(a));
  let rank = 0, prev = null;
  byScore.forEach((p, i) => { const s = scoreOf(p); if (prev === null || s !== prev) rank = i + 1; p._rank = rank; prev = s; });
  const sort = state.boardSort[v] || { key: 'rank', dir: 'asc' };
  const val = (p, k) => k === 'rank' ? p._rank : k === 'score' ? scoreOf(p) : k === 'metric' ? metricOf(p) : (frIds.has(p._id) ? 1 : 0);
  const rows = [...byScore].sort((a, b) => {
    if (sort.key === 'name') return sort.dir === 'asc' ? (String(a.n || '') < String(b.n || '') ? -1 : String(a.n || '') > String(b.n || '') ? 1 : 0) : (String(b.n || '') < String(a.n || '') ? -1 : String(b.n || '') > String(a.n || '') ? 1 : 0);
    const d = val(a, sort.key) - val(b, sort.key);
    return (sort.dir === 'asc' ? d : -d) || (a._rank - b._rank);
  });
  const th = (key, label, cls) => {
    const on = sort.key === key;
    const arrow = on ? (sort.dir === 'asc' ? '▲' : '▼') : '↕';
    return '<th class="ck-sort ' + (cls || '') + (on ? ' ck-sorted' : '') + '" data-sort="' + key + '" tabindex="0" role="button"' +
      ' aria-sort="' + (on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none') + '" title="点击按「' + esc(label) + '」排序">' +
      '<span class="ck-th-in"><span class="ck-th-label">' + esc(label) + '</span><span class="ck-arrow" aria-hidden="true">' + arrow + '</span></span></th>';
  };
  const logo = d => d.logo
    ? ('<span class="ar-logo' + (d.logoDark ? ' dark' : '') + '"><img src="' + esc(assetSrc(d.logo)) + '" alt="" decoding="async"></span>')
    : '<span class="ar-logo"><span class="mono-init">' + esc((d.c || '?').slice(0, 1)) + '</span></span>';
  const modeSeg = (ch.id === 'time' || ch.id === 'speed')
    ? '<div class="chart-head chart-tools"><div class="seg seg-mode" id="time-mode" role="group" aria-label="第 6 榜纵轴口径">' +
      '<button type="button" data-mode="time" aria-pressed="' + (!state.speed) + '">每任务时间</button>' +
      '<button type="button" data-mode="speed" aria-pressed="' + (!!state.speed) + '">平均速度</button></div></div>' : '';
  const body = rows.length ? rows.map(d => '<tr class="' + (d._rank <= 3 ? 'ck-podium ck-p' + d._rank : '') + '">' +
    '<td class="ck-rank num"><span class="ck-rank-badge">' + d._rank + '</span></td>' +
    '<td class="ck-model">' + logo(d) + '<span class="ck-model-txt"><b class="ck-name">' + esc(d.n) + '</b><span class="ck-src">' + esc([d.c, d.e].filter(Boolean).join(' · ')) + '</span></span></td>' +
    '<td class="num-c ck-score"><span class="ck-score-v">' + esc(scoreFmt(scoreOf(d))) + '</span></td>' +
    '<td class="num-c ck-metric">' + esc(metricFmt(metricOf(d))) + '</td>' +
    '<td class="ck-front">' + (frIds.has(d._id) ? '<span class="ck-front-badge">斩杀线</span>' : '<span class="ck-front-no">—</span>') + '</td>' +
    '</tr>').join('') : '<tr class="ck-empty"><td colspan="5">当前筛选下没有模型</td></tr>';
  panel.innerHTML = modeSeg + '<div class="tbl-wrap"><table class="board-table" data-view="' + v + '"><thead><tr>' +
    th('rank', '名次', 'num-h') + th('name', '模型') + th('score', clean(scoreLabel), 'num-h ck-th-score') +
    th('metric', clean(metricLabel), 'num-h') + th('front', '斩杀线状态', 'ck-front') +
    '</tr></thead><tbody>' + body + '</tbody></table></div>';
  const doSort = el => {
    const key = el.dataset.sort;
    const cur = state.boardSort[v] || { key: 'rank', dir: 'asc' };
    const firstDir = (key === 'rank' || key === 'name' || key === 'metric') ? 'asc' : 'desc';
    state.boardSort[v] = cur.key === key ? { key, dir: cur.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: firstDir };
    renderBoardTable(v);
    const again = panel.querySelector('th[data-sort="' + key + '"]');
    if (again) again.focus({ preventScroll: true });
  };
  panel.querySelectorAll('th.ck-sort').forEach(el => {
    el.addEventListener('click', () => doSort(el));
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); doSort(el); } });
  });
}

function renderCricket() {
  const panel = document.getElementById('panel-cricket');
  if (!panel) return;
  const cut = state.ckView === 'cutline';
  panel.classList.toggle('ck-cutline', cut);
  panel.classList.toggle('chart', cut);
  if (cut) { renderCricketCutline(panel); return; }
  const board = cricketBoard(AR.models || [], D.aa || [], D.aihot || []);
  const expanded = !!state.ckDetails;
  panel.classList.toggle('ck-expanded', expanded);
  document.body.classList.toggle('ck-expanded', expanded);
  const arDate = AR.updated || '—';
  const sort = state.ckSort || { key: 'score', dir: 'desc' };
  const logo = d => d.logo
    ? ('<span class="ar-logo' + (d.logoDark ? ' dark' : '') + '"><img src="' + esc(assetSrc(d.logo)) + '" alt="" decoding="async"></span>')
    : '';
  const miss = d => (expanded && d.missing.length)
    ? ('<span class="ck-miss" title="缺项不补 0，按已有来源相对权重计算参考分">缺 ' + esc(d.missing.map(k => CK_LABEL[k]).join('、')) + '</span>')
    : '';
  const aaDetail = d => {
    const prior = AA_PRIOR.has(d.aa_slug);
    const label = [d.aa_e, prior ? '沿用 v' + aaVersion(d.aa_slug) : ''].filter(Boolean).join(' · ');
    return label ? ('<div class="ck-src' + (prior ? ' ck-stale' : '') + '">' + esc(label) + '</div>') : '';
  };
  // 方向分的色阶按正式主榜该方向的最低分到最高分线性映射，只影响底色深浅，不改变数值。
  const domRange = {};
  for (const [k] of CRICKET_DOMAINS) {
    const xs = board.official.map(d => d.dom[k]).filter(v => v != null);
    domRange[k] = xs.length ? [Math.min(...xs), Math.max(...xs)] : [0, 100];
  }
  const domCell = (d, k, ref) => {
    const v = d.dom ? d.dom[k] : null;
    if (v == null) return '<td class="ck-dom ck-na" data-col="' + k + '"><span class="ck-dash">—</span></td>';
    const [lo, hi] = domRange[k];
    const t = hi > lo ? (v - lo) / (hi - lo) : 1;
    const rk = !ref && d.domRank && d.domRank[k] != null ? d.domRank[k] : null;
    // v2.28.0：方向列 #1 / #2 / #3 分别用与左侧名次徽标相同的金 / 银灰 / 暖铜，#4 以后保持浅色中性徽标
    const tier = rk == null ? '' : rk === 1 ? ' ck-r1' : rk === 2 ? ' ck-r2' : rk === 3 ? ' ck-r3' : rk <= 10 ? ' ck-r10' : '';
    // v2.26.0：四个方向只显示排名，不再显示具体得分；参考区不参与方向排名，显示「—」。
    return '<td class="ck-dom ck-dom-rank" data-col="' + k + '" style="--t:' + t.toFixed(3) + '">' +
      (rk != null ? '<span class="ck-pill' + tier + '">#' + rk + '</span>' : '<span class="ck-pill ck-pill-na">—</span>') +
      '</td>';
  };
  const dash = '<span class="ck-dash">—</span>';
  // v2.26.0：正式主榜与参考区里最新的上线日期，用强调色标出。
  const latestRel = board.official.map(d => d.rel).filter(Boolean).sort().pop() || null;
  const tr = (d, ref) => '<tr class="' + (!ref && d.rank <= 3 ? 'ck-podium ck-p' + d.rank : '') + '">' +
    '<td class="ck-rank num" data-col="rank">' + (ref ? '参考' : '<span class="ck-rank-badge">' + d.rank + '</span>') + '</td>' +
    '<td class="ck-model" data-col="name">' + logo(d) + '<span class="ck-model-txt"><b class="ck-name">' + esc(d.n) + '</b><span class="ck-src">' + esc(d.c || '') + (ref ? miss(d) : '') + '</span></span></td>' +
    '<td class="num-c ck-rel" data-col="rel">' + (d.rel ? (d.rel === latestRel ? '<span class="ck-rel-new" title="最新上线">' + esc(d.rel) + '</span>' : esc(d.rel)) : dash) + '</td>' +
    '<td class="num-c ck-speed" data-col="speed">' + (d.tps != null ? esc(d.tps.toFixed(1)) + '<small> tok/s</small>' : dash) + '</td>' +
    CRICKET_DOMAINS.map(([k]) => domCell(d, k, ref)).join('') +
    '<td class="num-c ck-score" data-col="score"><span class="ck-score-v">' + esc(formatScore100(d.score100)) + '</span></td>' +
    (expanded
      ? ('<td class="num-c ck-refsrc">' + ckNum(d.allround) + (ref ? ckOob(d.allround, 0) : '') + '</td>' +
         '<td class="num-c ck-refsrc">' + ckNum(d.aa) + (ref ? ckOob(d.aa, 1) : '') + aaDetail(d) + '</td>' +
         '<td class="num-c ck-refsrc">' + ckNum(d.aihot) + (ref ? ckOob(d.aihot, 2) : '') + '</td>')
      : '') +
    '</tr>';
  const th = (key, label, sub, cls) => {
    const on = sort.key === key;
    const arrow = on ? (sort.dir === 'asc' ? '▲' : '▼') : '↕';
    return '<th class="ck-sort ' + (cls || '') + (on ? ' ck-sorted' : '') + '" data-sort="' + key + '" tabindex="0" role="button"' +
      ' aria-sort="' + (on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none') + '" title="点击按「' + esc(label) + '」排序">' +
      '<span class="ck-th-in"><span class="ck-th-label">' + esc(label) + (sub ? '<span class="en-sub">' + esc(sub) + '</span>' : '') + '</span>' +
      '<span class="ck-arrow" aria-hidden="true">' + arrow + '</span></span></th>';
  };
  const thead = '<thead><tr>' + th('rank', '名次', '', 'num-h') + th('name', '模型') +
    th('rel', '上线日期', '', 'num-h') + th('speed', '平均速度', 'tok/s', 'num-h') +
    CRICKET_DOMAINS.map(([k, label]) => th(k, label, '排名', 'num-h ck-th-dom')).join('') +
    th('score', '综合评分', '作者主观评分', 'num-h ck-th-score') +
    (expanded
      ? ('<th class="num-h ck-refsrc">十项全能<span class="en-sub">' + esc(arDate) + '</span></th>' +
         '<th class="num-h ck-refsrc">AA 智能分<span class="en-sub">' + esc(AA_LABEL) + '</span></th>' +
         '<th class="num-h ck-refsrc">AIHOT<span class="en-sub">' + esc(AH_DATE) + '</span></th>')
      : '') +
    '</tr></thead>';
  // v2.25.0：国产/开源开关与其他榜共用 state.cn / state.open 和同一套 cn / o 标记；名次与方向排名仍是正式主榜 23 个模型内的原名次。
  const ckPass = d => (!state.cn || !!d.cn) && (!state.open || !!d.o);
  const filtered = !!(state.cn || state.open);
  const official = cricketSort(board.official.filter(ckPass), sort.key, sort.dir);
  const reference = cricketSort(board.reference.filter(ckPass), sort.key, sort.dir);
  const refOpen = (panel.querySelector('#ck-ref') && panel.querySelector('#ck-ref').open) ? ' open' : '';
  const sw = (id, cls, on, label) => '<button type="button" id="' + id + '" class="switch' + cls + '" role="switch" aria-checked="' + (!!on) + '">' +
    '<span class="sw-track"><span class="knob"></span></span><span class="sw-label">' + label + '</span></button>';
  const filterLabel = [state.cn ? '国产模型' : '', state.open ? '开源模型' : ''].filter(Boolean).join(' · ');
  const countBadge = filtered
    ? ('<span class="ck-count" id="ck-count">' + esc(filterLabel) + ' ' + official.length + ' / ' + board.official.length + '</span>')
    : '';
  const body = official.length
    ? official.map(d => tr(d, false)).join('')
    : '<tr class="ck-empty"><td colspan="' + (expanded ? 12 : 9) + '">当前筛选下没有模型</td></tr>';
  panel.innerHTML = '' +
    '<div class="ck-note" id="ck-rule-box"' + (expanded ? '' : ' hidden') + '>' +
    '<div><b>评分规则（固定四分位换算）：</b>' + esc(CRICKET_RULE_TEXT) + '</div>' +
    '<div class="ck-domain-rule"><b>四个方向的主观评分与排名：</b>编程、科研、专业办公、知识问答分别取 AIHOT 对应分类榜的原始分（科研对应 AIHOT 的「科研」分类，字段 reasoning），不做换算，保留一位小数。方向排名只在正式主榜的 ' + board.official.length + ' 个模型内计算，分数高者靠前，同分并列、下一名跳号；参考区模型显示方向分但不参与方向排名。AIHOT 未给出的方向显示「—」。</div>' +
    '<div class="ck-domain-rule"><b>上线日期与平均速度：</b>上线日期取 AA 所选档的发布日期，缺失时取 AIHOT 发布日期。平均速度取 AI 十项全能 UP 主实测的平均输出速度（tok/s），未实测的显示「—」。</div>' +
    '<div class="ck-domain-rule"><b>名次与筛选：</b>正式主榜共 ' + board.official.length + ' 个模型，同分并列、下一名跳号。点击任一表头可按该列排序；「—」表示暂无数据。打开「国产模型」「开源模型」只筛选显示的行，名次和方向排名仍是全部 ' + board.official.length + ' 个模型中的原名次，两个开关同时打开时只显示既是国产又是开源的模型。</div>' +
    '<div class="ck-meta-line">参考榜单：十项全能（' + esc(arDate) + '）· AA 智能分（' + esc(AA_LABEL) + '）· ' +
    '<span class="' + (AH_STALE ? 'ck-stale' : '') + '">' + esc(AH_SOURCE) + '</span>。参考区标「外」表示该项原始分超出基准样本范围。</div>' +
    '<span class="ck-swipe">向左滑动表格查看其余各列与三项参考分。</span></div>' +
    '<div class="ck-swipe-hint">← 左右滑动表格查看其余各列 →</div>' +
    '<div class="tbl-wrap"><table id="ck-official">' + thead + '<tbody>' +
    body + '</tbody></table></div>' +
    (reference.length || !filtered
      ? ('<details class="ck-ref" id="ck-ref"' + refOpen + '><summary>参考区 · ' + reference.length + ' 个模型 · 不占正式名次</summary>' +
         '<div class="tbl-wrap"><table id="ck-reference">' + thead + '<tbody>' +
         reference.map(d => tr(d, true)).join('') + '</tbody></table></div></details>')
      : '');
  const doSort = el => {
    const key = el.dataset.sort;
    const cur = state.ckSort || { key: 'score', dir: 'desc' };
    const firstDir = (key === 'name' || key === 'rank') ? 'asc' : 'desc';
    state.ckSort = cur.key === key ? { key, dir: cur.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: firstDir };
    renderCricket();
    const again = panel.querySelector('th[data-sort="' + key + '"]');
    if (again) again.focus({ preventScroll: true });
  };
  panel.querySelectorAll('th.ck-sort').forEach(el => {
    el.addEventListener('click', () => doSort(el));
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); doSort(el); } });
  });
}

const VIEWS = ['cricket', 'cost', 'allround', 'price', 'fact', 'time', 'ttft', 'ttfat', 'tm', 'table', 'method'];
/* v2.19.0：时光机支持 #tm-<周日> / #tm-today 深链 */
function parseHash(h) {
  const m = /^tm-(\d{4}-\d{2}-\d{2}|today)$/.exec(h || '');
  return m ? { view: 'tm', week: m[1] } : { view: h || 'cricket', week: null };   // v2.21.0：默认首屏＝《赛博斗蛐蛐主榜》
}
function setView(v, replace) {
  if (!VIEWS.includes(v)) v = 'cricket';
  state.view = v;
  document.body.classList.toggle('view-cricket', v === 'cricket');
  VIEWS.forEach(id => { document.getElementById('panel-' + id).hidden = id !== v; });
  const tmc = document.getElementById('panel-tm-chart');   // v2.19.0：内层图表面板跟着视图显隐，避免 .panel 枚举把它当成当前视图
  if (tmc) tmc.hidden = v !== 'tm';
  document.querySelectorAll('.vtab').forEach(b => b.setAttribute('aria-selected', String(b.dataset.view === v)));
  if (v === 'tm' && !tmSet(TM.week)) {
    const want = TM.week;
    tmSet('today');
    if (want && want !== 'today') tmLoadWeek(want).then(d => { if (d && state.view === 'tm') tmGo(want); });
  }
  const hash = v === 'tm' ? '#tm-' + TM.week : '#' + v;
  if (location.hash !== hash) {
    if (replace) history.replaceState(null, '', hash); else history.pushState(null, '', hash);
  }
  syncFilters();
  syncScopeSwitches();
  syncBillBar();
  renderActiveView(false);
  syncChrome();
}
function renderActiveView(animate) {
  if (state.cat !== 'llm') { renderChart(MEDIA[state.cat], animate); return; }
  const v = state.view;
  if (v === 'cricket') { renderCricket(); return; }
  if (v === 'allround') {
    const panel = document.getElementById('panel-allround');
    if (boardMode(v) === 'cutline' && !AR.status) { panel.classList.add('chart'); renderChart(ARCUT, animate); }
    else renderAllround();
    return;
  }
  if (v === 'table') { renderTable(); return; }
  if (v === 'tm') { renderTm(animate); return; }
  const c = CHARTS.find(x => x.id === v);
  if (c) {
    const ch = c.id === 'time' && state.speed ? SPEED : c;
    const panel = document.getElementById('panel-' + c.id);
    if (BOARD_VIEWS.includes(v) && boardMode(v) === 'table') { renderBoardTable(v); return; }
    if (panel) { panel.classList.add('chart'); panel.classList.remove('ck-board'); }
    renderChart(ch, animate);
  }
}
document.querySelectorAll('.vtab').forEach(b => b.addEventListener('click', () => {
  if (state.cat !== 'llm') setCat('llm', true);
  setView(b.dataset.view, false);
}));
addEventListener('hashchange', () => {
  const h = location.hash.slice(1);
  if (h === 'image' || h === 'video') { setCat(h, true); return; }
  const p = parseHash(h);
  if (p.week) tmSet(p.week);
  if (state.cat !== 'llm') setCat('llm', true);
  setView(p.view, true);
});
addEventListener('popstate', () => {
  const h = location.hash.slice(1);
  if (h === 'image' || h === 'video') { setCat(h, true); return; }
  const p = parseHash(h);
  if (p.week) tmSet(p.week);
  if (state.cat !== 'llm') setCat('llm', true);
  setView(p.view, true);
});

/* ---------- 装配 ---------- */
function renderAll(animate) {
  renderActiveView(animate);
  syncChrome();
}
/* v2.6.0 类别切换：LLM / 视频生成 / 图像生成；媒体态隐藏 LLM 专属控件与视图条 */
function setCat(cat, replace) {
  state.cat = cat;
  document.body.classList.toggle('cat-media', cat !== 'llm');
  syncBillBar();
  document.querySelectorAll('.cats [data-cat]').forEach(b => b.classList.toggle('on', b.dataset.cat === cat));
  const pm = document.getElementById('panel-media');
  if (cat !== 'llm') {
    VIEWS.forEach(id => { document.getElementById('panel-' + id).hidden = true; });
    const tmc = document.getElementById('panel-tm-chart');
    if (tmc) tmc.hidden = true;
    document.querySelectorAll('.vtab').forEach(b => b.setAttribute('aria-selected', 'false'));
    syncFilters();
    pm.hidden = false;
    renderChart(MEDIA[cat], true);
    const hash = '#' + cat;
    if (location.hash !== hash) {
      if (replace) history.replaceState(null, '', hash); else history.pushState(null, '', hash);
    }
  } else {
    pm.hidden = true;
    setView(VIEWS.includes(state.view) ? state.view : 'cricket', true);
    renderAll(false);
  }
  syncChrome();
}
document.querySelectorAll('.cats [data-cat]').forEach(b => b.addEventListener('click', () => setCat(b.dataset.cat, false)));
const ratioSel = document.getElementById('ratio');
ratioSel.innerHTML = Object.entries(RATIOS).map(([k, r]) =>
  `<option value="${k}"${k === state.pm ? ' selected' : ''}>${esc(r.label)}</option>`).join('');
ratioSel.addEventListener('change', e => { state.pm = e.target.value; renderAll(false); });
document.getElementById('q').addEventListener('input', e => { state.q = e.target.value.trim(); renderAll(false); });
document.getElementById('f-cn').addEventListener('click', e => {
  state.cn = !state.cn; e.currentTarget.setAttribute('aria-checked', String(state.cn)); renderAll(false);
});
// v2.25.0：主榜开关与工具条开关共用状态，切回其他榜时工具条开关显示同一状态。
function syncScopeSwitches() {
  document.getElementById('f-cn').setAttribute('aria-checked', String(!!state.cn));
  document.getElementById('f-open').setAttribute('aria-checked', String(!!state.open));
}
document.getElementById('f-open').addEventListener('click', e => {
  state.open = !state.open; e.currentTarget.setAttribute('aria-checked', String(state.open)); renderAll(false);
});
document.getElementById('f-min').addEventListener('click', e => {
  state.minI = !state.minI; e.currentTarget.setAttribute('aria-checked', String(state.minI)); renderAll(false);
});
const minInput = document.getElementById('min-score');
const minLabel = document.getElementById('min-label');
minInput.addEventListener('change', e => {
  const v = Math.max(0, Math.min(100, parseInt(e.target.value, 10) || 0));
  state.minScore = v; e.target.value = v;
  minLabel.textContent = 'AA 智能分 ≥ ' + v;
  renderAll(false);
});
/* ---------- v2.4.0 筛选器：厂商 / 国家 / 思考档 / 仅最高档 ---------- */
const makerSel = document.getElementById('f-maker');
makerSel.addEventListener('change', e => { state.maker = e.target.value; renderAll(false); });
const effSel = document.getElementById('f-eff');
effSel.addEventListener('change', e => { state.eff = e.target.value; renderAll(false); });
syncFilters();   // v2.19.0：初始按主视图数据源建下拉；切到时光机 / 换周时再重建
document.querySelectorAll('.seg-country button').forEach(b => b.addEventListener('click', () => {
  state.country = b.dataset.country;
  document.querySelectorAll('.seg-country button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  renderAll(false);
}));
document.getElementById('f-top').addEventListener('click', e => {
  state.topOnly = !state.topOnly; e.currentTarget.setAttribute('aria-checked', String(state.topOnly)); renderAll(false);
});
/* v2.5.0 计价币种切换：默认人民币；切美元时弹层若开着同步重算 */
document.querySelectorAll('.seg-cur button').forEach(b => b.addEventListener('click', () => {
  state.cur = b.dataset.cur;
  document.querySelectorAll('.seg-cur button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  renderAll(false);
  syncEnLabels();
  if (!modal.hidden && lastModalId) openModel(lastModalId);
}));
/* v2.18.2：静态表头里的英文单位与「折算价 ¥/M」随币种同步（默认人民币 → RMB） */
function syncEnLabels() {
  document.querySelectorAll('[data-en]').forEach(el => { const k = el.dataset.en; if (EN[k]) el.textContent = EN[k]; });
  document.querySelectorAll('[data-cur-label="pr"]').forEach(el => { el.textContent = '折算价 ' + curSym() + '/M'; });
}
syncEnLabels();

/* v2.23.0 订阅计价三按钮：默认 API 计价。只在每任务成本相关视图（第 1 榜、第 4 榜、榜单）显示。 */

/* v2.26.0 共用标题行：所有榜共用同一套 左开关 / 中标题 / 右按钮，切换榜单时位置不变。 */
const PAGE_TITLES = { cricket: '赛博斗蛐蛐主榜', cost: '智能分 × 每任务成本', allround: 'AI 十项全能',
  price: 'AIHOT评分 × 折算价', fact: '事实准确率 × 每任务成本', time: '智能分 × 每任务时间',
  ttft: '智能分 × TTFT', ttfat: '智能分 × TTFAT', tm: '时光机', table: '全量榜单', method: '口径',
  image: '图像生成', video: '视频生成' };
function activeFilterCount() {
  let n = 0;
  if (state.q) n++;
  if (!state.minI || state.minScore !== 30) n++;
  if (state.pm !== 'p80') n++;
  if (state.cur !== 'cny') n++;
  if (state.maker !== 'all') n++;
  if (state.country !== 'all') n++;
  if (state.eff !== 'all') n++;
  if (!state.topOnly) n++;
  return n;
}
function syncChrome() {
  const media = state.cat !== 'llm';
  const v = state.view;
  const key = media ? state.cat : v;
  const title = document.getElementById('page-title');
  const sub = document.getElementById('page-sub');
  if (title) title.textContent = PAGE_TITLES[key] || '';
  if (sub) sub.textContent = (!media && v === 'cricket') ? '作者主观评分，仅供参考' : '';
  const right = document.getElementById('page-head-right');
  if (right) {
    if (!media && v === 'cricket') {
      const expanded = !!state.ckDetails && state.ckView !== 'cutline';
      right.innerHTML = '<button type="button" id="ck-toggle" class="ck-toggle" aria-expanded="' + expanded + '" aria-controls="ck-rule-box">' +
        (expanded ? '收起评分规则与参考榜单' : '查看评分规则与参考榜单') + '</button>';
    } else {
      const n = activeFilterCount();
      right.innerHTML = '<button type="button" id="filter-toggle" class="filter-toggle" aria-expanded="' + !!state.filtersOpen + '" aria-controls="filter-panel">更多筛选' +
        (n ? '<span class="filter-badge">' + n + '</span>' : '') + '</button>';
    }
  }
  const fp = document.getElementById('filter-panel');
  if (fp) fp.hidden = !state.filtersOpen || (!media && v === 'cricket');
  const seg = document.getElementById('ck-view-seg');
  const showSeg = !media && BOARD_VIEWS.includes(v);
  if (seg) {
    seg.hidden = !showSeg;
    seg.querySelectorAll('button[data-ckview]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ckview === boardMode(v))));
  }
  const tools = document.getElementById('view-tools');
  if (tools) tools.hidden = !(showSeg || billVisible());
  const badge = document.getElementById('ck-count');
  if (badge) {
    if (!media && v === 'cricket' && (state.cn || state.open)) {
      const board = cricketBoard(AR.models || [], D.aa || [], D.aihot || []);
      const n = board.official.filter(d => (!state.cn || !!d.cn) && (!state.open || !!d.o)).length;
      badge.textContent = [state.cn ? '国产模型' : '', state.open ? '开源模型' : ''].filter(Boolean).join(' · ') + ' ' + n + ' / ' + board.official.length;
      badge.hidden = false;
    } else badge.hidden = true;
  }
  syncScopeSwitches();
}

const BILL_VIEWS = new Set(['cost', 'fact', 'price', 'table', 'tm']);
function billVisible() {
  if (state.cat !== 'llm') return false;
  if (BILL_VIEWS.has(state.view)) return true;
  // v2.27.0：第 2、4、5 榜两种视图都显示三档计价；主榜与第 3 榜只在斩杀线视图显示；第 6–8 榜不显示。
  if (['cost', 'price', 'fact'].includes(state.view)) return true;
  return (state.view === 'cricket' || state.view === 'allround') && boardMode(state.view) === 'cutline';
}
function billModeTag(ch) { return ''; }
function syncBillBar() {
  const bar = document.getElementById('billbar');
  if (!bar) return;
  const show = billVisible();
  bar.hidden = !show;
  bar.querySelectorAll('button[data-bill]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.bill === state.bill)));
}

document.getElementById('page-head-right').addEventListener('click', e => {
  if (e.target.closest('#ck-toggle')) {
    if (state.ckView === 'cutline') state.ckView = 'table';
    state.ckDetails = !state.ckDetails;
    renderCricket();
    syncChrome();
    const b = document.getElementById('ck-toggle'); if (b) b.focus({ preventScroll: true });
    return;
  }
  if (e.target.closest('#filter-toggle')) {
    state.filtersOpen = !state.filtersOpen;
    syncChrome();
    const b = document.getElementById('filter-toggle'); if (b) b.focus({ preventScroll: true });
  }
});
document.getElementById('ck-view-seg').addEventListener('click', e => {
  const b = e.target.closest('button[data-ckview]');
  if (!b) return;
  const mode = b.dataset.ckview === 'cutline' ? 'cutline' : 'table';
  if (state.view === 'cricket') state.ckView = mode;
  else if (BOARD_VIEWS.includes(state.view)) state.boardView[state.view] = mode;
  syncBillBar();
  renderActiveView(false);
  syncChrome();
});

const billBar = document.getElementById('billbar');
if (billBar) billBar.addEventListener('click', e => {
  const b = e.target.closest ? e.target.closest('button[data-bill]') : null;
  if (!b || !Object.prototype.hasOwnProperty.call(SUB_BILL, b.dataset.bill)) return;
  state.bill = b.dataset.bill;
  syncBillBar();
  renderAll(false);
  if (!modal.hidden && lastModalId) openModel(lastModalId);
});
const h0 = location.hash.slice(1);
const p0 = parseHash(h0);
if (p0.week) { if (!tmSet(p0.week)) TM.week = p0.week; }
setView(p0.view || 'cricket', true);
if (h0 === 'image' || h0 === 'video') setCat(h0, true);
renderAll(true);