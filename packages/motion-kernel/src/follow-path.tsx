import { useMemo } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame } from '@motioncore/core';
import { parsePath, cubicAt } from './morph-path';
import type { Cubic } from './morph-path';
import { tokens } from './tokens';

/**
 * Arc-length path following (Tier 4) — the substrate under whiteboard hands,
 * map markers, and anything that travels along an authored SVG path at uniform
 * speed. The `d` string is parsed once (morph-path's M/L/H/V/C/S/Q/T/A/Z
 * tokenizer, everything normalized to cubics), each cubic is flattened into a
 * fine polyline with a cumulative arc-length table, and `pointAt(t)` inverts
 * that table so t∈[0,1] means "fraction of total LENGTH traveled" — raw Bézier
 * t is not uniform-speed; this is. Tangent angles come from the closed-form
 * cubic derivative (finite-difference fallback at cusps/degenerate points).
 * All geometry is math on strings — no getTotalLength()/getPointAtLength(),
 * no DOM measurement — so any frame evaluates identically on any render
 * chunk (SPEC §3.5).
 *
 * Multi-subpath `d` strings are supported: lengths concatenate across
 * subpaths and the follower jumps the (zero-length) gap instantly.
 */

/** A sampled point on a path: position plus tangent angle in degrees (SVG screen coords, y-down, clockwise-positive — feed it straight into `rotate()`). */
export interface PathPoint {
  x: number;
  y: number;
  /** Tangent direction in degrees, `atan2(dy, dx)` in SVG coordinates. */
  angle: number;
}

/** Precomputed arc-length lookup for one `d` string. Build with {@link createPathSampler}. */
export interface PathSampler {
  /** Total arc length in path user units (summed across subpaths; inter-subpath gaps contribute nothing). */
  length: number;
  /** Position + tangent at arc-length fraction `t` ∈ [0,1] (clamped). Uniform speed: equal steps in `t` cover equal path length. */
  pointAt: (t: number) => PathPoint;
}

// Polyline density per cubic segment. morph-path flattens at 24 steps/cubic —
// plenty for point-cloud morphing, but a follower's position error is directly
// visible, so we bump to 32: worst-case chord deviation on a quarter-circle
// cubic is ~0.03% of its radius, far below a pixel at any sane viewBox scale.
const FLATTEN_STEPS = 32;

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

/** Closed-form cubic Bézier derivative at `t` — the (unnormalized) tangent vector. */
const cubicTangentAt = (s: Cubic, t: number): [number, number] => {
  const u = 1 - t;
  return [
    3 * u * u * (s.x1 - s.x0) + 6 * u * t * (s.x2 - s.x1) + 3 * t * t * (s.x3 - s.x2),
    3 * u * u * (s.y1 - s.y0) + 6 * u * t * (s.y2 - s.y1) + 3 * t * t * (s.y3 - s.y2),
  ];
};

interface Sample {
  x: number;
  y: number;
  /** Cumulative arc length from the path start. */
  cum: number;
  /** The cubic this sample lies on, and the local Bézier t on it. */
  seg: Cubic;
  t: number;
}

const DEG = 180 / Math.PI;
const EPS = 1e-9;

/**
 * Parse a `d` string ONCE and build a cumulative arc-length table over its
 * flattened cubics. Pure math, no DOM — safe anywhere, including outside
 * React. Throws (`FollowPath:`-prefixed; parser errors carry the shared
 * `MorphPath:` prefix) on malformed or drawless input.
 *
 * Hot paths should build this once and reuse it — inside a component, wrap in
 * `useMemo(() => createPathSampler(d), [d])` (that is exactly what
 * `<FollowPath>` does). For a one-off lookup use {@link pointOnPath}.
 */
export function createPathSampler(d: string): PathSampler {
  const parsed = parsePath(d);
  const samples: Sample[] = [];
  let cum = 0;

  for (const sub of parsed) {
    const segs = sub.segments;
    if (segs.length === 0) continue;
    // Subpath start. When a previous subpath exists this is a zero-length
    // jump: the gap between subpaths adds no traversable length.
    samples.push({ x: segs[0]!.x0, y: segs[0]!.y0, cum, seg: segs[0]!, t: 0 });
    for (const s of segs) {
      for (let i = 1; i <= FLATTEN_STEPS; i++) {
        const t = i / FLATTEN_STEPS;
        const [x, y] = cubicAt(s, t);
        const prev = samples[samples.length - 1]!;
        cum += Math.hypot(x - prev.x, y - prev.y);
        samples.push({ x, y, cum, seg: s, t });
      }
    }
  }

  if (samples.length === 0) {
    throw new Error(`FollowPath: \`d\` contains no drawable segments ("${d.slice(0, 48)}").`);
  }

  const total = cum;

  /** Tangent angle at (seg, t); falls back to a nudged t, then the bracket chord, at degenerate points. */
  const angleAt = (seg: Cubic, lt: number, chordX: number, chordY: number): number => {
    let [dx, dy] = cubicTangentAt(seg, lt);
    if (Math.hypot(dx, dy) < EPS) {
      // Cusp or degenerate anchor — the derivative direction is still well
      // defined arbitrarily close by; nudge toward the segment interior.
      [dx, dy] = cubicTangentAt(seg, clamp01(lt + (lt < 0.5 ? 1e-3 : -1e-3)));
    }
    if (Math.hypot(dx, dy) < EPS) {
      // Fully degenerate cubic (all points coincident): finite difference
      // over the flattened polyline bracket.
      dx = chordX;
      dy = chordY;
    }
    if (Math.hypot(dx, dy) < EPS) return 0;
    return Math.atan2(dy, dx) * DEG;
  };

  const pointAt = (t: number): PathPoint => {
    const first = samples[0]!;
    if (total <= 0) return { x: first.x, y: first.y, angle: 0 };
    const target = clamp01(t) * total;

    // Binary search: smallest index whose cumulative length reaches target.
    let lo = 0;
    let hi = samples.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (samples[mid]!.cum < target) lo = mid + 1;
      else hi = mid;
    }
    const i = Math.max(1, lo);
    const sa = samples[i - 1]!;
    const sb = samples[i]!;
    const span = sb.cum - sa.cum;
    const f = span > 0 ? clamp01((target - sa.cum) / span) : 0;
    const chordX = sb.x - sa.x;
    const chordY = sb.y - sa.y;

    if (sa.seg === sb.seg) {
      // Same cubic: evaluate the true curve at the interpolated local t —
      // exact position, exact tangent.
      const lt = sa.t + (sb.t - sa.t) * f;
      const [x, y] = cubicAt(sa.seg, lt);
      return { x, y, angle: angleAt(sa.seg, lt, chordX, chordY) };
    }
    // Bracket straddles a segment (or subpath) boundary: lerp the polyline
    // chord and take the tangent from the nearer sample's cubic.
    const src = f < 0.5 ? sa : sb;
    return {
      x: sa.x + chordX * f,
      y: sa.y + chordY * f,
      angle: angleAt(src.seg, src.t, chordX, chordY),
    };
  };

  return { length: total, pointAt };
}

/**
 * One-off arc-length sample — `pointOnPath(d, 0.5)` is the midpoint (by
 * LENGTH, not Bézier t) of the path. Convenience only: it re-parses `d` on
 * every call, so hot paths (per-frame render code, loops over many `t`s)
 * should build {@link createPathSampler} once behind `useMemo` instead.
 */
export function pointOnPath(d: string, t: number): PathPoint {
  return createPathSampler(d).pointAt(t);
}

export type FollowPathEase = 'linear' | 'inOut' | 'out';

const EASE: Record<FollowPathEase, (t: number) => number> = {
  linear: (t) => t,
  inOut: (t) => t * t * (3 - 2 * t), // smoothstep
  out: (t) => 1 - (1 - t) ** 3,
};

/** Stable number formatting for transform strings — byte-identical output on every chunk. */
const fmt = (v: number): string => {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? '0' : String(r);
};

export interface FollowPathProps {
  /** SVG path `d` string to travel along, in the coordinate space of the enclosing `<svg>`. */
  d: string;
  /** Explicit arc-length progress 0..1 (clamped). Overrides `at`/`durationInFrames`/`ease` timing. */
  progress?: number;
  /** Frame the traversal starts (relative to the enclosing Sequence). Default 0. */
  at?: number;
  /** Frames the full traversal takes. Default 60 (2s at 30fps). */
  durationInFrames?: number;
  /** Easing applied to frame-driven progress: 'linear', 'inOut' (smoothstep), or 'out' (cubic). Default 'inOut'. */
  ease?: FollowPathEase;
  /** Rotate children to face the path tangent. Default true. */
  orient?: boolean;
  /** Extra rotation in degrees added on top of the tangent (or alone when `orient` is false). Default 0. Children face +x at angle 0. */
  offsetDeg?: number;
  /** Also stroke the path being followed (soft accent, fill none). Default false. */
  showPath?: boolean;
  /** Style for the guide path when `showPath` is true; overrides the default stroke. */
  pathStyle?: CSSProperties;
  /** Content carried along the path — SVG elements, authored facing +x around (0,0). */
  children?: ReactNode;
  /** Spread last onto the root `<g>` so callers can override. */
  style?: CSSProperties;
}

/**
 * Carries its children along an SVG path at uniform (arc-length) speed,
 * optionally rotating them to face the direction of travel — the whiteboard
 * hand / map marker / paper-plane primitive.
 *
 * MUST be rendered inside an `<svg>` element: it emits a `<g>`, not its own
 * `<svg>`, so it composes with the rest of the scene's geometry (and there is
 * no reliable way to detect the missing parent without touching the DOM, so
 * this is a contract, not a runtime check):
 *
 *   <svg viewBox="0 0 800 450">
 *     <FollowPath d="M40,400 C200,80 600,80 760,400" durationInFrames={90} showPath>
 *       <path d={planeD} fill={tokens.palette.paper} />
 *     </FollowPath>
 *   </svg>
 *
 * Everything is closed-form math on the `d` string — no getTotalLength(), no
 * DOM measurement — so every frame is a pure function of useCurrentFrame()
 * and chunks stay byte-identical (SPEC §3.5).
 */
export function FollowPath({
  d,
  progress,
  at = 0,
  durationInFrames = 60,
  ease = 'inOut',
  orient = true,
  offsetDeg = 0,
  showPath = false,
  pathStyle,
  children,
  style,
}: FollowPathProps) {
  const frame = useCurrentFrame();
  if (!d || d.trim() === '') throw new Error('FollowPath: `d` must be a non-empty SVG path string.');

  const sampler = useMemo(() => createPathSampler(d), [d]);

  let p: number;
  if (progress !== undefined) {
    p = clamp01(progress);
  } else {
    p = EASE[ease](clamp01((frame - at) / Math.max(1, durationInFrames)));
  }

  const { x, y, angle } = sampler.pointAt(p);
  const rot = (orient ? angle : 0) + offsetDeg;

  return (
    <g style={style}>
      {showPath ? (
        <path
          d={d}
          fill="none"
          stroke={tokens.palette.accentSoft}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={0.5}
          style={pathStyle}
        />
      ) : null}
      <g transform={`translate(${fmt(x)} ${fmt(y)}) rotate(${fmt(rot)})`}>{children}</g>
    </g>
  );
}
