import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RATIOS, blendPrice, pareto, stepPath, topN, unionBy, logTicks, linTicks, labelBins, nk, bestPerModel, gatePass, convPrice, FX_USD_CNY, CUR_SYM } from './core.js';

test('折算价 7:2:1 复现 AIHOT 原价（DeepSeek V4.1 Flash 1017）', () => {
  const d = { cache: 0.02, inp: 1, out: 4 };
  assert.ok(Math.abs(blendPrice(d, 'gen') - 0.614) < 1e-9);
});

test('折算价默认 80:13:7', () => {
  const d = { cache: 0.02, inp: 1, out: 4 };
  assert.ok(Math.abs(blendPrice(d) - 0.426) < 1e-9);
  assert.ok(Math.abs(blendPrice(d, 'p80') - 0.426) < 1e-9);
});

test('折算价缺任一价格返回 null', () => {
  assert.equal(blendPrice({ cache: 1, inp: 2, out: null }), null);
  assert.equal(blendPrice({ cache: undefined, inp: 2, out: 3 }, 'gen'), null);
});

test('五套口径权重和归一', () => {
  const d = { cache: 1, inp: 1, out: 1 };
  for (const k of Object.keys(RATIOS)) assert.ok(Math.abs(blendPrice(d, k) - 1) < 1e-9);
});

test('帕累托：成本低×分高，被支配点剔除', () => {
  const pts = [{ x: 1, y: 10, id: 'a' }, { x: 2, y: 20, id: 'b' }, { x: 3, y: 15, id: 'c' }, { x: 2, y: 12, id: 'd' }];
  const fr = pareto(pts, 'low', 'high');
  assert.deepEqual(fr.map(p => p.id), ['a', 'b']);
});

test('帕累托：智能高×时间短（双向相反）', () => {
  const pts = [{ x: 60, y: 10, id: 'a' }, { x: 50, y: 5, id: 'b' }, { x: 40, y: 3, id: 'c' }, { x: 55, y: 30, id: 'd' }];
  const fr = pareto(pts, 'high', 'low');
  assert.deepEqual(fr.map(p => p.id), ['c', 'b', 'a']);
});

test('帕累托：同坐标去重、空值剔除', () => {
  const pts = [{ x: 1, y: 1, id: 'a' }, { x: 1, y: 1, id: 'b' }, { x: null, y: 5, id: 'c' }, { x: 2, y: NaN, id: 'd' }];
  const fr = pareto(pts, 'low', 'high');
  assert.equal(fr.length, 1);
});

test('帕累托：同 x 只留更优 y', () => {
  const fr = pareto([{ x: 1, y: 5, id: 'a' }, { x: 1, y: 9, id: 'b' }], 'low', 'high');
  assert.deepEqual(fr.map(p => p.id), ['b']);
});

test('阶梯路径横平竖直且单调', () => {
  const fr = pareto([{ x: 1, y: 10 }, { x: 2, y: 20 }, { x: 4, y: 30 }], 'low', 'high');
  const sx = x => x * 10, sy = y => 100 - y;
  const { solid, head, tail } = stepPath(fr, sx, sy, 0, 8);
  assert.equal(solid, 'M10,90 L20,90 L20,80 L40,80 L40,70');
  assert.equal(head, 'M0,90 L10,90');
  assert.equal(tail, 'M40,70 L80,70');
});

test('空前沿不产路径', () => {
  assert.deepEqual(stepPath([], x => x, y => y, 0, 1), { solid: '', head: '', tail: '' });
});

test('topN 跳空值、方向正确', () => {
  const arr = [{ v: 5 }, { v: null }, { v: 9 }, { v: 1 }, { v: NaN }];
  assert.deepEqual(topN(arr, d => d.v, 'desc', 2).map(d => d.v), [9, 5]);
  assert.deepEqual(topN(arr, d => d.v, 'asc', 2).map(d => d.v), [1, 5]);
});

test('unionBy 去重保序', () => {
  const a = [{ _id: 1 }, { _id: 2 }], b = [{ _id: 2 }, { _id: 3 }];
  assert.deepEqual(unionBy(a, b).map(d => d._id), [1, 2, 3]);
});

test('跨源名称归一：连字符/空格/大小写等价（v2.1.1 漏配事故）', () => {
  assert.equal(nk('MiMo-V2.6-Flash'), nk('MiMo V2.6 Flash'));
  assert.equal(nk('GPT-6.2 Astra'), nk('gpt6.2astra'));
});

test('每模型只留最高档：有分让位无分、高分覆盖低分（v2.2.0 口径）', () => {
  const rows = [{ n: 'A', i: 40 }, { n: 'A', i: 55 }, { n: 'A', i: null }, { n: 'B', i: null }, { n: 'B', i: 31 }];
  const out = bestPerModel(rows, r => r.n, r => r.i);
  assert.deepEqual(out.map(r => [r.n, r.i]), [['A', 55], ['B', 31]]);
});

test('起评线矩阵：全局守30、筛选让位、无分不误杀（v2.2.1 口径）', () => {
  assert.equal(gatePass(29, true, false), false);
  assert.equal(gatePass(30, true, false), true);
  assert.equal(gatePass(29, true, true), true);
  assert.equal(gatePass(null, true, false), true);
  assert.equal(gatePass(29, false, false), true);
  assert.equal(gatePass(29, true, false, 25), true);
  assert.equal(gatePass(24, true, false, 25), false);
});

test('标签分度：每2分一档只标档内最高分', () => {
  const pts = [{ s: 65, id: 'a' }, { s: 64, id: 'b' }, { s: 63, id: 'c' }, { s: 62.2, id: 'd' },
               { s: 61.5, id: 'e' }, { s: 60, id: 'f' }, { s: 59, id: 'g' }];
  assert.deepEqual(labelBins(pts, p => p.s, 2).map(p => p.id), ['a', 'c', 'e', 'g']);
});

test('对数刻度 1/2/5 步进', () => {
  assert.deepEqual(logTicks(0.1, 30), [0.1, 0.2, 0.5, 1, 2, 5, 10, 20]);
});

test('对数刻度非正区间返回空（0 成本配置保护）', () => {
  assert.deepEqual(logTicks(0, 10), []);
  assert.deepEqual(logTicks(-1, 10), []);
  assert.deepEqual(logTicks(NaN, 10), []);
});

test('线性刻度覆盖区间', () => {
  const t = linTicks(0, 70, 7);
  assert.ok(t[0] >= 0 && t[t.length - 1] <= 70 && t.length >= 5);
});

test('v2.5.0 固定汇率 6.7：美元→人民币乘、人民币→美元除', () => {
  assert.equal(FX_USD_CNY, 6.7);
  assert.ok(Math.abs(convPrice(2, 'usd', 'cny') - 13.4) < 1e-9);
  assert.ok(Math.abs(convPrice(13.4, 'cny', 'usd') - 2) < 1e-9);
});

test('v2.5.0 同币种不变换、缺价返回 null 不补 0', () => {
  assert.equal(convPrice(3.5, 'usd', 'usd'), 3.5);
  assert.equal(convPrice(3.5, 'cny', 'cny'), 3.5);
  assert.equal(convPrice(null, 'usd', 'cny'), null);
  assert.equal(convPrice(undefined, 'cny', 'usd'), null);
  assert.equal(convPrice('', 'usd', 'cny'), null);
});

test('v2.5.0 币种符号表', () => {
  assert.deepEqual(CUR_SYM, { cny: '¥', usd: '$' });
});

test('v2.5.0 换算单调：美元价排序与人民币价排序一致（前沿/前30不受币种影响）', () => {
  const usd = [0.1, 2, 0.5, 10];
  const cny = usd.map(v => convPrice(v, 'usd', 'cny'));
  const ord = a => a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]).map(p => p[1]);
  assert.deepEqual(ord(usd), ord(cny));
});

test('v2.11.0 事实准确率图：成本更低且准确率更高构成前沿，智能分不参与支配', () => {
  const pts = [
    { x: 0.41, y: 23.8, i: 37, id: 'cheap' },
    { x: 0.60, y: 42.5, i: 32, id: 'value' },
    { x: 0.96, y: 40.0, i: 65, id: 'dominated' }, // 更贵且准确率更低；高智能分也不能挽救
    { x: 4.00, y: 78.5, i: 62, id: 'accurate' },
    { x: 26.54, y: 94.0, i: 65, id: 'best' }
  ];
  assert.deepEqual(pareto(pts, 'low', 'high').map(p => p.id), ['cheap', 'value', 'accurate', 'best']);
});

test('v2.11.0 事实图契约：横轴每任务成本、纵轴事实准确率，AA 仅筛选', () => {
  const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  const block = app.match(/\{ id: 'fact',[\s\S]*?good: \{[^\n]+ \} \},/);
  assert.ok(block, '找不到 fact 图定义');
  assert.match(block[0], /title: '事实准确率 × 每任务成本'/);
  assert.match(block[0], /x: \{ f: 'ct', better: 'low', log: true/);
  assert.match(block[0], /y: \{ f: 'accuracy', better: 'high', log: false/);
  assert.match(block[0], /tier: 'budget'/);
  assert.match(block[0], /good: \{ c: 'tl', t: '越左上越好', s: '更便宜 · 更准确'/);
  assert.doesNotMatch(block[0], /y: \{ f: 'i'/);
});

test('v2.18.0 七个榜编号与选项卡顺序：十项全能排第 2', () => {
  const html = readFileSync(new URL('./_template_v2.html', import.meta.url), 'utf8');
  const views = [...html.matchAll(/data-view="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(views, ['cost', 'allround', 'price', 'fact', 'time', 'ttft', 'ttfat', 'table', 'method']);
  const nos = [...html.matchAll(/<span class="vno">(\d)<\/span>/g)].map(m => m[1]);
  assert.deepEqual(nos, ['1', '2', '3', '4', '5', '6', '7']);
  assert.match(html, /<span class="ver num">__VER__<\/span>/);
});

test('v2.18.0 十项全能面板：模板有面板位、渲染层有渲染函数，且不进帕累托图配置', () => {
  const html = readFileSync(new URL('./_template_v2.html', import.meta.url), 'utf8');
  const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  assert.match(html, /<div class="panel chart" id="panel-allround" role="tabpanel" hidden><\/div>/);
  assert.match(app, /function renderAllround\(\)/);
  assert.match(app, /const VIEWS = \['cost', 'allround', 'price', 'fact', 'time', 'ttft', 'ttfat', 'table', 'method'\];/);
  assert.match(app, /renderAllround\(\);\n  if \(state\.view === 'table'\) renderTable\(\);/);
  assert.doesNotMatch(app, /id: 'allround'/, '十项全能不是斩杀线，不得进 CHARTS/MEDIA');
});

test('v2.18.0 口径面板写明十项全能来源与 UP 主免责口径', () => {
  const html = readFileSync(new URL('./_template_v2.html', import.meta.url), 'utf8');
  assert.match(html, /AI 十项全能（AI Decathlon，第 2 榜）/);
  assert.match(html, /仅供娱乐，不衡量模型综合能力/);
  assert.match(html, /七个榜的编号（v2\.18\.0 起固定/);
});

test('v2.12.0 Omniscience 上游改版：面板显示状态空态，且不谎报版本号', () => {
  const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  assert.match(app, /<h3>AA-Omniscience\$\{omni\.length \?/);
  assert.match(app, /omniMeta\.status/);
  assert.match(app, /不使用旧表补位/);
});

test('v2.18.1 币种单位标签：英文不再写死 USD，随币种联动，默认人民币为 RMB', () => {
  const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('./_template_v2.html', import.meta.url), 'utf8');
  assert.match(app, /const curCode = \(\) => state\.cur === 'cny' \? 'RMB' : 'USD';/);
  assert.match(app, /get ct\(\) \{ return 'Cost per Task \(' \+ curCode\(\) \+ '\)'; \}/);
  assert.match(app, /get pr\(\) \{ return 'Blended Price \(per 1M tokens, ' \+ curCode\(\) \+ '\)'; \}/);
  assert.match(app, /const enOf = v => \(typeof v === 'function' \? v\(\) : \(v \|\| ''\)\);/);
  assert.match(app, /\$\{esc\(enOf\(ch\.titleEn\)\)\}/);
  assert.match(app, /\$\{esc\(enOf\(ch\.x\.en\)\)\}/);
  assert.match(app, /function syncEnLabels\(\)/);
  assert.match(html, /<span class="en-sub" data-en="ct">Cost per Task \(RMB\)<\/span>/);
  assert.match(html, /data-cur-label="pr"/);
  assert.doesNotMatch(html, /data-en="ct">Cost per Task \(USD\)/, '表头不得再写死 USD 单位');
});

test('v2.18.2 成本口径统一：横轴即 AA 官方 cost_per_task.total_cost，不设 AA 官方口径按钮；币种标志统一 RMB', () => {
  const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('./_template_v2.html', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /costMode/, '不再有成本口径切换状态');
  assert.doesNotMatch(app, /function costChart\(/, '不再有 AA 官方口径图表分支');
  assert.doesNotMatch(app, /passesOfficial/, '不再有官方口径筛选分支');
  assert.doesNotMatch(app, /id="cost-mode"/, '不再渲染 AA 官方口径按钮');
  assert.doesNotMatch(app, /function syncCostMode\(/, '不再有口径置灰逻辑');
  assert.doesNotMatch(app, /'CNY'/, '站内不再出现 CNY 币种码，统一 RMB/USD');
  assert.match(app, /Official Price \(' \+ curCode\(\) \+ '\)'/);
  assert.match(app, /Official Price \(per 1M tokens · ' \+ curCode\(\) \+ '\)'/);
  assert.match(app, /cost_per_task\.total_cost/, '成本图说明写明横轴即 AA 官方 API 字段');
  assert.doesNotMatch(html, /body\.cost-aa/, '模板不再有口径置灰样式');
  assert.doesNotMatch(html, /切换 AA 官方口径/, '口径区不再宣传已撤销的按钮');
  assert.doesNotMatch(html, /Cost per Task \(USD\)/, '口径区不再把 USD 写成固定单位');
});

test('v2.18.1 十项全能：抓取源切到已发布站点数据，面板展示上游标注', () => {
  const fetchSrc = readFileSync(new URL('./fetch_v2.py', import.meta.url), 'utf8');
  const build = readFileSync(new URL('./build_data_v2.py', import.meta.url), 'utf8');
  const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  assert.match(fetchSrc, /AI-All-Round-Bench\/gh-pages\/' \+ path/);
  assert.match(fetchSrc, /\('tasks', 'decathlon\/data\/tasks\.json'\)/);
  assert.doesNotMatch(fetchSrc, /AI-All-Round-Bench\/main\//, '不再抓落后的 main 分支');
  assert.match(build, /'source_branch': 'gh-pages'/);
  assert.match(build, /'notes': notes/);
  assert.match(app, /上游标注（评分员备注）/);
});
