/**
 * M1 end-to-end smoke (SPEC-EDITOR §13 M1 acceptance): boot the editor on
 * examples/editor-demo, assert the timeline renders the three scene clips, then
 * simulate an external codemod write (a second ScenesService instance — the same
 * path an agent or IDE edit takes): the watcher must re-scan, broadcast, and the
 * timeline DOM must reorder. Finally apply the inverse and assert the file is
 * BYTE-IDENTICAL to where it started.
 *
 * Run: MOTIONCORE_CHROME=<chrome> pnpm --filter @motioncore/editor smoke:demo [outPng]
 */
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { startEditor } from './index';
import { ScenesService } from './node/scenes/service';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const projectRoot = path.join(repoRoot, 'examples', 'editor-demo');
const entry = path.join(projectRoot, 'src', 'index.tsx');
const manifestFile = entry.replace(/\\/g, '/');
const chrome = process.env.MOTIONCORE_CHROME ?? process.env.PUPPETEER_EXECUTABLE_PATH;
const outPng = process.argv[2] ?? path.join(repoRoot, 'editor-smoke-m1.png');

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  if (!chrome || !existsSync(chrome)) {
    throw new Error('Set MOTIONCORE_CHROME (or PUPPETEER_EXECUTABLE_PATH) to a Chrome binary.');
  }
  const original = readFileSync(entry, 'utf8');

  process.stdout.write('▶ starting Editor on examples/editor-demo …\n');
  const editor = await startEditor({ entryPoint: entry, port: 5397 });
  process.stdout.write(`  ${editor.url}\n`);

  const browser = await puppeteer.launch({
    executablePath: chrome,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--force-color-profile=srgb', '--hide-scrollbars'],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    await page.goto(editor.url, { waitUntil: 'domcontentloaded', timeout: 45_000 });

    // 1 — the demo composition loads and the timeline shows the three clips.
    await page.waitForSelector('.mce-clip', { timeout: 60_000 });
    const clipIds = async (): Promise<string[]> =>
      (await page.evaluate(() =>
        Array.from(document.querySelectorAll('.mce-clip')).map((n) => n.getAttribute('data-scene-id')),
      )) as string[];
    const before = await clipIds();
    process.stdout.write(`  clips: ${before.join(', ')}\n`);
    if (before.join(',') !== 'hook,feature,outro') {
      throw new Error(`expected hook,feature,outro — got ${before.join(',')}`);
    }

    // 2 — external codemod write (agent/IDE path): reorder 0→2 on disk.
    const svc = new ScenesService(projectRoot);
    svc.scanAll();
    const wire = svc.list()[0];
    if (!wire) throw new Error('smoke service found no manifest');
    const r1 = svc.apply(manifestFile, wire.rev, { kind: 'reorder', from: 0, to: 2 });
    if (!r1.ok) throw new Error(`reorder refused: ${r1.error}`);
    process.stdout.write('  ✔ external reorder written to disk\n');

    // 3 — watcher → broadcast → timeline DOM reorders without a shell reload.
    await sleep(1500);
    const after = await clipIds();
    process.stdout.write(`  clips after: ${after.join(', ')}\n`);
    if (after.join(',') !== 'feature,outro,hook') {
      throw new Error(`timeline did not update (got ${after.join(',')})`);
    }

    // 4 — inverse restores the file byte-identical (E6 invariant, end to end).
    const r2 = svc.apply(manifestFile, r1.rev, r1.inverse);
    if (!r2.ok) throw new Error(`inverse refused: ${r2.error}`);
    const restored = readFileSync(entry, 'utf8');
    if (restored !== original) throw new Error('inverse did not restore the file byte-identical');
    process.stdout.write('  ✔ inverse restored the file byte-identical\n');

    await sleep(1200);
    const final = await clipIds();
    if (final.join(',') !== 'hook,feature,outro') {
      throw new Error(`timeline did not reconcile after undo (got ${final.join(',')})`);
    }

    await page.screenshot({ path: outPng });
    process.stdout.write(`\n✔ PASS — timeline renders, external codemods broadcast, undo byte-identical. Shot → ${outPng}\n`);
  } finally {
    await browser.close();
    await editor.close();
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`\n✖ SMOKE FAIL — ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
  process.exit(1);
});
