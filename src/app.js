/* 模型斩杀线 v2 · 渲染层（与 core.js 同模块拼接，无 import） */
const D = window.__DATA__;
const META = D.meta;
const state = { q: '', cn: false, open: false, pm: 'p80', ds: 'aa',
                sort: { aa: { k: 'i', dir: -1 }, aihot: { k: 'sc', dir: -1 } } };

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CHARTS = [
  { id: 'cost', src: 'aa', title: '智能 × 每任务成本', tier: 'budget',
    x: { f: 'ct', better: 'low', log: true, label: '每任务成本（美元 · 对数刻度）', fmt: v => '$' + fmt.money(v) },
    y: { f: 'i', better: 'high', log: false, label: 'AA 智能指数', fmt: fmt.score },
    sub: 'AA 实测跑完智能指数全部任务的加权平均成本。阶梯线右下方的配置被支配：同样的钱买不到更高的分。' },
  { id: 'price', src: 'aihot', title: 'AIHOT 评分 × 折算价', tier: 'budget',
    x: { f: 'price', better: 'low', log: true, label: '折算价（¥/百万 Token · 对数刻度）', fmt: v => '¥' + fmt.money(v) },
    y: { f: 'sc', better: 'high', log: false, label: 'AIHOT 评分', fmt: fmt.score },
    sub: '评分来自 AIHOT 综合榜；价格按右侧所选口径折算，不是实测账单。' },
  { id: 'time', src: 'aa', title: '智能 × 每任务时间', tier: 'speed',
    x: { f: 'i', better: 'high', log: false, label: 'AA 智能指数', fmt: fmt.score },
    y: { f: 'tpt', better: 'low', log: true, label: '每任务时间（分钟 · 对数刻度）', fmt: fmt.min },
    sub: '看谁既聪明又快：阶梯线左上方的配置被支配。每任务时间仅榜单页公开配置有实测。' },
  { id: 'ttft', src: 'aa', title: '智能 × 首 Token 延迟', tier: 'speed',
    x: { f: 'i', better: 'high', log: false, label: 'AA 智能指数', fmt: fmt.score },
    y: { f: 'ttft', better: 'low', log: true, label: 'TTFT（秒 · 对数刻度）', fmt: fmt.sec },
    sub: '发请求到收到第一个 token，含排队、网络与输入处理——反映服务健不健康。' },
  { id: 'ttfat', src: 'aa', title: '智能 × 首答案延迟', tier: 'speed',
    x: { f: 'i', better: 'high', log: false, label: 'AA 智能指数', fmt: fmt.score },
    y: { f: 'ttfat', better: 'low', log: true, label: 'TTFAT（秒 · 对数刻度）', fmt: fmt.sec },
    sub: '推理模型思考完才吐出首答案；和 TTFT 分开看，才知道等待花在思考还是排队。' }
];

function xval(d, ch) { return ch.id === 'price' ? blendPrice(d, state.pm) : d[ch.x.f]; }
function yval(d, ch) { return d[ch.y.f]; }
function passes(d) {
  if (state.cn && !d.cn) return false;
  if (state.open && !d.o) return false;
  if (state.q) {
    const q = state.q.toLowerCase();
    if (!((d.n || '').toLowerCase().includes(q) || (d.c || '').toLowerCase().includes(q))) return false;
  }
  return true;
}
function points(ch) {
  const src = ch.src === 'aa' ? D.aa : D.aihot;
  return src.filter(passes).map(d => ({ ...d, _x: xval(d, ch), _y: yval(d, ch) }))
            .filter(p => num(p._x) && num(p._y))
            .filter(p => (!ch.x.log || p._x > 0) && (!ch.y.log || p._y > 0));
}

/* ---------- 坐标 ---------- */
const W = 980, H = 520, ML = 66, MR = 128, MT = 20, MB = 48;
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

function renderChart(ch, animate) {
  const pts = points(ch);
  const svgEl = document.getElementById('svg-' + ch.id);
  const tierEl = document.getElementById('tiers-' + ch.id);
  const noteEl = document.getElementById('note-' + ch.id);
  if (!pts.length) {
    svgEl.innerHTML = '<text x="490" y="260" text-anchor="middle" class="empty-t">当前筛选下没有可用数据</text>';
    tierEl.innerHTML = ''; noteEl.textContent = ''; return;
  }
  const top = topN(pts, p => p._y, ch.y.better === 'high' ? 'desc' : 'asc', 30);
  const fr = pareto(pts.map(p => ({ ...p, x: p._x, y: p._y })), ch.x.better, ch.y.better);
  const frIds = new Set(fr.map(p => p._id));
  const shown = unionBy(top, fr);
  const sx = ch.x.log ? scaleLog(pts.map(p => p._x)) : scaleLin(pts.map(p => p._x));
  const sy = ch.y.log ? scaleLog(pts.map(p => p._y)) : scaleLin(pts.map(p => p._y));
  const X = v => ML + sx.pos(v) * IW;
  const Y = v => MT + (1 - sy.pos(v)) * IH;

  let g = '';
  sx.ticks.forEach(t => {
    g += `<line x1="${X(t)}" y1="${MT}" x2="${X(t)}" y2="${MT + IH}" class="grid"/>` +
         `<text x="${X(t)}" y="${MT + IH + 18}" text-anchor="middle" class="tick">${esc(ch.x.fmt(t))}</text>`;
  });
  sy.ticks.forEach(t => {
    g += `<line x1="${ML}" y1="${Y(t)}" x2="${ML + IW}" y2="${Y(t)}" class="grid"/>` +
         `<text x="${ML - 8}" y="${Y(t) + 3.5}" text-anchor="end" class="tick">${esc(ch.y.fmt(t))}</text>`;
  });
  g += `<text x="${ML + IW / 2}" y="${H - 8}" text-anchor="middle" class="axis">${esc(ch.x.label)}</text>`;
  g += `<text transform="translate(16 ${MT + IH / 2}) rotate(-90)" text-anchor="middle" class="axis">${esc(ch.y.label)}</text>`;

  const path = stepPath(fr, X, Y, ML, ML + IW);
  g += `<path d="${path.head}" class="front-dash"/><path d="${path.tail}" class="front-dash"/>`;
  g += `<path d="${path.solid}" class="front-solid" id="front-${ch.id}"/>`;

  shown.forEach(p => {
    const on = frIds.has(p._id);
    g += `<circle cx="${X(p._x)}" cy="${Y(p._y)}" r="${on ? 5.5 : 4}" class="${on ? 'dot front' : 'dot'}" ` +
         `fill="${esc(p.color || '#697068')}" data-id="${esc(p._id)}" data-ch="${ch.id}" tabindex="0" ` +
         `role="img" aria-label="${esc(p.n)} ${esc(p.e || '')} ${esc(ch.x.fmt(p._x))} ${esc(ch.y.fmt(p._y))}"/>`;
  });
  const placed = [];
  const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  fr.forEach(p => {
    const w = p.n.length * 6.1 + 10;
    const right = X(p._x) > ML + IW - 90;
    const x0 = right ? X(p._x) - 9 - w : X(p._x) + 9;
    for (const dy of [-12, 18, -27, 33]) {
      const box = [x0 - 2, Y(p._y) + dy - 11, x0 + w + 2, Y(p._y) + dy + 4];
      if (box[0] < ML - 4 || box[2] > W - 4 || placed.some(b => hit(box, b))) continue;
      placed.push(box);
      g += `<text x="${right ? X(p._x) - 9 : X(p._x) + 9}" y="${Y(p._y) + dy}" text-anchor="${right ? 'end' : 'start'}" class="flab">${esc(p.n)}</text>`;
      break;
    }
  });
  svgEl.innerHTML = g;
  svgEl.setAttribute('viewBox', `0 0 ${W} ${H}`);

  if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const el = document.getElementById('front-' + ch.id);
    const len = el.getTotalLength();
    el.style.strokeDasharray = len;
    el.style.strokeDashoffset = len;
    el.getBoundingClientRect();
    el.style.transition = 'stroke-dashoffset 1.1s ease-out';
    el.style.strokeDashoffset = '0';
  }

  const rows = fr.map(p => {
    const gate = ch.tier === 'budget' ? '≤ ' + ch.x.fmt(p._x) : '≥ ' + ch.x.fmt(p._x);
    return `<li><span class="tgate num">${esc(gate)}</span>` +
           `<span class="tname">${esc(p.n)}${p.e ? `<i class="eff num">${esc(p.e)}</i>` : ''}</span>` +
           `<b class="tval num">${esc(ch.y.fmt(p._y))}</b></li>`;
  }).join('');
  tierEl.innerHTML = `<div class="tier-h"><span>斩杀线上 <b class="num">${fr.length}</b> 个配置</span>` +
                     `<span>${ch.tier === 'budget' ? '各档预算能买到的最高分' : '各档智能能买到的最快速度'}</span></div>` +
                     `<ul class="tier-list">${rows}</ul>`;
  noteEl.textContent = `入图 ${shown.length} 个配置（按${ch.y.label}前 30 ∪ 全量前沿）；线外 ${pts.length - fr.length} 个被支配。`;
}

/* ---------- 明细表 ---------- */
const COLS = {
  aa: [
    { k: 'n', t: '模型 / 配置', get: d => esc(d.n) + (d.e ? ` <i class="eff num">${esc(d.e)}</i>` : '') },
    { k: 'c', t: '厂商', get: d => esc(d.c) },
    { k: 'i', t: '智能指数', num: true, get: d => fmt.score(d.i) },
    { k: 'ct', t: '每任务成本', num: true, get: d => num(d.ct) ? '$' + fmt.money(d.ct) : '—' },
    { k: 'tpt', t: '每任务 min', num: true, get: d => num(d.tpt) ? fmt.min(d.tpt) : '—' },
    { k: 'ttft', t: 'TTFT s', num: true, get: d => num(d.ttft) ? fmt.sec(d.ttft) : '—' },
    { k: 'ttfat', t: 'TTFAT s', num: true, get: d => num(d.ttfat) ? fmt.sec(d.ttfat) : '—' },
    { k: 't', t: 'tok/s', num: true, get: d => num(d.t) ? fmt.min(d.t) : '—' },
    { k: 'tags', t: '属性', get: d => (d.cn ? '<span class="tag">国产</span>' : '') + (d.o ? '<span class="tag open">开源</span>' : '') }
  ],
  aihot: [
    { k: 'n', t: '模型', get: d => esc(d.n) },
    { k: 'c', t: '厂商', get: d => esc(d.c) },
    { k: 'sc', t: 'AIHOT 评分', num: true, get: d => fmt.score(d.sc) },
    { k: 'cache', t: '缓存 ¥', num: true, get: d => fmt.money(d.cache) },
    { k: 'inp', t: '输入 ¥', num: true, get: d => fmt.money(d.inp) },
    { k: 'out', t: '输出 ¥', num: true, get: d => fmt.money(d.out) },
    { k: 'price', t: '折算价 ¥', num: true, get: d => { const v = blendPrice(d, state.pm); return num(v) ? fmt.money(v) : '—'; } },
    { k: 'cov', t: '评测覆盖', num: true, get: d => d.cov == null ? '—' : d.cov + ' 项' },
    { k: 'tags', t: '属性', get: d => (d.cn ? '<span class="tag">国产</span>' : '') + (d.o ? '<span class="tag open">开源</span>' : '') }
  ]
};
function renderTable() {
  const ds = state.ds, cols = COLS[ds], st = state.sort[ds];
  const src = (ds === 'aa' ? D.aa : D.aihot).filter(passes);
  const val = d => ds === 'aihot' && st.k === 'price' ? blendPrice(d, state.pm) : d[st.k];
  const rows = topN(src, val, st.dir === -1 ? 'desc' : 'asc', 30);
  const head = cols.map(c =>
    `<th data-k="${c.k}" class="${c.num ? 'r' : ''} ${st.k === c.k ? 'sorted' : ''}">${c.t}` +
    (st.k === c.k ? (st.dir === -1 ? ' ↓' : ' ↑') : '') + '</th>').join('');
  const body = rows.map(d => '<tr>' + cols.map(c =>
    `<td class="${c.num ? 'r num' : ''}">${c.get(d)}</td>`).join('') + '</tr>').join('');
  document.getElementById('tbl').innerHTML = `<thead><tr>${head}</tr></thead><tbody>${body}</tbody>`;
  document.getElementById('tbl-note').textContent =
    `按当前排序显示前 ${rows.length} 条，共 ${src.length} 条符合筛选；点表头重排。`;
  document.querySelectorAll('#tbl th').forEach(th => th.onclick = () => {
    const k = th.dataset.k;
    if (st.k === k) st.dir = -st.dir; else { st.k = k; st.dir = -1; }
    renderTable();
  });
}

/* ---------- 提示浮层 ---------- */
const tip = document.getElementById('tip');
function showTip(circle) {
  const ch = CHARTS.find(c => c.id === circle.dataset.ch);
  const src = ch.src === 'aa' ? D.aa : D.aihot;
  const d = src.find(x => x._id === circle.dataset.id);
  if (!d) return;
  const line = (k, v) => `<div class="tr"><span>${k}</span><span>${esc(v)}</span></div>`;
  let h = `<div class="tip-h">${esc(d.n)}${d.e ? ` <i class="eff num">${esc(d.e)}</i>` : ''}</div>` +
          `<div class="tip-c">${esc(d.c)}</div>`;
  if (ch.src === 'aa') {
    h += line('智能指数', fmt.score(d.i)) +
         line('每任务成本', num(d.ct) ? '$' + fmt.money(d.ct) : '—') +
         line('每任务时间', num(d.tpt) ? fmt.min(d.tpt) + ' min' : '—') +
         line('TTFT / TTFAT', (num(d.ttft) ? fmt.sec(d.ttft) : '—') + ' / ' + (num(d.ttfat) ? fmt.sec(d.ttfat) : '—') + ' s') +
         line('输出速度', num(d.t) ? fmt.min(d.t) + ' tok/s' : '—');
  } else {
    h += line('AIHOT 评分', fmt.score(d.sc)) +
         line('缓存/输入/输出', '¥' + fmt.money(d.cache) + ' / ¥' + fmt.money(d.inp) + ' / ¥' + fmt.money(d.out)) +
         line('折算价（' + RATIOS[state.pm].label + '）', '¥' + fmt.money(blendPrice(d, state.pm))) +
         line('评测覆盖', d.cov == null ? '—' : d.cov + ' 项');
  }
  tip.innerHTML = h;
  tip.hidden = false;
  const r = circle.getBoundingClientRect();
  const tw = tip.offsetWidth, thh = tip.offsetHeight;
  let x = r.left + r.width / 2 - tw / 2, y = r.top - thh - 10;
  x = Math.max(8, Math.min(innerWidth - tw - 8, x));
  if (y < 8) y = r.bottom + 10;
  tip.style.left = x + 'px'; tip.style.top = y + 'px';
}
document.addEventListener('mouseover', e => { if (e.target.classList.contains('dot')) showTip(e.target); });
document.addEventListener('mouseout', e => { if (e.target.classList.contains('dot')) tip.hidden = true; });
document.addEventListener('focusin', e => { if (e.target.classList.contains('dot')) showTip(e.target); });
document.addEventListener('focusout', e => { if (e.target.classList.contains('dot')) tip.hidden = true; });

/* ---------- 装配 ---------- */
function renderAll(animate) {
  CHARTS.forEach((c, i) => renderChart(c, animate && i === 0));
  renderTable();
  document.getElementById('pm-hint').textContent = RATIOS[state.pm].hint;
}
function fillMeta() {
  const c = META.counts;
  const s = META.stamp;
  document.getElementById('stamp').textContent =
    `快照 ${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)} ${s.slice(9, 11)}:${s.slice(11, 13)} UTC`;
  document.getElementById('m-universe').textContent = c.aa_universe;
  document.getElementById('m-models').textContent = c.aa_unique_models;
  document.getElementById('m-tpt').textContent = c.aa_universe - D.aa.filter(d => !num(d.tpt)).length;
  document.getElementById('m-aihot').textContent = c.aihot;
  document.getElementById('m-version').textContent = META.sources.aa_board.index_version || '5.0.2';
  document.getElementById('foot-ver').textContent = 'v2.0.0';
}
document.getElementById('q').addEventListener('input', e => { state.q = e.target.value.trim(); renderAll(false); });
document.getElementById('f-cn').addEventListener('click', e => { state.cn = !state.cn; e.currentTarget.classList.toggle('on', state.cn); renderAll(false); });
document.getElementById('f-open').addEventListener('click', e => { state.open = !state.open; e.currentTarget.classList.toggle('on', state.open); renderAll(false); });
document.querySelectorAll('#pm-box button').forEach(b => b.addEventListener('click', () => {
  state.pm = b.dataset.pm;
  document.querySelectorAll('#pm-box button').forEach(x => x.classList.toggle('on', x === b));
  renderAll(false);
}));
document.querySelectorAll('#ds-box button').forEach(b => b.addEventListener('click', () => {
  state.ds = b.dataset.ds;
  document.querySelectorAll('#ds-box button').forEach(x => x.classList.toggle('on', x === b));
  renderTable();
}));
fillMeta();
renderAll(true);