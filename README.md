# multi-exchange-inertia-cli

Compare the inertia of **relative vigor** on the same closed candle across ten venues. Version 0.1.0 provides a Node.js CLI and a typed ESM library. It reads public market data without keys and has no trading operations.

## Install and run

Use Node.js 22.14 or newer and npm. From the project root, install the locked dependencies and compile the CLI.

```sh
npm ci
npm run build
node dist/cli.js --help
```

The following commands read public production market data. The first uses BTC, hourly candles and all ten venues. The second selects two USD markets and prints JSON.

```sh
node dist/cli.js
node dist/cli.js --base ETH --interval 5m --venues coinbase,kraken --vigor 10 --regression 20 --json
```

To install the built package in a local npm project, run these commands from the project root after building.

```sh
npm pack
mkdir -p .scratch/example
cd .scratch/example
npm init -y
npm install ../../multi-exchange-inertia-cli-0.1.0.tgz
npx --no-install multi-exchange-inertia --help
```

Use `--base` for the asset ticker and `--venues` for comma-separated venue IDs from the table below. Supported intervals are `1m`, `5m`, `15m` and `1h`. Prices can differ across USD, USDT and perpetual markets. A venue may lack a particular asset.

## Reproducible CLI output

Run this from the source root after building. The fixture fixes the clock and gives each real SDK the same synthetic prices in its own response format. Network connections are blocked. The matching numbers in this captured output check that normalization agrees across venues.

```sh
node --import ./test/offline.mjs dist/cli.js
```

```text
Closed 1h candle starting 2026-01-03T11:00:00.000Z
Vigor period 10 | Regression period 20
Venue         Market               Vigor      Inertia
gateio        BTC_USDT           0.057143     0.074898
kucoin        BTC-USDT           0.057143     0.074898
coinbase      BTC-USD            0.057143     0.074898
hyperliquid   BTC perp           0.057143     0.074898
kraken        XBTUSD             0.057143     0.074898
htx           btcusdt            0.057143     0.074898
binance       BTCUSDT            0.057143     0.074898
bybit         BTCUSDT            0.057143     0.074898
okx           BTC-USDT           0.057143     0.074898
bitget        BTCUSDT            0.057143     0.074898
```

The table rounds readings to six decimals. JSON preserves full precision. Exit code 0 means every requested venue succeeded, 1 means at least one venue failed, and 2 means invalid input or a CLI error. Successful rows remain available alongside failures.

## ESM library

After installing the package, run this example in Node.js. It needs no network access.

```sh
node --input-type=module <<'JS'
import { inertia } from 'multi-exchange-inertia-cli';

const hour = 3_600_000;
const nowMs = Date.UTC(2026, 0, 3, 12);
const bars = Array.from({ length: 32 }, (_, i) => ({
  time: nowMs - (32 - i) * hour,
  open: 100, high: 103, low: 99, close: 102
}));
console.log(inertia(bars, { nowMs }));
JS
```

```text
{ time: 1767438000000, vigor: 0.5, inertia: 0.5 }
```

Use `compare` for public reads. Its result has the same structure as CLI JSON. The shared `time` is the candle **start** in Unix milliseconds. Each result includes the venue and native symbol plus either both readings or an error string.

```js
import { compare, venues } from 'multi-exchange-inertia-cli';

const report = await compare({
  base: 'BTC', venues, interval: '1h', vigorPeriod: 10, regressionPeriod: 20
});
console.log(report);
```

## Calculation and candle selection

- The clock is sampled once before requests start. Floor it to the UTC interval boundary, then subtract one interval for the target start. At 12:00 UTC the last completed hourly candle starts at 11:00 UTC. Supply `nowMs` to `inertia` for historical data.
- Adapters convert timestamps to milliseconds and map each market's open, high, low and close fields. For example, [Coinbase public candles](https://docs.cdp.coinbase.com/api-reference/advanced-trade-api/rest-api/public/get-public-product-candles) have a string `start` in seconds. Bucket lookup handles either ordering, extra history and exact repeats. Current candles and rows explicitly marked unfinished are excluded.
- Every successful venue must have contiguous history ending at the target. Missing buckets, conflicting duplicates, invalid OHLC values or misaligned times produce errors. There is no forward fill or fallback to an earlier target.
- For [relative vigor](https://www.metatrader5.com/en/mobile-trading/iphone/help/chart/indicators/oscillators/relative_vigor_index), weight the last four bodies (`close - open`) and ranges (`high - low`) separately by `1, 2, 2, 1`. Sum the weighted bodies over **V** periods and divide by the sum of weighted ranges over those same periods. A zero denominator fails the window. The ratio is unscaled and centered on zero.
- For inertia, fit a [least-squares line](https://toslc.thinkorswim.com/center/reference/thinkScript/Functions/Statistical/Inertia) to the last **R** vigor readings in chronological order, at positions 0 through R − 1. Return the fitted value at R − 1. The endpoint can overshoot the input range.
- **V defaults to 10 and R to 20.** Seeding uses complete windows only. The first vigor needs V + 3 candles and inertia needs V + R + 2, or **32 closed candles** by default. V and R must be integers with V ≥ 1 and R ≥ 2. Warm-up is capped at 250 bars to keep each candle request within one page.

## SDKs and markets

This project uses the Siebly SDKs because their typed clients make venue-specific request parameters easy to check and their public methods handle request construction and response parsing. The SDKs also handle signing for authenticated methods. This tool calls only public methods and leaves SDK broker and referral defaults intact.

| Venue ID | Default market | SDK on npm | Source |
| --- | --- | --- | --- |
| gateio | BTC/USDT spot | [gateio-api](https://www.npmjs.com/package/gateio-api) | [GitHub](https://github.com/sieblyio/gateio-api) |
| kucoin | BTC/USDT spot | [kucoin-api](https://www.npmjs.com/package/kucoin-api) | [GitHub](https://github.com/sieblyio/kucoin-api) |
| coinbase | BTC/USD spot | [coinbase-api](https://www.npmjs.com/package/coinbase-api) | [GitHub](https://github.com/sieblyio/coinbase-api) |
| hyperliquid | BTC perpetual | [@siebly/hyperliquid-api](https://www.npmjs.com/package/@siebly/hyperliquid-api) | [GitHub](https://github.com/sieblyio/hyperliquid-api) |
| kraken | XBT/USD spot | [@siebly/kraken-api](https://www.npmjs.com/package/@siebly/kraken-api) | [GitHub](https://github.com/sieblyio/kraken-api) |
| htx | BTC/USDT spot | [@siebly/htx-api](https://www.npmjs.com/package/@siebly/htx-api) | [GitHub](https://github.com/sieblyio/htx-api) |
| binance | BTC/USDT spot | [binance](https://www.npmjs.com/package/binance) | [GitHub](https://github.com/sieblyio/binance) |
| bybit | BTC/USDT spot | [bybit-api](https://www.npmjs.com/package/bybit-api) | [GitHub](https://github.com/sieblyio/bybit-api) |
| okx | BTC/USDT spot | [okx-api](https://www.npmjs.com/package/okx-api) | [GitHub](https://github.com/sieblyio/okx-api) |
| bitget | BTC/USDT spot | [bitget-api](https://www.npmjs.com/package/bitget-api) | [GitHub](https://github.com/sieblyio/bitget-api) |

## Checks

From the source root, run the following commands. Offline tests intercept SDK traffic. Package verification packs and scans the archive for unexpected files, private paths and likely secrets, then installs it in a fresh directory and checks dependency resolution, CLI execution and ESM usage. Installation needs npm registry access.

```sh
npm run typecheck
npm run build
npm run lint
npm test
npm run verify:package
```

The live test skips unless explicitly enabled. The following command contacts public production endpoints for all ten venues, prints PASS or FAIL per venue and exits nonzero on any failure.

```sh
RUN_LIVE_TESTS=1 npm run test:live
```

[MIT License](LICENSE)
