/**
 * Studio smoke test (SPEC §10 acceptance, headless): boot the dev server against
 * examples/basic-promo, drive it with a real Chrome, and assert the picker lists the
 * registered compositions and the <Player> actually paints a frame. Produces a
 * screenshot for visual inspection.
 *
 * Run: MOTIONCORE_CHROME=<chrome> pnpm --filter @motioncore/studio smoke [outPng]
 */
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { startStudio } from './index';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const entry = path.join(repoRoot, 'examples', 'basic-promo', 'src', 'index.tsx');
const publicDir = path.join(repoRoot, 'examples', 'basic-promo', 'public');
const chrome = process.env.MOTIONCORE_CHROME ?? process.env.PUPPETEER_EXECUTABLE_PATH;
const outPng = process.argv[2] ?? path.join(repoRoot, 'studio-smoke.png');

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  if (!chrome || !existsSync(chrome)) {
    throw new Error('Set MOTIONCORE_CHROME (or PUPPETEER_EXECUTABLE_PATH) to a Chrome binary.');
  }

  process.stdout.write('▶ starting Studio …\n');
  const studio = await startStudio({ entryPoint: entry, publicDir, port: 5399 });
  process.stdout.write(`  ${studio.url}\n`);

  const browser = await puppeteer.launch({
    executablePath: chrome,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--force-color-profile=srgb', '--hide-scrollbars'],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
    await page.goto(studio.url, { waitUntil: 'domcontentloaded', timeout: 45_000 });

    // Picker populated ⇒ the registry was read from the virtual user-entry import.
    await page.waitForSelector('.mc-comp', { timeout: 45_000 });
    const comps = (await page.evaluate(() =>
      Array.from(document.querySelectorAll('.mc-comp .mc-comp-id')).map((n) => n.textContent),
    )) as string[];

    // Explicitly select the canvas-bearing composition so the assertion is order-independent.
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll<HTMLButtonElement>('.mc-comp')).find((b) =>
        b.textContent?.includes('showcase'),
      );
      btn?.click();
    });

    // <Player> mounted the composition (NoiseGradientBackground draws a <canvas>).
    await page.waitForSelector('.mc-frame canvas', { timeout: 45_000 });
    await sleep(1_200); // let AudioReactive analysis + a few preview frames settle
    await page.screenshot({ path: outPng });

    process.stdout.write(`  compositions: ${comps.join(', ')}\n`);
    if (comps.length < 2) throw new Error(`expected ≥2 compositions, got ${comps.length}: ${comps.join(', ')}`);
    if (!comps.includes('showcase') || !comps.includes('promo')) {
      throw new Error(`missing expected compositions (got ${comps.join(', ')})`);
    }
    process.stdout.write(`\n✔ PASS — Studio served, picker listed [${comps.join(', ')}], Player painted. Shot → ${outPng}\n`);
  } finally {
    await browser.close();
    await studio.close();
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`\n✖ SMOKE FAIL — ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
  process.exit(1);
});
