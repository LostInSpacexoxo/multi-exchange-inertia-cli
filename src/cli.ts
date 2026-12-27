#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { compare, venues, type Interval, type Venue } from './index.js';

const help = `Usage: multi-exchange-inertia [options]

Compare relative vigor and inertia on the latest closed candle.

  --base SYMBOL     Base asset (default BTC)
  --interval UNIT   1m, 5m, 15m or 1h (default 1h)
  --venues LIST     Comma-separated venues (default all)
  --vigor N         Vigor period (default 10)
  --regression N    Regression period (default 20)
  --json            Print machine-readable results
  -h, --help        Show help
  -v, --version     Show version

Venues: ${venues.join(', ')}`;

async function main() {
  const { values } = parseArgs({
    options: {
      base: { type: 'string' },
      interval: { type: 'string' },
      venues: { type: 'string' },
      vigor: { type: 'string' },
      regression: { type: 'string' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
  if (values.help) return console.log(help);
  if (values.version) return console.log('0.1.0');

  const report = await compare({
    base: values.base,
    interval: values.interval as Interval | undefined,
    venues: values.venues?.split(',').map(v => v.trim() as Venue),
    vigorPeriod: values.vigor === undefined ? undefined : Number(values.vigor),
    regressionPeriod: values.regression === undefined ? undefined : Number(values.regression),
  });
  if (report.results.some(row => 'error' in row)) process.exitCode = 1;
  if (values.json) return console.log(JSON.stringify(report, null, 2));

  console.log(`Closed ${report.interval} candle starting ${new Date(report.time).toISOString()}`);
  console.log(`Vigor period ${report.vigorPeriod} | Regression period ${report.regressionPeriod}`);
  console.log('Venue         Market               Vigor      Inertia');
  for (const row of report.results) {
    const market = row.venue === 'hyperliquid' ? row.symbol + ' perp' : row.symbol;
    const readings = 'error' in row ? 'FAIL ' + row.error :
      [row.vigor, row.inertia].map(n => n.toFixed(6).padStart(12)).join(' ');
    console.log(row.venue.padEnd(13), market.padEnd(14), readings);
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 2;
});
