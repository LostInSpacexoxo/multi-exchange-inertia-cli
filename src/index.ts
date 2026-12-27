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

/** Compare all selected venues at the same UTC candle start, in Unix milliseconds. */
export async function compare(options: CompareOptions = {}) {
  const { venues: selected = venues, base = 'BTC' } = options;
  if (!Array.isArray(selected) || !selected.length || selected.some(v => !venues.includes(v))) {
    throw new Error('Select one or more supported venues');
  }
  if (!/^[a-zA-Z0-9]{1,20}$/.test(base)) throw new Error('Expected an alphanumeric base asset');
  const nowMs = Date.now();
  const window = windowFor(options, nowMs);
  const { interval, vigorPeriod, regressionPeriod } = window;
  const results = await Promise.all([...new Set(selected)].map(async (venue): Promise<VenueResult> => {
    const symbol = instrument(venue, base.toUpperCase());
    const market = { venue, symbol };
    let candles;
    try {
      candles = await fetchCandles(venue, symbol, window);
    } catch {
      return { ...market, error: 'Public candle request failed or returned invalid data' };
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
