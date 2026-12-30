/* 模型斩杀线 v2 · 核心算法（纯函数，node --test 可测） */

// p80 是原有选项键，默认价格仅由 w 决定。
export const RATIOS = {
  p80:  { label: '本站 93:6:1', w: [93, 6, 1],
          hint: '缓存输入、未缓存输入、输出按 93:6:1 折算。依据 30 天约 1.96 万次 Agent 调用、19.1 亿 token 实测，三项分别占 93.3%、5.7%、1.0%。' },
  gen:  { label: '综合 7:2:1', w: [7, 2, 1],
          hint: '缓存 : 输入 : 输出 = 7 : 2 : 1（日常用量，AIHOT 综合/专业办公口径）' },
  code: { label: '编程 97:2:1', w: [97, 2, 1],
          hint: '缓存 : 输入 : 输出 = 97 : 2 : 1（Agent 连续写代码，绝大多数 token 命中缓存）' },
  sci:  { label: '科研 1:3', w: [0, 1, 3],
          hint: '输入 : 输出 = 1 : 3，不计缓存（难题思考算输出）' },
  qa:   { label: '问答 3:1', w: [0, 3, 1],
          hint: '输入 : 输出 = 3 : 1，不计缓存（问答/创作场景）' }
};

const num = v => typeof v === 'number' && isFinite(v);

/* 折算价：任一价格缺失或口径非法返回 null，绝不把缺失当 0 */
export function blendPrice(d, key = 'p80') {
  if (!d || !num(d.cache) || !num(d.inp) || !num(d.out)) return null;
  const ratio = RATIOS[key];
  if (!ratio || !Array.isArray(ratio.w)) return null;
  const w = ratio.w, s = w[0] + w[1] + w[2];
  if (!(s > 0)) return null;
  return (w[0] * d.cache + w[1] * d.inp + w[2] * d.out) / s;
}

/* 帕累托前沿：xBetter/yBetter ∈ 'low'|'high'；返回按 x 升序的前沿点 */
export function pareto(pts, xBetter, yBetter) {
  const ps = pts.filter(p => num(p.x) && num(p.y));
  const sx = xBetter === 'low' ? -1 : 1;
  const sy = yBetter === 'low' ? -1 : 1;
  const eps = 1e-9;
  const front = ps.filter(p => !ps.some(q => q !== p &&
    (sx * q.x >= sx * p.x - eps) && (sy * q.y >= sy * p.y - eps) &&
    (sx * q.x > sx * p.x + eps || sy * q.y > sy * p.y + eps)));
  const seen = new Set();
  const uniq = front.filter(p => {
    const k = p.x + '|' + p.y;
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });
  return uniq.sort((a, b) => a.x - b.x || a.y - b.y);
}

/* 阶梯斩杀线路径：横平竖直；head/tail 为两端虚线延伸 */
export function stepPath(fr, sx, sy, x0, x1) {
  if (!fr.length) return { solid: '', head: '', tail: '' };
  let d = 'M' + sx(fr[0].x) + ',' + sy(fr[0].y);
  for (let i = 1; i < fr.length; i++) {
    d += ' L' + sx(fr[i].x) + ',' + sy(fr[i - 1].y) +
         ' L' + sx(fr[i].x) + ',' + sy(fr[i].y);
  }
  const last = fr[fr.length - 1];
  return {
    solid: d,
    head: 'M' + sx(x0) + ',' + sy(fr[0].y) + ' L' + sx(fr[0].x) + ',' + sy(fr[0].y),
    tail: 'M' + sx(last.x) + ',' + sy(last.y) + ' L' + sx(x1) + ',' + sy(last.y)
  };
}

/* 每榜前 N：跳过空值；dir='desc' 大者优先 */
export function topN(arr, val, dir = 'desc', n = 30) {
  if (!Array.isArray(arr) || !num(n) || n <= 0) return [];
  const ok = arr.filter(d => num(val(d)));
  ok.sort((a, b) => dir === 'desc' ? val(b) - val(a) : val(a) - val(b));
  return ok.slice(0, n);
}

/* 跨源名称归一：AA 与 AIHOT 的连字符/空格/大小写差异（MiMo-V2.6-Flash vs MiMo V2.6 Flash） */
export const nk = s => String(s || '').toLowerCase().replace(/[\s\-_.]+/g, '');

/* 每模型只留最高档：scoreOf 为空者让位于有分者 */
export function bestPerModel(rows, keyOf, scoreOf) {
  const m = new Map();
  for (const r of rows) {
    const k = keyOf(r), cur = m.get(k);
    const s = scoreOf(r), cs = cur ? scoreOf(cur) : null;
    if (!cur || (num(s) && (!num(cs) || s > cs))) m.set(k, r);
  }
  return [...m.values()];
}

/* 起评线矩阵：全局守 min（默认30，可手动调）；筛选开启(scoped)让位；无分者不因闸被误杀 */
export function gatePass(i, minI, scoped, min = 30) {
  if (!minI || scoped) return true;
  return !num(i) || i >= min;
}

/* 标签分度：按分数每 bin 分一档只标一个（取档内最高分），避免密集区文字堆叠 */
export function labelBins(pts, scoreOf, bin = 2) {
  if (!Array.isArray(pts) || !num(bin) || bin <= 0) return [];
  const sorted = pts.filter(p => num(scoreOf(p))).sort((a, b) => scoreOf(b) - scoreOf(a));
  const seen = new Set(), out = [];
  for (const p of sorted) {
    const b = Math.floor(scoreOf(p) / bin);
    if (seen.has(b)) continue;
    seen.add(b); out.push(p);
  }
  return out;
}

export function unionBy(a, b, key = '_id') {
  const m = new Map(a.map(d => [d[key], d]));
  b.forEach(d => { if (!m.has(d[key])) m.set(d[key], d); });
  return [...m.values()];
}

/* 对数刻度：1/2/5 步进；非法/非正/非有限区间返回空（防止 Infinity 死循环） */
export function logTicks(min, max) {
  const out = [];
  if (!num(min) || !num(max) || min <= 0 || max <= 0 || max < min) return out;
  const lo = Math.floor(Math.log10(min)), hi = Math.ceil(Math.log10(max));
  for (let e = lo; e <= hi; e++)
    for (const m of [1, 2, 5]) {
      const v = m * Math.pow(10, e);
      if (v >= min * (1 - 1e-9) && v <= max * (1 + 1e-9)) out.push(v);
    }
  return out;
}

export function linTicks(min, max, n = 6) {
  if (!num(min) || !num(max) || max < min || !num(n) || n <= 0) return [];
  const span = max - min || 1;
  const step0 = span / n;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= step0) || mag * 10;
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) {
    const t = +v.toFixed(6);
    out.push(t === 0 ? 0 : t);
  }
  return out;
}

/* v2.5.0 计价币种：默认人民币，固定汇率 1 美元 = 6.7 人民币（用户拍板，不随市场浮动） */
export const FX_USD_CNY = 6.7;
export const CUR_SYM = { cny: '¥', usd: '$' };
export function convPrice(v, from, cur) {
  if (!num(v)) return null;
  if (from === cur) return v;
  return cur === 'cny' ? v * FX_USD_CNY : v / FX_USD_CNY;
}

/* 外链协议白名单：仅允许 http/https，拦截 javascript:/data:/vbscript: 注入 */
export function safeUrl(u) {
  const s = String(u == null ? '' : u).trim();
  if (!s || /[\u0000-\u001f\u007f]/.test(s)) return '';
  return /^https?:\/\//i.test(s) ? s : '';
}

/* 内联 CSS 颜色值校验：仅允许安全 hex 或基本颜色语法，防 style 属性注入 */
export function safeColor(c, fallback = '#697068') {
  const s = String(c == null ? '' : c).trim();
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s)) return s;
  if (/^[a-z]{3,20}$/i.test(s)) return s;
  if (/^(?:rgb|hsl)a?\([\d\s.,%+-]+\)$/i.test(s)) return s;
  return fallback;
}

export const fmt = {
  sec: v => !num(v) ? '—' : v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2),
  money: v => !num(v) ? '—' : v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v >= 1 ? v.toFixed(2) : v.toFixed(3),
  min: v => !num(v) ? '—' : v >= 100 ? v.toFixed(0) : v.toFixed(1),
  score: v => !num(v) ? '—' : v.toFixed(1)
};
/* v2.22.0 《赛博斗蛐蛐主榜》：固定四分位分段线性换算 + 整数加权合成（十项全能 60%、AA 20%、AIHOT 20%）。
   以 2026-12-29 快照 23 个正式模型为固定基准，把各榜 [0, Q1, Q2, Q3, 100] 映射到 [0, 25, 50, 75, 100]，
   消除三榜量纲与离散度悬殊造成的失真；全程用 BigInt 精确计算并在最终只舍入一次，与 Python 端逐字节一致。 */
export const CRICKET_WEIGHTS = { allround: 0.6, aa: 0.2, aihot: 0.2 };
export const CRICKET_INT_WEIGHTS = [3n, 1n, 1n];
export const CRICKET_SOURCES = [['allround', '十项全能'], ['aa', 'AA 智能分'], ['aihot', 'AIHOT']];
export const CRICKET_BREAKS_VERSION = '2026-12-29';
export const CRICKET_BREAKS = [
  [0, 3580, 4650, 6800, 10000],
  [0, 3700, 4700, 5500, 10000],
  [0, 6665, 6940, 7440, 10000]
];
export const CRICKET_BASE_RANGE = [
  [21.7, 92.1],
  [31.0, 65.0],
  [64.6, 78.8]
];
export const CRICKET_RULE_TEXT = '用2026年12月29日的23个正式模型作固定基准。各榜从低到高排列，四分之一处计25分，中间计50分，四分之三处计75分。0和100分不变，区间内按比例换算。十项全能占60%，AA和AIHOT各占20%。三榜齐全才排名，同分并列。缺项不补零，按已有榜单的相对权重计算参考分。';

/* 三源模型名写法不同的同一模型（显式登记，不做模糊匹配）：
   十项全能「Gemini 4 Helium」＝ AA/AIHOT「Gemini Helium」；十项全能/AIHOT「Hy4」＝ AA「Tencent Hy4」；
   十项全能「ERNIE 5.5 Flash」＝ AA「ERNIE 5.5 Flash Preview」。 */
export const CRICKET_ALIAS = {
  gemini4helium: 'geminihelium',
  tencenthy4: 'hy4',
  ernie55flashpreview: 'ernie55flash'
};
export const cricketKey = s => { const k = nk(s); return Object.hasOwn(CRICKET_ALIAS, k) ? CRICKET_ALIAS[k] : k; };
// 来自三份快照的厂商异名。与 robustness.py 共用同一组明确的等价关系。
const MAKER_ALIAS = new Map([['kimi', 'moonshotai'], ['zhipu', 'zai'], ['spacexai', 'xai'],
  ['mistralai', 'mistral'], ['thinkingmachineslab', 'thinkingmachines']]);
export const makerKey = c => { const m = nk(c); return MAKER_ALIAS.get(m) || m; };
export function modelKey(d) {
  const name = cricketKey(d.n), maker = makerKey(d.c);
  return name ? JSON.stringify([name, maker]) : '';
}

export function cricketToCent(v) {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100) {
    throw new RangeError('无效的原始分: ' + String(v));
  }
  const c = Math.floor(v * 100 + 0.5);
  if (c < 0 || c > 10000 || c / 100 !== v) {
    throw new RangeError('原始分超过两位小数或越界: ' + String(v));
  }
  return c;
}

export function isValidCricketVal(v) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100) return false;
  const c = Math.floor(v * 100 + 0.5);
  return c >= 0 && c <= 10000 && c / 100 === v;
}

export function cricketScore100(xs) {
  if (!Array.isArray(xs) || xs.length !== 3) throw new RangeError('cricketScore100 需要 3 元组');
  let N = 0n, L = 1n, W = 0n;
  for (let i = 0; i < 3; i++) {
    const x = xs[i], b = CRICKET_BREAKS[i], w = CRICKET_INT_WEIGHTS[i];
    if (x == null) continue;
    if (!Number.isInteger(x) || x < 0 || x > 10000) throw new RangeError('无效 cent 值: ' + String(x));
    let j = 0;
    while (j < 3 && x >= b[j + 1]) j++;
    const d = BigInt(b[j + 1] - b[j]), n = 2500n * (BigInt(j) * d + BigInt(x - b[j]));
    N = N * d + w * n * L; L *= d; W += w;
  }
  const M = L * W;
  return W ? Number((2n * N + M) / (2n * M)) : null;
}

export function formatScore100(c) {
  if (!Number.isInteger(c)) return '—';
  const sign = c < 0 ? '-' : '';
  const a = Math.abs(c);
  return sign + Math.floor(a / 100) + '.' + String(a % 100).padStart(2, '0');
}

export function cricketScore(parts) {
  const missing = [], used = [], xs = [];
  for (const [k] of CRICKET_SOURCES) {
    const v = parts ? parts[k] : null;
    if (v === null || v === undefined) {
      missing.push(k);
      xs.push(null);
    } else {
      xs.push(cricketToCent(v));
      used.push(k);
    }
  }
  const score100 = cricketScore100(xs);
  return {
    score100,
    score: score100 == null ? null : score100 / 100,
    missing,
    used,
    complete: missing.length === 0 && used.length === 3
  };
}

const utf8Cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function cricketBoard(allroundModels, aaRows, aihotRows) {
  const rows = new Map();
  const row = (k, mk, ck, n, c) => {
    if (!rows.has(k)) {
      rows.set(k, {
        key: k, model_key: mk, maker_key: ck, n, c: c || '',
        allround: null, aa: null, aihot: null, aa_e: null, aa_slug: null,
        logo: null, logoDark: 0, cn: 0, o: 0, country: null
      });
    }
    return rows.get(k);
  };
  for (const d of allroundModels || []) {
    if (d.status && d.status !== 'ranked') continue;
    const mk = cricketKey(d.n), ck = makerKey(d.c), k = mk ? JSON.stringify([mk, ck]) : '';
    if (!k || !isValidCricketVal(d.total)) continue;
    const r = row(k, mk, ck, d.n, d.c);
    if (r.allround != null && r.allround >= d.total) continue;
    r.allround = d.total; r.ar_rank = d.rank; r.n = d.n;
    r.tps = (typeof d.tps === 'number' && Number.isFinite(d.tps) && d.tps > 0) ? d.tps : null;
    r.logo = d.logo || r.logo; r.logoDark = d.logoDark || 0; r.cn = d.cn || 0; r.o = d.o || 0; r.country = d.country || r.country;
  }
  const effort = ['', 'non-reasoning', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
  const effRank = e => { const idx = effort.indexOf(e || ''); return idx >= 0 ? idx : 0; };
  for (const d of aaRows || []) {
    const mk = cricketKey(d.n), ck = makerKey(d.c), k = mk ? JSON.stringify([mk, ck]) : '';
    if (!k || !isValidCricketVal(d.i)) continue;
    const r = row(k, mk, ck, d.n, d.c);
    const curE = effRank(d.e), prevE = effRank(r.aa_e);
    const better = r.aa == null ||
      curE > prevE ||
      (curE === prevE && (d.i > r.aa || (d.i === r.aa && utf8Cmp(String(d.slug || ''), String(r.aa_slug || '')) < 0)));
    if (better) {
      r.aa = d.i; r.aa_e = d.e || null; r.aa_n = d.n; r.aa_slug = d.slug || null;
      r.aa_rel = isIsoDate(d.rel) ? d.rel : null;
    }
    if (!r.logo && d.logo) { r.logo = d.logo; r.logoDark = d.logoDark || 0; }
    if (r.country == null) { r.cn = d.cn || 0; r.o = d.o || 0; r.country = d.country || null; }
  }
  for (const d of aihotRows || []) {
    const mk = cricketKey(d.n), ck = makerKey(d.c), k = mk ? JSON.stringify([mk, ck]) : '';
    if (!k || !isValidCricketVal(d.sc)) continue;
    const r = row(k, mk, ck, d.n, d.c);
    if (r.aihot == null || d.sc > r.aihot) {
      r.aihot = d.sc;
      r.ah_rel = isIsoDate(d.rel) ? d.rel : null;
      r.cats = d.cats && typeof d.cats === 'object' ? d.cats : null;
    }
    if (!r.logo && d.logo) { r.logo = d.logo; r.logoDark = d.logoDark || 0; }
    // v2.25.0：只出现在 AIHOT 的参考区模型此前拿不到国产/开源标记，补用 AIHOT 行自带的同一套标记。
    if (r.country == null && d.country) { r.cn = d.cn || 0; r.o = d.o || 0; r.country = d.country; }
  }
  const all = [...rows.values()].map(r => ({ ...r, ...cricketScore(r) })).filter(r => r.score100 != null);
  const byScore = (a, b) => (b.score100 - a.score100) || utf8Cmp(a.model_key, b.model_key) || utf8Cmp(a.maker_key, b.maker_key);
  const official = all.filter(r => r.complete).sort(byScore);
  official.forEach((r, i) => { r.rank = (i > 0 && official[i - 1].score100 === r.score100) ? official[i - 1].rank : i + 1; });
  const reference = all.filter(r => !r.complete).sort(byScore);
  reference.forEach(r => { r.rank = null; });
  for (const r of all) {
    r.rel = r.aa_rel || r.ah_rel || null;
    if (r.tps === undefined) r.tps = null;
    r.dom = {};
    for (const [k] of CRICKET_DOMAINS) {
      const v = r.cats ? r.cats[k] : null;
      r.dom[k] = isValidCricketVal(v) ? v : null;
    }
  }
  // 方向排名只在正式主榜 23 个模型内计算：同分并列、下一名跳号；缺分不排名。
  for (const [k] of CRICKET_DOMAINS) {
    const scored = official.filter(r => r.dom[k] != null).sort((a, b) =>
      (b.dom[k] - a.dom[k]) || utf8Cmp(a.model_key, b.model_key) || utf8Cmp(a.maker_key, b.maker_key));
    scored.forEach((r, i) => {
      r.domRank = r.domRank || {};
      r.domRank[k] = (i > 0 && scored[i - 1].dom[k] === r.dom[k]) ? scored[i - 1].domRank[k] : i + 1;
    });
  }
  for (const r of all) {
    r.domRank = r.domRank || {};
    for (const [k] of CRICKET_DOMAINS) if (r.domRank[k] === undefined) r.domRank[k] = null;
  }
  return { official, reference };
}

/* v2.24.0 主榜新增列：四个方向直接取 AIHOT 对应分类榜原始分（编程 coding、科研 reasoning、
   专业办公 professional、知识问答 knowledge），不另做换算；上线日期取 AA 所选档的发布日期，
   缺失时用 AIHOT 发布日期；平均速度取十项全能 UP 主实测 tps（tok/s）。缺失一律为 null，前端显示 —。 */
export const CRICKET_DOMAINS = [['coding', '编程'], ['reasoning', '科研'], ['professional', '专业办公'], ['knowledge', '知识问答']];
export function isIsoDate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

/* 主榜列排序：缺失值不论升降序都排在最后；同值保持综合评分默认顺序。 */
export function cricketSortValue(r, key) {
  if (key === 'rank') return r.rank == null ? null : r.rank;
  if (key === 'score') return r.score100 == null ? null : r.score100;
  if (key === 'name') return r.n || null;
  if (key === 'rel') return r.rel || null;
  if (key === 'speed') return r.tps == null ? null : r.tps;
  if (CRICKET_DOMAINS.some(([k]) => k === key)) return r.dom && r.dom[key] != null ? r.dom[key] : null;
  return null;
}
export function cricketSort(rows, key, dir) {
  const sign = dir === 'asc' ? 1 : -1;
  return rows.map((r, i) => [r, i]).sort((A, B) => {
    const a = cricketSortValue(A[0], key), b = cricketSortValue(B[0], key);
    if (a == null && b == null) return A[1] - B[1];
    if (a == null) return 1;
    if (b == null) return -1;
    const c = (typeof a === 'string' || typeof b === 'string')
      ? String(a).localeCompare(String(b), 'zh-CN') : (a - b);
    return c ? sign * c : A[1] - B[1];
  }).map(x => x[0]);
}

/* v2.23.0 订阅计价折算：默认 API 计价，ct 保持 AA 官方每任务成本。
   订阅档按「额度用满」的保守倍率去除。倍率无量纲，先除再按币种换算。
   海外旗舰 Anthropic / OpenAI / Google：$20/月档 ÷25，$200/月档 ÷50（2026-12-30 锁定）。
   DeepSeek 没有订阅套餐，始终按 API 原价（1x）。
   国内有 Token Plan 的厂商用各自倍率：智谱 6.1 / 9.3，千问 5.8 / 6.4，MiniMax 2.3 / 2.3；
   Kimi 按最新主力 K3.2 Flash 实测（199 元/月 ≈ 500 元 API 额度）两档统一 2.5。
   其余厂商（含 Ling 系列的 InclusionAI、腾讯、百度、阶跃、小米，以及 Meta、Mistral 等海外其他厂商）
   这次没有测算倍率，保持 API 价。WorkBuddy 榜上没有对应模型，不挂到别的厂商。 */
export const SUB_BILL = {
  api: { id: 'api', label: 'API 计价' },
  m20: { id: 'm20', label: '$20/月订阅折算价' },
  m200: { id: 'm200', label: '$200/月订阅折算价' }
};
const SUB_FOREIGN = new Set(['Anthropic', 'OpenAI', 'Google']);
const SUB_DOMESTIC = {
  m20: { 'Z.ai': 6.1, 'Z AI': 6.1, Alibaba: 5.8, Kimi: 2.5, 'Moonshot AI': 2.5, MiniMax: 2.3 },
  m200: { 'Z.ai': 9.3, 'Z AI': 9.3, Alibaba: 6.4, Kimi: 2.5, 'Moonshot AI': 2.5, MiniMax: 2.3 }
};
export function subscriptionDivisor(creator, mode) {
  if (!mode || mode === 'api') return 1;
  if (mode !== 'm20' && mode !== 'm200') return 1;
  if (creator === 'DeepSeek') return 1;
  if (SUB_FOREIGN.has(creator)) return mode === 'm20' ? 25 : 50;
  const table = SUB_DOMESTIC[mode];
  return Object.prototype.hasOwnProperty.call(table, creator) ? table[creator] : 1;
}
/* 第 1 榜、第 4 榜的横轴说明随计价档位切换，并写明当前计价模式。 */
export function subscriptionAxisLead(chart, mode) {
  if (mode === 'm20' || mode === 'm200')
    return '当前计价：' + SUB_BILL[mode].label + '；横轴是按该档折算后的每任务成本，算法见上方说明';
  if (chart === 'fact') return '横轴为 AA 每任务成本';
  return '横轴即 AA 官方 API 的 cost_per_task.total_cost（美元原值按固定汇率 6.7 折成人民币）';
}
export function subscriptionModeLabel(mode) {
  return (SUB_BILL[mode] || SUB_BILL.api).label;
}
export function subscriptionCost(ct, creator, mode) {
  if (ct == null || ct === '' || Number.isNaN(Number(ct))) return ct;
  const div = subscriptionDivisor(creator, mode);
  return div === 1 ? Number(ct) : Number(ct) / div;
}
