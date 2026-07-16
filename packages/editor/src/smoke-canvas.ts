/**
 * M2 canvas smoke (SPEC-EDITOR §13 M2 acceptance): boot the editor on
 * examples/editor-demo, REALLY drag the hook.tsx <h1> on the canvas with pointer
 * events through the scaled iframe, assert 0 ms-path override staging (sidecar file
 * written), then Bake and assert the TSX gained a translate style in a ≤3-line diff
 * — and that the emitted style NEVER contains scale (INV-4). Restores everything.
 *
 * Run: MOTIONCORE_CHROME=<chrome> pnpm --filter @motioncore/editor smoke:canvas [outPng]
 */
import path from 'node:path';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { startEditor } from './index';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const projectRoot = path.join(repoRoot, 'examples', 'editor-demo');
const entry = path.join(projectRoot, 'src', 'index.tsx');
const hookFile = path.join(projectRoot, 'src', 'scenes', 'hook.tsx');
const sidecar = path.join(projectRoot, '.motioncore', 'editor', 'overrides.json');
const chrome = process.env.MOTIONCORE_CHROME ?? process.env.PUPPETEER_EXECUTABLE_PATH;
const outPng = process.argv[2] ?? path.join(repoRoot, 'editor-smoke-m2.png');

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  if (!chrome || !existsSync(chrome)) {
    throw new Error('Set MOTIONCORE_CHROME (or PUPPETEER_EXECUTABLE_PATH) to a Chrome binary.');
  }
  const originalHook = readFileSync(hookFile, 'utf8');
  rmSync(sidecar, { force: true });

  process.stdout.write('▶ starting Editor on examples/editor-demo …\n');
  const editor = await startEditor({ entryPoint: entry, port: 5396 });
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

    // Wait for the shell to be fully live first (timeline clips = full round-trip),
    // then acquire the content frame with retries — Vite's first-run dependency
    // optimization can reload the iframe and detach an early frame handle.
    await page.waitForSelector('.mce-clip', { timeout: 60_000 });
    const getFrame = async () => {
      for (let attempt = 0; attempt < 10; attempt++) {
        try {
          const el = await page.$('iframe[title="motioncore preview"]');
          const f = await el?.contentFrame();
          if (f) {
            await f.waitForSelector('h1[data-mc-src]', { timeout: 8_000 });
            return f;
          }
        } catch {
          /* frame detached mid-wait — reacquire */
        }
        await sleep(1000);
      }
      throw new Error('preview frame never became ready with a tagged <h1>');
    };
    let frame = await getFrame();

    // 1 — the tagging plugin annotated the user's JSX (host elements only).
    const src = await frame.$eval('h1', (el) => el.getAttribute('data-mc-src'));
    process.stdout.write(`  h1 data-mc-src: ${src}\n`);
    if (!src?.startsWith('src/scenes/hook.tsx:')) {
      throw new Error(`unexpected data-mc-src: ${src}`);
    }

    // 2 — real pointer drag through the SCALED iframe: map h1's iframe rect to page px.
    const box = await page.$eval('iframe[title="motioncore preview"]', (el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, attrW: Number(el.getAttribute('width')) };
    });
    const scale = box.width / box.attrW;
    const h1Rect = await frame.$eval('h1', (el) => {
      const r = el.getBoundingClientRect();
      return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    });
    const px = box.left + h1Rect.cx * scale;
    const py = box.top + h1Rect.cy * scale;

    await page.mouse.click(px, py); // select
    await sleep(400);
    const selectedTag = await page.$eval('.mce-chip', (n) => n.textContent);
    if (selectedTag !== 'h1') throw new Error(`inspector shows "${selectedTag}", expected h1`);
    process.stdout.write('  ✔ click-to-select: inspector shows <h1> from hook.tsx\n');

    // Drag by (+60, -40) composition px (scaled to page px).
    await page.mouse.move(px, py);
    await page.mouse.down();
    await page.mouse.move(px + 60 * scale, py - 40 * scale, { steps: 12 });
    await page.mouse.up();
    await sleep(600);

    // 3 — override staged: live style applied + sidecar written.
    const translate = await frame.$eval('h1', (el) => (el as HTMLElement).style.translate);
    process.stdout.write(`  live translate: "${translate}"\n`);
    if (!translate || !translate.includes('px')) throw new Error('no live translate applied');
    if (!existsSync(sidecar)) throw new Error('overrides.json was not written');
    const staged = JSON.parse(readFileSync(sidecar, 'utf8')) as { overrides: unknown[] };
    if (staged.overrides.length < 1) throw new Error('no override staged in sidecar');
    process.stdout.write('  ✔ drag staged an override (live style + sidecar)\n');

    await page.screenshot({ path: outPng });

    // 4 — bake: TSX gains the translate style; ≤3 changed lines; never scale (INV-4).
    await page.click('.mce-btn-primary');
    await sleep(1200);
    const baked = readFileSync(hookFile, 'utf8');
    if (!/translate:\s*'/.test(baked)) throw new Error('bake did not write a translate style');
    if (/scale\s*\(/.test(baked) || /scale:/.test(baked)) throw new Error('INV-4 VIOLATION: bake emitted scale');
    const beforeLines = originalHook.split('\n');
    const afterLines = baked.split('\n');
    let changed = Math.abs(afterLines.length - beforeLines.length);
    for (let i = 0; i < Math.min(beforeLines.length, afterLines.length); i++) {
      if (beforeLines[i] !== afterLines[i]) changed++;
    }
    process.stdout.write(`  bake diff: ${changed} changed line(s)\n`);
    if (changed > 3) throw new Error(`bake diff too large: ${changed} lines`);

    const after = JSON.parse(readFileSync(sidecar, 'utf8')) as { overrides: unknown[] };
    if (after.overrides.length !== 0) throw new Error('baked override still staged');
    process.stdout.write('  ✔ bake: clean ≤3-line diff, no scale, staging cleared\n');

    process.stdout.write(`\n✔ PASS — tag → select → drag → stage → bake. Shot → ${outPng}\n`);
  } finally {
    await browser.close();
    await editor.close();
    const { writeFileSync } = await import('node:fs');
    writeFileSync(hookFile, originalHook, 'utf8');
    rmSync(sidecar, { force: true });
    process.stdout.write('  (hook.tsx and sidecar restored)\n');
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`\n✖ SMOKE FAIL — ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
  process.exit(1);
});
