import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import { useCurrentFrame } from '@motioncore/core';
import { tokens } from './tokens';

/**
 * Flubber-style SVG path morphing (Tier 2) — the Kurzgesagt/PolyMatter
 * icon-to-icon signature. Both paths are normalized to cubic Béziers, resampled
 * into the same number of arc-length-uniform points, ring-rotated so the start
 * points line up, and lerped point-wise. Everything is closed-form math on the
 * `d` strings — no DOM measurement, no getTotalLength() — so any frame can be
 * evaluated on any render chunk (SPEC §3.5).
 *
 * Single-ring icon paths morph best; multi-subpath inputs are treated as one
 * concatenated ring (fine for silhouettes, mushy for disjoint glyphs).
 */

export interface Cubic {
  x0: number; y0: number;
  x1: number; y1: number;
  x2: number; y2: number;
  x3: number; y3: number;
}

export interface ParsedPath {
  segments: Cubic[];
  closed: boolean;
}

const TOKEN = /[a-df-z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi;

/** Convert one SVG arc segment to cubic Béziers (endpoint → center parameterization). */
function arcToCubics(
  x0: number, y0: number,
  rx: number, ry: number, phiDeg: number,
  largeArc: number, sweep: number,
  x: number, y: number,
): Cubic[] {
  if (rx === 0 || ry === 0 || (x0 === x && y0 === y)) {
    return [{ x0, y0, x1: x0, y1: y0, x2: x, y2: y, x3: x, y3: y }];
  }
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const phi = (phiDeg * Math.PI) / 180;
  const cosP = Math.cos(phi);
  const sinP = Math.sin(phi);

  const dx = (x0 - x) / 2;
  const dy = (y0 - y) / 2;
  const x1p = cosP * dx + sinP * dy;
  const y1p = -sinP * dx + cosP * dy;

  // Scale radii up if the endpoints cannot be joined by the given radii.
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }

  const sign = largeArc !== sweep ? 1 : -1;
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const co = sign * Math.sqrt(Math.max(0, num / den));
  const cxp = (co * rx * y1p) / ry;
  const cyp = (-co * ry * x1p) / rx;
  const cx = cosP * cxp - sinP * cyp + (x0 + x) / 2;
  const cy = sinP * cxp + cosP * cyp + (y0 + y) / 2;

  const angle = (ux: number, uy: number, vx: number, vy: number): number => {
    const dot = ux * vx + uy * vy;
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    let a = Math.acos(Math.min(1, Math.max(-1, dot / (len || 1))));
    if (ux * vy - uy * vx < 0) a = -a;
    return a;
  };
  const theta1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dTheta = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && dTheta > 0) dTheta -= 2 * Math.PI;
  if (sweep && dTheta < 0) dTheta += 2 * Math.PI;

  const nSegs = Math.max(1, Math.ceil(Math.abs(dTheta) / (Math.PI / 2)));
  const delta = dTheta / nSegs;
  const alpha = ((4 / 3) * Math.tan(delta / 4));

  const out: Cubic[] = [];
  let t = theta1;
  let px = x0;
  let py = y0;
  for (let i = 0; i < nSegs; i++) {
    const t2 = t + delta;
    const cos1 = Math.cos(t);
    const sin1 = Math.sin(t);
    const cos2 = Math.cos(t2);
    const sin2 = Math.sin(t2);
    const e = (ct: number, st: number): [number, number] => [
      cx + rx * cosP * ct - ry * sinP * st,
      cy + rx * sinP * ct + ry * cosP * st,
    ];
    const de = (ct: number, st: number): [number, number] => [
      -rx * cosP * st - ry * sinP * ct,
      -rx * sinP * st + ry * cosP * ct,
    ];
    const [ex, ey] = e(cos2, sin2);
    const [d1x, d1y] = de(cos1, sin1);
    const [d2x, d2y] = de(cos2, sin2);
    out.push({
      x0: px, y0: py,
      x1: px + alpha * d1x, y1: py + alpha * d1y,
      x2: ex - alpha * d2x, y2: ey - alpha * d2y,
      x3: ex, y3: ey,
    });
    px = ex;
    py = ey;
    t = t2;
  }
  return out;
}

/** Parse a `d` string into subpaths of absolute cubic segments. Throws on malformed input. */
export function parsePath(d: string): ParsedPath[] {
  const tok = d.match(TOKEN) ?? [];
  const paths: ParsedPath[] = [];
  let segs: Cubic[] = [];
  let closed = false;
  let cx = 0; // current point
  let cy = 0;
  let sx = 0; // subpath start
  let sy = 0;
  let pcx: number | null = null; // previous cubic control (for S)
  let pcy: number | null = null;
  let pqx: number | null = null; // previous quadratic control (for T)
  let pqy: number | null = null;
  let i = 0;
  let cmd = '';

  const num = (): number => {
    const v = Number(tok[i++]);
    if (!Number.isFinite(v)) throw new Error(`MorphPath: malformed path data near token ${i} in "${d.slice(0, 48)}…"`);
    return v;
  };
  const flush = (): void => {
    if (segs.length > 0) paths.push({ segments: segs, closed });
    segs = [];
    closed = false;
  };
  const line = (x: number, y: number): void => {
    segs.push({ x0: cx, y0: cy, x1: cx + (x - cx) / 3, y1: cy + (y - cy) / 3, x2: x - (x - cx) / 3, y2: y - (y - cy) / 3, x3: x, y3: y });
    cx = x;
    cy = y;
  };

  while (i < tok.length) {
    const t = tok[i]!;
    if (/[a-z]/i.test(t) && t.length === 1 && !/[-+.\d]/.test(t)) {
      cmd = t;
      i++;
    }
    const rel = cmd === cmd.toLowerCase() && cmd !== 'Z' && cmd !== 'z';
    const C = cmd.toUpperCase();
    const rx0 = rel ? cx : 0;
    const ry0 = rel ? cy : 0;

    if (C !== 'S' && C !== 'C') { pcx = null; pcy = null; }
    if (C !== 'T' && C !== 'Q') { pqx = null; pqy = null; }

    switch (C) {
      case 'M': {
        flush();
        cx = rx0 + num();
        cy = ry0 + num();
        sx = cx;
        sy = cy;
        cmd = rel ? 'l' : 'L'; // subsequent coordinate pairs are implicit linetos
        break;
      }
      case 'L': line(rx0 + num(), ry0 + num()); break;
      case 'H': line(rx0 + num(), cy); break;
      case 'V': line(cx, (rel ? cy : 0) + num()); break;
      case 'C': {
        const x1 = rx0 + num(); const y1 = ry0 + num();
        const x2 = rx0 + num(); const y2 = ry0 + num();
        const x = rx0 + num(); const y = ry0 + num();
        segs.push({ x0: cx, y0: cy, x1, y1, x2, y2, x3: x, y3: y });
        pcx = x2; pcy = y2;
        cx = x; cy = y;
        break;
      }
      case 'S': {
        const x2 = rx0 + num(); const y2 = ry0 + num();
        const x = rx0 + num(); const y = ry0 + num();
        const x1 = pcx != null ? 2 * cx - pcx : cx;
        const y1 = pcy != null ? 2 * cy - (pcy as number) : cy;
        segs.push({ x0: cx, y0: cy, x1, y1, x2, y2, x3: x, y3: y });
        pcx = x2; pcy = y2;
        cx = x; cy = y;
        break;
      }
      case 'Q': {
        const qx = rx0 + num(); const qy = ry0 + num();
        const x = rx0 + num(); const y = ry0 + num();
        segs.push({
          x0: cx, y0: cy,
          x1: cx + (2 / 3) * (qx - cx), y1: cy + (2 / 3) * (qy - cy),
          x2: x + (2 / 3) * (qx - x), y2: y + (2 / 3) * (qy - y),
          x3: x, y3: y,
        });
        pqx = qx; pqy = qy;
        cx = x; cy = y;
        break;
      }
      case 'T': {
        const x = rx0 + num(); const y = ry0 + num();
        const qx: number = pqx != null ? 2 * cx - pqx : cx;
        const qy: number = pqy != null ? 2 * cy - pqy : cy;
        segs.push({
          x0: cx, y0: cy,
          x1: cx + (2 / 3) * (qx - cx), y1: cy + (2 / 3) * (qy - cy),
          x2: x + (2 / 3) * (qx - x), y2: y + (2 / 3) * (qy - y),
          x3: x, y3: y,
        });
        pqx = qx; pqy = qy;
        cx = x; cy = y;
        break;
      }
      case 'A': {
        const r1 = num(); const r2 = num(); const rot = num();
        const laf = num(); const sf = num();
        const x = rx0 + num(); const y = ry0 + num();
        segs.push(...arcToCubics(cx, cy, r1, r2, rot, laf, sf, x, y));
        cx = x; cy = y;
        break;
      }
      case 'Z': {
        if (cx !== sx || cy !== sy) line(sx, sy);
        closed = true;
        cx = sx;
        cy = sy;
        cmd = ''; // Z takes no args — a following number token is malformed, not a repeat
        break;
      }
      default:
        throw new Error(`MorphPath: unsupported path command "${cmd}".`);
    }
  }
  flush();
  return paths;
}

export const cubicAt = (s: Cubic, t: number): [number, number] => {
  const u = 1 - t;
  return [
    u * u * u * s.x0 + 3 * u * u * t * s.x1 + 3 * u * t * t * s.x2 + t * t * t * s.x3,
    u * u * u * s.y0 + 3 * u * u * t * s.y1 + 3 * u * t * t * s.y2 + t * t * t * s.y3,
  ];
};

/** Resample a parsed path into `n` arc-length-uniform points (one concatenated ring). */
function samplePoints(parsed: ParsedPath[], n: number): { points: Array<[number, number]>; closed: boolean } {
  const segs = parsed.flatMap((p) => p.segments);
  const closed = parsed.length > 0 && parsed.every((p) => p.closed);
  if (segs.length === 0) return { points: Array.from({ length: n }, () => [0, 0] as [number, number]), closed };

  // Flatten every cubic to a fine polyline with cumulative lengths.
  const STEPS = 24;
  const pts: Array<[number, number]> = [[segs[0]!.x0, segs[0]!.y0]];
  for (const s of segs) {
    for (let i = 1; i <= STEPS; i++) pts.push(cubicAt(s, i / STEPS));
  }
  const cum = new Array<number>(pts.length);
  cum[0] = 0;
  for (let i = 1; i < pts.length; i++) {
    cum[i] = cum[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  }
  const total = cum[pts.length - 1]!;
  if (total === 0) return { points: Array.from({ length: n }, () => pts[0]!.slice() as [number, number]), closed };

  const out: Array<[number, number]> = [];
  let j = 1;
  for (let k = 0; k < n; k++) {
    // For a closed ring the n-th sample would coincide with the 0th — spread over n;
    // for an open path include both endpoints (n-1 intervals).
    const target = (closed ? k / n : k / (n - 1)) * total;
    while (j < pts.length - 1 && cum[j]! < target) j++;
    const span = cum[j]! - cum[j - 1]! || 1;
    const f = (target - cum[j - 1]!) / span;
    out.push([
      pts[j - 1]![0] + (pts[j]![0] - pts[j - 1]![0]) * f,
      pts[j - 1]![1] + (pts[j]![1] - pts[j - 1]![1]) * f,
    ]);
  }
  return { points: out, closed };
}

/** Rotate ring `b` so its start best matches ring `a` (min sum of squared distances). */
function alignRing(a: Array<[number, number]>, b: Array<[number, number]>): Array<[number, number]> {
  const n = a.length;
  let best = 0;
  let bestCost = Infinity;
  for (let off = 0; off < n; off++) {
    let cost = 0;
    for (let i = 0; i < n; i += 4) { // stride 4: alignment needs the argmin, not exact cost
      const p = a[i]!;
      const q = b[(i + off) % n]!;
      cost += (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
      if (cost >= bestCost) break;
    }
    if (cost < bestCost) {
      bestCost = cost;
      best = off;
    }
  }
  return best === 0 ? b : b.slice(best).concat(b.slice(0, best));
}

const fmt = (v: number): string => {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? '0' : String(r);
};

export interface PathInterpolatorOptions {
  /** Sample points per ring. More = smoother, longer `d` strings. Default 128. */
  samples?: number;
}

/**
 * Precompute a morph between two `d` strings; returns `(t) => d` for t∈[0,1].
 * At t=0/t=1 the ORIGINAL path strings are returned verbatim, so resting frames
 * keep their crisp authored geometry (and byte-stable output).
 */
export function createPathInterpolator(from: string, to: string, opts: PathInterpolatorOptions = {}): (t: number) => string {
  const n = Math.max(16, Math.round(opts.samples ?? 128));
  const a = samplePoints(parsePath(from), n);
  const b0 = samplePoints(parsePath(to), n);
  const closed = a.closed || b0.closed;
  const b = a.closed && b0.closed ? { ...b0, points: alignRing(a.points, b0.points) } : b0;

  return (t: number): string => {
    if (t <= 0) return from;
    if (t >= 1) return to;
    const parts = new Array<string>(n);
    for (let i = 0; i < n; i++) {
      const p = a.points[i]!;
      const q = b.points[i]!;
      const x = p[0] + (q[0] - p[0]) * t;
      const y = p[1] + (q[1] - p[1]) * t;
      parts[i] = `${i === 0 ? 'M' : 'L'}${fmt(x)},${fmt(y)}`;
    }
    return parts.join('') + (closed ? 'Z' : '');
  };
}

/** One-off morph sample — `interpolatePath(a, b, 0.5)`. Prefer createPathInterpolator in loops. */
export function interpolatePath(from: string, to: string, t: number, opts?: PathInterpolatorOptions): string {
  return createPathInterpolator(from, to, opts)(t);
}

const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

export interface MorphPathProps {
  /** Two or more `d` strings, morphed in order. All should share one coordinate box. */
  paths: string[];
  /** Frame the first morph starts (relative to the enclosing Sequence). Default 0. */
  at?: number;
  /** Frames each morph takes. Default 20. */
  stepFrames?: number;
  /** Frames to rest on each shape between morphs. Default 12. */
  holdFrames?: number;
  /** Explicit progress across the whole sequence (0..paths.length-1); overrides frame timing. */
  progress?: number;
  /** Coordinate box of the paths. Default '0 0 24 24' (icon convention). */
  viewBox?: string;
  width?: number | string;
  height?: number | string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  /** Sample points per ring. Default 128. */
  samples?: number;
  style?: CSSProperties;
}

/**
 * Icon-to-icon shape morph. Give it the `d` of each icon and it tweens through
 * them on a hold/step rhythm (or under an explicit `progress`):
 *
 *   <MorphPath paths={[bulbD, rocketD, heartD]} at={beat(4)} viewBox="0 0 24 24" width={160} />
 */
export function MorphPath({
  paths,
  at = 0,
  stepFrames = 20,
  holdFrames = 12,
  progress,
  viewBox = '0 0 24 24',
  width,
  height,
  fill = tokens.palette.accent,
  stroke = 'none',
  strokeWidth = 0,
  samples,
  style,
}: MorphPathProps) {
  const frame = useCurrentFrame();
  if (paths.length === 0) throw new Error('MorphPath: `paths` needs at least one d string.');

  const interpolators = useMemo(
    () => paths.slice(0, -1).map((d, i) => createPathInterpolator(d, paths[i + 1]!, { samples })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [paths.join(' '), samples],
  );

  let pos: number;
  if (progress !== undefined) {
    pos = Math.min(paths.length - 1, Math.max(0, progress));
  } else {
    const cycle = holdFrames + stepFrames;
    const local = frame - at;
    if (local <= 0) pos = 0;
    else {
      const step = Math.floor(local / cycle);
      const inStep = local - step * cycle;
      pos = Math.min(paths.length - 1, step + clamp01(Math.max(0, inStep - holdFrames) / stepFrames));
    }
  }

  const idx = Math.min(interpolators.length - 1, Math.floor(pos));
  const t = paths.length === 1 ? 0 : easeInOutCubic(clamp01(pos - idx));
  const d = paths.length === 1 ? paths[0]! : interpolators[idx]!(t);

  return (
    <svg viewBox={viewBox} width={width} height={height} style={{ display: 'block', overflow: 'visible', ...style }}>
      <path d={d} fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
    </svg>
  );
}
