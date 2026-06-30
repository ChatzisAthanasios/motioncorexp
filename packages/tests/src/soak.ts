/**
 * Memory soak test (SPEC §9.3 / §15 Phase 4). A long render must not grow unbounded:
 * closing pages alone does not reclaim Chrome's internal caches, so the renderer
 * recycles each BrowserContext every N frames. This renders many frames with an
 * aggressively low recycle interval and asserts the Node process's heap stays bounded.
 *
 * It is a SHORT stand-in for the multi-hour soak (which belongs in CI/nightly): the
 * point is to exercise the recycle path repeatedly and catch a per-recycle leak.
 *
 *   FRAMES=480 RECYCLE_EVERY=40 pnpm --filter @motioncore/tests soak   (MOTIONCORE_CHROME set)
 */
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { bundle } from '@motioncore/bundler';
import { renderComposition } from '@motioncore/renderer';
import { createLogger } from '@motioncore/logger';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, 'fixtures', 'determinism.tsx');

const FRAMES = Number(process.env.FRAMES ?? 480);
const RECYCLE_EVERY = Number(process.env.RECYCLE_EVERY ?? 40);
const GROWTH_BUDGET_MB = Number(process.env.GROWTH_BUDGET_MB ?? 150);

const rssMB = (): number => Math.round((process.memoryUsage().rss / 1024 / 1024) * 10) / 10;

async function main(): Promise<void> {
  const log = createLogger({ name: 'soak', level: 'info' });
  log.info('start', { frames: FRAMES, recycleEvery: RECYCLE_EVERY, expectedRecycles: Math.floor(FRAMES / RECYCLE_EVERY) });

  // The determinism fixture is only 64 frames; loop the render to accumulate FRAMES
  // total so many recycles happen without needing a huge composition.
  const b = await bundle({ entryPoint: FIXTURE });
  const samples: number[] = [];
  let rendered = 0;
  const before = rssMB();

  try {
    while (rendered < FRAMES) {
      const dir = await mkdtemp(path.join(os.tmpdir(), 'motioncore-soak-'));
      try {
        const r = await renderComposition({
          serveUrl: b.serveUrl,
          compositionId: 'determinism',
          outputDir: dir,
          imageFormat: 'jpeg', // smaller writes; we are testing memory, not pixels
          concurrency: 2,
          recycleEvery: RECYCLE_EVERY,
          logger: log,
        });
        rendered += r.durationInFrames;
      } finally {
        await rm(dir, { recursive: true, force: true }).catch(() => {});
      }
      if (global.gc) global.gc();
      const now = rssMB();
      samples.push(now);
      log.info('checkpoint', { rendered, rssMB: now });
    }
  } finally {
    await b.close();
  }

  const peak = Math.max(...samples);
  const growth = Math.round((peak - before) * 10) / 10;
  process.stdout.write(`\n  rss before=${before}MB peak=${peak}MB growth=${growth}MB (budget ${GROWTH_BUDGET_MB}MB)\n`);
  if (growth > GROWTH_BUDGET_MB) {
    process.stdout.write(`\n✖ FAIL — heap grew ${growth}MB over ${rendered} frames, exceeding the ${GROWTH_BUDGET_MB}MB budget.\n`);
    process.exit(1);
  }
  process.stdout.write(`\n✔ PASS — rendered ${rendered} frames with ${Math.floor(rendered / RECYCLE_EVERY)} recycles; heap stayed within budget.\n`);
}

main().catch((err: unknown) => {
  process.stderr.write(`\n✖ ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
  process.exit(1);
});
