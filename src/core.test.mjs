import test from 'node:test';
import assert from 'node:assert/strict';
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

test('v2.10.0 事实准确率×智能分：双高帕累托前沿，不引入低幻觉方向', () => {
  const pts = [
    { id: 'a', x: 94, y: 83 }, { id: 'b', x: 78.5, y: 84 },
    { id: 'c', x: 94, y: 70 }, { id: 'd', x: 70, y: 60 }
  ];
  assert.deepEqual(pareto(pts, 'high', 'high').map(p => p.id), ['b', 'a']);
});