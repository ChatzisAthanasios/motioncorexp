// <Axes> / <NumberPlane> — the Manim coordinate-system look: subtle blue grid,
// ink axes, numeric tick labels, and a per-frame linear warp (the
// linear-transformation scene). Grid lines are polylines sampled at ~64 points
// and transformed closed-form — no DOM measurement — so the warp is a pure
// function of the frame (SPEC §3.5). Tick labels are SVG <text> that is
// POSITIONED but never scaled (scaling live text breaks chunk continuity,
// GUIDE §8); under a warp the label anchors move, the glyphs do not deform.
import type { CSSProperties, ReactNode } from 'react';
import { createContext, useContext } from 'react';
import { useCurrentFrame, useVideoConfig } from '@motioncore/core';
import { AXIS_INK, FONT, GRID_BLUE, clamp01, easeInOut, lerp, round2, round3, smoothstep } from './util';

// ─── Mapping + context ───────────────────────────────────────────────────────

/** 2x2 warp matrix [[a, b], [c, d]]: x' = a·x + b·y, y' = c·x + d·y. */
export type Mat2 = [[number, number], [number, number]];

export interface MatrixKeyframe {
  /** Frame (Sequence-relative) at which this matrix is fully applied. */
  at: number;
  matrix: Mat2;
}

const IDENTITY: Mat2 = [[1, 0], [0, 1]];

/** The mapping a plane exposes to its SVG children via usePlane(). */
export interface PlaneMapping {
  /** Math coords -> px in the plane's SVG space, current warp matrix applied. */
  toPx: (x: number, y: number) => [number, number];
  /** Normalized [min, max, step] of the x axis. */
  xRange: [number, number, number];
  /** Normalized [min, max, step] of the y axis. */
  yRange: [number, number, number];
  /** SVG width in px. */
  width: number;
  /** SVG height in px. */
  height: number;
  /** The 2x2 warp applied this frame (identity when none). */
  matrix: Mat2;
}

const PlaneContext = createContext<PlaneMapping | null>(null);

/** Read the enclosing plane's (x, y) -> px mapping. Throws outside a plane. */
export function usePlane(): PlaneMapping {
  const ctx = useContext(PlaneContext);
  if (!ctx) throw new Error('usePlane: must be rendered inside <Axes> or <NumberPlane>.');
  return ctx;
}

const normRange = (component: string, name: string, r: [number, number, number?]): [number, number, number] => {
  const [min, max, step = 1] = r;
  if (!(max > min)) throw new Error(`${component}: \`${name}\` min must be < max.`);
  if (!(step > 0)) throw new Error(`${component}: \`${name}\` step must be > 0.`);
  return [min, max, step];
};

const buildMapping = (
  xRange: [number, number, number],
  yRange: [number, number, number],
  width: number,
  height: number,
  padding: number,
  matrix: Mat2,
): PlaneMapping => {
  const [x0, x1] = xRange;
  const [y0, y1] = yRange;
  const iw = width - 2 * padding;
  const ih = height - 2 * padding;
  const toPx = (x: number, y: number): [number, number] => {
    const mx = matrix[0][0] * x + matrix[0][1] * y;
    const my = matrix[1][0] * x + matrix[1][1] * y;
    return [padding + ((mx - x0) / (x1 - x0)) * iw, padding + ((y1 - my) / (y1 - y0)) * ih];
  };
  return { toPx, xRange, yRange, width, height, matrix };
};

/** Evaluate a constant or keyframed warp at a frame (entrywise smoothstep). */
const matrixAtFrame = (frame: number, matrix: Mat2 | MatrixKeyframe[] | undefined): Mat2 => {
  if (!matrix) return IDENTITY;
  if (Array.isArray(matrix[0])) return matrix as Mat2;
  const kfs = [...(matrix as MatrixKeyframe[])].sort((a, b) => a.at - b.at);
  if (kfs.length === 0) return IDENTITY;
  if (kfs[0]!.at > 0) kfs.unshift({ at: 0, matrix: IDENTITY });
  if (frame <= kfs[0]!.at) return kfs[0]!.matrix;
  const last = kfs[kfs.length - 1]!;
  if (frame >= last.at) return last.matrix;
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i]!;
    const b = kfs[i + 1]!;
    if (frame >= a.at && frame < b.at) {
      const t = smoothstep(clamp01((frame - a.at) / Math.max(1, b.at - a.at)));
      return [
        [lerp(a.matrix[0][0], b.matrix[0][0], t), lerp(a.matrix[0][1], b.matrix[0][1], t)],
        [lerp(a.matrix[1][0], b.matrix[1][0], t), lerp(a.matrix[1][1], b.matrix[1][1], t)],
      ];
    }
  }
  return last.matrix;
};

// ─── Shared drawing helpers ──────────────────────────────────────────────────

const ticksOf = (min: number, max: number, step: number): number[] => {
  const out: number[] = [];
  const k0 = Math.ceil(min / step - 1e-6);
  const k1 = Math.floor(max / step + 1e-6);
  for (let k = k0; k <= k1; k++) out.push(round3(k * step));
  return out;
};

/** Sample the segment (x0,y0)->(x1,y1) in math space through toPx into a points string. */
const samplePolyline = (
  toPx: (x: number, y: number) => [number, number],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  samples: number,
): string => {
  const pts: string[] = [];
  for (let s = 0; s <= samples; s++) {
    const t = s / samples;
    const [px, py] = toPx(lerp(x0, x1, t), lerp(y0, y1, t));
    pts.push(`${round2(px)},${round2(py)}`);
  }
  return pts.join(' ');
};

/** Draw-on dash attrs; omitted entirely at p>=1 so rest frames are byte-stable. */
const dashDrawOn = (p: number): { pathLength?: number; strokeDasharray?: number; strokeDashoffset?: number } =>
  p >= 1 ? {} : { pathLength: 1, strokeDasharray: 1, strokeDashoffset: round3(1 - p) };

const fmtLabel = (v: number): string => {
  const r = Math.round(v * 100) / 100;
  return String(Object.is(r, -0) ? 0 : r);
};

const LABEL_STYLE: CSSProperties = { fontVariantLigatures: 'none', fontVariantNumeric: 'tabular-nums' };

const clampVal = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

// ─── Axes ────────────────────────────────────────────────────────────────────

export interface AxesProps {
  /** x axis as [min, max, step?] in math units. Default [-5, 5, 1]. */
  xRange?: [number, number, number?];
  /** y axis as [min, max, step?] in math units. Default [-3, 3, 1]. */
  yRange?: [number, number, number?];
  /** Outer padding in px between the SVG edge and the plane. Default 48. */
  padding?: number;
  /** SVG width in px. Default: composition width. */
  width?: number;
  /** SVG height in px. Default: composition height. */
  height?: number;
  /** Axis stroke color. Default 'rgba(232,235,255,0.85)'. */
  axisStroke?: string;
  /** Axis stroke width in px. Default 2. */
  axisStrokeWidth?: number;
  /** Arrow tips on the positive axis ends. Default true. */
  arrowTips?: boolean;
  /** Tick mark length in px (0 disables tick marks). Default 8. */
  tickLength?: number;
  /**
   * Numeric tick labels. Rendered as SVG <text> that is positioned but NEVER
   * scaled (scaling live text breaks chunk continuity). The 0 label is skipped
   * to keep the origin clean. Default true.
   */
  labels?: boolean;
  /** Label color. Default 'rgba(232,235,255,0.7)'. */
  labelColor?: string;
  /** Label font size in px. Default 15. */
  labelFontSize?: number;
  /** Frame the draw-on starts (Sequence-relative). Default 0. */
  at?: number;
  /** Axis draw-on length in frames (0 = fully drawn from the first frame). Default 20. */
  drawInFrames?: number;
  /** SVG children drawn on top; use usePlane() to map math coords to px. */
  children?: ReactNode;
  /** Merged last onto the root <svg>. */
  style?: CSSProperties;
}

/**
 * A pair of coordinate axes with ticks, labels and arrow tips, drawing on like
 * a Manim Create(). Axes sit at x=0 / y=0, clamped to the nearest edge when 0
 * is outside a range. Children draw in plane coordinates via usePlane().
 */
export function Axes({
  xRange = [-5, 5, 1],
  yRange = [-3, 3, 1],
  padding = 48,
  width,
  height,
  axisStroke = AXIS_INK,
  axisStrokeWidth = 2,
  arrowTips = true,
  tickLength = 8,
  labels = true,
  labelColor = 'rgba(232,235,255,0.7)',
  labelFontSize = 15,
  at = 0,
  drawInFrames = 20,
  children,
  style,
}: AxesProps) {
  const frame = useCurrentFrame();
  const cfg = useVideoConfig();
  const w = width ?? cfg.width;
  const h = height ?? cfg.height;
  const xr = normRange('Axes', 'xRange', xRange);
  const yr = normRange('Axes', 'yRange', yRange);
  const mapping = buildMapping(xr, yr, w, h, padding, IDENTITY);
  const { toPx } = mapping;

  const p = drawInFrames <= 0 ? 1 : easeInOut(clamp01((frame - at) / drawInFrames));
  const axY = clampVal(0, yr[0], yr[1]); // math y of the x axis
  const axX = clampVal(0, xr[0], xr[1]); // math x of the y axis
  const [xaPx, xaPy] = toPx(xr[0], axY);
  const [xbPx, xbPy] = toPx(xr[1], axY);
  const [ycPx, ycPy] = toPx(axX, yr[0]);
  const [ydPx, ydPy] = toPx(axX, yr[1]);

  const maxAbsX = Math.max(Math.abs(xr[0]), Math.abs(xr[1]), xr[2]);
  const maxAbsY = Math.max(Math.abs(yr[0]), Math.abs(yr[1]), yr[2]);
  const tickOpacity = (v: number, maxAbs: number): number | undefined => {
    if (drawInFrames <= 0) return undefined;
    const delay = (Math.abs(v) / maxAbs) * drawInFrames * 0.6;
    const o = clamp01((frame - at - delay) / 8);
    return o >= 1 ? undefined : round3(o);
  };

  const arrow = Math.max(6, axisStrokeWidth * 5);
  const dash = dashDrawOn(p);

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden style={{ display: 'block', ...style }}>
      {p > 0 && (
        <g stroke={axisStroke} strokeWidth={axisStrokeWidth} strokeLinecap="round">
          <line x1={round2(xaPx)} y1={round2(xaPy)} x2={round2(xbPx)} y2={round2(xbPy)} {...dash} />
          <line x1={round2(ycPx)} y1={round2(ycPy)} x2={round2(ydPx)} y2={round2(ydPy)} {...dash} />
        </g>
      )}
      {arrowTips && p > 0 && (
        <g fill={axisStroke} stroke="none" opacity={p >= 1 ? undefined : round3(p)}>
          <path d={`M ${round2(xbPx + arrow)} ${round2(xbPy)} L ${round2(xbPx)} ${round2(xbPy - arrow * 0.55)} L ${round2(xbPx)} ${round2(xbPy + arrow * 0.55)} Z`} />
          <path d={`M ${round2(ydPx)} ${round2(ydPy - arrow)} L ${round2(ydPx - arrow * 0.55)} ${round2(ydPy)} L ${round2(ydPx + arrow * 0.55)} ${round2(ydPy)} Z`} />
        </g>
      )}
      {tickLength > 0 && (
        <g stroke={axisStroke} strokeWidth={Math.max(1, axisStrokeWidth - 0.5)}>
          {ticksOf(xr[0], xr[1], xr[2]).map((v) => {
            if (v === axX) return null;
            const [px, py] = toPx(v, axY);
            const o = tickOpacity(v, maxAbsX);
            if (o !== undefined && o <= 0) return null;
            return <line key={`x${v}`} x1={round2(px)} y1={round2(py - tickLength / 2)} x2={round2(px)} y2={round2(py + tickLength / 2)} opacity={o} />;
          })}
          {ticksOf(yr[0], yr[1], yr[2]).map((v) => {
            if (v === axY) return null;
            const [px, py] = toPx(axX, v);
            const o = tickOpacity(v, maxAbsY);
            if (o !== undefined && o <= 0) return null;
            return <line key={`y${v}`} x1={round2(px - tickLength / 2)} y1={round2(py)} x2={round2(px + tickLength / 2)} y2={round2(py)} opacity={o} />;
          })}
        </g>
      )}
      {labels && (
        <g fill={labelColor} fontFamily={FONT} fontSize={labelFontSize} style={LABEL_STYLE}>
          {ticksOf(xr[0], xr[1], xr[2]).map((v) => {
            if (v === 0) return null;
            const [px, py] = toPx(v, axY);
            const o = tickOpacity(v, maxAbsX);
            if (o !== undefined && o <= 0) return null;
            return (
              <text key={`xl${v}`} x={round2(px)} y={round2(py + tickLength / 2 + 6)} textAnchor="middle" dominantBaseline="hanging" opacity={o}>
                {fmtLabel(v)}
              </text>
            );
          })}
          {ticksOf(yr[0], yr[1], yr[2]).map((v) => {
            if (v === 0) return null;
            const [px, py] = toPx(axX, v);
            const o = tickOpacity(v, maxAbsY);
            if (o !== undefined && o <= 0) return null;
            return (
              <text key={`yl${v}`} x={round2(px - tickLength / 2 - 8)} y={round2(py)} textAnchor="end" dominantBaseline="central" opacity={o}>
                {fmtLabel(v)}
              </text>
            );
          })}
        </g>
      )}
      <PlaneContext.Provider value={mapping}>
        <g>{children}</g>
      </PlaneContext.Provider>
    </svg>
  );
}

// ─── NumberPlane ─────────────────────────────────────────────────────────────

export interface NumberPlaneProps {
  /** x axis as [min, max, step?] in math units. Default [-8, 8, 1]. */
  xRange?: [number, number, number?];
  /** y axis as [min, max, step?] in math units. Default [-4.5, 4.5, 1]. */
  yRange?: [number, number, number?];
  /** Outer padding in px. Default 0 (full-bleed grid). */
  padding?: number;
  /** SVG width in px. Default: composition width. */
  width?: number;
  /** SVG height in px. Default: composition height. */
  height?: number;
  /** Grid line color. Default 'rgba(91,140,255,0.28)'. */
  gridStroke?: string;
  /** Grid stroke width in px. Default 1. */
  gridStrokeWidth?: number;
  /** Axis (x=0 / y=0) stroke color. Default 'rgba(232,235,255,0.85)'. */
  axisStroke?: string;
  /** Axis stroke width in px. Default 2. */
  axisStrokeWidth?: number;
  /** Numeric labels along the axes (SVG <text>, positioned but never scaled). Default false. */
  labels?: boolean;
  /** Label color. Default 'rgba(232,235,255,0.6)'. */
  labelColor?: string;
  /** Label font size in px. Default 14. */
  labelFontSize?: number;
  /**
   * Linear warp [[a, b], [c, d]] (x' = a·x + b·y, y' = c·x + d·y), constant or
   * keyframed. Keyframe `at`s are Sequence-relative frames; entries smoothstep
   * between keyframes, and an implicit identity keyframe at frame 0 is
   * prepended when the first keyframe starts later. The warp also applies to
   * children through usePlane().toPx — the Manim linear-transform scene.
   */
  matrix?: Mat2 | MatrixKeyframe[];
  /** Sample points per grid line (smoothness of the warp). Default 64. */
  samples?: number;
  /** Frame the grid fade-in starts (Sequence-relative). Default 0. */
  at?: number;
  /** Grid fade-in length in frames, staggered outward from the axes (0 = static). Default 24. */
  drawInFrames?: number;
  /** SVG children drawn on top; use usePlane() to map math coords to px. */
  children?: ReactNode;
  /** Merged last onto the root <svg>. */
  style?: CSSProperties;
}

/**
 * The 3Blue1Brown backdrop: a full-bleed blue grid with ink axes and an
 * optional per-frame linear warp. Grid lines are ~64-point polylines
 * transformed closed-form each frame, so intermediate warp states are pure
 * functions of the frame and chunk-safe.
 */
export function NumberPlane({
  xRange = [-8, 8, 1],
  yRange = [-4.5, 4.5, 1],
  padding = 0,
  width,
  height,
  gridStroke = GRID_BLUE,
  gridStrokeWidth = 1,
  axisStroke = AXIS_INK,
  axisStrokeWidth = 2,
  labels = false,
  labelColor = 'rgba(232,235,255,0.6)',
  labelFontSize = 14,
  matrix,
  samples = 64,
  at = 0,
  drawInFrames = 24,
  children,
  style,
}: NumberPlaneProps) {
  const frame = useCurrentFrame();
  const cfg = useVideoConfig();
  const w = width ?? cfg.width;
  const h = height ?? cfg.height;
  const xr = normRange('NumberPlane', 'xRange', xRange);
  const yr = normRange('NumberPlane', 'yRange', yRange);
  if (!(samples >= 2)) throw new Error('NumberPlane: `samples` must be >= 2.');

  const M = matrixAtFrame(frame, matrix);
  const mapping = buildMapping(xr, yr, w, h, padding, M);
  const { toPx } = mapping;

  const xTicks = ticksOf(xr[0], xr[1], xr[2]);
  const yTicks = ticksOf(yr[0], yr[1], yr[2]);
  const maxAbsX = Math.max(Math.abs(xr[0]), Math.abs(xr[1]), xr[2]);
  const maxAbsY = Math.max(Math.abs(yr[0]), Math.abs(yr[1]), yr[2]);
  const hasXAxis = yr[0] <= 0 && 0 <= yr[1];
  const hasYAxis = xr[0] <= 0 && 0 <= xr[1];

  // Staggered grid fade: lines nearer the axes appear first.
  const lineOpacity = (v: number, maxAbs: number): number | undefined => {
    if (drawInFrames <= 0) return undefined;
    const delay = (Math.abs(v) / maxAbs) * drawInFrames * 0.5;
    const o = clamp01((frame - at - delay) / (drawInFrames * 0.5));
    return o >= 1 ? undefined : round3(o);
  };
  const axisP = drawInFrames <= 0 ? 1 : easeInOut(clamp01((frame - at) / drawInFrames));
  const dash = dashDrawOn(axisP);

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden style={{ display: 'block', ...style }}>
      <g fill="none" stroke={gridStroke} strokeWidth={gridStrokeWidth}>
        {xTicks.map((v) => {
          if (hasYAxis && v === 0) return null;
          const o = lineOpacity(v, maxAbsX);
          if (o !== undefined && o <= 0) return null;
          return <polyline key={`v${v}`} points={samplePolyline(toPx, v, yr[0], v, yr[1], samples)} opacity={o} />;
        })}
        {yTicks.map((v) => {
          if (hasXAxis && v === 0) return null;
          const o = lineOpacity(v, maxAbsY);
          if (o !== undefined && o <= 0) return null;
          return <polyline key={`h${v}`} points={samplePolyline(toPx, xr[0], v, xr[1], v, samples)} opacity={o} />;
        })}
      </g>
      {axisP > 0 && (
        <g fill="none" stroke={axisStroke} strokeWidth={axisStrokeWidth} strokeLinecap="round">
          {hasXAxis && <polyline points={samplePolyline(toPx, xr[0], 0, xr[1], 0, samples)} {...dash} />}
          {hasYAxis && <polyline points={samplePolyline(toPx, 0, yr[0], 0, yr[1], samples)} {...dash} />}
        </g>
      )}
      {labels && (
        <g fill={labelColor} fontFamily={FONT} fontSize={labelFontSize} style={LABEL_STYLE}>
          {hasXAxis &&
            xTicks.map((v) => {
              if (v === 0) return null;
              const [px, py] = toPx(v, 0);
              const o = lineOpacity(v, maxAbsX);
              if (o !== undefined && o <= 0) return null;
              return (
                <text key={`xl${v}`} x={round2(px)} y={round2(py + 8)} textAnchor="middle" dominantBaseline="hanging" opacity={o}>
                  {fmtLabel(v)}
                </text>
              );
            })}
          {hasYAxis &&
            yTicks.map((v) => {
              if (v === 0) return null;
              const [px, py] = toPx(0, v);
              const o = lineOpacity(v, maxAbsY);
              if (o !== undefined && o <= 0) return null;
              return (
                <text key={`yl${v}`} x={round2(px - 10)} y={round2(py)} textAnchor="end" dominantBaseline="central" opacity={o}>
                  {fmtLabel(v)}
                </text>
              );
            })}
        </g>
      )}
      <PlaneContext.Provider value={mapping}>
        <g>{children}</g>
      </PlaneContext.Provider>
    </svg>
  );
}
