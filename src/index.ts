export { inertia, type Candle, type Interval, type Settings } from './inertia.js';

import { inertia, windowFor, type Settings } from './inertia.js';
import { fetchCandles, instrument, venues, type Venue } from './venues.js';
export { venues, type Venue };

export interface CompareOptions extends Settings {
  venues?: readonly Venue[];
  base?: string;
}

export type VenueResult = { venue: Venue; symbol: string } & (
  { vigor: number; inertia: number } | { error: string }
);

// SDK errors can include the whole request. Only surface recognized codes.
function requestFailure(error: unknown) {
  if (error && typeof error === 'object' && 'code' in error) {
    const { code } = error;
    if (typeof code === 'number' && Number.isInteger(code) && code >= 400 && code < 600) {
      return `Public candle request failed (HTTP ${code})`;
    }
    if (code === 'ETIMEDOUT' || code === 'ECONNABORTED') return 'Public candle request timed out';
  }
  return 'Public candle request failed or returned invalid data';
}

/** Compare all selected venues at the same UTC candle start, in Unix milliseconds. */
export async function compare(options: CompareOptions = {}) {
  const { venues: selected = venues, base = 'BTC' } = options;
  if (!Array.isArray(selected) || !selected.length || selected.some(v => !venues.includes(v))) {
    throw new Error('Select one or more supported venues');
  }
  if (typeof base !== 'string' || !/^[a-zA-Z0-9]{1,20}$/.test(base)) throw new Error('Expected an alphanumeric base asset');
  const nowMs = Date.now();
  const window = windowFor(options, nowMs);
  const { interval, vigorPeriod, regressionPeriod } = window;
  const results = await Promise.all([...new Set(selected)].map(async (venue): Promise<VenueResult> => {
    const symbol = instrument(venue, base.toUpperCase());
    const market = { venue, symbol };
    let candles;
    try {
      candles = await fetchCandles(venue, symbol, window);
    } catch (error) {
      return { ...market, error: requestFailure(error) };
    }
    try {
      const reading = inertia(candles, { nowMs, interval, vigorPeriod, regressionPeriod });
      return { ...market, vigor: reading.vigor, inertia: reading.inertia };
    } catch (error) {
      return { ...market, error: error instanceof Error ? error.message : 'Invalid candles' };
    }
  }));
  return { time: window.end - window.step, interval, vigorPeriod, regressionPeriod, results };
}
