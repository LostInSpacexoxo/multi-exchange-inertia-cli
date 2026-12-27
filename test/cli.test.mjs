import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

function run(...args) {
  return spawnSync(process.execPath, ['--import', './test/offline.mjs', 'dist/cli.js', ...args], { encoding: 'utf8' });
}

test('CLI reports successful venues at a single time in JSON', () => {
  const result = run('--venues', 'coinbase,kraken', '--json');
  assert.equal(result.status, 0, result.stderr);
  const data = JSON.parse(result.stdout);
  assert.equal(data.time, Date.UTC(2026, 0, 3, 11));
  assert.deepEqual(data.results.map(row => row.venue), ['coinbase', 'kraken']);
  assert.ok(data.results.every(row => Number.isFinite(row.inertia)));
});

test('default CLI prints all ten readings', () => {
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /2026-01-03T11:00:00.000Z/);
  assert.match(result.stdout, /coinbase\s+BTC-USD/);
  assert.match(result.stdout, /bitget\s+BTCUSDT/);
});

test('CLI distinguishes invalid options from venue errors', () => {
  const invalid = run('--vigor', '0');
  assert.equal(invalid.status, 2);
  assert.match(invalid.stderr, /period/);
  const unavailable = run('--base', 'ETH', '--venues', 'coinbase', '--json');
  assert.equal(unavailable.status, 1);
  assert.match(JSON.parse(unavailable.stdout).results[0].error, /request/);
});
