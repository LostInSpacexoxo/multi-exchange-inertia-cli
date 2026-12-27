import test from 'node:test';
import assert from 'node:assert/strict';
import nock from 'nock';
import { bars, end, hour, mockAll, mockCoinbase } from './fixtures.mjs';
import { compare, inertia, venues } from '../dist/index.js';

test.beforeEach(t => t.mock.method(Date, 'now', () => end + 1234));
test.afterEach(() => {
  const pending = nock.pendingMocks();
  nock.cleanAll();
  assert.deepEqual(pending, []);
});

test('ten real clients read different wire formats at one cutoff', async () => {
  mockAll();
  const report = await compare();
  const expected = inertia(bars.map(b => ({
    time: b.time, open: +b.open, high: +b.high, low: +b.low, close: +b.close,
  })));
  assert.equal(report.time, end - hour);
  assert.equal(report.results.length, 10);
  assert.deepEqual(report.results.map(r => r.venue), venues);
  for (const row of report.results) {
    assert.equal(row.error, undefined, row.venue);
    assert.equal(row.vigor, expected.vigor, row.venue);
    assert.equal(row.inertia, expected.inertia, row.venue);
  }
});

test('Coinbase ordering, extra old rows and partial venue failure', async () => {
  mockCoinbase([...bars].reverse());
  nock('https://api.binance.com').get('/api/v3/klines').query(true).reply(503, 'unavailable');
  const { results } = await compare({ venues: ['binance', 'coinbase'] });
  assert.match(results[0].error, /request/i);
  assert.ok(Number.isFinite(results[1].inertia));
});

test('stale Coinbase data and explicitly unfinished candles cannot move the target', async () => {
  mockCoinbase(bars.slice(2));
  nock('https://api.gateio.ws').get('/api/v4/spot/candlesticks').query(true)
    .reply(200, bars.map(b => [String(b.time / 1000), '500', b.close, b.high, b.low, b.open,
      '50', String(b.time < end - hour)]));
  nock('https://www.okx.com').get('/api/v5/market/candles').query(true)
    .reply(200, { code: '0', msg: '', data: bars.map(b =>
      [String(b.time), b.open, b.high, b.low, b.close, '50', '500', '500', '0']) });
  const { results } = await compare({ venues: ['coinbase', 'gateio', 'okx'] });
  for (const row of results) assert.match(row.error, /Missing closed candle/);
});

test('invalid inputs fail before network access', async () => {
  for (const options of [{ venues: [] }, { venues: ['unknown'] }, { base: 'BTC/USD' },
    { regressionPeriod: 300 }, { interval: '12h' }]) {
    await assert.rejects(compare(options));
  }
});

test('Coinbase uses seconds with a custom base, five-minute buckets and periods', async () => {
  const step = 300_000;
  const rows = Array.from({ length: 8 }, (_, i) => ({
    start: String((end - i * step) / 1000), low: '2', high: '6', open: '5', close: i === 0 ? '6' : '3',
  }));
  nock('https://api.coinbase.com').get('/api/v3/brokerage/market/products/ETH-USD/candles')
    .query({ granularity: 'FIVE_MINUTE', start: String((end - 7 * step) / 1000),
      end: String(end / 1000), limit: '8' })
    .reply(200, { candles: rows });
  const result = await compare({
    venues: ['coinbase'], interval: '5m', base: 'eth', vigorPeriod: 1, regressionPeriod: 2,
  });
  assert.equal(result.time, end - step);
  assert.equal(result.results[0].inertia, -0.5);
});

test('public errors report status without dumping SDK request or response data', async () => {
  nock('https://api.coinbase.com').get('/api/v3/brokerage/market/products/BTC-USD/candles')
    .query(true).reply(429, { message: 'untrusted response text' });
  const { results } = await compare({ venues: ['coinbase'] });
  assert.equal(results[0].error, 'Public candle request failed (HTTP 429)');
});
