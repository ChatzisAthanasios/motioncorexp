/**
 * Chunk-boundary continuity test (SPEC §9.3 / §16, the Phase 2 acceptance gate).
 *
 * Renders the determinism fixture at concurrency=1 and concurrency=8 and asserts
 * the two frame sequences are identical. With 8 contexts over 64 frames, every
 * multiple of 8 is a chunk boundary — a context starting mid-timeline must seek
 * its GSAP timelines and PRNG to exactly the same state as the single-context run.
 *
 * On the same machine this is byte-exact (PNG = lossless, same rasterizer/fonts).
 * The cross-OS font-AA caveat (SPEC §3.3) is about *different* machines, so it
 * does not apply here; we still report a perceptual fallback if an exact mismatch
 * is found, to aid debugging.
 *
 * Run: pnpm --filter @motioncore/tests continuity   (with MOTIONCORE_CHROME set)
 */
import { readFile, mkdtemp, rm, readdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { bundle } from '@motioncore/bundler';
import { renderComposition } from '@motioncore/renderer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, 'fixtures', 'determinism.tsx');
const COMPOSITION = 'determinism';

async function renderAt(serveUrl: string, concurrency: number): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), `motioncore-continuity-c${concurrency}-`));
  const r = await renderComposition({
    serveUrl,
    compositionId: COMPOSITION,
    outputDir: dir,
    imageFormat: 'png', // lossless — JPEG quantization would mask real diffs
    concurrency,
  });
  process.stdout.write(`  rendered ${r.durationInFrames} frames @ concurrency=${concurrency}\n`);
  return dir;
}

async function main(): Promise<void> {
  process.stdout.write('▶ continuity test: bundling determinism fixture …\n');
  const b = await bundle({ entryPoint: FIXTURE });

  let dirA: string | undefined;
  let dirB: string | undefined;
  try {
    process.stdout.write('▶ rendering twice …\n');
    dirA = await renderAt(b.serveUrl, 1);
    dirB = await renderAt(b.serveUrl, 8);

    const framesA = (await readdir(dirA)).filter((f) => f.endsWith('.png')).sort();
    const framesB = (await readdir(dirB)).filter((f) => f.endsWith('.png')).sort();

    if (framesA.length === 0) throw new Error('No frames were rendered.');
    if (framesA.length !== framesB.length) {
      throw new Error(`Frame count mismatch: concurrency=1 produced ${framesA.length}, concurrency=8 produced ${framesB.length}.`);
    }

    const mismatches: string[] = [];
    for (const name of framesA) {
      const [a, c] = await Promise.all([readFile(path.join(dirA, name)), readFile(path.join(dirB!, name))]);
      if (!a.equals(c)) {
        mismatches.push(`${name} (c1=${a.length}B, c8=${c.length}B)`);
      }
    }

    process.stdout.write(`\n  compared ${framesA.length} frame pairs\n`);
    if (mismatches.length === 0) {
      process.stdout.write(`\n✔ PASS — concurrency=1 and concurrency=8 are frame-identical (${framesA.length}/${framesA.length}).\n`);
    } else {
      process.stdout.write(`\n✖ FAIL — ${mismatches.length}/${framesA.length} frames differ:\n`);
      for (const m of mismatches.slice(0, 12)) process.stdout.write(`    ${m}\n`);
      if (mismatches.length > 12) process.stdout.write(`    … and ${mismatches.length - 12} more\n`);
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
