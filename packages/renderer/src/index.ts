import puppeteer, { type Browser, type BrowserContext, type Page, type CDPSession } from 'puppeteer-core';
import {
  install,
  computeExecutablePath,
  resolveBuildId,
  detectBrowserPlatform,
  Browser as BrowserName,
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

/** Default async-asset barrier timeout: 30s nominal − 2s safety buffer (SPEC §4.4). */
const DEFAULT_BARRIER_TIMEOUT_MS = 28_000;
/** Recycle a BrowserContext after this many frames to reclaim Chrome's caches (SPEC §9.3). */
const DEFAULT_RECYCLE_EVERY = 200;

interface CompositionMetaWire {
  id: string;
  fps: number;
  durationInFrames: number;
  width: number;
  height: number;
}

interface PendingHandleWire {
  handle: number;
  label: string;
  timeoutInMilliseconds?: number;
  retries?: number;
}
interface BarrierStateWire {
  pending: PendingHandleWire[];
  cancelled: { message: string } | null;
}

/** Thrown when the composition calls cancelRender(). */
export class RenderCancelledError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RenderCancelledError';
  }
}

/** Thrown when the async-asset barrier does not clear within the timeout. */
class BarrierTimeoutError extends Error {
  constructor(
    readonly frame: number,
    readonly labels: string,
    readonly retries: number,
  ) {
    super(`delayRender timed out at frame ${frame} after ${DEFAULT_BARRIER_TIMEOUT_MS}ms. Outstanding: ${labels}`);
    this.name = 'BarrierTimeoutError';
  }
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

  const buildId = await resolveBuildId(BrowserName.CHROMEHEADLESSSHELL, platform, 'stable');
  const executablePath = computeExecutablePath({ browser: BrowserName.CHROMEHEADLESSSHELL, buildId, cacheDir });

  if (!existsSync(executablePath)) {
    await install({ browser: BrowserName.CHROMEHEADLESSSHELL, buildId, cacheDir });
  }
  return executablePath;
}

async function launchBrowser(): Promise<Browser> {
  const executablePath = await resolveChrome();
  return puppeteer.launch({ executablePath, headless: true, args: DETERMINISM_FLAGS });
}

const READY_PREDICATE = '!!(window.__motioncore && window.__motioncore.getCompositions && window.__motioncore.getBarrierState)';

/** Read a bundle's registered compositions without rendering any frames. */
async function readCompositions(browser: Browser, serveUrl: string): Promise<CompositionMetaWire[]> {
  const page = await browser.newPage();
  try {
    await page.goto(serveUrl, { waitUntil: 'networkidle0' });
    await page.waitForFunction(READY_PREDICATE, { timeout: 30_000 });
    return (await page.evaluate('window.__motioncore.getCompositions()')) as CompositionMetaWire[];
  } finally {
    await page.close();
  }
}

export interface RenderOptions {
  serveUrl: string;
  compositionId: string;
  inputProps?: Record<string, unknown>;
  outputDir: string;
  /** Number of parallel BrowserContexts. Default: os.cpus().length (SPEC §9.1). */
  concurrency?: number;
  imageFormat?: 'png' | 'jpeg';
  jpegQuality?: number;
  scale?: number;
  /** Effective wait for the delayRender barrier per frame (ms). Default 28000 (SPEC §4.4). */
  timeoutInMilliseconds?: number;
  /** Recycle each context after N frames. Default 200 (SPEC §9.3). */
  recycleEvery?: number;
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
  const browser = await launchBrowser();
  try {
    return await readCompositions(browser, serveUrl);
  } finally {
    await browser.close();
  }
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Contiguous frame ranges tiling [0, total) into at most `parts` chunks. */
function partition(total: number, parts: number): Array<[number, number]> {
  const n = Math.max(1, Math.min(parts, total));
  const base = Math.floor(total / n);
  const extra = total % n;
  const ranges: Array<[number, number]> = [];
  let start = 0;
  for (let i = 0; i < n; i++) {
    const len = base + (i < extra ? 1 : 0);
    if (len === 0) continue;
    ranges.push([start, start + len]);
    start += len;
  }
  return ranges;
}

/** A live render context: an incognito BrowserContext + page + CDP session, mounted and warmed. */
interface RenderContext {
  context: BrowserContext;
  page: Page;
  client: CDPSession;
}

async function openContext(
  browser: Browser,
  opts: RenderOptions,
  meta: CompositionMetaWire,
): Promise<RenderContext> {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: meta.width, height: meta.height, deviceScaleFactor: opts.scale ?? 1 });
  await page.goto(opts.serveUrl, { waitUntil: 'networkidle0' });
  await page.waitForFunction(READY_PREDICATE, { timeout: 30_000 });

  await page.evaluate(
    (id, props) =>
      (window as unknown as { __motioncore: { mount: (i: string, p: unknown) => void } }).__motioncore.mount(id, props),
    opts.compositionId,
    opts.inputProps ?? {},
  );

  // Per-context font barrier (SPEC §13.2): document.fonts.ready only waits for
  // fonts the browser *decided* to load for currently-rendered text, so we force
  // every declared @font-face to load, then await readiness. Must happen in EVERY
  // context independently — the #1 cause of preview-vs-render text drift.
  await page.evaluate(async () => {
    const fonts = (document as unknown as { fonts?: FontFaceSet }).fonts;
    if (!fonts) return;
    try {
      await Promise.all(Array.from(fonts).map((f) => f.load().catch(() => undefined)));
    } catch {
      /* ignore individual font failures */
    }
    try {
      await fonts.ready;
    } catch {
      /* ignore */
    }
  });

  const client = await page.createCDPSession();
  // Belt-and-suspenders freeze for any CSS @keyframes / WAAPI animation that does
  // not read our frame context (SPEC §3.2).
  try {
    await client.send('Animation.enable');
    await client.send('Animation.setPlaybackRate', { playbackRate: 0 });
  } catch {
    /* Animation domain unavailable on this build — the clock shim still applies */
  }

  // Compositor warmup (SPEC §4.3): issue a couple of throwaway frames so the
  // first real capture is never blank/torn.
  await page.evaluate(
    () => new Promise<void>((res) => requestAnimationFrame(() => requestAnimationFrame(() => res()))),
  );

  return { context, page, client };
}

async function closeContext(rc: RenderContext): Promise<void> {
  try {
    await rc.client.detach();
  } catch {
    /* already detached */
  }
  try {
    await rc.page.close();
  } catch {
    /* already closed */
  }
  try {
    await rc.context.close();
  } catch {
    /* already closed */
  }
}

/**
 * Drive one frame: set it, wait for the async-asset barrier to clear, capture.
 * The barrier is timed against the Node clock (the page clock is frozen, SPEC
 * §3.2/§4.4). Throws BarrierTimeoutError on timeout, RenderCancelledError on
 * cancelRender().
 */
async function renderFrame(
  rc: RenderContext,
  frame: number,
  meta: CompositionMetaWire,
  imageFormat: 'png' | 'jpeg',
  jpegQuality: number,
  timeoutMs: number,
): Promise<Buffer> {
  await rc.page.evaluate(
    (n) => (window as unknown as { __motioncore: { setFrame: (x: number) => void } }).__motioncore.setFrame(n),
    frame,
  );

  const start = Date.now();
  for (;;) {
    const state = (await rc.page.evaluate(
      'window.__motioncore.getBarrierState()',
    )) as BarrierStateWire;

    if (state.cancelled) throw new RenderCancelledError(state.cancelled.message);
    if (state.pending.length === 0) break;

    const effectiveTimeout = Math.min(
      ...state.pending.map((p) => p.timeoutInMilliseconds ?? timeoutMs),
    );
    if (Date.now() - start > effectiveTimeout) {
      const labels = state.pending.map((p) => p.label).join(', ');
      const retries = Math.max(0, ...state.pending.map((p) => p.retries ?? 0));
      throw new BarrierTimeoutError(frame, labels, retries);
    }
    await sleep(10);
  }

  // Ensure a paint has landed before capture.
  await rc.page.evaluate(() => new Promise<void>((res) => requestAnimationFrame(() => res())));

  const shot = (await rc.client.send('Page.captureScreenshot', {
    format: imageFormat,
    ...(imageFormat === 'jpeg' ? { quality: jpegQuality } : {}),
    clip: { x: 0, y: 0, width: meta.width, height: meta.height, scale: 1 },
    fromSurface: true,
    captureBeyondViewport: false,
  })) as { data: string };

  return Buffer.from(shot.data, 'base64');
}

/** Render one contiguous frame range in its own context, recycling periodically. */
async function renderChunk(
  browser: Browser,
  opts: RenderOptions,
  meta: CompositionMetaWire,
  range: [number, number],
  ext: string,
  imageFormat: 'png' | 'jpeg',
  jpegQuality: number,
  timeoutMs: number,
  recycleEvery: number,
  onFrameDone: () => void,
): Promise<void> {
  const [from, to] = range;
  let rc = await openContext(browser, opts, meta);
  let sinceRecycle = 0;

  try {
    for (let f = from; f < to; f++) {
      if (sinceRecycle >= recycleEvery) {
        await closeContext(rc);
        rc = await openContext(browser, opts, meta);
        sinceRecycle = 0;
      }

      // Up to (1 + retries) attempts; each retry recycles the page and re-renders
      // the frame from scratch (SPEC §4.4).
      let attempt = 0;
      for (;;) {
        try {
          const buf = await renderFrame(rc, f, meta, imageFormat, jpegQuality, timeoutMs);
          await writeFile(path.join(opts.outputDir, `frame_${String(f).padStart(6, '0')}.${ext}`), buf);
          break;
        } catch (err) {
          if (err instanceof BarrierTimeoutError && attempt < err.retries) {
            attempt++;
            await closeContext(rc);
            rc = await openContext(browser, opts, meta);
            sinceRecycle = 0;
            continue;
          }
          throw err;
        }
      }

      sinceRecycle++;
      onFrameDone();
    }
  } finally {
    await closeContext(rc);
  }
}

/**
 * Parallel render (SPEC §9.1): partition [0, durationInFrames) into `concurrency`
 * contiguous chunks, each captured in its own incognito BrowserContext. GSAP
 * timelines seek path-independently, so a context starting mid-timeline produces
 * the same pixels at frame N as one that reached N from frame 0 — that identity
 * is what the chunk-boundary continuity test (SPEC §9.3) verifies.
 */
export async function renderComposition(opts: RenderOptions): Promise<RenderResult> {
  const imageFormat = opts.imageFormat ?? 'png';
  const jpegQuality = opts.jpegQuality ?? 80;
  const timeoutMs = opts.timeoutInMilliseconds ?? DEFAULT_BARRIER_TIMEOUT_MS;
  const recycleEvery = opts.recycleEvery ?? DEFAULT_RECYCLE_EVERY;
  const concurrency = Math.max(1, opts.concurrency ?? os.cpus().length);
  const ext = imageFormat === 'jpeg' ? 'jpg' : 'png';

  const browser = await launchBrowser();
  try {
    const comps = await readCompositions(browser, opts.serveUrl);
    const meta = comps.find((c) => c.id === opts.compositionId);
    if (!meta) {
      const available = comps.map((c) => c.id).join(', ') || '(none registered)';
      throw new Error(`Composition "${opts.compositionId}" not found. Available: ${available}`);
    }

    await mkdir(opts.outputDir, { recursive: true });
    const total = meta.durationInFrames;
    const ranges = partition(total, concurrency);

    let done = 0;
    const onFrameDone = (): void => {
      done++;
      opts.onProgress?.(done, total);
    };

    await Promise.all(
      ranges.map((range) =>
        renderChunk(browser, opts, meta, range, ext, imageFormat, jpegQuality, timeoutMs, recycleEvery, onFrameDone),
      ),
    );

    return { frameDir: opts.outputDir, durationInFrames: total, fps: meta.fps, width: meta.width, height: meta.height };
  } finally {
    await browser.close();
  }
}
