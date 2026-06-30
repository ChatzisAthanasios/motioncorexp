/**
 * Context-recycling determinism (SPEC §9.3). The renderer recycles each
 * BrowserContext every ~200 frames to reclaim Chrome's caches on long renders.
 * Recycling re-opens a fresh context mid-stream (re-mount, re-load fonts, re-warm),
 * so it must produce the exact same pixels as a run that never recycled — otherwise
 * long renders would drift at every recycle boundary.
 *
 * This forces a recycle every 7 frames over the 64-frame fixture (≈9 recycles) and
 * compares against a no-recycle baseline, both at concurrency=1.
 *
 * Run: pnpm --filter @motioncore/tests recycle   (with MOTIONCORE_CHROME set)
 */
import { readFile, mkdtemp, rm, readdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { bundle } from '@motioncore/bundler';
import { renderComposition } from '@motioncore/renderer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, 'fixtures', 'determinism.tsx');

async function renderWithRecycle(serveUrl: string, recycleEvery: number): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), `motioncore-recycle-${recycleEvery}-`));
  await renderComposition({
    serveUrl,
    compositionId: 'determinism',
    outputDir: dir,
    imageFormat: 'png',
    concurrency: 1,
    recycleEvery,
  });
  process.stdout.write(`  rendered @ recycleEvery=${recycleEvery}\n`);
  return dir;
}

async function main(): Promise<void> {
  process.stdout.write('▶ recycle test: bundling determinism fixture …\n');
  const b = await bundle({ entryPoint: FIXTURE });

  let baseline: string | undefined;
  let recycled: string | undefined;
  try {
    baseline = await renderWithRecycle(b.serveUrl, 10_000); // effectively no recycle
    recycled = await renderWithRecycle(b.serveUrl, 7); // ~9 recycles across 64 frames

    const frames = (await readdir(baseline)).filter((f) => f.endsWith('.png')).sort();
    const mismatches: string[] = [];
    for (const name of frames) {
      const [a, c] = await Promise.all([readFile(path.join(baseline, name)), readFile(path.join(recycled!, name))]);
      if (!a.equals(c)) mismatches.push(name);
    }

    if (mismatches.length === 0) {
      process.stdout.write(`\n✔ PASS — recycling is frame-identical to no-recycle (${frames.length}/${frames.length}).\n`);
    } else {
      process.stdout.write(`\n✖ FAIL — ${mismatches.length}/${frames.length} frames differ after recycle: ${mismatches.slice(0, 12).join(', ')}\n`);
      process.exitCode = 1;
    }
  } finally {
    await b.close();
    await Promise.all([
      baseline ? rm(baseline, { recursive: true, force: true }) : Promise.resolve(),
      recycled ? rm(recycled, { recursive: true, force: true }) : Promise.resolve(),
    ]);
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`\n✖ ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
  process.exit(1);
});
