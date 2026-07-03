import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame, random, delayRender, continueRender } from '@motioncore/core';
import { createPathSampler } from './follow-path';
import type { FollowPathEase, PathSampler } from './follow-path';
import { tokens } from './tokens';

/**
 * Whiteboard pack (Tier 4) — the RSA-Animate/VideoScribe genre essence:
 * `<SketchReveal>` draws an ordered list of strokes at constant pen speed,
 * `<DrawingHand>` glues a hand-with-marker sprite to the live drawing head,
 * and `<WipeAway>` erases a finished panel with a clip-rect sweep (plus an
 * optional eraser sprite riding the edge).
 *
 * Technique: every stroke draws via the normalized-dash idiom
 * (`pathLength={1}` + `strokeDasharray={1}` + `strokeDashoffset={1-p}` — the
 * same math as maps' Route and OutlineWriteOn), and ONE eased master progress
 * is distributed across the N strokes proportional to their arc lengths
 * (`createPathSampler(d).length` from ./follow-path), so pen speed is constant
 * across the whole sketch. All geometry is closed-form math on the `d`
 * strings — no getTotalLength(), no DOM measurement — and the only randomness
 * is a content hash for stable SVG def ids, so every frame is a pure function
 * of useCurrentFrame() and parallel chunks agree byte-for-byte (SPEC §3.5).
 *
 * The whole pack is SVG-internal: moving sprites are inline SVG groups with
 * offset-path shadows (never CSS box-shadow on a moving HTML box), and clip
 * ids are deterministic (derived from the `id` prop or a content hash — never
 * a counter).
 */

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
const smoothstep = (t: number): number => t * t * (3 - 2 * t);
const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;

const EASE: Record<FollowPathEase, (t: number) => number> = {
  linear: (t) => t,
  inOut: smoothstep,
  out: easeOutCubic,
};

/**
 * Closed-form inverses of the master easings — used to convert "stroke n
 * finishes at eased progress y" back into a frame, so fills can fade on a
 * frame clock without numeric root-finding. smoothstep⁻¹ is the classic
 * trigonometric identity for 3t²−2t³.
 */
const EASE_INV: Record<FollowPathEase, (p: number) => number> = {
  linear: (p) => clamp01(p),
  inOut: (p) => 0.5 - Math.sin(Math.asin(1 - 2 * clamp01(p)) / 3),
  out: (p) => 1 - Math.cbrt(1 - clamp01(p)),
};

/** Stable number formatting for attribute strings — byte-identical output on every chunk. */
const fmt = (v: number): string => {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? '0' : String(r);
};

const safeIdPart = (s: string): string => s.replace(/[^a-zA-Z0-9_-]/g, '-');

/** Guard for zero-length (degenerate) strokes so divisions stay finite. */
const EPS_LEN = 1e-6;

/* ------------------------------------------------------------------------- *
 * Shared stroke plan — one master progress over N strokes + hop gaps
 * ------------------------------------------------------------------------- */

/** One stroke of a sketch: a `d` string plus optional per-stroke style overrides. */
export interface SketchStroke {
  /** SVG path `d` string, in the coordinate space of the sketch's viewBox. */
  d: string;
  /** Stroke color for this path. Defaults to the component-level `stroke`. */
  stroke?: string;
  /** Stroke width for this path in user units. Defaults to the component-level `strokeWidth`. */
  strokeWidth?: number;
  /** Fill revealed after this path finishes drawing (only with `fillAfter`). Defaults to the component-level `fill`, then the stroke color. */
  fill?: string;
}

const normalizeStrokes = (paths: Array<string | SketchStroke>): SketchStroke[] =>
  paths.map((p) => (typeof p === 'string' ? { d: p } : p));

interface PlannedStroke {
  sampler: PathSampler;
  /** Window start, in virtual-arc units (concatenated stroke lengths + hop gaps). */
  start: number;
  /** start + length. */
  end: number;
  length: number;
}

interface SketchPlan {
  strokes: PlannedStroke[];
  /** Total virtual arc that master progress 1 covers (max stroke end). 0 iff every stroke is degenerate. */
  vTotal: number;
}

/**
 * Lay the strokes out on one arc-length timeline. Stroke windows are
 * proportional to their arc lengths (constant pen speed); each inter-stroke
 * boundary reserves a hop gap sized so that — at zero overlap — it consumes
 * exactly `hopFrames` of the pre-ease timeline (the sketch holds while the
 * hand travels). `staggerOverlap` slides each next window earlier by that
 * fraction of the previous (stroke + gap) span.
 */
function planSketch(
  ds: string[],
  staggerOverlap: number,
  hopFrames: number,
  durationInFrames: number,
  name: string,
): SketchPlan {
  if (ds.length === 0) throw new Error(`${name}: \`paths\` needs at least one stroke.`);
  const o = clamp01(staggerOverlap);
  const samplers = ds.map((d) => createPathSampler(d));
  const drawTotal = samplers.reduce((acc, s) => acc + s.length, 0);
  const gaps = ds.length - 1;
  const dur = Math.max(1, durationInFrames);
  // Clamp so hops can never consume more than 90% of the duration.
  const hopEff = gaps > 0 ? Math.min(Math.max(0, hopFrames), (0.9 * dur) / gaps) : 0;
  const gapArc = gaps > 0 && drawTotal > 0 ? (drawTotal * hopEff) / (dur - gaps * hopEff) : 0;

  const strokes: PlannedStroke[] = [];
  let start = 0;
  let vTotal = 0;
  for (const sampler of samplers) {
    const end = start + sampler.length;
    strokes.push({ sampler, start, end, length: sampler.length });
    vTotal = Math.max(vTotal, end);
    start += (sampler.length + gapArc) * (1 - o);
  }
  return { strokes, vTotal };
}

/** Memo key: geometry + timing inputs that affect the plan (colors don't). */
const planKey = (ds: string[], overlap: number, hop: number, dur: number): string =>
  `${ds.join('\n')}${overlap}${hop}${dur}`;

/* ------------------------------------------------------------------------- *
 * <SketchReveal>
 * ------------------------------------------------------------------------- */

export interface SketchRevealProps {
  /** Ordered strokes: `d` strings or `{ d, stroke?, strokeWidth?, fill? }` objects. Drawn in order at constant pen speed (each stroke's share of the timeline is proportional to its arc length). */
  paths: Array<string | SketchStroke>;
  /** Frame the sketch starts (relative to the enclosing Sequence). Default 0. */
  at?: number;
  /** Frames the whole sketch takes, pen-travel gaps included. Default 90 (3s at 30fps). */
  durationInFrames?: number;
  /** Easing on the master progress: 'linear' | 'inOut' (smoothstep) | 'out' (cubic). Default 'inOut'. */
  ease?: FollowPathEase;
  /** Default stroke color. Default tokens.palette.ink. */
  stroke?: string;
  /** Default stroke width in user units. Default 3. */
  strokeWidth?: number;
  /** Fade each path's fill in once that path's stroke completes. Default false (line art only). */
  fillAfter?: boolean;
  /** Frames each fill takes to fade in (with `fillAfter`). Default 10. */
  fillInFrames?: number;
  /** Default fill color used with `fillAfter` when a stroke has no own `fill`. Default: that stroke's stroke color. */
  fill?: string;
  /** 0..1 — how early stroke n+1 starts, as a fraction of stroke n's span (0 = strictly sequential, 1 = all at once). Default 0. */
  staggerOverlap?: number;
  /** Frames the pen travels between consecutive strokes — the sketch holds while a paired DrawingHand hops. Default 6. */
  hopFrames?: number;
  /** Emit a bare `<g>` for composing inside an existing `<svg>` (pair with `<DrawingHand>`); `viewBox`/`width`/`height` are ignored. Default false: renders its own `<svg>`. */
  asGroup?: boolean;
  /** Coordinate box of the paths (own-`<svg>` mode). Default '0 0 800 450' (the 16:9 whiteboard canvas convention). */
  viewBox?: string;
  /** CSS width of the own `<svg>` (own-`<svg>` mode). Default: auto from the enclosing layout. */
  width?: number | string;
  /** CSS height of the own `<svg>` (own-`<svg>` mode). Default: auto from the enclosing layout. */
  height?: number | string;
  /** Spread last onto the root element so callers can override. */
  style?: CSSProperties;
}

/**
 * Multi-stroke sketch reveal — the VideoScribe/RSA-Animate draw-on. One eased
 * master progress is distributed across the strokes proportional to their arc
 * lengths, so the (virtual) pen moves at constant speed across the whole
 * sketch; each stroke draws via the normalized-dash idiom and, once finished,
 * drops its dash attributes for crisp byte-stable rest frames.
 *
 * Standalone (renders its own `<svg>`):
 *
 *   <SketchReveal paths={[headD, bodyD, sunD]} durationInFrames={120} />
 *
 * Composed with a hand (both inside one parent `<svg>`, same timing props):
 *
 *   <svg viewBox="0 0 800 450">
 *     <SketchReveal asGroup paths={strokes} at={10} durationInFrames={120} />
 *     <DrawingHand paths={strokes} at={10} durationInFrames={120} />
 *   </svg>
 *
 * Path parse errors surface from the shared engine with `FollowPath:`/
 * `MorphPath:` prefixes.
 */
export function SketchReveal({
  paths,
  at = 0,
  durationInFrames = 90,
  ease = 'inOut',
  stroke = tokens.palette.ink,
  strokeWidth = 3,
  fillAfter = false,
  fillInFrames = 10,
  fill,
  staggerOverlap = 0,
  hopFrames = 6,
  asGroup = false,
  viewBox = '0 0 800 450',
  width,
  height,
  style,
}: SketchRevealProps) {
  const frame = useCurrentFrame();
  const norm = normalizeStrokes(paths);
  const ds = norm.map((s) => s.d);
  const dur = Math.max(1, durationInFrames);

  const plan = useMemo(
    () => planSketch(ds, staggerOverlap, hopFrames, durationInFrames, 'SketchReveal'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [planKey(ds, staggerOverlap, hopFrames, durationInFrames)],
  );

  const master = EASE[ease](clamp01((frame - at) / dur));
  const arc = master * plan.vTotal;

  const body = plan.strokes.map((ps, i) => {
    const sk = norm[i]!;
    const p = plan.vTotal <= 0 ? 1 : clamp01((arc - ps.start) / Math.max(ps.length, EPS_LEN));
    if (p <= 0) return null;
    const drawing = p < 1;

    let fillColor = 'none';
    let fillOpacity: string | undefined;
    if (fillAfter) {
      // Frame this stroke's window closes: invert the master easing in closed form.
      const endFrac = plan.vTotal <= 0 ? 1 : clamp01(ps.end / plan.vTotal);
      const doneFrame = at + EASE_INV[ease](endFrac) * dur;
      const fp = clamp01((frame - doneFrame) / Math.max(1, fillInFrames));
      if (fp > 0) {
        fillColor = sk.fill ?? fill ?? sk.stroke ?? stroke;
        fillOpacity = fp < 1 ? fmt(easeOutCubic(fp)) : undefined;
      }
    }

    return (
      <path
        key={i}
        d={sk.d}
        fill={fillColor}
        fillOpacity={fillOpacity}
        stroke={sk.stroke ?? stroke}
        strokeWidth={sk.strokeWidth ?? strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={drawing ? 1 : undefined}
        strokeDasharray={drawing ? 1 : undefined}
        strokeDashoffset={drawing ? fmt(1 - p) : undefined}
      />
    );
  });

  if (asGroup) return <g style={style}>{body}</g>;
  return (
    <svg viewBox={viewBox} width={width} height={height} aria-hidden style={{ display: 'block', overflow: 'visible', ...style }}>
      {body}
    </svg>
  );
}

/* ------------------------------------------------------------------------- *
 * <DrawingHand>
 * ------------------------------------------------------------------------- */

const HAND_INK = '#0c101a';
/** Height of the default sprite's design box (pen tip at origin, art extends +x/+y). */
const HAND_DESIGN_H = 140;

/**
 * The default hand-with-marker art, authored with the pen tip at (0,0) and the
 * arm extending down-right. `flat` renders the silhouette in one color — used
 * for the offset-path shadow (SVG geometry, never CSS box-shadow).
 */
function HandArt({ flat }: { flat?: string }) {
  const c = (color: string): string => flat ?? color;
  return (
    <g>
      {/* Sleeve + cuff (wrist connects behind the fist). */}
      <rect x={106} y={-27} width={46} height={56} rx={12} fill={c('#1c2333')} />
      <rect x={95} y={-23} width={13} height={48} rx={4} fill={c('#f5f6fb')} />
      {/* Marker: tip cone, ferrule, visible barrel, accent band. */}
      <path d="M0,0 L16,-6 L16,6 Z" fill={c('#131722')} />
      <rect x={15} y={-6.5} width={7} height={13} rx={2} fill={c('#3c4356')} />
      <rect x={21} y={-8} width={18} height={16} rx={5} fill={c('#2a3040')} />
      {flat === undefined && <rect x={30} y={-8.5} width={7} height={17} rx={2} fill={tokens.palette.accent} />}
      {/* Fist gripping the barrel. */}
      <path
        d="M34,4 C30,-12 42,-24 58,-26 C76,-28 93,-19 97,-3 C100,11 92,26 76,30 C59,34 43,28 37,16 C35,11 34,8 34,4 Z"
        fill={c('#eab68b')}
      />
      {flat === undefined && (
        <g>
          {/* Thumb over the barrel + creases and finger seams. */}
          <path d="M37,3 C34,-7 41,-16 52,-17 C62,-18 69,-12 68,-4 C67,4 60,9 50,9 C43,9 38,7 37,3 Z" fill="#f2c39a" />
          <path d="M42,7 C50,11 60,9 66,2" fill="none" stroke="#c98d62" strokeWidth={2} strokeLinecap="round" opacity={0.7} />
          <path d="M60,-24 C58,-12 58,0 62,12" fill="none" stroke="#c98d62" strokeWidth={2} strokeLinecap="round" opacity={0.55} />
          <path d="M72,-22 C70,-10 70,2 74,13" fill="none" stroke="#c98d62" strokeWidth={2} strokeLinecap="round" opacity={0.55} />
          <path d="M84,-18 C82,-8 82,2 86,10" fill="none" stroke="#c98d62" strokeWidth={2} strokeLinecap="round" opacity={0.55} />
        </g>
      )}
    </g>
  );
}

export interface DrawingHandProps {
  /** The SAME ordered strokes as the paired `<SketchReveal>` (only the `d` strings matter here). */
  paths: Array<string | SketchStroke>;
  /** Frame the sketch starts (relative to the enclosing Sequence) — match the paired SketchReveal. Default 0. */
  at?: number;
  /** Frames the whole sketch takes — match the paired SketchReveal. Default 90. */
  durationInFrames?: number;
  /** Master-progress easing — match the paired SketchReveal. Default 'inOut'. */
  ease?: FollowPathEase;
  /** Stagger overlap 0..1 — match the paired SketchReveal. Default 0. */
  staggerOverlap?: number;
  /** Frames of pen travel between strokes (the hop windows) — match the paired SketchReveal. Default 6. */
  hopFrames?: number;
  /** Sprite height in user units of the enclosing viewBox. Default 120. */
  size?: number;
  /** Extra rotation of the sprite in degrees (the default art is already posed at a natural writing angle). Default 0. */
  angleDeg?: number;
  /** How high the pen lifts during hops / entry / exit, in user units. Default size × 0.3. */
  liftHeight?: number;
  /** Frames the hand takes to descend into place before `at`. Default 12. */
  entryInFrames?: number;
  /** Frames the hand takes to lift away and fade after the sketch completes. Default 12. */
  exitInFrames?: number;
  /** Raster hand photo replacing the built-in art. Scaled into a size × size box ("meet"); loading gates behind delayRender. Treat as mount-stable. */
  href?: string;
  /** Where the pen tip sits inside the `href` image box, as [x, y] fractions of the box. Default [0, 0] (top-left corner). */
  hrefTip?: [number, number];
  /** Spread last onto the root `<g>` so callers can override. */
  style?: CSSProperties;
}

/**
 * Hand + marker sprite glued to the current drawing head of a multi-stroke
 * sketch. Give it the same `paths` and timing props as the paired
 * `<SketchReveal>` and it computes — in closed form — which stroke is active
 * and where its head is (arc-length sampler from ./follow-path), parks the pen
 * tip there via translate (the Pin idiom), and performs a small lift-and-hop
 * across each inter-stroke gap: the sprite rises on a half-sine, eases across,
 * and descends onto the next stroke's start. Before `at` it descends into
 * place; after the sketch completes it lifts away and fades out.
 *
 * MUST be rendered inside an `<svg>` (it emits a `<g>` in the same coordinate
 * space as the stroke paths — a documented contract, same as FollowPath):
 *
 *   <svg viewBox="0 0 800 450">
 *     <SketchReveal asGroup paths={strokes} durationInFrames={120} />
 *     <DrawingHand paths={strokes} durationInFrames={120} />
 *   </svg>
 */
export function DrawingHand({
  paths,
  at = 0,
  durationInFrames = 90,
  ease = 'inOut',
  staggerOverlap = 0,
  hopFrames = 6,
  size = 120,
  angleDeg = 0,
  liftHeight,
  entryInFrames = 12,
  exitInFrames = 12,
  href,
  hrefTip = [0, 0],
  style,
}: DrawingHandProps) {
  const frame = useCurrentFrame();

  // delayRender barrier for the optional raster hand (layout-arm on mount,
  // passive release on load/error/unmount — degrade, never hang).
  const [handle] = useState(() => (href !== undefined && href !== '' ? delayRender(`DrawingHand: ${href}`) : null));
  useEffect(() => {
    if (handle === null) return;
    let released = false;
    const release = (): void => {
      if (released) return;
      released = true;
      continueRender(handle);
    };
    if (typeof Image === 'undefined' || href === undefined || href === '') {
      release(); // SSR/metadata pass — nothing to wait for
      return;
    }
    const img = new Image();
    img.src = href;
    if (img.complete && img.naturalWidth > 0) {
      release();
      return;
    }
    img.addEventListener('load', release);
    img.addEventListener('error', release); // degrade: the sprite may pop in, the render must not hang
    return () => {
      img.removeEventListener('load', release);
      img.removeEventListener('error', release);
      release(); // parallel workers unmount before load fires — never leak the handle
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ds = normalizeStrokes(paths).map((s) => s.d);
  const dur = Math.max(1, durationInFrames);
  const plan = useMemo(
    () => planSketch(ds, staggerOverlap, hopFrames, durationInFrames, 'DrawingHand'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [planKey(ds, staggerOverlap, hopFrames, durationInFrames)],
  );

  const liftH = liftHeight ?? size * 0.3;
  const local = frame - at;

  // Entry (descend into place before `at`) / exit (lift away after the end).
  const entry = entryInFrames > 0 ? clamp01((local + entryInFrames) / entryInFrames) : 1;
  const exit = local <= dur ? 0 : clamp01((local - dur) / Math.max(1, exitInFrames));
  if (entry <= 0 || exit >= 1) return null;

  const arc = EASE[ease](clamp01(local / dur)) * plan.vTotal;

  // Active stroke: the latest-started window that has begun. If the head is
  // past its end and another stroke is coming, we are mid-hop.
  let j = 0;
  for (let i = 0; i < plan.strokes.length; i++) {
    if (plan.strokes[i]!.start <= arc) j = i;
    else break;
  }
  const cur = plan.strokes[j]!;

  let tipX: number;
  let tipY: number;
  if (arc > cur.end && j + 1 < plan.strokes.length) {
    // Lift-and-hop across the gap: half-sine rise, smoothstep travel.
    const nxt = plan.strokes[j + 1]!;
    const hp = clamp01((arc - cur.end) / Math.max(nxt.start - cur.end, EPS_LEN));
    const from = cur.sampler.pointAt(1);
    const to = nxt.sampler.pointAt(0);
    const m = smoothstep(hp);
    tipX = from.x + (to.x - from.x) * m;
    tipY = from.y + (to.y - from.y) * m - liftH * Math.sin(Math.PI * hp);
  } else {
    const lp = plan.vTotal <= 0 ? 1 : clamp01((arc - cur.start) / Math.max(cur.length, EPS_LEN));
    const pt = cur.sampler.pointAt(lp);
    tipX = pt.x;
    tipY = pt.y;
  }

  const liftOff = liftH * (1 - smoothstep(entry)) + liftH * smoothstep(exit);
  const op = Math.min(entry, 1 - exit);
  const k = size / HAND_DESIGN_H;

  return (
    <g opacity={op >= 1 ? undefined : fmt(op)} style={style}>
      <g transform={`translate(${fmt(tipX)} ${fmt(tipY - liftOff)}) rotate(${fmt(angleDeg)})`}>
        {href !== undefined && href !== '' ? (
          <image
            href={href}
            x={fmt(-hrefTip[0] * size)}
            y={fmt(-hrefTip[1] * size)}
            width={size}
            height={size}
            preserveAspectRatio="xMinYMin meet"
          />
        ) : (
          <g transform={`scale(${fmt(k)})`}>
            <g transform="translate(3 5)" opacity={0.16}>
              <g transform="rotate(38)">
                <HandArt flat={HAND_INK} />
              </g>
            </g>
            <g transform="rotate(38)">
              <HandArt />
            </g>
          </g>
        )}
      </g>
    </g>
  );
}

/* ------------------------------------------------------------------------- *
 * <WipeAway>
 * ------------------------------------------------------------------------- */

export type WipeDirection = 'left' | 'right' | 'up' | 'down';

/** Felt whiteboard eraser, centered on the wipe edge (long axis horizontal). */
function EraserArt() {
  return (
    <g>
      <g transform="translate(3 5)" opacity={0.16}>
        <rect x={-36} y={-30} width={72} height={40} rx={9} fill={HAND_INK} />
      </g>
      <rect x={-26} y={-30} width={52} height={14} rx={7} fill="#3c4356" />
      <rect x={-36} y={-20} width={72} height={26} rx={9} fill="#2b3242" />
      <rect x={-36} y={-8} width={72} height={5} rx={2} fill={tokens.palette.accent} opacity={0.9} />
      <rect x={-36} y={2} width={72} height={10} rx={4} fill="#f0f1f6" />
    </g>
  );
}

export interface WipeAwayProps {
  /** Frame the wipe starts (relative to the enclosing Sequence). Before it, children render untouched. */
  at: number;
  /** SVG content to erase (same coordinate space as the enclosing `<svg>`). */
  children?: ReactNode;
  /** Frames the sweep takes. Default 18 (~0.6s at 30fps). */
  durationInFrames?: number;
  /** Direction the erasing edge travels. Default 'right' (edge sweeps left → right). */
  direction?: WipeDirection;
  /** Show the felt-eraser sprite riding the wipe edge (with a scrubbing bob). Default false. */
  hand?: boolean;
  /** Left edge of the wiped region in user units. Default 0. */
  x?: number;
  /** Top edge of the wiped region in user units. Default 0. */
  y?: number;
  /** Width of the wiped region in user units. Default 800 (the 16:9 whiteboard canvas convention). */
  width?: number;
  /** Height of the wiped region in user units. Default 450. */
  height?: number;
  /**
   * Stable base for the SVG clipPath id. Default: a deterministic hash of the
   * wipe's timing + region, so two instances collide only when their animated
   * defs are identical anyway (a harmless collision). Set explicitly if you
   * run two otherwise-identical wipes with different children.
   */
  id?: string;
  /** Spread last onto the root `<g>` so callers can override. */
  style?: CSSProperties;
}

/**
 * Erases its children with an animated clip-rect sweep — the whiteboard
 * "wipe the panel clean" beat between sketches. The clip is an SVG
 * `<clipPath>` on a group (never CSS clip on moving HTML), the id is
 * deterministic (derived from the `id` prop or a content hash — parallel
 * chunks and repeated mounts agree), and the sweep is a pure smoothstep of
 * frame. Once complete it renders nothing, so the erased state is byte-stable.
 *
 * MUST be rendered inside an `<svg>` (it emits a `<g>` — same contract as
 * FollowPath/DrawingHand):
 *
 *   <svg viewBox="0 0 800 450">
 *     <WipeAway at={150} durationInFrames={24} hand>
 *       <SketchReveal asGroup paths={strokes} durationInFrames={120} />
 *     </WipeAway>
 *   </svg>
 */
export function WipeAway({
  at,
  children,
  durationInFrames = 18,
  direction = 'right',
  hand = false,
  x = 0,
  y = 0,
  width = 800,
  height = 450,
  id,
  style,
}: WipeAwayProps) {
  const frame = useCurrentFrame();
  const p = clamp01((frame - at) / Math.max(1, durationInFrames));

  if (p <= 0) return <g style={style}>{children}</g>;
  if (p >= 1) return null;

  const pe = smoothstep(p);
  const horiz = direction === 'left' || direction === 'right';

  // Visible (not-yet-erased) rect + current position of the erasing edge.
  let rx = x;
  let ry = y;
  let rw = width;
  let rh = height;
  let ex: number;
  let ey: number;
  switch (direction) {
    case 'right':
      rx = x + pe * width;
      rw = width * (1 - pe);
      ex = rx;
      ey = y + height / 2;
      break;
    case 'left':
      rw = width * (1 - pe);
      ex = x + rw;
      ey = y + height / 2;
      break;
    case 'down':
      ry = y + pe * height;
      rh = height * (1 - pe);
      ey = ry;
      ex = x + width / 2;
      break;
    default: // 'up'
      rh = height * (1 - pe);
      ey = y + rh;
      ex = x + width / 2;
      break;
  }

  const base =
    id !== undefined
      ? `mk-wipe-${safeIdPart(id)}`
      : `mk-wipe-${Math.floor(random(`whiteboard-wipe:${direction}:${x}:${y}:${width}:${height}:${at}:${durationInFrames}`) * 0xffffffff).toString(36)}`;
  const clipId = `${base}-clip`;

  // Scrubbing bob perpendicular to the sweep — a pure function of eased progress.
  const bobAmp = Math.min(18, (horiz ? height : width) * 0.04);
  const bob = Math.sin(pe * Math.PI * 5) * bobAmp;
  if (horiz) ey += bob;
  else ex += bob;
  const scale = Math.max(0.5, Math.min(1.8, Math.min(width, height) / 380));

  return (
    <g style={style}>
      <defs>
        <clipPath id={clipId}>
          <rect x={fmt(rx)} y={fmt(ry)} width={fmt(Math.max(0, rw))} height={fmt(Math.max(0, rh))} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>{children}</g>
      {hand ? (
        <g transform={`translate(${fmt(ex)} ${fmt(ey)}) rotate(${horiz ? 90 : 0}) scale(${fmt(scale)})`}>
          <EraserArt />
        </g>
      ) : null}
    </g>
  );
}
