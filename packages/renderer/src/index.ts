import puppeteer from 'puppeteer-core';
import {
  install,
  computeExecutablePath,
  resolveBuildId,
  detectBrowserPlatform,
  Browser,
} from '@puppeteer/browsers';
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

/**
 * Chromium launch flags for reproducible rendering (SPEC §9.4 / Appendix B).
 * Note: byte-exact output across machines also requires pinning the OS to Linux
 * (font antialiasing differs across platforms — SPEC §3.3); these flags remove
 * the in-browser sources of nondeterminism.
 */
const DETERMINISM_FLAGS = [
  '--force-color-profile=srgb',
  '--font-render-hinting=none',
  '--hide-scrollbars',
  '--disable-skia-runtime-opts',
  '--disable-partial-raster',
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
  '--disable-gpu',
  '--disable-dev-shm-usage',
  '--disk-cache-size=67108864',
  '--media-cache-size=0',
];

interface CompositionMetaWire {
  id: string;
  fps: number;
  durationInFrames: number;
  width: number;
  height: number;
}

/**
 * Resolves a chrome-headless-shell binary. Honors MOTIONCORE_CHROME /
 * PUPPETEER_EXECUTABLE_PATH for an existing browser; otherwise downloads the
 * pinned chrome-headless-shell into ~/.motioncore/browsers on first use.
 */
async function resolveChrome(): Promise<string> {
  const override = process.env.MOTIONCORE_CHROME ?? process.env.PUPPETEER_EXECUTABLE_PATH;
  if (override && existsSync(override)) return override;

  const cacheDir = path.join(os.homedir(), '.motioncore', 'browsers');
  const platform = detectBrowserPlatform();
  if (!platform) throw new Error('Could not detect a browser platform for chrome-headless-shell.');

  const buildId = await resolveBuildId(Browser.CHROMEHEADLESSSHELL, platform, 'stable');
  const executablePath = computeExecutablePath({ browser: Browser.CHROMEHEADLESSSHELL, buildId, cacheDir });

  if (!existsSync(executablePath)) {
    await install({ browser: Browser.CHROMEHEADLESSSHELL, buildId, cacheDir });
  }
  return executablePath;
}

export interface RenderOptions {
  serveUrl: string;
  compositionId: string;
  inputProps?: Record<string, unknown>;
  outputDir: string;
  imageFormat?: 'png' | 'jpeg';
  jpegQuality?: number;
  scale?: number;
  onProgress?: (rendered: number, total: number) => void;
}

export interface RenderResult {
  frameDir: string;
  durationInFrames: number;
  fps: number;
  width: number;
  height: number;
}

/** Enumerate compositions registered by a bundle, without rendering frames. */
export async function getCompositions(serveUrl: string): Promise<CompositionMetaWire[]> {
  const executablePath = await resolveChrome();
  const browser = await puppeteer.launch({ executablePath, headless: true, args: DETERMINISM_FLAGS });
  try {
    const page = await browser.newPage();
    await page.goto(serveUrl, { waitUntil: 'networkidle0' });
    await page.waitForFunction('!!(window.__motioncore && window.__motioncore.getCompositions)', { timeout: 30000 });
    return (await page.evaluate('window.__motioncore.getCompositions()')) as CompositionMetaWire[];
  } finally {
    await browser.close();
  }
}

/**
 * Single-context render: load the bundle, drive frames one at a time, write a
 * zero-padded numbered image per frame. Parallel chunking is Phase 2 (SPEC §9).
 */
export async function renderComposition(opts: RenderOptions): Promise<RenderResult> {
  const {
    serveUrl,
    compositionId,
    inputProps = {},
    outputDir,
    imageFormat = 'png',
    jpegQuality = 80,
    scale = 1,
  } = opts;

  const executablePath = await resolveChrome();
  const browser = await puppeteer.launch({ executablePath, headless: true, args: DETERMINISM_FLAGS });

  try {
    const page = await browser.newPage();
    await page.goto(serveUrl, { waitUntil: 'networkidle0' });
    await page.waitForFunction('!!(window.__motioncore && window.__motioncore.getCompositions)', { timeout: 30000 });

    const comps = (await page.evaluate('window.__motioncore.getCompositions()')) as CompositionMetaWire[];
    const meta = comps.find((c) => c.id === compositionId);
    if (!meta) {
      const available = comps.map((c) => c.id).join(', ') || '(none registered)';
      throw new Error(`Composition "${compositionId}" not found. Available: ${available}`);
    }

    await page.setViewport({ width: meta.width, height: meta.height, deviceScaleFactor: scale });
    await page.evaluate(
      (id, props) => (window as unknown as { __motioncore: { mount: (i: string, p: unknown) => void } }).__motioncore.mount(id, props),
      compositionId,
      inputProps,
    );
    // Phase 0 font readiness (real per-context font.load() barrier is Phase 2, SPEC §13.2).
    await page.evaluate('document.fonts ? document.fonts.ready : Promise.resolve()');

    await mkdir(outputDir, { recursive: true });
    const client = await page.createCDPSession();
    const total = meta.durationInFrames;
    const ext = imageFormat === 'jpeg' ? 'jpg' : 'png';

    for (let f = 0; f < total; f++) {
      await page.evaluate((n) => (window as unknown as { __motioncore: { setFrame: (x: number) => void } }).__motioncore.setFrame(n), f);
      await page.waitForFunction('window.__motioncore.getDelayHandles().length === 0', { timeout: 30000 });
      // Ensure a paint has happened before capture.
      await page.evaluate(() => new Promise<void>((res) => requestAnimationFrame(() => res())));

      const shot = (await client.send('Page.captureScreenshot', {
        format: imageFormat,
        ...(imageFormat === 'jpeg' ? { quality: jpegQuality } : {}),
        clip: { x: 0, y: 0, width: meta.width, height: meta.height, scale: 1 },
        fromSurface: true,
        captureBeyondViewport: false,
      })) as { data: string };

      await writeFile(path.join(outputDir, `frame_${String(f).padStart(6, '0')}.${ext}`), Buffer.from(shot.data, 'base64'));
      opts.onProgress?.(f + 1, total);
    }

    await client.detach();
    await page.close();
    return { frameDir: outputDir, durationInFrames: total, fps: meta.fps, width: meta.width, height: meta.height };
  } finally {
    await browser.close();
  }
}
