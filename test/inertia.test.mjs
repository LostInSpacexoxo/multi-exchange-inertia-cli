import assert from 'node:assert/strict';
import test from 'node:test';
import { inertia } from '../dist/index.js';

const hour = 3600000;
const nowMs = Date.UTC(2026, 0, 3);
const bars = Array.from({ length: 32 }, (_, i) => ({
  time: nowMs - (32 - i) * hour, open: 10, high: 13, low: 9, close: 12,
}));

test('defaults need 32 bars and ignore the open bucket, order and exact repeats', () => {
  const future = { ...bars[0], time: nowMs, close: 9 };
  assert.deepEqual(inertia([future, ...bars, bars[5]].reverse(), { nowMs }), {
    time: nowMs - hour, vigor: 0.5, inertia: 0.5,
  });
  assert.throws(() => inertia(bars.slice(1), { nowMs }), /Missing/);
  assert.throws(() => inertia(bars, { nowMs: nowMs - 1 }), /Missing/);
});

test('weights body and range separately and fits the last point, not the slope', () => {
  const sample = bars.slice(-7).map((b, i) => ({
    ...b, high: i === 6 ? 17 : 13, close: i === 6 ? 10 : 12,
  }));
  // Two-bar sums give 24/48, 24/48, 22/52. Endpoint weights are -1/6, 2/6, 5/6.
  const result = inertia(sample, { nowMs, vigorPeriod: 2, regressionPeriod: 3 });
  assert.equal(result.vigor, 22 / 52);
  assert.ok(Math.abs(result.inertia - (0.5 + 5 * 22 / 52) / 6) < 1e-12);
});

test('nonuniform bodies use the symmetric 1,2,2,1 filter', () => {
  const sample = bars.slice(-5).map((b, i) => ({ ...b, close: i === 2 ? 9 : 10 }));
  const result = inertia(sample, { nowMs, vigorPeriod: 1, regressionPeriod: 2 });
  assert.equal(result.vigor, -2 / 24);
  assert.equal(result.inertia, result.vigor);
});

test('never bridges a missing bucket or accepts conflicting duplicates', () => {
  assert.throws(() => inertia(bars.filter((_, i) => i !== 4), { nowMs }), /Missing/);
  assert.throws(() => inertia([...bars, { ...bars[0], close: 11 }], { nowMs }), /Conflicting/);
  assert.throws(() => inertia(bars.slice(0, -1), { nowMs }), /Missing/);
});

test('rejects invalid parameters, misalignment, bad prices and zero range', () => {
  for (const options of [{ regressionPeriod: 1 }, { vigorPeriod: 0 }, { vigorPeriod: 2.5 },
    { interval: '3d' }, { nowMs: NaN }]) {
    assert.throws(() => inertia(bars, { nowMs, ...options }));
  }
  for (const bad of [{ low: 14 }, { high: Infinity }, { time: nowMs - 1 }]) {
    assert.throws(() => inertia([...bars, { ...bars[0], ...bad }], { nowMs }));
  }
  assert.throws(() => inertia(bars.map(b => ({ ...b, high: 10, low: 10, close: 10 })), { nowMs }), /zero/i);
});
