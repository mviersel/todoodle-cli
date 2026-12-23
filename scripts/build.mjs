import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { buildSync } from 'esbuild';

const dir = mkdtempSync(join(tmpdir(), 'todoodle-build-'));
const platform = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'macos' : process.platform;
const output = resolve(`todoodle-${platform}-${process.arch}${platform === 'windows' ? '.exe' : ''}`);
const run = (cmd, args) => execFileSync(cmd, args, { stdio: 'inherit' });

try {
  const main = join(dir, 'cli.cjs');
  const config = join(dir, 'sea.json');
  buildSync({ entryPoints: ['todoodle'], bundle: true, platform: 'node', format: 'cjs', outfile: main });
  writeFileSync(config, JSON.stringify({ main, output, disableExperimentalSEAWarning: true }));
  run(process.execPath, ['--build-sea', config]);
  if (platform === 'macos') run('codesign', ['--force', '--sign', '-', output]);
  execFileSync(process.execPath, ['--test', 'cli.test.mjs'], {
    stdio: 'inherit', env: { ...process.env, TODOODLE_BINARY: output },
  });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
