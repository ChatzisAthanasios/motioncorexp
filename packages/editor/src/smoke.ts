/**
 * Editor smoke test (SPEC-EDITOR M0 acceptance, headless): boot against
 * examples/basic-promo, assert the token gate refuses bare requests, drive the shell
 * with a real Chrome, assert the picker lists compositions, the preview iframe paints,
 * and playback advances frames. Produces a screenshot for visual inspection.
 *
 * Run: MOTIONCORE_CHROME=<chrome> pnpm --filter @motioncore/editor smoke [outPng]
 */
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { startEditor } from './index';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const entry = path.join(repoRoot, 'examples', 'basic-promo', 'src', 'index.tsx');
const publicDir = path.join(repoRoot, 'examples', 'basic-promo', 'public');
const chrome = process.env.MOTIONCORE_CHROME ?? process.env.PUPPETEER_EXECUTABLE_PATH;
const outPng = process.argv[2] ?? path.join(repoRoot, 'editor-smoke.png');

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  if (!chrome || !existsSync(chrome)) {
    throw new Error('Set MOTIONCORE_CHROME (or PUPPETEER_EXECUTABLE_PATH) to a Chrome binary.');
  }

  process.stdout.write('▶ starting Editor …\n');
  const editor = await startEditor({ entryPoint: entry, publicDir, port: 5398 });
  process.stdout.write(`  ${editor.url}\n`);

  // 1 — token gate: a bare request (no token, no cookie) must be refused.
  const bare = await fetch(editor.url.split('?')[0] ?? '');
  if (bare.status !== 403) throw new Error(`token gate: expected 403 without token, got ${bare.status}`);
  process.stdout.write('  ✔ token gate refuses bare requests (403)\n');

  const browser = await puppeteer.launch({
    executablePath: chrome,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--force-color-profile=srgb', '--hide-scrollbars'],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    await page.goto(editor.url, { waitUntil: 'domcontentloaded', timeout: 45_000 });

    // 2 — picker populated ⇒ the preview iframe loaded, read the registry, and the
    // bridge round-trip (mc:ready → shell) worked.
    await page.waitForSelector('.mce-comp', { timeout: 60_000 });
    const comps = (await page.evaluate(() =>
      Array.from(document.querySelectorAll('.mce-comp .mce-comp-id')).map((n) => n.textContent),
    )) as string[];
    process.stdout.write(`  compositions: ${comps.join(', ')}\n`);
    if (comps.length < 2) throw new Error(`expected ≥2 compositions, got ${comps.length}`);
    if (!comps.includes('showcase') || !comps.includes('promo')) {
      throw new Error(`missing expected compositions (got ${comps.join(', ')})`);
    }

    // 3 — select the canvas-bearing composition; the preview must paint.
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll<HTMLButtonElement>('.mce-comp')).find((b) =>
        b.textContent?.includes('showcase'),
      );
      btn?.click();
    });
    const iframeEl = await page.waitForSelector('iframe[title="motioncore preview"]', { timeout: 30_000 });
    const frame = await iframeEl?.contentFrame();
    if (!frame) throw new Error('preview iframe has no content frame');
    await frame.waitForSelector('canvas', { timeout: 60_000 });
    process.stdout.write('  ✔ preview iframe painted (canvas mounted)\n');

    // 4 — playback advances the frame readout.
    const frameNo = async (): Promise<number> =>
      Number(await page.$eval('.mce-frameno', (n) => n.firstChild?.textContent ?? '0'));
    const before = await frameNo();
    await page.keyboard.press('Space');
    await sleep(800);
    const during = await frameNo();
    await page.keyboard.press('Space'); // pause
    if (during === before) throw new Error(`playback did not advance (stuck at frame ${before})`);
    process.stdout.write(`  ✔ playback advances (frame ${before} → ${during})\n`);

    await sleep(400);
    await page.screenshot({ path: outPng });
    process.stdout.write(`\n✔ PASS — token gate, picker, preview paint, playback. Shot → ${outPng}\n`);
  } finally {
    await browser.close();
    await editor.close();
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`\n✖ SMOKE FAIL — ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
  process.exit(1);
});
