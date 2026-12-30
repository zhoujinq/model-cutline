// v2.25.0 起说明文字改为标题下的 .ck-sub；其余九列检查不变。
// v2.24.0 《赛博斗蛐蛐主榜》九列改版浏览器验收：列顺序、排序、规则折叠、宽屏铺满、移动端可用、三档计价保留。
// 运行：node src/validate_cricket_v224.mjs --url http://127.0.0.1:PORT/index.html [--offline offline/model-cutline-offline.html]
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
const table = p => p.evaluate(() => {
  const t = document.querySelector('#ck-official');
  return {
    heads: [...t.querySelectorAll('thead th')].map(x => x.querySelector('.ck-th-label')?.childNodes[0]?.textContent.trim() || x.childNodes[0].textContent.trim()),
    rows: [...t.querySelectorAll('tbody tr')].map(r => [...r.children].map(td => td.innerText.replace(/\s+/g, ' ').trim())),
    names: [...t.querySelectorAll('tbody tr .ck-name')].map(x => x.textContent),
    sorted: [...t.querySelectorAll('thead th[aria-sort]')].filter(x => x.getAttribute('aria-sort') !== 'none').map(x => [x.dataset.sort, x.getAttribute('aria-sort')]),
  };
});
try {
  for (const [w, h] of [[1920, 1080], [1440, 900]]) {
    const { c, p } = await open(base + '#cricket', w, h);
    const t = await table(p);
    check(`${w} 九列表头顺序`, JSON.stringify(t.heads) === JSON.stringify(HEAD), t.heads);
    check(`${w} 正式主榜 23 行`, t.rows.length === 23, t.rows.length);
    check(`${w} 默认按综合评分降序`, JSON.stringify(t.sorted) === JSON.stringify([['score', 'descending']]), t.sorted);
    const neon = t.names.indexOf('Gemini 4 Neon'), sol = t.names.indexOf('GPT 6.2 Sol');
    check(`${w} Gemini 4 Neon 排在 GPT 6.2 Sol 之前`, neon >= 0 && sol >= 0 && neon < sol, [neon, sol]);
    const ui = await p.evaluate(() => {
      const lead = document.querySelector('.ck-sub').innerText;
      const note = document.querySelector('#ck-rule-box');
      const bar = document.querySelector('.viewbar').getBoundingClientRect();
      const tb = document.querySelector('#ck-official').getBoundingClientRect();
      return { lead, hidden: note.hidden, barW: bar.width, tbW: tb.width, vw: innerWidth, sw: document.documentElement.scrollWidth,
        btn: document.querySelector('#ck-toggle').textContent.trim(), body: document.body.innerText };
    });
    check(`${w} 默认只写作者主观评分，规则与来源折叠`, ui.lead.includes('作者主观评分') && ui.hidden && ui.btn === '查看评分规则与参考榜单' &&
      !ui.body.includes('参考榜单：'), ui);
    check(`${w} 宽屏铺满：内容区宽度 ≥ 视口 92%`, ui.barW >= ui.vw * 0.92 && ui.tbW >= ui.vw * 0.8, ui);
    check(`${w} 无整页横向溢出`, ui.sw <= ui.vw + 1, ui);
    const grok = t.rows.find(r => r[1].startsWith('Grok 4.7'));
    const haiku = t.rows.find(r => r[1].startsWith('Claude Haiku 5.5'));
    check(`${w} 缺失值显示 —`, grok[3] === '—' && haiku[6] === '—', [grok, haiku]);
    check(`${w} 上线日期与速度为真实值`, t.rows[0][2] === '2026-12-11' && t.rows[1][3] === '126.5 tok/s', t.rows.slice(0, 2));
    await p.click('#ck-official th[data-sort="speed"]');
    let s = await table(p);
    check(`${w} 点击平均速度按降序，缺失排最后`, s.sorted[0][0] === 'speed' && s.sorted[0][1] === 'descending' && s.names[0] === 'Gemini 4 Helium' && s.names.at(-1) === 'Grok 4.7', [s.sorted, s.names]);
    await p.click('#ck-official th[data-sort="speed"]');
    s = await table(p);
    check(`${w} 再点平均速度改为升序，缺失仍排最后`, s.sorted[0][1] === 'ascending' && s.names[0] === 'GPT 6.3 Astra' && s.names.at(-1) === 'Grok 4.7', [s.sorted, s.names]);
    await p.click('#ck-official th[data-sort="professional"]');
    s = await table(p);
    check(`${w} 按专业办公降序，第一为 Gemini 4 Neon，缺分排最后`, s.names[0] === 'Gemini 4 Neon' && s.names.at(-1) === 'Claude Haiku 5.5', s.names);
    await p.click('#ck-official th[data-sort="rel"]');
    s = await table(p);
    const rels = s.rows.map(r => r[2]);
    check(`${w} 按上线日期降序`, s.sorted[0][0] === 'rel' && rels.every((v, i) => i === 0 || rels[i - 1] >= v), rels);
    await p.keyboard.press('Enter');
    await p.click('#ck-toggle');
    const ex = await p.evaluate(() => ({ hidden: document.querySelector('#ck-rule-box').hidden, text: document.querySelector('#ck-rule-box').innerText,
      heads: [...document.querySelectorAll('#ck-official thead th')].length }));
    check(`${w} 展开后说明综合规则与四个方向、日期、速度的来源`, !ex.hidden && ex.text.includes('固定四分位') && ex.text.includes('四个方向的主观评分与排名') &&
      ex.text.includes('上线日期与平均速度') && ex.text.includes('参考榜单：') && ex.heads === 12, ex);
    await c.close();
  }
  {
    const { c, p } = await open(base + '#cost', 1920, 1080, '.seg-bill button[data-bill]');
    const bills = await p.evaluate(() => [...document.querySelectorAll('#billbar .seg-bill button')].map(b => b.textContent.trim()));
    check('三档计价按钮保留', JSON.stringify(bills) === JSON.stringify(['API 计价', '$20/月订阅折算价', '$200/月订阅折算价']), bills);
    const w = await p.evaluate(() => [document.querySelector('main .wrap, main').getBoundingClientRect().width, innerWidth, document.documentElement.scrollWidth]);
    check('第 1 榜宽屏无横向溢出', w[2] <= w[1] + 1, w);
    await c.close();
  }
  {
    const { c, p } = await open(base + '#cricket', 390, 844);
    const m = await p.evaluate(() => {
      const wrap = document.querySelector('#panel-cricket .tbl-wrap');
      return { sw: document.documentElement.scrollWidth, vw: innerWidth, canScroll: wrap.scrollWidth > wrap.clientWidth + 1,
        hint: getComputedStyle(document.querySelector('.ck-swipe-hint')).display, toggle: document.querySelector('#ck-toggle').getBoundingClientRect().toJSON() };
    });
    check('移动端 390 无整页横向溢出', m.sw <= m.vw + 1, m);
    check('移动端表格可横向滑动并有提示', m.canScroll && m.hint === 'block', m);
    check('移动端规则按钮完整可见', m.toggle.left >= 0 && m.toggle.right <= 390 && m.toggle.height >= 36, m.toggle);
    await p.evaluate(() => { document.querySelector('#panel-cricket .tbl-wrap').scrollLeft = 9999; });
    const sc = await p.evaluate(() => {
      const md = document.querySelector('#ck-official tbody td.ck-model').getBoundingClientRect();
      const s = document.querySelector('#ck-official tbody td.ck-score').getBoundingClientRect();
      return { model: [md.left, md.right], score: [s.left, s.right] };
    });
    check('移动端滑到最右时模型列固定、综合评分可见', sc.model[0] >= 0 && sc.model[1] < sc.score[0] && sc.score[1] <= 390, sc);
    await c.close();
  }
  if (offline) {
    const { c, p } = await open(pathToFileURL(path.resolve(offline)).href + '#cricket', 1920, 1080);
    const t = await table(p);
    check('离线版九列表头顺序', JSON.stringify(t.heads) === JSON.stringify(HEAD), t.heads);
    await c.close();
  }
  check('控制台零错误', errors.length === 0, errors);
  console.log(`passed ${passed}`);
} finally {
  await browser.close();
}
