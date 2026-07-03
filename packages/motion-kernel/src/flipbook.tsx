// Flipbook — numbered-still image-sequence player: the pragmatic character-animation
// path (draw the frames in Procreate/Clip Studio Paint, composite them here) while the
// full rig kit is built.
//
// Determinism argument (SPEC §3.5): the composition-frame → still-index mapping is
// closed-form integer math of (frame - at, holdFrames, count, mode) — any chunk can
// evaluate any frame with zero playback state. Every still is fetched AND decoded
// behind ONE delayRender barrier (SPEC §4.4) armed in a layout effect, so a cold
// mount at an arbitrary frame captures the identical bitmap a warmed context would;
// decoded HTMLImageElements are cached on globalThis and held by a component ref so
// Chrome cannot evict the decoded bitmaps between still swaps mid-chunk.
import { useLayoutEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import { useCurrentFrame, staticFile, delayRender, continueRender } from '@motioncore/core';

// ---------------------------------------------------------------------------
// Global decode cache — parsed assets live on globalThis (same idiom as the shiki
// highlighter cache) so every <Flipbook> instance and every remount within one
// browser context decodes each still exactly once, and the strong references keep
// the decoded bitmaps pinned for the page lifetime.
// ---------------------------------------------------------------------------

interface FlipbookCacheEntry {
  /** Strong ref to the element — keeps the decoded bitmap alive so Chrome cannot evict it. */
  img: HTMLImageElement;
  /** Resolves once the still is decoded — or on error (degrade, never hang). */
  ready: Promise<void>;
}

const CACHE_KEY = '__motioncore_flipbook_cache__';

function imageCache(): Map<string, FlipbookCacheEntry> {
  const g = globalThis as Record<string, unknown>;
  if (!g[CACHE_KEY]) g[CACHE_KEY] = new Map<string, FlipbookCacheEntry>();
  return g[CACHE_KEY] as Map<string, FlipbookCacheEntry>;
}

function preloadStill(url: string): FlipbookCacheEntry {
  const cache = imageCache();
  const hit = cache.get(url);
  if (hit) return hit;
  const img = new Image();
  img.decoding = 'sync';
  img.src = url;
  // Release only once the bitmap is fully DECODED (not merely loaded) — same
  // discipline as OffthreadVideo — so the compositor never captures a half-settled
  // paint right after a chunk boundary. A failed decode resolves too: the barrier
  // must degrade to whatever loads, never hang the render.
  const ready: Promise<void> =
    typeof img.decode === 'function'
      ? img.decode().then(
          () => undefined,
          () => undefined,
        )
      : Promise.resolve();
  const entry: FlipbookCacheEntry = { img, ready };
  cache.set(url, entry);
  return entry;
}

// ---------------------------------------------------------------------------
// flipbookFrames — pattern → URL list helper
// ---------------------------------------------------------------------------

/**
 * Expand a numbered-still pattern into the URL list `<Flipbook frames>` wants.
 * Placeholders: printf-style `%04d` / `%d` (zero-padded to the given width) or `{n}`
 * (unpadded). The result is run through `staticFile()` — pass a `public/`-relative
 * pattern; `http(s):`/`data:`/`blob:` patterns pass through untouched.
 *
 * @example
 *   flipbookFrames('chars/run/run_%04d.png', 12)
 *   // → [staticFile('chars/run/run_0001.png'), … staticFile('chars/run/run_0012.png')]
 *
 * @param pattern Path containing a `%04d`, `%d`, or `{n}` frame-number placeholder.
 * @param count   How many stills to expand. Must be >= 1.
 * @param start   Number substituted for the first still. Default 1 (Procreate/CSP exports are 1-based).
 */
export function flipbookFrames(pattern: string, count: number, start = 1): string[] {
  if (!Number.isFinite(count) || count < 1) {
    throw new Error(`Flipbook: flipbookFrames \`count\` must be >= 1 — got ${count}.`);
  }
  const hasPrintf = /%(\d*)d/.test(pattern);
  const hasBrace = pattern.includes('{n}');
  if (!hasPrintf && !hasBrace) {
    throw new Error(
      `Flipbook: flipbookFrames pattern needs a frame-number placeholder ('%04d', '%d', or '{n}') — got "${pattern}".`,
    );
  }
  const passthrough = /^(https?:|data:|blob:)/i.test(pattern);
  return Array.from({ length: Math.floor(count) }, (_, i) => {
    const n = start + i;
    let path = pattern.replace(/%(\d*)d/g, (_match, width: string) =>
      String(n).padStart(width === '' ? 0 : Number(width), '0'),
    );
    path = path.replaceAll('{n}', String(n));
    return passthrough ? path : staticFile(path);
  });
}

// ---------------------------------------------------------------------------
// <Flipbook>
// ---------------------------------------------------------------------------

export type FlipbookMode = 'once' | 'loop' | 'pingpong';

export interface FlipbookProps {
  /** Still URLs in play order — typically from flipbookFrames(). */
  frames: string[];
  /** Composition frames each still is held. Default 2 (animate on twos; 3 = on threes). */
  holdFrames?: number;
  /** After the last still: freeze on it ('once'), wrap ('loop'), or bounce ('pingpong'). Default 'loop'. */
  mode?: FlipbookMode;
  /** Frame playback starts, relative to the enclosing Sequence; the first still holds before it. Default 0. */
  at?: number;
  /** How each still fits the box. Default 'contain'. */
  fit?: 'contain' | 'cover';
  /** Width in px. Default: fills the parent (100%). */
  width?: number;
  /** Height in px. Default: fills the parent (100%). */
  height?: number;
  style?: CSSProperties;
}

/** Closed-form step → still-index mapping. `step` is a non-negative integer. */
function stillIndex(step: number, count: number, mode: FlipbookMode): number {
  if (count <= 1) return 0;
  switch (mode) {
    case 'once':
      return Math.min(step, count - 1);
    case 'loop':
      return step % count;
    case 'pingpong': {
      // 0,1,…,n-1,n-2,…,1 | repeat — endpoints not doubled.
      const period = 2 * (count - 1);
      const m = step % period;
      return m < count ? m : period - m;
    }
  }
}

/**
 * Image-sequence player: maps the composition frame to a numbered still and shows it
 * as a single absolutely-filled `<img>` — the pragmatic character-animation path
 * (Procreate/Clip Studio stills composited here). Defaults play on twos in a loop.
 * All stills load + decode behind one delayRender barrier (60s timeout) so chunked
 * renders cold-mounting at an arbitrary frame capture the identical bitmap; a still
 * that fails to load releases the barrier too (degrade, never hang). Bitmaps may be
 * moved/scaled freely by the caller — the no-scale rule only protects live text.
 *
 * @example
 *   <Flipbook frames={flipbookFrames('chars/walk/walk_%04d.png', 8)} holdFrames={3} />
 */
export function Flipbook({
  frames,
  holdFrames = 2,
  mode = 'loop',
  at = 0,
  fit = 'contain',
  width,
  height,
  style,
}: FlipbookProps) {
  if (frames.length === 0) {
    throw new Error('Flipbook: `frames` needs at least one still URL — see flipbookFrames().');
  }
  const frame = useCurrentFrame();
  // Value-stable identity key ('\n' cannot appear in a URL) so the barrier re-arms
  // only when the still list actually changes, not on every parent render.
  const framesKey = frames.join('\n');
  const handleRef = useRef<number | undefined>(undefined);
  // Component-lifetime strong refs to every decoded element (on top of the global
  // cache) so the decoded bitmaps stay pinned while this instance plays.
  const keepAliveRef = useRef<HTMLImageElement[]>([]);

  useLayoutEffect(() => {
    if (typeof Image === 'undefined') return; // SSR/metadata pass — nothing to decode
    // ONE barrier for the whole sequence, armed before first paint (layout effect),
    // keyed on the frames identity.
    const handle = delayRender(`Flipbook: ${frames.length} stills (${frames[0] ?? ''})`, {
      timeoutInMilliseconds: 60_000,
    });
    handleRef.current = handle;
    const release = (): void => {
      if (handleRef.current !== handle) return; // idempotent — decode vs cleanup race
      handleRef.current = undefined;
      continueRender(handle);
    };
    const entries = frames.map(preloadStill);
    keepAliveRef.current = entries.map((entry) => entry.img);
    // Released after EVERY still has decoded; entry.ready never rejects (errors
    // resolve), so a broken still degrades instead of timing out the chunk.
    Promise.all(entries.map((entry) => entry.ready)).then(release, release);
    // Cleanup (frames change or unmount) must release too: a parallel worker
    // cold-loads the bundle at frame 0 then seeks to its chunk, unmounting this
    // instance before decode settles — a leaked handle would hang the whole chunk
    // (SPEC §3.8 async-gate rule).
    return release;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [framesKey]);

  const hold = Math.max(1, Math.round(holdFrames));
  const step = Math.floor(Math.max(0, frame - at) / hold);
  const index = stillIndex(step, frames.length, mode);
  const src = frames[index]!; // stillIndex is bounds-guaranteed for length >= 1

  return (
    <img
      src={src}
      alt=""
      aria-hidden
      draggable={false}
      decoding="sync"
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: width ?? '100%',
        height: height ?? '100%',
        objectFit: fit,
        display: 'block',
        pointerEvents: 'none',
        ...style,
      }}
    />
  );
}
