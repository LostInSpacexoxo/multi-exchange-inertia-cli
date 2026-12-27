import { compare } from '../dist/index.js';

if (process.env.RUN_LIVE_TESTS !== '1') {
  console.log('SKIP live reads (set RUN_LIVE_TESTS=1 to enable)');
} else {
  const { time, results } = await compare();
  console.log('Closed BTC hourly candle starting', new Date(time).toISOString());
  for (const row of results) {
    if ('error' in row || !Number.isFinite(row.inertia) || !Number.isFinite(row.vigor)) {
      console.error('FAIL', row.venue, row.error ?? 'Invalid reading');
      process.exitCode = 1;
    } else {
      console.log('PASS', row.venue, row.symbol, row.inertia);
    }
  }
}
