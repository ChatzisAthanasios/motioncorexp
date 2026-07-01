/**
 * Generic chunk-boundary continuity gate (SPEC §9.3 / SPEC-EDITORIAL §11): render a
 * fixture composition at concurrency=1 vs 8 and assert byte-identity. Parameterised so
 * any phase's fixture can be gated without a bespoke script.
 *
 *   tsx src/continuity-fixture.ts <fixtureFile> <compositionId> [publicDir]
 */
import { readFile, mkdtemp, rm, readdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { bundle } from '@motioncore/bundler';
import { renderComposition } from '@motioncore/renderer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const [fixtureArg, compositionId, publicArg] = process.argv.slice(2);
if (!fixtureArg || !compositionId) {
  process.stderr.write('usage: continuity-fixture <fixtureFile> <compositionId> [publicDir]\n');
  process.exit(2);
}
const FIXTURE = path.isAbsolute(fixtureArg) ? fixtureArg : path.join(__dirname, 'fixtures', fixtureArg);
const PUBLIC_DIR = publicArg ? path.resolve(publicArg) : undefined;

async function renderAt(serveUrl: string, concurrency: number): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), `motioncore-cont-c${concurrency}-`));
  const r = await renderComposition({ serveUrl, compositionId: compositionId!, outputDir: dir, imageFormat: 'png', concurrency });
  process.stdout.write(`  rendered ${r.durationInFrames} frames @ concurrency=${concurrency}\n`);
  return dir;
}

async function main(): Promise<void> {
  process.stdout.write(`▶ continuity: ${path.basename(FIXTURE)} · "${compositionId}" …\n`);
  const b = await bundle({ entryPoint: FIXTURE, publicDir: PUBLIC_DIR });
  let dirA: string | undefined;
  let dirB: string | undefined;
  try {
    dirA = await renderAt(b.serveUrl, 1);
    dirB = await renderAt(b.serveUrl, 8);
    const framesA = (await readdir(dirA)).filter((f) => f.endsWith('.png')).sort();
    const framesB = (await readdir(dirB)).filter((f) => f.endsWith('.png')).sort();
    if (framesA.length === 0) throw new Error('No frames were rendered.');
    if (framesA.length !== framesB.length) throw new Error(`Frame count mismatch: c1=${framesA.length}, c8=${framesB.length}.`);
    const mismatches: string[] = [];
    for (const name of framesA) {
      const [a, c] = await Promise.all([readFile(path.join(dirA, name)), readFile(path.join(dirB!, name))]);
      if (!a.equals(c)) mismatches.push(`${name} (c1=${a.length}B, c8=${c.length}B)`);
    }
    process.stdout.write(`\n  compared ${framesA.length} frame pairs\n`);
    if (mismatches.length === 0) {
      process.stdout.write(`\n✔ PASS — "${compositionId}" is frame-identical at concurrency 1 vs 8 (${framesA.length}/${framesA.length}).\n`);
    } else {
      process.stdout.write(`\n✖ FAIL — ${mismatches.length}/${framesA.length} frames differ:\n`);
      for (const m of mismatches.slice(0, 12)) process.stdout.write(`    ${m}\n`);
      process.exitCode = 1;
    }
  } finally {
    await b.close();
    await Promise.all([
      dirA ? rm(dirA, { recursive: true, force: true }) : Promise.resolve(),
      dirB ? rm(dirB, { recursive: true, force: true }) : Promise.resolve(),
    ]);
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`\n✖ ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
  process.exit(1);
});
