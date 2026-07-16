import path from 'node:path';
import { existsSync, mkdirSync } from 'node:fs';
import { bundle, type BundleResult } from '@motioncore/bundler';
import { renderStill } from '@motioncore/renderer';

/**
 * Scene thumbnails through the REAL pipeline (SPEC-EDITOR §E4): bundle once (the
 * render esbuild bundler, not Vite), then renderStill per requested frame, serialized
 * on one queue (each still launches a headless Chrome — heavy on this machine, so
 * concurrency 1 and aggressive caching). Pixel-honest by construction; the live
 * canvas already covers the current frame, so thumb latency is ambient, not blocking.
 *
 * Degrades gracefully: if Chrome is unavailable (MOTIONCORE_CHROME unset behind the
 * TLS proxy — ENV-1), the service disables itself after repeated failures and the
 * timeline simply shows label-only clips.
 */
export class ThumbService {
  private bundlePromise: Promise<BundleResult> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private rev = 0;
  private failures = 0;
  private readonly cacheDir: string;

  constructor(
    private entry: string,
    private publicDir: string | undefined,
    projectRoot: string,
  ) {
    this.cacheDir = path.join(projectRoot, '.motioncore', 'editor', 'cache', 'thumbs');
    mkdirSync(this.cacheDir, { recursive: true });
  }

  /** Any project source change invalidates the bundle and future cache keys. */
  invalidate(): void {
    this.rev++;
    const old = this.bundlePromise;
    this.bundlePromise = null;
    if (old) old.then((b) => b.close()).catch(() => undefined);
  }

  async close(): Promise<void> {
    const b = this.bundlePromise;
    this.bundlePromise = null;
    if (b) await b.then((r) => r.close()).catch(() => undefined);
  }

  get disabled(): boolean {
    return this.failures >= 2;
  }

  /**
   * Full-scale pipeline-true still (SPEC-EDITOR §G3 "check frame" + the agent's
   * render_still MCP tool). Same bundle + queue as thumbnails; scale 1.
   */
  async still(compId: string, frame: number, scale = 1): Promise<string | null> {
    if (this.disabled) return null;
    const safe = compId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const out = path.join(
      this.cacheDir,
      '..',
      'stills',
      `${safe}-f${Math.max(0, Math.round(frame))}-s${scale}-r${this.rev}.png`,
    );
    mkdirSync(path.dirname(out), { recursive: true });
    if (existsSync(out)) return out;

    const revAtRequest = this.rev;
    const task = this.queue.then(async (): Promise<string | null> => {
      if (this.disabled || revAtRequest !== this.rev) return null;
      if (existsSync(out)) return out;
      try {
        this.bundlePromise ??= bundle({ entryPoint: this.entry, publicDir: this.publicDir });
        const b = await this.bundlePromise;
        if (revAtRequest !== this.rev) return null;
        await renderStill({
          serveUrl: b.serveUrl,
          compositionId: compId,
          frame: Math.max(0, Math.round(frame)),
          outputPath: out,
          imageFormat: 'png',
          scale,
        });
        this.failures = 0;
        return out;
      } catch {
        this.failures++;
        this.bundlePromise = null;
        return null;
      }
    });
    this.queue = task.catch(() => undefined);
    return task;
  }

  /** Returns the cached JPEG path for (composition, frame), rendering it if needed. */
  async get(compId: string, frame: number): Promise<string | null> {
    if (this.disabled) return null;
    const safe = compId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const out = path.join(this.cacheDir, `${safe}-f${Math.max(0, Math.round(frame))}-r${this.rev}.jpg`);
    if (existsSync(out)) return out;

    const revAtRequest = this.rev;
    const task = this.queue.then(async (): Promise<string | null> => {
      if (this.disabled || revAtRequest !== this.rev) return null;
      if (existsSync(out)) return out;
      try {
        this.bundlePromise ??= bundle({ entryPoint: this.entry, publicDir: this.publicDir });
        const b = await this.bundlePromise;
        if (revAtRequest !== this.rev) return null;
        await renderStill({
          serveUrl: b.serveUrl,
          compositionId: compId,
          frame: Math.max(0, Math.round(frame)),
          outputPath: out,
          imageFormat: 'jpeg',
          jpegQuality: 70,
          scale: 0.15,
        });
        this.failures = 0;
        return out;
      } catch {
        this.failures++;
        this.bundlePromise = null;
        return null;
      }
    });
    this.queue = task.catch(() => undefined);
    return task;
  }
}
