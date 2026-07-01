/**
 * Fast Phase A determinism gate (SPEC-EDITORIAL §11): render the small `editorial`
 * fixture (a frame-accurate <OffthreadVideo> b-roll + word-level captions, no grain)
 * at concurrency=1 vs 8 and assert byte-identity. This isolates the chunk-boundary
 * behaviour of video import + captions and runs in seconds.
 *
 * Run: pnpm --filter @motioncore/tests editorial   (with MOTIONCORE_CHROME set)
 */
import { readFile, mkdtemp, rm, readdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { bundle } from '@motioncore/bundler';
import { renderComposition } from '@motioncore/renderer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');
const FIXTURE = path.join(__dirname, 'fixtures', 'editorial.tsx');
const PUBLIC_DIR = path.join(REPO_ROOT, 'examples', 'basic-promo', 'public');
const COMPOSITION = 'editorial';

async function renderAt(serveUrl: string, concurrency: number): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), `motioncore-editorial-c${concurrency}-`));
  const r = await renderComposition({ serveUrl, compositionId: COMPOSITION, outputDir: dir, imageFormat: 'png', concurrency });
  process.stdout.write(`  rendered ${r.durationInFrames} frames @ concurrency=${concurrency} (${r.assets.length} audio track(s))\n`);
  return dir;
}

async function main(): Promise<void> {
  process.stdout.write('▶ editorial determinism: bundling fixture …\n');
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
      process.stdout.write(`\n✔ PASS — editorial is frame-identical at concurrency 1 vs 8 (${framesA.length}/${framesA.length}).\n`);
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
