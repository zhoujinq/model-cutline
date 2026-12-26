/* 模型斩杀线 v2 · 核心算法（纯函数，node --test 可测） */

export const RATIOS = {
  p80:  { label: '本站 93:6:1', w: [93, 6, 1],
          hint: '本站实测：缓存 : 输入 : 输出 = 93 : 6 : 1。基于 30 天约 1.96 万次真实 Agent 调用、19.1 亿 token 实测：缓存输入 93.3% / 未缓存输入 5.7% / 输出 1.0%；v2.20.2 起替代原先折中假设的 80:13:7；不是 AIHOT 官方比例。' },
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
