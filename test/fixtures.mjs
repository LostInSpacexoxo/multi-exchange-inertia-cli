import nock from 'nock';

nock.disableNetConnect();
export const hour = 3600000;
export const end = Date.UTC(2026, 0, 3, 12);
export const bars = Array.from({ length: 35 }, (_, i) => ({
  time: end - (34 - i) * hour, open: '10', high: '14', low: '7',
  close: String(8 + (i % 6)),
})).reverse();

export function mockCoinbase(rows = bars) {
  return nock('https://api.coinbase.com')
    .get('/api/v3/brokerage/market/products/BTC-USD/candles')
    .query({ granularity: 'ONE_HOUR', start: String((end - 34 * hour) / 1000),
      end: String(end / 1000), limit: '35' })
    .reply(200, {
      candles: rows.map(({ time, ...ohlc }) => ({ start: String(time / 1000), ...ohlc, volume: '50' })),
    });
}

export function mockAll() {
  const tuples = bars.map(b => [String(b.time), b.open, b.high, b.low, b.close, '50', '500']);
  const spot = { symbol: 'BTCUSDT', limit: '35' };
  mockCoinbase();
  nock('https://api.gateio.ws').get('/api/v4/spot/candlesticks')
    .query({ currency_pair: 'BTC_USDT', interval: '1h', limit: '35' })
    .reply(200, bars.map(b => [String(b.time / 1000), '500', b.close, b.high, b.low, b.open,
      '50', String(b.time < end)]));
  nock('https://api.kucoin.com').get('/api/v1/market/candles')
    .query({ symbol: 'BTC-USDT', type: '1hour', startAt: String((end - 34 * hour) / 1000), endAt: String(end / 1000) })
    .reply(200, { code: '200000', data: bars.map(b =>
      [String(b.time / 1000), b.open, b.close, b.high, b.low, '50', '500']) });
  const hyper = nock('https://api.hyperliquid.xyz');
  hyper.post('/info', { type: 'allPerpMetas' }).reply(200, [{ universe: [{ name: 'BTC', szDecimals: 5 }] }]);
  hyper.post('/info', { type: 'spotMeta' }).reply(200, { tokens: [], universe: [] });
  hyper.post('/info', { type: 'perpDexs' }).reply(200, [null]);
  hyper.post('/info', { type: 'candleSnapshot', req: {
    coin: 'BTC', interval: '1h', startTime: end - 34 * hour, endTime: end,
  } }).reply(200, bars.map(b => ({
    t: b.time, T: b.time + hour - 1, s: 'BTC', i: '1h', o: b.open, h: b.high, l: b.low, c: b.close,
  })));
  nock('https://api.kraken.com').get('/0/public/OHLC')
    .query({ pair: 'XBTUSD', interval: '60', since: String((end - 34 * hour) / 1000) })
    .reply(200, { error: [], result: { last: end / 1000, XXBTZUSD: bars.map(b =>
      [b.time / 1000, b.open, b.high, b.low, b.close, '10', '50', 22]).reverse() } });
  nock('https://api-aws.huobi.pro').get('/market/history/kline')
    .query({ symbol: 'btcusdt', period: '60min', size: '35' })
    .reply(200, { status: 'ok', data: bars.map(b => ({
      id: b.time / 1000, open: +b.open, high: +b.high, low: +b.low, close: +b.close,
    })) });
  nock('https://api.binance.com').get('/api/v3/klines')
    .query({ ...spot, interval: '1h' })
    .reply(200, tuples.map(([t, o, h, l, c, v]) =>
      [+t, o, h, l, c, v, +t + hour - 1, '500', 22, '10', '100', '0']).reverse());
  nock('https://api.bybit.com').get('/v5/market/kline')
    .query({ ...spot, category: 'spot', interval: '60' })
    .reply(200, { retCode: 0, retMsg: 'OK', result: { list: tuples } });
  nock('https://www.okx.com').get('/api/v5/market/candles')
    .query({ instId: 'BTC-USDT', bar: '1H', limit: '35' })
    .reply(200, { code: '0', msg: '', data: tuples.map(row =>
      [...row, '500', +row[0] < end ? '1' : '0']) });
  nock('https://api.bitget.com').get('/api/v3/market/candles')
    .query({ ...spot, category: 'SPOT', interval: '1H' })
    .reply(200, { code: '00000', msg: 'success', data: tuples });
}
