import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RATIOS, blendPrice, pareto, stepPath, topN, unionBy, logTicks, linTicks, labelBins, nk, bestPerModel, gatePass, convPrice, safeUrl, safeColor, fmt, FX_USD_CNY, CUR_SYM } from './core.js';
import { cricketBoard, cricketScore, cricketScore100, formatScore100, CRICKET_BREAKS } from './core.js';

test('主榜同分同名次，按模型名稳定展示，下一名跳号，零分有效', () => {
  const rows = ['Z', 'A', 'B'].map(n => ({ n, total: n === 'B' ? 0 : 1, i: 1, sc: 2 }));
  for (const list of [rows, [...rows].reverse()]) {
    const board = cricketBoard(list, list, list);
    assert.deepEqual(board.official.map(r => [r.n, r.rank]), [['A', 1], ['Z', 1], ['B', 3]]);
  }
  assert.equal(cricketScore({}).score, null);
  assert.equal(cricketScore({allround: 0, aa: null, aihot: 80}).score, 20.12);
});

test('缺项、无效值和未排名模型不会覆盖有效分或占名次', () => {
  const ar = [{n:'A', total:77}, {n:'A', total:67}, {n:'B', total:90, status:'testing'}, {n:' ', total:8}];
  const aa = [{n:'A', i:NaN}, {n:'A', i:35, e:'high'}, {n:'A', i:35, e:'xhigh'}, {n:'B', i:0}, {n:'-', i:6}];
  const ah = [{n:'A', sc:Infinity}, {n:'A', sc:40}, {n:'B', sc:'4'}, {n:'_', sc:9}];
  const b = cricketBoard(ar, aa, ah);
  assert.deepEqual(b.official.map(r => [r.n, r.allround, r.aa_e, r.aihot]), [['A',77,'xhigh',40]]);
  assert.deepEqual(b.reference.map(r => [r.n, r.score, r.rank, r.missing]), [['B',0,null,['allround','aihot']]]);
});

test('主榜厂商别名可合并，同名异厂与相近版本不能拼成完整模型', () => {
  const ar = [{n:'M-1', c:'A', total:30}, {n:'Kimi K3.1 Pro', c:'Moonshot AI', total:55}];
  const aa = [{n:'M 1', c:'B', i:50}, {n:'Kimi K3.1 Pro', c:'Kimi', i:43}];
  const ah = [{n:'M 1', c:'A', sc:40}, {n:'Kimi K3.1 Pro', c:'Moonshot AI', sc:67}, {n:'M 1 Preview', c:'A', sc:41}];
  const b = cricketBoard(ar, aa, ah);
  assert.deepEqual(b.official.map(r => r.n), ['Kimi K3.1 Pro']);
  assert.equal(b.reference.length, 3);
});

test('折算价 7:2:1 复现 AIHOT 原价（DeepSeek V4.1 Flash 1017）', () => {
  const d = { cache: 0.02, inp: 1, out: 4 };
  assert.ok(Math.abs(blendPrice(d, 'gen') - 0.614) < 1e-9);
});

test('折算价默认 93:6:1（v2.20.2 真实 Agent 用量实测）', () => {
  const d = { cache: 0.02, inp: 1, out: 4 };
  assert.deepEqual(RATIOS.p80.w, [93, 6, 1]);
  assert.equal(RATIOS.p80.label, '本站 93:6:1');
  assert.ok(Math.abs(blendPrice(d) - 0.1186) < 1e-9);
  assert.ok(Math.abs(blendPrice(d, 'p80') - 0.1186) < 1e-9);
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
  const block = app.match(/\{ id: 'fact',[\s\S]*?good: \{[^\r\n]+ \} \},/);
  assert.ok(block, '找不到 fact 图定义');
  assert.match(block[0], /title: '事实准确率 × 每任务成本'/);
  assert.match(block[0], /x: \{ f: 'ct', better: 'low', log: true/);
  assert.match(block[0], /y: \{ f: 'accuracy', better: 'high', log: false/);
  assert.match(block[0], /tier: 'budget'/);
  assert.match(block[0], /good: \{ c: 'tl', t: '越左上越好', s: '更便宜 · 更准确'/);
  assert.doesNotMatch(block[0], /y: \{ f: 'i'/);
});

test('v2.18.0 七个榜编号与选项卡顺序：十项全能排第 2；v2.19.0 时光机排在第 7 榜之后', () => {
  const html = readFileSync(new URL('./_template_v2.html', import.meta.url), 'utf8');
  const views = [...html.matchAll(/data-view="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(views, ['cricket', 'cost', 'allround', 'price', 'fact', 'time', 'ttft', 'ttfat', 'tm', 'table', 'method']);
  const nos = [...html.matchAll(/<span class="vno">(\d)<\/span>/g)].map(m => m[1]);
  assert.deepEqual(nos, ['1', '2', '3', '4', '5', '6', '7', '8'], 'v2.26.0 八个榜编号 1–8，时光机不占榜号');
  assert.match(html, /<span class="ver num">__VER__<\/span>/);
});

test('v2.18.0 十项全能面板：模板有面板位、渲染层有渲染函数，且不进帕累托图配置', () => {
  const html = readFileSync(new URL('./_template_v2.html', import.meta.url), 'utf8');
  const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  assert.match(html, /<div class="panel chart" id="panel-allround" role="tabpanel" hidden><\/div>/);
  assert.match(app, /function renderAllround\(\)/);
  assert.match(app, /const VIEWS = \['cricket', \'cost', 'allround', 'price', 'fact', 'time', 'ttft', 'ttfat', 'tm', 'table', 'method'\];/);
  // 用 \s* 而不是 \n：仓库 core.autocrlf=true，签出后可能是 CRLF，断言不能被换行符绑死
  assert.match(app, /if \(v === 'allround'\) \{[\s\S]*?renderAllround\(\);/, '第 3 榜「榜单」视图仍渲染十项全能排名列表');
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

/* ---------- v2.19.0 斩杀镜时光机 ---------- */

test('v2.19.0 时光机：模板有选项卡与面板位，渲染层有周选择/切周/历史行详情，且不进 CHARTS', () => {
  const html = readFileSync(new URL('./_template_v2.html', import.meta.url), 'utf8');
  const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  assert.match(html, /<button class="vtab" role="tab" data-view="tm" aria-selected="false">时光机<\/button>/);
  assert.match(html, /<div class="panel" id="panel-tm" role="tabpanel" hidden>/);
  assert.match(html, /<div class="tm-bar" id="tm-bar"><\/div>/);
  assert.match(html, /<div class="panel chart" id="panel-tm-chart" hidden><\/div>/);
  assert.match(app, /tmc\.hidden = v !== 'tm';/, '内层图表面板必须跟着视图显隐');
  assert.match(app, /tmc\.hidden = true;/, '切到图像/视频类别时也要收起时光机图表面板');
  assert.match(html, /window\.__TM__ = __TM_JSON__;/);
  for (const fn of ['function tmSet(week)', 'function renderTmBar()', 'function renderTm(animate)',
                    'function tmGo(week, step)', 'function syncFilters()', 'function openTmModel(d)',
                    'function tmToday()', 'function parseHash(h)']) {
    assert.match(app, new RegExp(fn.replace(/[()]/g, '\\$&')), '缺 ' + fn);
  }
  assert.match(app, /const TMCH = \{ id: 'tm', src: 'tm'/, '时光机图源是 tm，不是 aa');
  assert.doesNotMatch(app, /\{ id: 'tm', src: 'aa'/, '时光机不得混进主视图的 aa 源');
  assert.match(app, /if \(v === 'tm'\) \{ renderTm\(animate\); return; \}/);
  assert.match(app, /const hash = v === 'tm' \? '#tm-' \+ TM\.week : '#' \+ v;/);
  assert.match(app, /\/\^tm-\(\\d\{4\}-\\d\{2\}-\\d\{2\}\|today\)\$\//, '支持 #tm-<周日> / #tm-today 深链');
});

test('v2.19.0 时光机：历史行不污染主视图 D.aa，且走时光机专属详情', () => {
  const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  assert.match(app, /tm: TM\.rows/, '按图取源，历史行只在 tm 源里');
  assert.doesNotMatch(app, /tm: D\.aa/, '时光机不得取主视图的 AA 行');
  assert.match(app, /\/\^t\\d\{8\}-\\d\{4\}\$\/\.test\(String\(id \|\| ''\)\)/, 'openModel 顶部按 t 前缀分发');
  assert.match(app, /openTmModel\(t\); return;/);
  assert.match(app, /本期快照分数/);
  assert.match(app, /历史页面未标注 AA 指数版本号，分数只在本期可比/);
  assert.match(app, /const assetSrc = p => \(p && window\.__ASSETS__ && window\.__ASSETS__\[p\]\) \|\| p;/);
  const uses = (app.match(/assetSrc\(/g) || []).length;
  assert.equal(uses, 7, '6 处 logo 引用（image href / md.logo / 4× d.logo / v2.27.0 榜单表格）都要走 assetSrc');
});

test('v2.19.0 时光机：站点注入每周 JSON，离线版按路径去重内联（不再逐处内联）', () => {
  const site = readFileSync(new URL('./build_site_v2.py', import.meta.url), 'utf8');
  const off = readFileSync(new URL('./build_offline.py', import.meta.url), 'utf8');
  assert.match(site, /__TM_JSON__/);
  assert.match(site, /__NTM__/);
  assert.match(site, /timemachine\/index\.json|os\.path\.join\(ROOT, 'timemachine'\)/);
  assert.match(site, /idx\['weeks'\] if isinstance\(idx, dict\) else idx/);
  assert.match(off, /DATA_LINE_RE/, '数据区单独摘出，不逐处内联');
  assert.match(off, /window\.__ASSETS__/, '每个不同路径只内联一次，写进映射');
  assert.match(off, /asset_map\[rel\] = uri/);
});

test('v2.19.0 时光机：口径区写明只做第 1 榜、原样展示、分数只在本周内可比', () => {
  const html = readFileSync(new URL('./_template_v2.html', import.meta.url), 'utf8');
  assert.match(html, /v2\.19\.0 斩杀镜时光机（只做第 1 榜）/);
  assert.match(html, /原样展示，不做修正/);
  assert.match(html, /分数只在本周内可比/);
  assert.match(html, /其余六榜不做时光机/);
  assert.match(html, /__NTM__ 周/);
});
test('v2.19.1 十项全能：国产/开源开关在面板生效（arPasses 读 state.cn/state.open，行带 cn/o 字段）', () => {
  const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  const build = readFileSync(new URL('./build_data_v2.py', import.meta.url), 'utf8');
  const block = app.match(/const arPasses = d => \{[\s\S]*?\n\};/);
  assert.ok(block, '找不到 arPasses');
  assert.match(block[0], /if \(state\.cn && !d\.cn\) return false;/, '国产开关必须过滤十项全能行');
  assert.match(block[0], /if \(state\.open && !d\.o\) return false;/, '开源开关必须过滤十项全能行');
  assert.doesNotMatch(app, /国产开源开关/, '面板头不再写「国产开源开关不适用」');
  assert.match(build, /r\['cn'\] = 1 if r\.get\('country'\) == 'cn' else 0/, '管线按上游 region 给行补国产标记');
  assert.match(build, /aa_open\[k\] if k in aa_open else \(tail\[0\] if tail else is_open\(r\['n'\], open_map, None, None\)\)/, '开源标记沿用站内定源：AA 同名或尾词+厂商匹配，未命中走 is_open');
});
test('v2.20.1 开源口径＝权重已公开 或 官方亲口承诺开源：MiniMax M4 记开源，承诺来源只认官方一手', () => {
  const build = readFileSync(new URL('./build_data_v2.py', import.meta.url), 'utf8');
  const ov = build.match(/OPEN_OVERRIDE = \{[\s\S]*?\}/);
  assert.ok(ov, '找不到 OPEN_OVERRIDE');
  assert.match(ov[0], /'minimax m4': 1/, '官方已公开承诺开源（技术报告自述 open-weight + 官方 README + 官方博客）→ 记开源');
  assert.match(ov[0], /'glm 5\.4': 1/, 'GLM-5.4 已开放权重');
  const promised = build.match(/OPEN_PROMISED = \{[\s\S]*?\n\}/);
  assert.ok(promised, '找不到 OPEN_PROMISED（承诺态必须登记官方一手来源）');
  assert.match(promised[0], /'minimax m4'/, 'M4 的承诺来源要登记');
  assert.match(promised[0], /官方/, '承诺来源必须是官方一手');
  assert.match(build, /第三方/, '口径要写明第三方传闻不算');
  assert.match(build, /2026-12-25/, '口径变更需带日期注记');
  const keys = [...promised[0].matchAll(/^\s*'([^']+)':/gm)].map(m => m[1]);
  assert.ok(keys.length >= 1, '承诺表至少一条');
  for (const k of keys) assert.match(ov[0], new RegExp("'" + k + "': 1"), '承诺键 ' + k + ' 必须在 override 记开源');
});
test('v2.20.0 第 5 榜子榜：十项全能「平均速度」接进智能分 × 每任务时间榜单，保留一键切换按钮', () => {
  const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  const build = readFileSync(new URL('./build_data_v2.py', import.meta.url), 'utf8');
  const html = readFileSync(new URL('./_template_v2.html', import.meta.url), 'utf8');
  const block = app.match(/const SPEED = \{[\s\S]*?good: \{[^\r\n]*\}\s*\};/);
  assert.ok(block, '找不到 SPEED 子榜定义');
  assert.match(block[0], /id: 'speed', panelId: 'panel-time', src: 'allround'/, '子榜复用第 5 榜面板，源是十项全能');
  assert.match(block[0], /title: '智能分 × 平均速度'/, '子榜标题');
  assert.match(block[0], /x: \{ f: 'i', better: 'high'/, '横轴为 AA 智能分');
  assert.match(block[0], /y: \{ f: 'tps', better: 'high'/, '纵轴为十项全能平均速度 tok/s');
  assert.match(block[0], /noEff: true/, '子榜不适用思考档筛选（十项全能行的档位是 UP 主的 harness 档）');
  assert.match(app, /allround: \(D\.allround && D\.allround\.models\) \|\| \[\]/, 'points() 要能取到十项全能源');
  assert.match(app, /ch\.panelId \|\|/, 'renderChart 按 panelId 复用面板');
  assert.match(app, /id="time-mode"/, '第 5 榜面板头要保留切换按钮');
  assert.match(app, /data-mode="time"/);
  assert.match(app, /data-mode="speed"/);
  assert.match(app, /state\.speed \? SPEED : c/, 'renderAll 按子榜状态换图');
  assert.match(app, /node\.dataset\.ch === 'speed' \? SPEED/, '悬浮提示要认得子榜');
  assert.match(app, /ai_id/, '点子榜芯片要能回落到对应 AA 行详情');
  assert.match(build, /def join_allround_speed\(/, '管线要有速度/智能分匹配函数');
  assert.match(build, /'plottable'/, '匹配统计写入 counts');
  assert.match(html, /\.seg-mode/, '模板要有切换按钮样式');
});


test('边界加固：blendPrice 空对象、未知口径、非有限数均返回 null', () => {
  assert.equal(blendPrice(null), null);
  assert.equal(blendPrice({ cache: 1, inp: 2, out: 3 }, 'unknown_ratio'), null);
  assert.equal(blendPrice({ cache: Infinity, inp: 2, out: 3 }), null);
  assert.equal(blendPrice({ cache: NaN, inp: 2, out: 3 }), null);
  assert.deepEqual(RATIOS.p80.w, [93, 6, 1]);
  assert.equal(FX_USD_CNY, 6.7);
});

test('边界加固：logTicks 对 Infinity / NaN / 非正区间立即返回空数组不死循环', () => {
  assert.deepEqual(logTicks(1, Infinity), []);
  assert.deepEqual(logTicks(Infinity, Infinity), []);
  assert.deepEqual(logTicks(NaN, 10), []);
  assert.deepEqual(logTicks(10, 1), []);
});

test('边界加固：linTicks 非法区间与非正刻度数返回空，且不产出 -0', () => {
  assert.deepEqual(linTicks(10, 5), []);
  assert.deepEqual(linTicks(0, 10, 0), []);
  assert.deepEqual(linTicks(0, 10, -3), []);
  assert.deepEqual(linTicks(NaN, 10), []);
  assert.deepEqual(linTicks(0, Infinity), []);
  const ticks = linTicks(-2, 2, 4);
  assert.ok(ticks.includes(0));
  for (const t of ticks) assert.ok(!Object.is(t, -0), '不应产出 -0');
});

test('边界加固：convPrice 拒绝 Infinity / 布尔值 / 非数字字符串', () => {
  assert.equal(convPrice(Infinity, 'usd', 'cny'), null);
  assert.equal(convPrice(-Infinity, 'usd', 'cny'), null);
  assert.equal(convPrice(true, 'usd', 'cny'), null);
  assert.equal(convPrice('10', 'cny', 'cny'), null);
  assert.equal(convPrice(1, 'usd', 'cny'), 6.7);
});

test('边界加固：topN 与 labelBins 防非正参数与空分数', () => {
  assert.deepEqual(topN([{ v: 1 }], d => d.v, 'desc', 0), []);
  assert.deepEqual(topN([{ v: 1 }], d => d.v, 'desc', -1), []);
  assert.deepEqual(topN(null, d => d.v), []);
  assert.deepEqual(labelBins([{ s: 10 }], d => d.s, 0), []);
  assert.deepEqual(labelBins([{ s: 10 }], d => d.s, -2), []);
  const binned = labelBins([{ id: 'a', s: null }, { id: 'b', s: NaN }, { id: 'c', s: 41.2 }], d => d.s, 2);
  assert.deepEqual(binned.map(x => x.id), ['c']);
});

test('边界加固：fmt 遇 null / undefined / NaN / Infinity 返回 — 不抛错', () => {
  for (const fn of [fmt.sec, fmt.money, fmt.min, fmt.score]) {
    assert.equal(fn(null), '—');
    assert.equal(fn(undefined), '—');
    assert.equal(fn(NaN), '—');
    assert.equal(fn(Infinity), '—');
  }
});

test('安全加固：safeUrl 仅放行 http/https，拦截 javascript:/data:/控制字符', () => {
  assert.equal(safeUrl('https://artificialanalysis.ai/models'), 'https://artificialanalysis.ai/models');
  assert.equal(safeUrl('  http://example.com/a  '), 'http://example.com/a');
  assert.equal(safeUrl('javascript:alert(1)'), '');
  assert.equal(safeUrl('JAVASCRIPT:alert(1)'), '');
  assert.equal(safeUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(safeUrl('vbscript:msgbox(1)'), '');
  assert.equal(safeUrl('https://example.com/\nfoo'), '');
  assert.equal(safeUrl(''), '');
  assert.equal(safeUrl(null), '');
});

test('安全加固：safeColor 仅放行安全 hex/命名色/rgb/hsl，拦截 style 注入', () => {
  assert.equal(safeColor('#1a2b3c'), '#1a2b3c');
  assert.equal(safeColor('#fff'), '#fff');
  assert.equal(safeColor('black'), 'black');
  assert.equal(safeColor('rgb(10, 20, 30)'), 'rgb(10, 20, 30)');
  assert.equal(safeColor('red; background:url(javascript:alert(1))'), '#697068');
  assert.equal(safeColor('expression(alert(1))'), '#697068');
  assert.equal(safeColor(null), '#697068');
});

test('回归：榜单「输出速度」列按展示值 d.t 排序，图像厂商筛选随类别刷新', async () => {
  const { createRequire } = await import('node:module');
  const { spawn } = await import('node:child_process');
  const { pathToFileURL } = await import('node:url');
  const require = createRequire(import.meta.url);
  const candidates = [
    process.env.PLAYWRIGHT_PATH,
    'playwright',
    '/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules/playwright',
  ].filter(Boolean);
  let chromium = null;
  for (const c of candidates) {
    try { chromium = require(c).chromium; break; } catch {}
  }
  assert.ok(chromium, '需要 Playwright 才能做榜单排序的浏览器回归');
  const root = new URL('..', import.meta.url);
  const port = 18765;
  const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {
    cwd: root, stdio: 'ignore',
  });
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.EDGE_PATH || '/usr/bin/google-chrome',
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    let ready = false;
    for (let i = 0; i < 40 && !ready; i++) {
      try {
        const res = await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'domcontentloaded', timeout: 5000 });
        ready = !!(res && res.ok());
      } catch {
        await new Promise(r => setTimeout(r, 150));
      }
    }
    assert.ok(ready, '本地页面未能打开');
    await page.waitForSelector('#ck-official tbody tr');
    const cricketRows = await page.locator('#ck-official tbody tr').count();
    assert.ok(cricketRows >= 2, 'v2.21 主榜正式区应仍有数据');

    await page.click('.vtab[data-view="table"]');
    await page.waitForSelector('#tbody tr');
    await page.click('#tbl thead th[data-k="e2e"]');
    const desc = await page.$$eval('#tbody tr', rows => rows.map(tr => {
      const id = tr.dataset.id;
      const d = (window.__DATA__.aa || []).concat(window.__DATA__.aihot || []).find(x => x._id === id);
      const cell = tr.children[8] ? tr.children[8].textContent.trim() : '';
      return { id, t: d && typeof d.t === 'number' && isFinite(d.t) ? d.t : null, cell };
    }));
    assert.ok(desc.length > 5, '榜单行太少');
    const speeds = desc.map(r => r.t);
    const present = speeds.filter(v => v != null);
    assert.ok(present.length > 5, '输出速度有效值太少');
    assert.ok(new Set(present).size > 1, '输出速度没有区分度，无法判断排序');
    for (let i = 1; i < speeds.length; i++) {
      const a = speeds[i - 1], b = speeds[i];
      if (a == null) assert.equal(b, null, '空的输出速度应排在最后');
      else if (b != null) assert.ok(a >= b, `输出速度降序被破坏: ${a} 之后是 ${b}`);
    }
    const shown = desc.find(r => r.t != null);
    assert.ok(shown && shown.cell !== '—' && shown.cell !== '', '输出速度列应展示 d.t');

    await page.click('#tbl thead th[data-k="e2e"]');
    const asc = await page.$$eval('#tbody tr', rows => rows.map(tr => {
      const id = tr.dataset.id;
      const d = (window.__DATA__.aa || []).concat(window.__DATA__.aihot || []).find(x => x._id === id);
      return d && typeof d.t === 'number' && isFinite(d.t) ? d.t : null;
    }));
    for (let i = 1; i < asc.length; i++) {
      const a = asc[i - 1], b = asc[i];
      if (a == null) assert.equal(b, null, '升序时空值仍应在最后');
      else if (b != null) assert.ok(a <= b, `输出速度升序被破坏: ${a} 之后是 ${b}`);
    }

    await page.click('.cats [data-cat="image"]');
    await page.waitForSelector('.cats [data-cat="image"].on');
    const imageLabels = await page.$$eval('#f-maker option', opts => opts.map(o => o.textContent.trim()));
    assert.ok(imageLabels.includes('Ideogram'), '切到图像竞技场后厂商下拉应包含图像专属厂商 Ideogram，实际: ' + imageLabels.join(','));
    await page.click('.cats [data-cat="video"]');
    const videoLabels = await page.$$eval('#f-maker option', opts => opts.map(o => o.textContent.trim()));
    assert.ok(videoLabels.includes('Pika Art'), '切到视频竞技场后厂商下拉应包含视频专属厂商 Pika Art，实际: ' + videoLabels.join(','));
    assert.equal(errors.length, 0, errors.join('\n'));
  } finally {
    await browser.close();
    server.kill();
  }
});

test('v2.22.0 固定四分位换算：节点精确值、边界、舍入中点与单调性', () => {
  for (let j = 0; j < 5; j++) {
    assert.equal(cricketScore100([CRICKET_BREAKS[0][j], CRICKET_BREAKS[1][j], CRICKET_BREAKS[2][j]]), j * 2500);
  }
  assert.equal(cricketScore({ allround: 95, aa: 70, aihot: 82 }).score100, 9081);
  assert.equal(cricketScore({ allround: 0, aa: 100, aihot: 100 }).score100, 4000);
  assert.equal(cricketScore({ allround: 0, aa: null, aihot: 80 }).score100, 2012);
  assert.equal(cricketScore({ allround: null, aa: null, aihot: null }).score100, null);
  assert.equal(cricketScore({ allround: 68.8, aa: null, aihot: null }).score100, 7563);
  assert.equal(cricketScore({ allround: null, aa: 37.01, aihot: null }).score100, 2503);
  assert.equal(formatScore100(8761), '87.61');
  assert.equal(formatScore100(5), '0.05');
  for (const bad of [true, '50', NaN, Infinity, -0.01, 100.01, 48.321]) {
    assert.throws(() => cricketScore({ allround: bad, aa: null, aihot: null }), RangeError);
  }
  for (let idx = 0; idx < 3; idx++) {
    let prev = -1;
    for (let x = 0; x <= 10000; x += 25) {
      const xs = [null, null, null];
      xs[idx] = x;
      const sc = cricketScore100(xs);
      assert.ok(sc >= prev, '单调性破坏 idx=' + idx + ' x=' + x);
      prev = sc;
    }
  }
});

test('v2.22.0 AA 多档优先取最高思考档（即使低档分略高）', () => {
  const b = cricketBoard(
    [{ n: 'M', c: 'OpenAI', total: 50 }],
    [{ n: 'M', c: 'OpenAI', i: 60, e: 'high', slug: 'm-high' }, { n: 'M', c: 'OpenAI', i: 59, e: 'max', slug: 'm-max' }],
    [{ n: 'M', c: 'OpenAI', sc: 70 }]
  );
  assert.equal(b.official[0].aa, 59);
  assert.equal(b.official[0].aa_e, 'max');
});

/* ---------- v2.23.0 订阅计价三按钮 ---------- */
import { subscriptionDivisor, subscriptionCost, subscriptionAxisLead, subscriptionModeLabel, SUB_BILL } from './core.js';

const subLatest = JSON.parse(readFileSync(new URL('./data/latest.json', import.meta.url), 'utf8'));
function subRow(name, effort) {
  const row = subLatest.aa.find(d => d.n === name && (effort === undefined || (d.e || '') === effort));
  if (!row) throw new Error('missing ' + name + ' ' + effort);
  return row;
}

test('v2.23.0 订阅计价：三个按钮文案与默认 API 计价', () => {
  assert.equal(SUB_BILL.api.label, 'API 计价');
  assert.equal(SUB_BILL.m20.label, '$20/月订阅折算价');
  assert.equal(SUB_BILL.m200.label, '$200/月订阅折算价');
  const tpl = readFileSync(new URL('./_template_v2.html', import.meta.url), 'utf8');
  assert.match(tpl, /data-bill="api" aria-pressed="true">API 计价</);
  assert.match(tpl, /data-bill="m20" aria-pressed="false">\$20\/月订阅折算价</);
  assert.match(tpl, /data-bill="m200" aria-pressed="false">\$200\/月订阅折算价</);
  assert.match(tpl, /id="billbar" hidden/);
  const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  assert.match(app, /bill: 'api'/);
  for (const row of subLatest.aa) {
    if (row.ct == null) continue;
    assert.equal(subscriptionCost(row.ct, row.c, 'api'), row.ct, row.n);
    assert.equal(subscriptionCost(row.ct, row.c, undefined), row.ct, row.n);
  }
});

test('v2.23.0 订阅计价：海外旗舰 $20/月 ÷25、$200/月 ÷50', () => {
  for (const c of ['Anthropic', 'OpenAI', 'Google']) {
    assert.equal(subscriptionDivisor(c, 'm20'), 25);
    assert.equal(subscriptionDivisor(c, 'm200'), 50);
  }
  for (const [n, e] of [['Claude Opus 5.6', 'max'], ['GPT-6.3 Astra', 'max'], ['Gemini 4 Neon', 'xhigh'], ['GPT-6.2 Sol', undefined]]) {
    const row = subRow(n, e);
    assert.ok(['Anthropic', 'OpenAI', 'Google'].includes(row.c), n);
    assert.ok(Math.abs(subscriptionCost(row.ct, row.c, 'm20') - row.ct / 25) < 1e-12, n);
    assert.ok(Math.abs(subscriptionCost(row.ct, row.c, 'm200') - row.ct / 50) < 1e-12, n);
  }
});

test('v2.23.0 订阅计价：Kimi 两档统一 2.5（K3.2 Flash 口径），含 K3.1 Pro 与 K3.2 Flash', () => {
  assert.equal(subscriptionDivisor('Kimi', 'm20'), 2.5);
  assert.equal(subscriptionDivisor('Kimi', 'm200'), 2.5);
  assert.equal(subscriptionDivisor('Moonshot AI', 'm20'), 2.5);
  for (const n of ['Kimi K3.1 Pro', 'Kimi K3.2 Flash']) {
    const rows = subLatest.aa.filter(d => d.n === n);
    assert.ok(rows.length > 0, n);
    for (const row of rows) {
      assert.equal(row.c, 'Kimi');
      if (row.ct == null) continue;
      assert.ok(Math.abs(subscriptionCost(row.ct, row.c, 'm20') - row.ct / 2.5) < 1e-12, n);
      assert.ok(Math.abs(subscriptionCost(row.ct, row.c, 'm200') - row.ct / 2.5) < 1e-12, n);
    }
  }
});

test('v2.23.0 订阅计价：DeepSeek 无订阅套餐，三档都按 API 原价', () => {
  for (const mode of ['api', 'm20', 'm200']) assert.equal(subscriptionDivisor('DeepSeek', mode), 1);
  for (const row of subLatest.aa.filter(d => d.c === 'DeepSeek' && d.ct != null)) {
    assert.equal(subscriptionCost(row.ct, row.c, 'm20'), row.ct, row.n);
    assert.equal(subscriptionCost(row.ct, row.c, 'm200'), row.ct, row.n);
  }
});

test('v2.23.0 订阅计价：智谱、千问、MiniMax 各用各的倍率', () => {
  const want = { 'Z.ai': [6.1, 9.3], Alibaba: [5.8, 6.4], MiniMax: [2.3, 2.3] };
  for (const [c, [a, b]] of Object.entries(want)) {
    assert.equal(subscriptionDivisor(c, 'm20'), a, c);
    assert.equal(subscriptionDivisor(c, 'm200'), b, c);
  }
  assert.equal(subscriptionDivisor('Z AI', 'm200'), 9.3);
  for (const [n, c] of [['GLM-5.4', 'Z.ai'], ['GLM-5.3-Flash', 'Z.ai'], ['Qwen4 Max', 'Alibaba'], ['Qwen4 35B A3B', 'Alibaba'], ['MiniMax-M4', 'MiniMax']]) {
    const rows = subLatest.aa.filter(d => d.n === n && d.ct != null);
    assert.ok(rows.length > 0, n);
    for (const row of rows) {
      assert.equal(row.c, c);
      assert.ok(Math.abs(subscriptionCost(row.ct, row.c, 'm20') - row.ct / want[c][0]) < 1e-12, n);
      assert.ok(Math.abs(subscriptionCost(row.ct, row.c, 'm200') - row.ct / want[c][1]) < 1e-12, n);
    }
  }
});

test('v2.23.0 订阅计价：v2.22.0 新增 Ling 3.3 Flash 等未测算倍率的厂商保持 API 价', () => {
  const ling = subLatest.aa.filter(d => d.n === 'Ling 3.3 Flash');
  assert.equal(ling.length, 1);
  assert.equal(ling[0].c, 'InclusionAI');
  const untouched = ['InclusionAI', 'Tencent', 'Baidu', 'StepFun', 'Xiaomi', 'Meta', 'Mistral', 'SpaceXAI', 'Cohere', 'NVIDIA', 'Amazon', 'Reflection', 'Subquadratic', 'Upstage', 'Thinking Machines'];
  for (const c of untouched) {
    assert.equal(subscriptionDivisor(c, 'm20'), 1, c);
    assert.equal(subscriptionDivisor(c, 'm200'), 1, c);
  }
  // 榜上每个有分厂商都有明确归类：海外旗舰 / 国内已测算 / DeepSeek / 未测算保持 1 倍
  const known = new Set(['Anthropic', 'OpenAI', 'Google', 'DeepSeek', 'Z.ai', 'Alibaba', 'Kimi', 'MiniMax', ...untouched]);
  for (const row of subLatest.aa.filter(d => d.i != null)) assert.ok(known.has(row.c), '未归类厂商 ' + row.c);
  for (const row of subLatest.facts || []) assert.ok(known.has(row.c), '事实榜未归类厂商 ' + row.c);
  for (const row of ling) {
    assert.equal(subscriptionCost(row.ct, row.c, 'm20'), row.ct);
    assert.equal(subscriptionCost(row.ct, row.c, 'm200'), row.ct);
  }
  assert.equal(subscriptionDivisor('Unknown Vendor', 'm20'), 1);
  assert.equal(subscriptionDivisor('Anthropic', 'weird'), 1);
  assert.equal(subscriptionCost(null, 'Anthropic', 'm20'), null);
});

test('v2.23.0 订阅计价：横轴说明与模式标签随档位切换', () => {
  assert.equal(subscriptionAxisLead('cost', 'api'), '横轴即 AA 官方 API 的 cost_per_task.total_cost（美元原值按固定汇率 6.7 折成人民币）');
  assert.equal(subscriptionAxisLead('fact', 'api'), '横轴为 AA 每任务成本');
  assert.equal(subscriptionAxisLead('cost', 'm20'), '当前计价：$20/月订阅折算价；横轴是按该档折算后的每任务成本，算法见上方说明');
  assert.equal(subscriptionAxisLead('fact', 'm200'), '当前计价：$200/月订阅折算价；横轴是按该档折算后的每任务成本，算法见上方说明');
  assert.equal(subscriptionModeLabel('api'), 'API 计价');
  assert.equal(subscriptionModeLabel('m200'), '$200/月订阅折算价');
  assert.equal(subscriptionModeLabel(undefined), 'API 计价');
  const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  assert.match(app, /sub: \(\) => subscriptionAxisLead\('cost', state\.bill\)/);
  assert.match(app, /subscriptionAxisLead\('fact', state\.bill\)/);
  assert.match(app, /billModeTag\(ch\)/);
  assert.doesNotMatch(app, /ch\.src === 'tm'\) return v/, 'v2.26.0 时光机成本同样跟随订阅档');
});

test('v2.23.0 订阅计价：口径文案用新说法，不含旧 Kimi 倍率与禁用词', () => {
  const tpl = readFileSync(new URL('./_template_v2.html', import.meta.url), 'utf8');
  const all = tpl + readFileSync(new URL('./core.js', import.meta.url), 'utf8') + readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  assert.equal(all.includes('这是实测数据如此'), false);
  assert.equal(all.includes('Kimi 除以 5.0'), false);
  assert.equal(all.includes('Kimi 除以 4.5'), false);
  const start = tpl.indexOf('<b>v2.23.0 每任务成本的订阅计价</b>');
  const note = tpl.slice(start, tpl.indexOf('</li>', start));
  for (const s of ['除以 25', '除以 50', '统一除以 2.5', 'K3.2 Flash', 'DeepSeek 没有订阅套餐，始终按 API 原价', 'Ling 3.3 Flash', '93 : 6 : 1']) assert.equal(note.includes(s), true, s);
  const method = tpl.slice(tpl.indexOf('<b>v2.23.0 每任务成本的订阅计价</b>'), tpl.indexOf('<b>v2.23.0 每任务成本的订阅计价</b>') + 700);
  assert.equal(method.includes('统一除以 2.5'), true);
  assert.equal(tpl.includes('（美元原值按固定汇率 6.7 折成人民币；订阅档除外）'), true);
  for (const w of ['对齐', '落地', '痛点', '盘活', '闭环', '赋能', '抓手', 'Panny']) {
    assert.equal(note.includes(w), false, w);
    assert.equal(method.includes(w), false, w);
  }
});

test('v2.23.0 版本号统一', () => {
  assert.equal(subLatest.meta.version, "v2.27.0");
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<title>模型斩杀线v2\.27\.0-20261229<\/title>/);
});
