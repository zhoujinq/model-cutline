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
/* v2.21.0 《赛博斗蛐蛐主榜》：原始分加权综合 = 十项全能 0.60 + AA 智能分 0.20 + AIHOT 0.20。
   缺项不补 0：只按已有来源重新归一权重，并返回缺项清单供展示层标注。
   正式名次只给三榜齐全的模型；缺项模型进「参考区（缺项）」，不占正式名次——
   十项全能原始分尺度偏高，只靠它一项的模型若混排会挤进前列，破坏锚点（第 1 GPT 6.3 Astra、第 2 Claude Opus 5.6）。 */
export const CRICKET_WEIGHTS = { allround: 0.6, aa: 0.2, aihot: 0.2 };
export const CRICKET_SOURCES = [['allround', '十项全能'], ['aa', 'AA 智能分'], ['aihot', 'AIHOT']];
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
export function modelKey(d) {
  const name = cricketKey(d.n), maker = nk(d.c);
  return name ? JSON.stringify([name, MAKER_ALIAS.get(maker) || maker]) : '';
}

export function cricketScore(parts, weights = CRICKET_WEIGHTS) {
  let sum = 0, wsum = 0;
  const missing = [], used = [];
  for (const [k] of CRICKET_SOURCES) {
    const v = parts ? parts[k] : null;
    if (typeof v === 'number' && isFinite(v)) { sum += weights[k] * v; wsum += weights[k]; used.push(k); }
    else missing.push(k);
  }
  return { score: wsum > 0 ? +(sum / wsum).toFixed(10) : null, missing, used, complete: missing.length === 0 && used.length === 3 };
}

export function cricketBoard(allroundModels, aaRows, aihotRows) {
  const rows = new Map();
  const row = (k, n, c) => {
    if (!rows.has(k)) rows.set(k, { key: k, n, c: c || '', allround: null, aa: null, aihot: null, aa_e: null, logo: null, logoDark: 0, cn: 0, o: 0, country: null });
    return rows.get(k);
  };
  for (const d of allroundModels || []) {
    if (d.status && d.status !== 'ranked') continue;
    const k = modelKey(d);
    if (!k || !num(d.total)) continue;
    const r = row(k, d.n, d.c);
    if (r.allround != null && r.allround >= d.total) continue;
    r.allround = d.total; r.ar_rank = d.rank; r.n = d.n;
    r.logo = d.logo || r.logo; r.logoDark = d.logoDark || 0; r.cn = d.cn || 0; r.o = d.o || 0; r.country = d.country || r.country;
  }
  const effort = ['', 'non-reasoning', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
  for (const d of aaRows || []) {
    const k = modelKey(d);
    if (!k || !num(d.i)) continue;
    const r = row(k, d.n, d.c);
    if (r.aa == null || d.i > r.aa || (d.i === r.aa && effort.indexOf(d.e) > effort.indexOf(r.aa_e))) {
      r.aa = d.i; r.aa_e = d.e || null; r.aa_n = d.n; r.aa_slug = d.slug;
    }
    if (!r.logo && d.logo) { r.logo = d.logo; r.logoDark = d.logoDark || 0; }
    if (r.country == null) { r.cn = d.cn || 0; r.o = d.o || 0; r.country = d.country || null; }
  }
  for (const d of aihotRows || []) {
    const k = modelKey(d);
    if (!k || !num(d.sc)) continue;
    const r = row(k, d.n, d.c);
    if (r.aihot == null || d.sc > r.aihot) r.aihot = d.sc;
    if (!r.logo && d.logo) { r.logo = d.logo; r.logoDark = d.logoDark || 0; }
  }
  const all = [...rows.values()].map(r => ({ ...r, ...cricketScore(r) })).filter(r => r.score != null);
  const byScore = (a, b) => (b.score - a.score) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  const official = all.filter(r => r.complete).sort(byScore);
  official.forEach((r, i) => { r.rank = (i > 0 && official[i - 1].score === r.score) ? official[i - 1].rank : i + 1; });
  const reference = all.filter(r => !r.complete).sort(byScore);
  reference.forEach(r => { r.rank = null; });
  return { official, reference };
}
