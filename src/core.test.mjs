import test from 'node:test';
import assert from 'node:assert/strict';
import { RATIOS, blendPrice, pareto, stepPath, topN, unionBy, logTicks, linTicks, labelBins } from './core.js';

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