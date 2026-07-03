// <VectorField> — seeded RK4 streamlines with a dash-offset flow animation
// (the Manim StreamLines look). Seed points come from random(seed) from
// @motioncore/core; the fixed-step RK4 integration runs once in useMemo and is
// pure of the frame — only the stroke-dashoffset (and an entrance fade)
// animates, both closed-form per frame (SPEC §3.5). Geometry lives in one
// inline SVG; arrowheads are precomputed path triangles at the forward ends.
import type { CSSProperties } from 'react';
import { useMemo } from 'react';
import { random, useCurrentFrame, useVideoConfig } from '@motioncore/core';
import { ACCENT, clamp01, round2, round3 } from './util';

export interface VectorFieldProps {
  /**
   * The field: (x, y) in math coords -> [dx/dt, dy/dt]. Must be pure and
   * frame-independent — streamline geometry is integrated once, not per frame.
   */
  f: (x: number, y: number) => [number, number];
  /** x range [min, max] in math units. Default [-5, 5]. */
  xRange?: [number, number];
  /** y range [min, max] in math units. Default [-3, 3]. */
  yRange?: [number, number];
  /** SVG width in px. Default: composition width. */
  width?: number;
  /** SVG height in px. Default: composition height. */
  height?: number;
  /** Number of seeded streamlines. Default 24. */
  streamlines?: number;
  /** RK4 steps integrated in EACH direction from a seed. Default 60. */
  steps?: number;
  /** RK4 step size in math units. Default 0.05. */
  stepSize?: number;
  /** Stroke color. Default '#6f4cff'. */
  color?: string;
  /** Stroke width in px. Default 2.5. */
  strokeWidth?: number;
  /** Peak line opacity. Default 0.85. */
  opacity?: number;
  /** Flow speed of the dash pattern in px/frame. Default 1.5. */
  flowSpeed?: number;
  /** Dash length in px. Default 14. */
  dashLength?: number;
  /** Gap between dashes in px. Default 10. */
  gapLength?: number;
  /** Arrowhead at each streamline's forward end. Default true. */
  arrowheads?: boolean;
  /** Arrowhead size in px. Default 7. */
  arrowSize?: number;
  /** Frame the entrance fade starts (Sequence-relative). Default 0. */
  at?: number;
  /** Entrance fade length in frames, staggered per line (0 = instant). Default 12. */
  fadeInFrames?: number;
  /** Seed for streamline placement. Vary to decorrelate multiple instances. Default 'vector-field'. */
  seed?: string | number;
  /** Merged last onto the root <svg>. */
  style?: CSSProperties;
}

interface Streamline {
  points: string;
  arrow: string | null;
}

const rk4 = (
  f: (x: number, y: number) => [number, number],
  x: number,
  y: number,
  h: number,
): [number, number] => {
  const k1 = f(x, y);
  const k2 = f(x + (h / 2) * k1[0], y + (h / 2) * k1[1]);
  const k3 = f(x + (h / 2) * k2[0], y + (h / 2) * k2[1]);
  const k4 = f(x + h * k3[0], y + h * k3[1]);
  return [x + (h / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]), y + (h / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])];
};

function buildStreamlines(
  f: (x: number, y: number) => [number, number],
  seed: string | number,
  count: number,
  steps: number,
  h: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  w: number,
  hPx: number,
  arrowSize: number,
): Streamline[] {
  const xm = 0.25 * (x1 - x0);
  const ym = 0.25 * (y1 - y0);
  const inBounds = (x: number, y: number): boolean => x >= x0 - xm && x <= x1 + xm && y >= y0 - ym && y <= y1 + ym;
  const toPx = (x: number, y: number): [number, number] => [((x - x0) / (x1 - x0)) * w, ((y1 - y) / (y1 - y0)) * hPx];

  const integrate = (sx: number, sy: number, dir: 1 | -1): Array<[number, number]> => {
    const pts: Array<[number, number]> = [];
    let x = sx;
    let y = sy;
    for (let i = 0; i < steps; i++) {
      const v = f(x, y);
      if (!Number.isFinite(v[0]) || !Number.isFinite(v[1]) || Math.hypot(v[0], v[1]) < 1e-4) break;
      [x, y] = rk4(f, x, y, dir * h);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !inBounds(x, y)) break;
      pts.push([x, y]);
    }
    return pts;
  };

  const out: Streamline[] = [];
  for (let i = 0; i < count; i++) {
    const sx = x0 + random(`${seed}:${i}:x`) * (x1 - x0);
    const sy = y0 + random(`${seed}:${i}:y`) * (y1 - y0);
    const back = integrate(sx, sy, -1);
    back.reverse();
    const fwd = integrate(sx, sy, 1);
    const math: Array<[number, number]> = [...back, [sx, sy], ...fwd];
    if (math.length < 2) continue;

    const px = math.map(([x, y]) => toPx(x, y));
    let length = 0;
    for (let k = 1; k < px.length; k++) length += Math.hypot(px[k]![0] - px[k - 1]![0], px[k]![1] - px[k - 1]![1]);
    if (length < 4) continue;

    const points = px.map(([a, b]) => `${round2(a)},${round2(b)}`).join(' ');

    // Arrowhead: oriented along the last resolvable segment of the forward end.
    let arrow: string | null = null;
    const end = px[px.length - 1]!;
    for (let k = px.length - 2; k >= 0; k--) {
      const dx = end[0] - px[k]![0];
      const dy = end[1] - px[k]![1];
      const len = Math.hypot(dx, dy);
      if (len > 0.5) {
        const ux = dx / len;
        const uy = dy / len;
        const bx = end[0] - ux * arrowSize;
        const by = end[1] - uy * arrowSize;
        const px1 = bx - uy * arrowSize * 0.55;
        const py1 = by + ux * arrowSize * 0.55;
        const px2 = bx + uy * arrowSize * 0.55;
        const py2 = by - ux * arrowSize * 0.55;
        arrow = `M ${round2(end[0])} ${round2(end[1])} L ${round2(px1)} ${round2(py1)} L ${round2(px2)} ${round2(py2)} Z`;
        break;
      }
    }
    out.push({ points, arrow });
  }
  return out;
}

/**
 * Seeded RK4 streamlines of a 2D vector field, animated by flowing the dash
 * pattern along each line. Geometry is frame-pure (integrated once in
 * useMemo); only dash offsets and opacity change per frame.
 */
export function VectorField({
  f,
  xRange = [-5, 5],
  yRange = [-3, 3],
  width,
  height,
  streamlines = 24,
  steps = 60,
  stepSize = 0.05,
  color = ACCENT,
  strokeWidth = 2.5,
  opacity = 0.85,
  flowSpeed = 1.5,
  dashLength = 14,
  gapLength = 10,
  arrowheads = true,
  arrowSize = 7,
  at = 0,
  fadeInFrames = 12,
  seed = 'vector-field',
  style,
}: VectorFieldProps) {
  const frame = useCurrentFrame();
  const cfg = useVideoConfig();
  const w = width ?? cfg.width;
  const h = height ?? cfg.height;
  const [x0, x1] = xRange;
  const [y0, y1] = yRange;
  if (!(x1 > x0)) throw new Error('VectorField: `xRange` min must be < max.');
  if (!(y1 > y0)) throw new Error('VectorField: `yRange` min must be < max.');
  if (!(streamlines >= 1)) throw new Error('VectorField: `streamlines` must be >= 1.');
  if (!(steps >= 1)) throw new Error('VectorField: `steps` must be >= 1.');
  if (!(stepSize > 0)) throw new Error('VectorField: `stepSize` must be > 0.');

  // `f` participates in the deps: it must be pure and frame-independent, so a
  // recompute on identity change is wasteful but never changes the bytes.
  // Hoist `f` to module scope to keep the memo warm.
  const lines = useMemo(
    () => buildStreamlines(f, seed, streamlines, steps, stepSize, x0, x1, y0, y1, w, h, arrowSize),
    [f, seed, streamlines, steps, stepSize, x0, x1, y0, y1, w, h, arrowSize],
  );

  const local = Math.max(0, frame - at);
  const cycle = dashLength + gapLength;

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden style={{ display: 'block', ...style }}>
      {lines.map((line, i) => {
        let op: number;
        if (fadeInFrames <= 0) {
          op = frame >= at ? opacity : 0;
        } else {
          const delay = random(`${seed}:${i}:delay`) * fadeInFrames * 0.6;
          op = opacity * clamp01((local - delay) / Math.max(1, fadeInFrames * 0.7));
        }
        if (op <= 0) return null;
        const phase = random(`${seed}:${i}:phase`) * cycle;
        const offset = round3(-((local * flowSpeed + phase) % cycle));
        return (
          <g key={i} opacity={op >= 1 ? undefined : round3(op)}>
            <polyline
              points={line.points}
              fill="none"
              stroke={color}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={`${dashLength} ${gapLength}`}
              strokeDashoffset={offset}
            />
            {arrowheads && line.arrow !== null && <path d={line.arrow} fill={color} stroke="none" />}
          </g>
        );
      })}
    </svg>
  );
}
