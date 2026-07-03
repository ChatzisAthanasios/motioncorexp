// ArchivalStack — the Vox / Johnny Harris paper-collage move: archival photos
// deal onto the pile one by one, each sliding in with a closed-form spring
// settle, torn-edged, drop-shadowed, and taped down.
//
// Determinism argument (SPEC §3.5): every scrap lives INSIDE one <svg>. The
// torn outline is a seeded polygon clipPath, the shadow is an in-SVG
// feDropShadow, and motion is a <g transform> recomputed per frame from
// useCurrentFrame(). Moving a rounded/shadowed HTML box via CSS transform
// drifts ±1 AA pixel between fresh and warmed browser contexts — SVG-internal
// geometry paints byte-identically, which is the whole reason this component
// is not a stack of <div>s. All randomness is random(`seed:i:key`) from
// @motioncore/core; def ids derive from the seed (never a module counter);
// every image loads AND decodes behind ONE delayRender barrier (degrade on
// error, release on unmount — SPEC §3.8).
import { useLayoutEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import {
  useCurrentFrame,
  useVideoConfig,
  spring,
  measureSpring,
  random,
  delayRender,
  continueRender,
  Sfx,
} from '@motioncore/core';
import type { SpringConfig } from '@motioncore/core';
import { tokens } from './tokens';

// ---------------------------------------------------------------------------
// Global decode cache — same idiom as Flipbook: decoded HTMLImageElements live
// on globalThis so every instance/remount in one browser context decodes each
// archival photo exactly once, and the strong refs pin the decoded bitmaps.
// ---------------------------------------------------------------------------

interface ArchivalCacheEntry {
  /** Strong ref to the element — keeps the decoded bitmap alive. */
  img: HTMLImageElement;
  /** Resolves once decoded — or on error (degrade, never hang). */
  ready: Promise<void>;
}

const CACHE_KEY = '__motioncore_archival_cache__';

function imageCache(): Map<string, ArchivalCacheEntry> {
  const g = globalThis as Record<string, unknown>;
  if (!g[CACHE_KEY]) g[CACHE_KEY] = new Map<string, ArchivalCacheEntry>();
  return g[CACHE_KEY] as Map<string, ArchivalCacheEntry>;
}

function preloadImage(url: string): ArchivalCacheEntry {
  const cache = imageCache();
  const hit = cache.get(url);
  if (hit) return hit;
  const img = new Image();
  img.decoding = 'sync';
  img.src = url;
  const ready: Promise<void> =
    typeof img.decode === 'function'
      ? img.decode().then(
          () => undefined,
          () => undefined, // failed decode resolves too — degrade, never hang
        )
      : Promise.resolve();
  const entry: ArchivalCacheEntry = { img, ready };
  cache.set(url, entry);
  return entry;
}

// ---------------------------------------------------------------------------
// Shared geometry helpers
// ---------------------------------------------------------------------------

/** Stable number formatting for SVG attribute strings — byte-identical output on every chunk. */
const fmt = (v: number): string => {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? '0' : String(r);
};

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

/** Sanitize a seed into an id-safe fragment for deterministic SVG def ids. */
const idSafe = (seed: string | number): string => String(seed).replace(/[^a-zA-Z0-9_-]/g, '') || 'x';

/**
 * Deterministic torn-paper outline: ~18 jittered points around a w×h rect
 * (min 3 per side), each displaced up to ±jitter perpendicular to its edge.
 * Pure function of (w, h, jitter, seeded r) — identical on every chunk.
 */
function tornOutline(w: number, h: number, jitter: number, r: (key: string) => number): string {
  const perimeter = 2 * (w + h);
  const target = 18;
  const sideN = (len: number): number => Math.max(3, Math.round((target * len) / perimeter));
  const pts: string[] = [];
  let n = 0;
  const j = (): number => {
    const v = (r(`edge:${n}`) - 0.5) * 2 * jitter;
    n += 1;
    return v;
  };
  const nt = sideN(w);
  for (let k = 0; k < nt; k++) pts.push(`${fmt((k / nt) * w)},${fmt(j())}`); // top, L→R
  const nr = sideN(h);
  for (let k = 0; k < nr; k++) pts.push(`${fmt(w + j())},${fmt((k / nr) * h)}`); // right, T→B
  const nb = sideN(w);
  for (let k = 0; k < nb; k++) pts.push(`${fmt(w - (k / nb) * w)},${fmt(h + j())}`); // bottom, R→L
  const nl = sideN(h);
  for (let k = 0; k < nl; k++) pts.push(`${fmt(j())},${fmt(h - (k / nl) * h)}`); // left, B→T
  return pts.join(' ');
}

// ---------------------------------------------------------------------------
// <TapeStrip> — the decorative accent (masking tape with torn ends)
// ---------------------------------------------------------------------------

export interface TapeStripProps {
  /** Center x of the strip in the enclosing SVG's user units. Default 0. */
  x?: number;
  /** Center y of the strip. Default 0. */
  y?: number;
  /** Tape length in px. Default 120. */
  width?: number;
  /** Tape height in px. Default: `width * 0.26`. */
  height?: number;
  /** Rotation in degrees around the strip center. Default -6. */
  rotateDeg?: number;
  /** Fill color — keep it translucent so the paper under it reads through. Default 'rgba(250,240,200,0.55)'. */
  color?: string;
  /** Torn-end jitter seed. Vary to decorrelate strips. Default 'tape'. */
  seed?: string | number;
  /** Spread last onto the root `<g>` so callers can override. */
  style?: CSSProperties;
}

/**
 * A strip of translucent masking tape with deterministically torn ends —
 * the collage accent that pins an {@link ArchivalStack} scrap down. Pure SVG
 * (a single seeded polygon), so it can move with its parent group without the
 * decorated-HTML AA hazard. MUST be rendered inside an `<svg>`.
 */
export function TapeStrip({
  x = 0,
  y = 0,
  width = 120,
  height,
  rotateDeg = -6,
  color = 'rgba(250,240,200,0.55)',
  seed = 'tape',
  style,
}: TapeStripProps) {
  const h = height ?? width * 0.26;
  const hw = width / 2;
  const hh = h / 2;
  const jag = Math.max(3, h * 0.3);
  const r = (key: string): number => random(`${seed}:${key}`);
  const pts: string[] = [];
  const N = 5;
  for (let k = 0; k < N; k++) {
    // Left torn end, top → bottom (jitter pushes inward).
    pts.push(`${fmt(-hw + r(`l:${k}`) * jag)},${fmt(-hh + (k / (N - 1)) * h)}`);
  }
  for (let k = 0; k < N; k++) {
    // Right torn end, bottom → top.
    pts.push(`${fmt(hw - r(`r:${k}`) * jag)},${fmt(hh - (k / (N - 1)) * h)}`);
  }
  return (
    <g transform={`translate(${fmt(x)} ${fmt(y)}) rotate(${fmt(rotateDeg)})`} style={style}>
      <polygon points={pts.join(' ')} fill={color} stroke="rgba(150,130,70,0.28)" strokeWidth={1} />
    </g>
  );
}

// ---------------------------------------------------------------------------
// <ArchivalStack>
// ---------------------------------------------------------------------------

export interface ArchivalItem {
  /** Image URL — a `staticFile()` path or http(s)/data URL. */
  src: string;
  /** Typewriter caption on the paper margin under the photo. Fades in after the scrap settles. */
  caption?: string;
  /** Resting rotation in degrees. Default: seeded scatter within ±7°. */
  rotateDeg?: number;
  /** Item (paper scrap) width in px. Default: the component's `itemWidth`. */
  width?: number;
  /** Item height in px. Default: the component's `itemHeight`. */
  height?: number;
  /** Resting x offset from the stack center in px. Default: seeded scatter within ±`scatter`. */
  x?: number;
  /** Resting y offset from the stack center in px. Default: seeded scatter within ±`scatter`. */
  y?: number;
}

export interface ArchivalStackProps {
  /** Paper scraps in deal order — index 0 lands first, later items stack on top. */
  items: ArchivalItem[];
  /** Frame the first item deals in (relative to the enclosing Sequence). Default 0. */
  at?: number;
  /** Frames between successive items dealing in. Default 8. */
  staggerFrames?: number;
  /** Default scrap width in px when an item has no `width`. Default 420. */
  itemWidth?: number;
  /** Default scrap height in px when an item has no `height`. Default 300. */
  itemHeight?: number;
  /** Max seeded resting offset from the stack center, in px. Default 44. */
  scatter?: number;
  /** Aged-paper fill behind each photo. Default '#f7f2e8'. */
  paperColor?: string;
  /** Pin each scrap down with a seeded {@link TapeStrip}. Default true. */
  tape?: boolean;
  /** Vary to decorrelate stacks — also namespaces the SVG def ids, so give simultaneous stacks distinct seeds. Default 'archival-stack'. */
  seed?: string | number;
  /** One-shot SFX (staticFile path) fired as EACH item lands — the paper slap. */
  sfx?: string;
  sfxVolume?: number;
  /** Spread last onto the root `<svg>` so callers can override (e.g. reposition the stack). */
  style?: CSSProperties;
}

/** Deal-in settle: ~6% overshoot, at rest in ~0.6s — paper flopping onto a desk. */
const DEAL: SpringConfig = { mass: 1, stiffness: 170, damping: 17 };

/**
 * The Vox / Johnny Harris archival paper collage: photos deal onto the pile
 * one by one — sliding up from below with a closed-form spring settle into a
 * seeded scatter of offsets and rotations — each clipped by a deterministic
 * torn-paper polygon, shadowed by an in-SVG feDropShadow, and taped down.
 *
 * Everything is SVG-internal ON PURPOSE: a moving box with box-shadow/
 * border-radius in HTML drifts ±1 AA pixel between fresh and warmed browser
 * contexts (the moving-decorated-HTML-box hazard), while feDropShadow on an
 * SVG group paints byte-identically on every render chunk (SPEC §3.5).
 *
 * Fills its nearest positioned ancestor and centers the pile; images preload
 * and decode behind one delayRender barrier so a chunk cold-mounting mid-deal
 * captures the identical bitmaps a warmed context would.
 *
 * @example
 *   <ArchivalStack
 *     items={[
 *       { src: staticFile('archive/1972.jpg'), caption: 'Athens, 1972' },
 *       { src: staticFile('archive/memo.png'), rotateDeg: 4 },
 *     ]}
 *   />
 */
export function ArchivalStack({
  items,
  at = 0,
  staggerFrames = 8,
  itemWidth = 420,
  itemHeight = 300,
  scatter = 44,
  paperColor = '#f7f2e8',
  tape = true,
  seed = 'archival-stack',
  sfx,
  sfxVolume,
  style,
}: ArchivalStackProps) {
  if (items.length === 0) {
    throw new Error('ArchivalStack: `items` needs at least one entry.');
  }
  const frame = useCurrentFrame();
  const { width: W, height: H, fps } = useVideoConfig();
  const settleFrames = measureSpring({ config: DEAL, fps });
  const stagger = Math.max(0, staggerFrames);
  const sid = idSafe(seed);
  const shadowId = `mc-arch-${sid}-shadow`;

  // ONE barrier for every photo in the stack (Flipbook idiom): armed in a
  // layout effect before first paint, keyed on the src list identity, released
  // once ALL images have decoded — or errored (degrade), or on unmount (a
  // parallel worker cold-loads the bundle at frame 0 and seeks away before the
  // decode settles; a leaked handle would time out the whole chunk, SPEC §3.8).
  const srcsKey = items.map((it) => it.src).join('\n');
  const handleRef = useRef<number | undefined>(undefined);
  const keepAliveRef = useRef<HTMLImageElement[]>([]);
  useLayoutEffect(() => {
    if (typeof Image === 'undefined') return; // SSR/metadata pass — nothing to decode
    const srcs = srcsKey.split('\n');
    const handle = delayRender(`ArchivalStack: ${srcs.length} images (${srcs[0] ?? ''})`, {
      timeoutInMilliseconds: 60_000,
    });
    handleRef.current = handle;
    const release = (): void => {
      if (handleRef.current !== handle) return; // idempotent — decode vs cleanup race
      handleRef.current = undefined;
      continueRender(handle);
    };
    const entries = srcs.map(preloadImage);
    keepAliveRef.current = entries.map((entry) => entry.img);
    Promise.all(entries.map((entry) => entry.ready)).then(release, release);
    return release;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [srcsKey]);

  return (
    <>
      {sfx &&
        items.map((_, i) => (
          <Sfx key={`sfx-${i}`} src={sfx} at={at + i * stagger} volume={sfxVolume} />
        ))}
      <svg
        aria-hidden
        viewBox={`0 0 ${W} ${H}`}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          overflow: 'visible',
          pointerEvents: 'none',
          ...style,
        }}
      >
        <defs>
          <filter id={shadowId} x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx={0} dy={8} stdDeviation={10} floodColor="#000000" floodOpacity={0.32} />
          </filter>
        </defs>
        {items.map((item, i) => {
          const start = at + i * stagger;
          if (frame < start) return null;
          const r = (key: string): number => random(`${seed}:${i}:${key}`);
          const w = item.width ?? itemWidth;
          const h = item.height ?? itemHeight;
          const m = Math.max(10, Math.round(Math.min(w, h) * 0.045)); // paper margin
          const capBand = item.caption ? m + 24 : m;
          const jitter = Math.max(3, Math.min(w, h) * 0.02);
          const restX = item.x ?? (r('x') - 0.5) * 2 * scatter;
          const restY = item.y ?? (r('y') - 0.5) * 2 * scatter;
          const restRot = item.rotateDeg ?? (r('rot') - 0.5) * 14;
          // Entry pose: from below with seeded horizontal drift + extra twist.
          const ex = (r('ex') - 0.5) * 160;
          const ey = 220 + r('ey') * 140;
          const eRot = (r('er') - 0.5) * 26;
          const p = spring({ frame, fps, delay: start, config: DEAL });
          const gx = W / 2 + restX + ex * (1 - p);
          const gy = H / 2 + restY + ey * (1 - p);
          const rot = restRot + eRot * (1 - p);
          const fade = clamp01((frame - start) / 5);
          // Caption stamps in only after the scrap is at rest, so live text
          // never paints mid-settle (fractional translate is text-safe, but
          // the landed look is also just better).
          const capFade = clamp01((frame - start - settleFrames) / 8);
          const clipId = `mc-arch-${sid}-clip-${i}`;
          const imgH = Math.max(10, h - m - capBand);
          return (
            <g
              key={i}
              opacity={fade}
              filter={`url(#${shadowId})`}
              transform={`translate(${fmt(gx)} ${fmt(gy)}) rotate(${fmt(rot)})`}
            >
              <g transform={`translate(${fmt(-w / 2)} ${fmt(-h / 2)})`}>
                <clipPath id={clipId}>
                  <polygon points={tornOutline(w, h, jitter, r)} />
                </clipPath>
                <g clipPath={`url(#${clipId})`}>
                  <rect
                    x={-jitter - 1}
                    y={-jitter - 1}
                    width={w + 2 * jitter + 2}
                    height={h + 2 * jitter + 2}
                    fill={paperColor}
                  />
                  <image
                    href={item.src}
                    x={m}
                    y={m}
                    width={Math.max(10, w - 2 * m)}
                    height={imgH}
                    preserveAspectRatio="xMidYMid slice"
                  />
                </g>
                {item.caption ? (
                  <text
                    x={w / 2}
                    y={fmt(h - capBand + capBand * 0.63)}
                    textAnchor="middle"
                    fontFamily='"Courier New", Courier, monospace'
                    fontSize={tokens.typeScale.caption}
                    fill="#41403b"
                    opacity={capFade}
                  >
                    {item.caption}
                  </text>
                ) : null}
                {tape ? (
                  <TapeStrip
                    x={w / 2}
                    y={2}
                    width={Math.min(150, w * 0.34)}
                    rotateDeg={(r('tr') - 0.5) * 18}
                    seed={`${seed}:${i}:tape`}
                  />
                ) : null}
              </g>
            </g>
          );
        })}
      </svg>
    </>
  );
}
