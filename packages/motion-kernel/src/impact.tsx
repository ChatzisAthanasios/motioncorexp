// Impact pack — the anime hit vocabulary: shake() (decaying camera/subject
// judder), <SpeedLines> (the manga radial/directional stroke burst), and
// <MotionTrail> (ghost afterimages along a path).
//
// Determinism argument (SPEC §3.5): everything here is closed-form math on
// useCurrentFrame(). shake() is a sum of seeded sinusoids under an exponential
// envelope — no integration state, any chunk evaluates any frame. SpeedLines
// geometry is seeded polygons whose flicker jitter is STEPPED
// (Math.floor(frame / holdFrames) keys the random stream), so every held frame
// is byte-stable. MotionTrail samples the same arc-length table as FollowPath
// (createPathSampler — pure string math, no getTotalLength()). All randomness
// is random(seed) from @motioncore/core; outputs are rounded to 3 decimals so
// transform strings are byte-identical on every chunk.
import { useMemo } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame, random, Sfx } from '@motioncore/core';
import { createPathSampler } from './follow-path';
import type { FollowPathEase } from './follow-path';
import { tokens } from './tokens';

const TAU = Math.PI * 2;
const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

/** Round to 3 decimals with -0 normalized — byte-stable numbers for transform strings. */
const round3 = (v: number): number => {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
};

/** Stable number formatting for SVG attribute strings — byte-identical output on every chunk. */
const fmt = (v: number): string => String(round3(v));

// ---------------------------------------------------------------------------
// shake() — closed-form decaying impact shake
// ---------------------------------------------------------------------------

export interface ShakeOptions {
  /** Frame the impact hits (relative to the enclosing Sequence). Default 0. */
  at?: number;
  /** Frames the shake lasts; zeros are returned outside [at, at + duration). Default 20. */
  durationInFrames?: number;
  /** Peak displacement in px. Default 12. */
  amplitude?: number;
  /** Base oscillation frequency in cycles per frame (0.3 ≈ 9 Hz at 30fps). Default 0.3. */
  frequency?: number;
  /**
   * Exponential decay rate across the window — the envelope is e^(−decay·u)
   * with u ∈ [0,1]. Keep it ≥ 3 so the shake lands near zero by the last
   * frame (default 4 ends under 2% of peak). Default 4.
   */
  decay?: number;
  /** Vary to decorrelate simultaneous shakes. Default 'shake'. */
  seed?: string | number;
}

/** Per-frame shake pose. Feed into an SVG `<g transform>` or a bitmap container's transform. */
export interface ShakeOffset {
  /** Horizontal offset in px, rounded to 3 decimals. */
  dx: number;
  /** Vertical offset in px, rounded to 3 decimals. */
  dy: number;
  /** Roll in degrees (peaks around amplitude × 0.12), rounded to 3 decimals. */
  rotateDeg: number;
}

/** Sinusoid mix weights — sums to 1 so the envelope peak ≈ amplitude. */
const SHAKE_WEIGHTS = [0.55, 0.3, 0.15] as const;

/**
 * Closed-form decaying impact shake: each channel (x, y, roll) is a sum of
 * three seeded sinusoids — detuned frequency multiples with seeded phases —
 * under an exponential decay envelope. Pure function of the frame number: no
 * integration state, so any render chunk evaluates any frame identically
 * (SPEC §3.5). Returns all-zeros outside the [at, at + durationInFrames)
 * window, and rounds to 3 decimals so transform strings stay byte-stable.
 *
 * Apply the offsets to SVG groups or bitmap containers only — NEVER to a
 * decorated HTML box (border-radius/box-shadow): a moving decorated HTML box
 * drifts ±1 AA pixel between fresh and warmed browser contexts.
 *
 * @example
 *   const { dx, dy, rotateDeg } = shake(frame, { at: 30, amplitude: 16 });
 *   <g transform={`translate(${dx} ${dy}) rotate(${rotateDeg})`}>…</g>
 */
export function shake(
  frame: number,
  {
    at = 0,
    durationInFrames = 20,
    amplitude = 12,
    frequency = 0.3,
    decay = 4,
    seed = 'shake',
  }: ShakeOptions = {},
): ShakeOffset {
  const dur = Math.max(1, durationInFrames);
  const t = frame - at;
  if (t < 0 || t >= dur) return { dx: 0, dy: 0, rotateDeg: 0 };

  const env = Math.exp(-Math.max(0, decay) * (t / dur));

  // One detuned three-sinusoid stack per channel, each with an independent
  // seeded stream so x, y, and roll never move in lockstep.
  const channel = (name: string): number => {
    let v = 0;
    for (let k = 0; k < SHAKE_WEIGHTS.length; k++) {
      const r = (key: string): number => random(`${seed}:${name}:${k}:${key}`);
      const mult = 1 + k * 0.7 + (r('m') - 0.5) * 0.4; // ~1x, ~1.7x, ~2.4x base
      const phase = r('p') * TAU;
      v += SHAKE_WEIGHTS[k]! * Math.sin(TAU * frequency * mult * t + phase);
    }
    return v;
  };

  return {
    dx: round3(amplitude * env * channel('x')),
    dy: round3(amplitude * env * channel('y')),
    rotateDeg: round3(amplitude * 0.12 * env * channel('rot')),
  };
}

// ---------------------------------------------------------------------------
// <SpeedLines> — the manga/anime stroke burst
// ---------------------------------------------------------------------------

export interface SpeedLinesProps {
  /** Frame the burst fires (relative to the enclosing Sequence). Default 0. */
  at?: number;
  /** Life of the burst in frames. Default 14 (~0.5s at 30fps). */
  durationInFrames?: number;
  /** Number of streaks. Default 14. */
  count?: number;
  /** Radial mode: radius the tapered tips converge toward (leave clear for the subject). Directional mode: minimum streak length. In px. Default 90. */
  innerRadius?: number;
  /** Radial mode: radius the wide tails sit at. Directional mode: maximum streak length and scatter band half-width. In px. Default 300. */
  outerRadius?: number;
  /** Directional mode: all streaks point along this angle in degrees (0 = +x, y-down screen coords) instead of radiating from the center. Default: radial. */
  angleDeg?: number;
  /** Streak width at the wide tail end, in px (tapers to a point). Default 10. */
  thickness?: number;
  /** Frames each flicker pose is held — streak lengths re-jitter (and some streaks blink off) every step. Default 2. */
  holdFrames?: number;
  /** Streak color. Default tokens.palette.ink. */
  color?: string;
  /** Peak streak opacity 0..1 (the burst fades out over its last quarter). Default 0.9. */
  opacity?: number;
  /** Vary to decorrelate multiple bursts in one scene. Default 'speed-lines'. */
  seed?: string | number;
  /** One-shot SFX (staticFile path) fired at `at` — the whoosh under the burst. */
  sfx?: string;
  sfxVolume?: number;
  /** Spread last onto the root `<svg>` so callers can override. */
  style?: CSSProperties;
}

/**
 * Anime impact speed lines: seeded tapered polygons that flicker like they
 * were inked frame by frame. Radial by default (tails wide at `outerRadius`,
 * tips converging toward `innerRadius` — leave the middle clear for the
 * subject); pass `angleDeg` for directional streaks (a parallel band of
 * strokes pointing along the angle — motion-to-the-right is `angleDeg={0}`).
 *
 * Flicker is STEPPED: every `holdFrames` frames the per-streak length jitter
 * and blink-off pattern re-seed from `random(seed:i:step)` — a pure function
 * of the frame number, byte-stable within each hold on every render chunk
 * (SPEC §3.5). Inline SVG, absolutely centered on its nearest positioned
 * ancestor (the Burst overlay idiom) — drop it inside the element taking the
 * hit. Renders nothing outside its life window (the SFX still registers).
 */
export function SpeedLines({
  at = 0,
  durationInFrames = 14,
  count = 14,
  innerRadius = 90,
  outerRadius = 300,
  angleDeg,
  thickness = 10,
  holdFrames = 2,
  color = tokens.palette.ink,
  opacity = 0.9,
  seed = 'speed-lines',
  sfx,
  sfxVolume,
  style,
}: SpeedLinesProps) {
  const frame = useCurrentFrame();
  if (count < 1) throw new Error(`SpeedLines: \`count\` must be >= 1 — got ${count}.`);

  const dur = Math.max(1, durationInFrames);
  if (frame < at || frame >= at + dur) {
    // SFX still needs to register during metadata collection even while the
    // visuals are outside their window.
    return sfx ? <Sfx src={sfx} at={at} volume={sfxVolume} /> : null;
  }

  const hold = Math.max(1, Math.round(holdFrames));
  const step = Math.floor((frame - at) / hold);
  const u = clamp01((frame - at) / dur);
  // Pop in hard, fade over the last quarter — the inked-in-then-gone read.
  const burstOpacity = clamp01(opacity) * (u < 0.75 ? 1 : (1 - u) / 0.25);

  const box = outerRadius * 2 + thickness * 2;
  const half = box / 2;
  const directional = angleDeg !== undefined;
  const dirRad = ((angleDeg ?? 0) * Math.PI) / 180;

  const streaks = Array.from({ length: count }, (_, i) => {
    const r = (k: string): number => random(`${seed}:${i}:${k}`);
    const rs = (k: string): number => random(`${seed}:${i}:${step}:${k}`);
    // Blink: a streak sits out ~1 in 6 steps, like a missed inking pass.
    if (rs('on') < 0.16) return null;
    const lenJit = 1 + (rs('len') - 0.5) * 0.36; // stepped ±18% length flicker
    const halfW = (thickness * (0.5 + 0.5 * r('w'))) / 2;

    let ax: number; // apex (the tapered point)
    let ay: number;
    let tx: number; // tail center (the wide end)
    let ty: number;
    let px: number; // unit perpendicular at the tail
    let py: number;

    if (directional) {
      // Parallel band: tails behind, points along the direction of travel.
      const ux = Math.cos(dirRad);
      const uy = Math.sin(dirRad);
      px = -uy;
      py = ux;
      const off = (r('o') - 0.5) * 2 * outerRadius; // perpendicular scatter
      const s0 = (r('s') - 0.5) * outerRadius; // start scatter along the direction
      const len = Math.max(4, (innerRadius + (outerRadius - innerRadius) * r('l')) * lenJit);
      tx = half + ux * s0 + px * off;
      ty = half + uy * s0 + py * off;
      ax = tx + ux * len;
      ay = ty + uy * len;
    } else {
      // Radial: wide tails on the outer ring, points converging inward.
      const angle = (i / count) * TAU + (r('a') - 0.5) * (TAU / count) * 0.8;
      const ux = Math.cos(angle);
      const uy = Math.sin(angle);
      px = -uy;
      py = ux;
      const ro = outerRadius * (0.82 + 0.22 * r('ro')) * lenJit;
      const ri = Math.min(innerRadius * (0.85 + 0.3 * r('ri')), ro - 4);
      ax = half + ux * ri;
      ay = half + uy * ri;
      tx = half + ux * ro;
      ty = half + uy * ro;
    }

    const points = [
      `${fmt(ax)},${fmt(ay)}`,
      `${fmt(tx + px * halfW)},${fmt(ty + py * halfW)}`,
      `${fmt(tx - px * halfW)},${fmt(ty - py * halfW)}`,
    ].join(' ');
    return <polygon key={i} points={points} fill={color} />;
  });

  return (
    <>
      {sfx && <Sfx src={sfx} at={at} volume={sfxVolume} />}
      <svg
        aria-hidden
        width={box}
        height={box}
        viewBox={`0 0 ${box} ${box}`}
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          marginLeft: -half,
          marginTop: -half,
          overflow: 'visible',
          pointerEvents: 'none',
          ...style,
        }}
      >
        <g opacity={round3(burstOpacity)}>{streaks}</g>
      </svg>
    </>
  );
}

// ---------------------------------------------------------------------------
// <MotionTrail> — ghost afterimages along a path
// ---------------------------------------------------------------------------

/** What a MotionTrail render-prop child receives for each stamped copy. */
export interface MotionTrailGhost {
  /** 0 = the leader; 1..copies = ghosts, higher = further behind. */
  index: number;
  /** Arc-length progress of this copy along `d`, clamped to [0,1]. */
  progress: number;
  /** Opacity this copy is drawn at (the wrapper `<g>` already applies it). */
  opacity: number;
}

export interface MotionTrailProps {
  /** SVG path `d` string to travel along, in the coordinate space of the enclosing `<svg>`. */
  d: string;
  /** Explicit arc-length progress 0..1 of the leader (clamped). Overrides `at`/`durationInFrames`/`ease` timing — same semantics as FollowPath. */
  progress?: number;
  /** Frame the traversal starts (relative to the enclosing Sequence). Default 0. */
  at?: number;
  /** Frames the full traversal takes. Default 60 (2s at 30fps). */
  durationInFrames?: number;
  /** Easing applied to frame-driven progress: 'linear', 'inOut' (smoothstep), or 'out' (cubic). Default 'inOut'. */
  ease?: FollowPathEase;
  /** Progress-span the ghost train stretches behind the leader, as a fraction of total path length. Default 0.12. */
  trailLength?: number;
  /** Ghost copies rendered behind the leader. Default 5. */
  copies?: number;
  /** Per-copy opacity falloff — ghost k is drawn at decay^k (clamped at 0). Default 0.55. */
  opacityDecay?: number;
  /** Rotate copies to face the path tangent. Default true. */
  orient?: boolean;
  /** Extra rotation in degrees added on top of the tangent (or alone when `orient` is false). Default 0. */
  offsetDeg?: number;
  /** A single SVG node stamped for every copy (authored facing +x around (0,0)), or a render prop receiving {@link MotionTrailGhost}. */
  children?: ReactNode | ((ghost: MotionTrailGhost) => ReactNode);
  /** Spread last onto the root `<g>` so callers can override. */
  style?: CSSProperties;
}

const TRAIL_EASE: Record<FollowPathEase, (t: number) => number> = {
  linear: (t) => t,
  inOut: (t) => t * t * (3 - 2 * t), // smoothstep
  out: (t) => 1 - (1 - t) ** 3,
};

/**
 * Ghost afterimages — the anime dash trail: the leader travels an SVG path
 * with the exact `d` + `progress` semantics of `<FollowPath>`, and N ghost
 * copies are stamped behind it at `progress − k·(trailLength / copies)` with
 * exponentially decaying opacity. Ghost progress is clamped at 0, so early in
 * the move the trail is still "wound up" at the start point — which is where
 * the afterimages physically were.
 *
 * Everything is closed-form: the same arc-length sampler as FollowPath
 * (pure math on the `d` string, no getTotalLength(), no DOM measurement) and
 * 3-decimal-rounded transforms, so every frame is byte-identical on every
 * render chunk (SPEC §3.5).
 *
 * MUST be rendered inside an `<svg>` element: it emits a `<g>`, not its own
 * `<svg>`, so it composes with the rest of the scene's geometry.
 *
 * @example
 *   <svg viewBox="0 0 800 450">
 *     <MotionTrail d="M60,400 C260,60 560,60 740,400" durationInFrames={40} copies={6}>
 *       <circle r={14} fill={tokens.palette.accent} />
 *     </MotionTrail>
 *   </svg>
 */
export function MotionTrail({
  d,
  progress,
  at = 0,
  durationInFrames = 60,
  ease = 'inOut',
  trailLength = 0.12,
  copies = 5,
  opacityDecay = 0.55,
  orient = true,
  offsetDeg = 0,
  children,
  style,
}: MotionTrailProps) {
  const frame = useCurrentFrame();
  if (!d || d.trim() === '') throw new Error('MotionTrail: `d` must be a non-empty SVG path string.');
  if (copies < 0 || !Number.isFinite(copies)) {
    throw new Error(`MotionTrail: \`copies\` must be a non-negative number — got ${copies}.`);
  }

  const sampler = useMemo(() => createPathSampler(d), [d]);

  const p =
    progress !== undefined
      ? clamp01(progress)
      : TRAIL_EASE[ease](clamp01((frame - at) / Math.max(1, durationInFrames)));

  const n = Math.floor(copies);
  const spacing = n > 0 ? Math.max(0, trailLength) / n : 0;
  const decayBase = clamp01(opacityDecay);

  // Oldest ghost first so the leader paints on top.
  const stamps: ReactNode[] = [];
  for (let k = n; k >= 0; k--) {
    const ghostP = Math.max(0, p - k * spacing);
    const ghostOpacity = round3(clamp01(decayBase ** k));
    if (k > 0 && ghostOpacity <= 0) continue;
    const pt = sampler.pointAt(ghostP);
    const rot = (orient ? pt.angle : 0) + offsetDeg;
    stamps.push(
      <g
        key={k}
        opacity={ghostOpacity}
        transform={`translate(${fmt(pt.x)} ${fmt(pt.y)}) rotate(${fmt(rot)})`}
      >
        {typeof children === 'function'
          ? children({ index: k, progress: ghostP, opacity: ghostOpacity })
          : children}
      </g>,
    );
  }

  return <g style={style}>{stamps}</g>;
}
