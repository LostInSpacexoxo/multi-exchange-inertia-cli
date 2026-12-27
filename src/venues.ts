import { RestClient as Gate } from 'gateio-api';
import { SpotClient as Kucoin } from 'kucoin-api';
import { CBAdvancedTradeClient as Coinbase } from 'coinbase-api';
import { RestClient as Hyperliquid } from '@siebly/hyperliquid-api';
import { SpotClient as Kraken } from '@siebly/kraken-api';
import { SpotClient as Htx } from '@siebly/htx-api';
import { MainClient as Binance } from 'binance';
import { RestClientV5 as Bybit } from 'bybit-api';
import { RestClient as Okx } from 'okx-api';
import { RestClientV3 as Bitget } from 'bitget-api';
import { minutes, type Candle, type windowFor } from './inertia.js';

export const venues = Object.freeze([
  'gateio', 'kucoin', 'coinbase', 'hyperliquid', 'kraken',
  'htx', 'binance', 'bybit', 'okx', 'bitget',
] as const);
export type Venue = typeof venues[number];

export function instrument(venue: Venue, base: string) {
  switch (venue) {
    case 'gateio': return base + '_USDT';
    case 'kucoin':
    case 'okx': return base + '-USDT';
    case 'coinbase': return base + '-USD';
    case 'hyperliquid': return base;
    case 'kraken': return (base === 'BTC' ? 'XBT' : base) + 'USD';
    case 'htx': return base.toLowerCase() + 'usdt';
    default: return base + 'USDT';
  }
}

const network = { timeout: 15_000 };
const coinbaseUnits = { '1m': 'ONE_MINUTE', '5m': 'FIVE_MINUTE', '15m': 'FIFTEEN_MINUTE', '1h': 'ONE_HOUR' } as const;

function numeric(value: unknown): number {
  if (typeof value === 'string' && value.trim()) return Number(value);
  return typeof value === 'number' ? value : NaN;
}

function ohlc([time, open, high, low, close]: readonly unknown[]): Candle {
  return { time: numeric(time), open: numeric(open), high: numeric(high), low: numeric(low), close: numeric(close) };
}

export async function fetchCandles(
  venue: Venue, symbol: string, window: ReturnType<typeof windowFor>,
): Promise<Candle[]> {
  const { interval, count, end } = window;
  // Allow for the current candle and two extra bars at range boundaries.
  const limit = count + 3;
  const start = end - (limit - 1) * window.step;
  const mins = minutes[interval];
  const unit = interval === '1h' ? '1H' : interval;
  switch (venue) {
    case 'gateio': {
      const rows = await new Gate({}, network).getSpotCandles({ currency_pair: symbol, interval, limit });
      return rows.filter(row => !['false', '0'].includes(String(row[7])))
        .map(([t, , c, h, l, o]) => ohlc([numeric(t) * 1000, o, h, l, c]));
    }
    case 'kucoin': {
      const { data } = await new Kucoin({}, network).getKlines({
        symbol, type: mins === 60 ? '1hour' : `${mins}min`, startAt: start / 1000, endAt: end / 1000,
      });
      return data.map(([t, o, c, h, l]) => ohlc([numeric(t) * 1000, o, h, l, c]));
    }
    case 'coinbase': {
      const { candles } = await new Coinbase({}, network).getPublicProductCandles({
        product_id: symbol, granularity: coinbaseUnits[interval], limit,
        start: String(start / 1000), end: String(end / 1000),
      });
      return candles.map(b => ohlc([numeric(b.start) * 1000, b.open, b.high, b.low, b.close]));
    }
    case 'hyperliquid': {
      const rows = await new Hyperliquid({}, network).getCandles({
        coin: symbol, interval, startTime: start, endTime: end,
      });
      return rows.filter(b => b.T < end).map(b => ohlc([b.t, b.o, b.h, b.l, b.c]));
    }
    case 'kraken': {
      const { result } = await new Kraken({}, network).getCandles({
        pair: symbol, interval: mins, since: start / 1000,
      });
      // Kraken names the pair dynamically and includes a numeric "last" cursor.
      const rows = Object.values(result).find(Array.isArray);
      if (!rows) throw new Error('Missing Kraken candles');
      return rows.map(([t, o, h, l, c]) => ohlc([numeric(t) * 1000, o, h, l, c]));
    }
    case 'htx': {
      const { data } = await new Htx({}, network).getKlines({ symbol, period: `${mins}min`, size: limit });
      return data.map(b => ohlc([numeric(b.id) * 1000, b.open, b.high, b.low, b.close]));
    }
    case 'binance': {
      const rows = await new Binance({}, network).getKlines({ symbol, interval, limit });
      return rows.filter(row => row[6] < end).map(ohlc);
    }
    case 'bybit': {
      const response = await new Bybit({}, network).getKline({
        category: 'spot', symbol, interval: `${mins}`, limit,
      });
      if (response.retCode !== 0) throw new Error('Bybit rejected request');
      return response.result.list.map(ohlc);
    }
    case 'okx': {
      const rows = await new Okx({}, network).getCandles({ instId: symbol, bar: unit, limit: String(limit) });
      return rows.filter(row => row[8] === '1').map(ohlc);
    }
    case 'bitget': {
      const { data } = await new Bitget({}, network).getCandles({
        category: 'SPOT', symbol, interval: unit, limit: String(limit),
      });
      return data.map(ohlc);
    }
  }
}
