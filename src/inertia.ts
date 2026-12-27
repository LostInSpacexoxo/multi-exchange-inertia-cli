export const minutes = { '1m': 1, '5m': 5, '15m': 15, '1h': 60 } as const;
export type Interval = keyof typeof minutes;

export interface Candle {
  /** UTC bucket start, in Unix milliseconds. */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface Settings {
  interval?: Interval;
  vigorPeriod?: number;
  regressionPeriod?: number;
}

export function windowFor(settings: Settings, nowMs: number) {
  const { interval = '1h', vigorPeriod = 10, regressionPeriod = 20 } = settings;
  if (!Object.hasOwn(minutes, interval)) throw new Error('Unsupported interval');
  if (!Number.isInteger(vigorPeriod) || vigorPeriod < 1) {
    throw new Error('Vigor period must be a positive integer');
  }
  if (!Number.isInteger(regressionPeriod) || regressionPeriod < 2) {
    throw new Error('Regression period must be an integer of at least 2');
  }
  const count = vigorPeriod + regressionPeriod + 2;
  if (count > 250) throw new Error('Warm-up exceeds 250 candles');
  const step = minutes[interval] * 60_000;
  const end = Math.floor(nowMs / step) * step;
  if (!Number.isSafeInteger(nowMs) || !Number.isFinite(new Date(end).getTime())) {
    throw new Error('Invalid timestamp');
  }
  return { interval, vigorPeriod, regressionPeriod, count, step, end };
}

function closedWindow(candles: readonly Candle[], window: ReturnType<typeof windowFor>) {
  const { count, end, step } = window;
  const start = end - count * step;
  const buckets = new Map<number, Candle>();
  for (const bar of candles) {
    const { time, open, high, low, close } = bar;
    if (!Number.isSafeInteger(time) || time % step !== 0) throw new Error('Invalid bucket start');
    if (time < start || time >= end) continue;
    if (![open, high, low, close].every(Number.isFinite) ||
        low > Math.min(open, close) || high < Math.max(open, close)) {
      throw new Error('Invalid OHLC prices');
    }
    const prev = buckets.get(time);
    if (prev && (prev.open !== open || prev.high !== high || prev.low !== low || prev.close !== close)) {
      throw new Error('Conflicting candles at ' + new Date(time).toISOString());
    }
    buckets.set(time, bar);
  }
  return Array.from({ length: count }, (_, i) => {
    const time = start + i * step;
    const bar = buckets.get(time);
    if (!bar) throw new Error('Missing closed candle at ' + new Date(time).toISOString());
    return bar;
  });
}

/** Fit a least-squares line and evaluate it at the newest sample. */
function endpoint(values: number[]) {
  const mid = (values.length - 1) / 2;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  let covariance = 0;
  let variance = 0;
  for (const [i, value] of values.entries()) {
    covariance += (i - mid) * (value - mean);
    variance += (i - mid) ** 2;
  }
  return mean + mid * covariance / variance;
}

/** Calculate the latest fully warmed reading as of nowMs (default Date.now()). */
export function inertia(candles: readonly Candle[], options: Settings & { nowMs?: number } = {}) {
  const window = windowFor(options, options.nowMs ?? Date.now());
  const bars = closedWindow(candles, window);
  const filtered = bars.slice(3).map((_, i) => {
    let body = 0;
    let range = 0;
    for (const [j, weight] of [1, 2, 2, 1].entries()) {
      const bar = bars[i + j];
      body += weight * (bar.close - bar.open);
      range += weight * (bar.high - bar.low);
    }
    return { body, range };
  });

  // The common normalization factors cancel in the ratio of sums.
  const values = Array.from({ length: window.regressionPeriod }, (_, i) => {
    const period = filtered.slice(i, i + window.vigorPeriod);
    const body = period.reduce((sum, v) => sum + v.body, 0);
    const range = period.reduce((sum, v) => sum + v.range, 0);
    if (!Number.isFinite(body) || !Number.isFinite(range)) throw new Error('OHLC overflow');
    if (range === 0) throw new Error('Zero range in vigor window');
    return body / range;
  });
  return { time: window.end - window.step, vigor: values[values.length - 1], inertia: endpoint(values) };
}
