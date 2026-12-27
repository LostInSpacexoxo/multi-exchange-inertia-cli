import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const scratch = resolve('.scratch');
mkdirSync(scratch, { recursive: true });
const dir = mkdtempSync(join(scratch, 'package-'));
const env = { ...process.env, TMPDIR: dir, NODE_PATH: '' };
const run = (command, args, cwd = dir) =>
  execFileSync(command, args, { cwd, env, encoding: 'utf8' }).trim();

const sensitive = [
  /\/(?:home|Users|workspace|root|tmp|private\/var)\//i,
  /[A-Z]:\\Users\\/i,
  /-----BEGIN [\w ]*PRIVATE KEY-----/,
  /\b(?:gh[pousr]_|github_pat_|npm_|sk-live-|xox[baprs]-)[\w-]{15,}/,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
  /(?:api[_-]?key|secret|password|token|passphrase)["']?\s*[:=]\s*["']?[^\s"']{4,}/i,
  /https?:\/\/[^/\s]+:[^/\s]+@/,
];

try {
  const [pack] = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', dir], process.cwd()));
  assert.equal(pack.name, 'multi-exchange-inertia-cli');
  assert.equal(pack.version, '0.1.0');
  for (const { path } of pack.files) {
    assert.match(path, /^(?:LICENSE|README\.md|package\.json|dist\/(?:cli|index|inertia|venues)\.(?:js|d\.ts))$/);
    const contents = run('tar', ['-xOzf', pack.filename, 'package/' + path]);
    for (const pattern of sensitive) assert.doesNotMatch(contents, pattern, 'Review sensitive content in ' + path);
  }
  console.log('PASS tarball scan', pack.filename, pack.files.length, 'files');

  writeFileSync(join(dir, 'package.json'), JSON.stringify({ private: true }));
  run('npm', ['install', '--no-fund', '--no-audit', '--ignore-scripts', './' + pack.filename]);
  run('npm', ['ls', '--all', '--omit=dev']);
  const cli = join(dir, 'node_modules', '.bin', 'multi-exchange-inertia');
  assert.equal(run(cli, ['--version']), pack.version);
  assert.match(run(cli, ['--help']), /--venues/);
  run(process.execPath, ['--input-type=module', '--eval', `
    import assert from 'node:assert/strict';
    import { inertia, compare, venues } from 'multi-exchange-inertia-cli';
    assert.equal(typeof compare, 'function');
    assert.equal(venues.length, 10);
    const bars = Array.from({ length: 32 }, (_, i) =>
      ({ time: i * 3600000, open: 1, high: 2, low: 1, close: 2 }));
    assert.equal(inertia(bars, { nowMs: 32 * 3600000 }).inertia, 1);
  `]);
  console.log('PASS isolated install, dependency tree, CLI and ESM');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
