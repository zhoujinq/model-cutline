// v2.25.0 《赛博斗蛐蛐主榜》打磨验收：国产/开源开关（单独与组合）、标题居中与字体一致、
// 多余说明移除、顶栏与分类按钮右侧不裁切、展开参考榜单后 12 列可横向查看、移动端 390 布局。
// 运行：node src/validate_cricket_v225.mjs --url http://127.0.0.1:PORT/index.html [--offline offline/model-cutline-offline.html]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || '/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright');
const args = process.argv.slice(2);
const arg = (n, f = '') => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : f; };
const base = arg('--url', 'http://127.0.0.1:18791/index.html');
const offline = arg('--offline');
const browser = await chromium.launch({ headless: true, executablePath: process.env.EDGE_PATH || '/usr/bin/google-chrome' });
let passed = 0; const errors = [];
const check = (name, cond, detail) => { assert.ok(cond, name + ' ' + JSON.stringify(detail)); passed++; console.log('ok', name); };
async function open(url, w, h, sel = '#ck-official tbody tr') {
  const c = await browser.newContext({ viewport: { width: w, height: h } });
  const p = await c.newPage();
  p.on('pageerror', e => errors.push(String(e)));
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto(url, { waitUntil: 'networkidle' });
  await p.waitForSelector(sel);
  await p.evaluate(() => document.fonts.ready);
  return { c, p };
}
const HEAD = ['名次', '模型', '上线日期', '平均速度', '编程', '科研', '专业办公', '知识问答', '综合评分'];
const rowsOf = (p, sel = '#ck-official') => p.evaluate(sel => [...document.querySelectorAll(sel + ' tbody tr')].map(r => ({
  rank: r.querySelector('.ck-rank')?.innerText.trim(),
  name: r.querySelector('.ck-name')?.textContent,
  pills: [...r.querySelectorAll('.ck-dom .ck-pill')].map(x => x.textContent.trim()),
  text: r.innerText.replace(/\s+/g, ' ').trim(),
})), sel);

async function platformFonts(c, p, sel) {
  const s = await c.newCDPSession(p);
  await s.send('DOM.enable'); await s.send('CSS.enable');
  const { root } = await s.send('DOM.getDocument');
  const { nodeId } = await s.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
  const f = await s.send('CSS.getPlatformFontsForNode', { nodeId });
  return f.fonts;
}

async function headerEdges(p) {
  return p.evaluate(() => {
    const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
    const els = [...document.querySelectorAll('.masthead .meta span, .toolbar .cats .cat, .viewbar .vtab, #panel-cricket .ck-head button, #panel-cricket .ck-head h2')].filter(vis);
    const bad = els.filter(el => { const r = el.getBoundingClientRect(); return r.right > innerWidth + 0.5 || r.left < -0.5; })
      .map(el => [el.textContent.trim(), Math.round(el.getBoundingClientRect().right)]);
    const clippedText = els.filter(el => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible').map(el => el.textContent.trim());
    return { bad, clippedText, sw: document.documentElement.scrollWidth, vw: innerWidth };
  });
}

try {
  for (const [w, h] of [[1280, 800], [1440, 900], [1536, 864], [1920, 1080]]) {
    const { c, p } = await open(base + '#cricket', w, h);
    const ui = await p.evaluate(() => {
      const h2 = document.querySelector('#panel-cricket .ck-head h2');
      const r = h2.getBoundingClientRect();
      const left = document.querySelector('#panel-cricket .ck-head-left').getBoundingClientRect();
      const right = document.querySelector('#ck-toggle').getBoundingClientRect();
      const heads = [...document.querySelectorAll('#ck-official thead th')].map(x => x.querySelector('.ck-th-label')?.childNodes[0]?.textContent.trim());
      const panelText = document.querySelector('#panel-cricket').innerText;
      return {
        title: h2.textContent.trim(), center: (r.left + r.right) / 2, vw: innerWidth,
        font: getComputedStyle(h2).fontFamily, brandFont: getComputedStyle(document.querySelector('.brand')).fontFamily,
        leftHasSwitches: !!document.querySelector('#panel-cricket .ck-head-left #ck-f-cn') && !!document.querySelector('#panel-cricket .ck-head-left #ck-f-open'),
        leftRight: left.right, rightLeft: right.left, h2Left: r.left, h2Right: r.right,
        cnLabel: document.querySelector('#ck-f-cn').innerText.trim(), openLabel: document.querySelector('#ck-f-open').innerText.trim(),
        cnRole: document.querySelector('#ck-f-cn').getAttribute('role'),
        heads, sub: document.querySelector('#panel-cricket .ck-sub')?.textContent.trim(),
        bar: !!document.querySelector('#panel-cricket .ck-bar'), caption: !!document.querySelector('#panel-cricket caption'),
        panelText, btn: document.querySelector('#ck-toggle').textContent.trim(), hidden: document.querySelector('#ck-rule-box').hidden,
        rows: document.querySelectorAll('#ck-official tbody tr').length,
      };
    });
    check(`${w} 标题为「赛博斗蛐蛐主榜」且不带《》`, ui.title === '赛博斗蛐蛐主榜', ui.title);
    check(`${w} 标题水平居中`, Math.abs(ui.center - ui.vw / 2) <= 2, [ui.center, ui.vw / 2]);
    check(`${w} 开关在标题左侧、规则按钮在标题右侧`, ui.leftHasSwitches && ui.leftRight <= ui.h2Left && ui.rightLeft >= ui.h2Right, ui);
    check(`${w} 开关文字与样式同其他榜`, ui.cnLabel === '国产模型' && ui.openLabel === '开源模型' && ui.cnRole === 'switch', ui);
    check(`${w} 标题字体栈与站名一致`, ui.font === ui.brandFont, [ui.font, ui.brandFont]);
    const fh = await platformFonts(c, p, '#panel-cricket .ck-head h2');
    const fb = await platformFonts(c, p, '.brand');
    check(`${w} 标题每个字都用 Maple Mono CN 渲染，无回退字体`, fh.length === 1 && fh[0].familyName === 'Maple Mono CN' && fb[0].familyName === 'Maple Mono CN', { fh, fb });
    check(`${w} 九列表头顺序不变`, JSON.stringify(ui.heads) === JSON.stringify(HEAD), ui.heads);
    check(`${w} 默认 23 行`, ui.rows === 23, ui.rows);
    check(`${w} 去掉大说明框、正式主榜小标题和数量标签`, !ui.bar && !ui.caption && !ui.panelText.includes('以下为') && !ui.panelText.includes('正式榜 23') && !ui.panelText.includes('正式主榜'), ui.panelText.slice(0, 200));
    check(`${w} 标题下只留一行「作者主观评分，仅供参考」，规则默认折叠`, ui.sub === '作者主观评分，仅供参考' && ui.hidden && ui.btn === '查看评分规则与参考榜单' && !ui.panelText.includes('参考榜单：'), ui);
    const e = await headerEdges(p);
    check(`${w} 顶栏、分类按钮、标题行右侧无裁切，整页无横向溢出`, e.bad.length === 0 && e.clippedText.length === 0 && e.sw <= e.vw + 1, e);
    await c.close();
  }

  // 筛选
  {
    const { c, p } = await open(base + '#cricket', 1440, 900);
    const before = await rowsOf(p);
    const rankOf = Object.fromEntries(before.map(r => [r.name, r.rank]));
    const pillsOf = Object.fromEntries(before.map(r => [r.name, r.pills.join('|')]));
    const flags = await p.evaluate(() => {
      // 用十项全能面板同一套标记做对照：先不依赖页面内部函数，直接读数据里的 cn / o
      const D = window.__DATA__;
      const m = {};
      for (const x of [...(D.allround.models || []), ...D.aa, ...D.aihot]) if (!(x.n in m)) m[x.n] = { cn: !!x.cn, o: !!x.o };
      return m;
    });
    const expect = (rows, f) => rows.every(r => f(flags[r.name] || {}));
    await p.click('#ck-f-cn');
    let rows = await rowsOf(p);
    check('国产模型：只剩国产模型，且非空', rows.length > 0 && rows.length < 23 && expect(rows, f => f.cn) && (await p.getAttribute('#ck-f-cn', 'aria-checked')) === 'true', rows.map(r => r.name));
    check('国产模型：保留正式主榜原名次与方向排名', rows.every(r => r.rank === rankOf[r.name] && r.pills.join('|') === pillsOf[r.name]), rows);
    check('国产模型：筛选时显示数量', (await p.locator('#ck-count').innerText()).includes(`${rows.length} / 23`), await p.locator('#ck-count').innerText());
    const cnNames = rows.map(r => r.name).sort();
    await p.click('#ck-f-cn');
    rows = await rowsOf(p);
    check('关闭国产模型后恢复 23 行', rows.length === 23 && (await p.locator('#ck-count').count()) === 0, rows.length);
    await p.click('#ck-f-open');
    rows = await rowsOf(p);
    check('开源模型：只剩开源模型，且非空', rows.length > 0 && rows.length < 23 && expect(rows, f => f.o), rows.map(r => r.name));
    check('开源模型：保留正式主榜原名次与方向排名', rows.every(r => r.rank === rankOf[r.name] && r.pills.join('|') === pillsOf[r.name]), rows);
    const openNames = rows.map(r => r.name).sort();
    await p.click('#ck-f-cn');
    rows = await rowsOf(p);
    const both = cnNames.filter(n => openNames.includes(n));
    check('国产 + 开源：只剩同时满足两者的模型', JSON.stringify(rows.map(r => r.name).sort()) === JSON.stringify(both) && rows.length > 0, { got: rows.map(r => r.name), both });
    // 参考区同样筛选，且只在 AIHOT 出现的国产模型也能被识别
    await p.click('#ck-ref summary');
    const ref = await rowsOf(p, '#ck-reference');
    check('参考区按同样条件筛选', ref.length > 0 && expect(ref, f => f.cn && f.o), ref.map(r => r.name));
    await p.click('.vtab[data-view="allround"]');
    await p.waitForTimeout(200);
    const sync = await p.evaluate(() => [document.querySelector('#f-cn').getAttribute('aria-checked'), document.querySelector('#f-open').getAttribute('aria-checked')]);
    check('切到十项全能后工具条开关与主榜开关状态一致', sync[0] === 'true' && sync[1] === 'true', sync);
    await p.click('.vtab[data-view="cricket"]');
    await p.waitForSelector('#ck-official tbody tr');
    rows = await rowsOf(p);
    check('回到主榜后筛选仍生效', JSON.stringify(rows.map(r => r.name).sort()) === JSON.stringify(both), rows.map(r => r.name));
    await p.click('#ck-f-cn');
    await p.click('#ck-f-open');
    rows = await rowsOf(p);
    const neon = rows.findIndex(r => r.name === 'Gemini 4 Neon'), sol = rows.findIndex(r => r.name === 'GPT 6.2 Sol');
    check('关闭筛选后 23 行，Gemini 4 Neon 仍在 GPT 6.2 Sol 之前', rows.length === 23 && neon >= 0 && sol > neon, [rows.length, neon, sol]);
    // 排序在筛选下仍可用
    await p.click('#ck-f-cn');
    await p.click('#ck-official th[data-sort="speed"]');
    rows = await rowsOf(p);
    check('筛选后点击表头仍可排序', rows.length === cnNames.length && (await p.getAttribute('#ck-official th[data-sort="speed"]', 'aria-sort')) === 'descending', rows.map(r => r.name));
    await p.click('#ck-toggle');
    const note = await p.locator('#ck-rule-box').innerText();
    check('展开后规则含名次与筛选说明、参考榜单', note.includes('名次与筛选') && note.includes('参考榜单：') && note.includes('固定四分位'), note.slice(0, 80));
    for (const w of [1280, 1440]) {
      await p.setViewportSize({ width: w, height: 900 });
      const ex = await p.evaluate(() => {
        const wrap = document.querySelector('#panel-cricket .tbl-wrap');
        const n = document.querySelectorAll('#ck-official thead th').length;
        wrap.scrollLeft = 99999;
        const last = document.querySelector('#ck-official thead th:last-child').getBoundingClientRect();
        const wr = wrap.getBoundingClientRect();
        return { n, lastRight: last.right, wrapRight: wr.right, vw: innerWidth, sw: document.documentElement.scrollWidth };
      });
      check(`${w} 展开参考榜单后 12 列，最后一列可完整看到`, ex.n === 12 && ex.lastRight <= Math.min(ex.wrapRight, ex.vw) + 1 && ex.sw <= ex.vw + 1, ex);
    }
    await c.close();
  }

  // 其他榜：三档计价保留，工具条开关仍在
  {
    const { c, p } = await open(base + '#cost', 1440, 900, '.seg-bill button');
    const bills = await p.evaluate(() => [...document.querySelectorAll('.seg-bill button')].map(b => b.textContent.trim()));
    check('三档计价按钮保留', JSON.stringify(bills) === JSON.stringify(['API 计价', '$20/月订阅折算价', '$200/月订阅折算价']), bills);
    const sw = await p.evaluate(() => [document.querySelector('#f-cn').getBoundingClientRect().width > 0, document.querySelector('#f-open').getBoundingClientRect().width > 0]);
    check('其他榜工具条的国产/开源开关仍在', sw[0] && sw[1], sw);
    const e = await headerEdges(p);
    check('第 1 榜 1440 顶栏右侧无裁切', e.bad.length === 0 && e.sw <= e.vw + 1, e);
    await c.close();
  }

  // 移动端
  {
    const { c, p } = await open(base + '#cricket', 390, 844);
    const m = await p.evaluate(() => {
      const h2 = document.querySelector('#panel-cricket .ck-head h2').getBoundingClientRect();
      const cn = document.querySelector('#ck-f-cn').getBoundingClientRect();
      const op = document.querySelector('#ck-f-open').getBoundingClientRect();
      const btn = document.querySelector('#ck-toggle').getBoundingClientRect();
      return { sw: document.documentElement.scrollWidth, vw: innerWidth, center: (h2.left + h2.right) / 2, title: document.querySelector('#panel-cricket .ck-head h2').textContent.trim(),
        cn: cn.toJSON(), op: op.toJSON(), btn: btn.toJSON() };
    });
    check('移动端 390 无整页横向溢出', m.sw <= m.vw + 1, m);
    check('移动端标题居中且为「赛博斗蛐蛐主榜」', m.title === '赛博斗蛐蛐主榜' && Math.abs(m.center - 195) <= 2, m);
    check('移动端两个开关与规则按钮完整可见', [m.cn, m.op, m.btn].every(r => r.left >= 0 && r.right <= 390 && r.height >= 20) && m.btn.height >= 36, m);
    const e = await headerEdges(p);
    // 移动端选项卡栏本身设计为左右滑动，只检查顶栏快照与分类按钮是否完整落在屏内
    const me = await p.evaluate(() => [...document.querySelectorAll('.masthead .meta span, .toolbar .cats .cat')].filter(el => el.getBoundingClientRect().width > 0)
      .map(el => [el.textContent.trim(), Math.round(el.getBoundingClientRect().left), Math.round(el.getBoundingClientRect().right)]).filter(([, l, r]) => l < 0 || r > innerWidth));
    check('移动端顶栏与分类按钮无裁切', me.length === 0, me);
    await p.click('#ck-f-cn');
    const rows = await rowsOf(p);
    check('移动端国产开关生效', rows.length > 0 && rows.length < 23, rows.length);
    await c.close();
  }

  if (offline) {
    const { c, p } = await open(pathToFileURL(path.resolve(offline)).href + '#cricket', 1440, 900);
    const t = await p.evaluate(() => document.querySelector('#panel-cricket .ck-head h2').textContent.trim());
    const fh = await platformFonts(c, p, '#panel-cricket .ck-head h2');
    await p.click('#ck-f-open');
    const rows = await rowsOf(p);
    check('离线版标题、字体与开源开关一致', t === '赛博斗蛐蛐主榜' && fh.length === 1 && fh[0].familyName === 'Maple Mono CN' && rows.length > 0 && rows.length < 23, { t, fh, n: rows.length });
    await c.close();
  }
  check('控制台零错误', errors.length === 0, errors);
  console.log(`passed ${passed}`);
} finally {
  await browser.close();
}
