// Runs "are-the-types-wrong" against every publishable library package (SPEC §15
// Phase 4 "publint/attw gates"). All packages are ESM-only (`"type": "module"`,
// import-only exports), so we use the `esm-only` profile — that asserts the modern
// ESM/bundler resolutions are clean and ignores the legacy node10 / CJS-require
// paths we deliberately don't support.
//
// A dedicated script (rather than `pnpm -r exec attw`) because pnpm's exec swallows
// attw's `--pack` flag; this also runs CWD-independently, which CI prefers.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// cli is a bin (no library exports); eslint-config is plain JS — neither ships .d.ts.
const PACKAGES = ['core', 'motion-kernel', 'renderer', 'encoder', 'bundler', 'studio', 'logger'];

const failed = [];
for (const name of PACKAGES) {
  const dir = path.join(root, 'packages', name);
  process.stdout.write(`\n=== attw @motioncore/${name} ===\n`);
  try {
    execFileSync('npx', ['attw', '--pack', dir, '--profile', 'esm-only'], { stdio: 'inherit', cwd: root, shell: true });
  } catch {
    failed.push(name);
  }
}

if (failed.length > 0) {
  process.stdout.write(`\n✖ attw failed for: ${failed.join(', ')}\n`);
  process.exit(1);
}
process.stdout.write(`\n✔ attw: all ${PACKAGES.length} packages resolve cleanly (esm-only profile).\n`);
