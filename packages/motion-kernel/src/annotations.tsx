import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame, random } from '@motioncore/core';
import { tokens } from './tokens';

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
const easeInOut = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export type DrawShape = 'circle' | 'arrow' | 'underline' | 'bracket';

/** Jittered point (deterministic per seed+index — a static hand-drawn perturbation). */
function jig(seed: string, i: number, amt: number): number {
  return (random(`${seed}-${i}`) - 0.5) * 2 * amt;
}

function circlePath(seed: string, jitter: number): string {
  const cx = 50;
  const cy = 50;
  const rx = 46;
  const ry = 44;
  const pts: string[] = [];
  const N = 32;
  // Start ~ -20° and overshoot past 360° for the sketchy, not-quite-closed look.
  for (let i = 0; i <= N + 4; i++) {
    const a = (-0.35 + (i / N) * Math.PI * 2) ;
    const x = cx + Math.cos(a) * rx + jig(seed, i, jitter);
    const y = cy + Math.sin(a) * ry + jig(seed, i + 100, jitter);
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return pts.join(' ');
}

function underlinePath(seed: string, jitter: number): string {
  const pts: string[] = [];
  const N = 16;
  for (let i = 0; i <= N; i++) {
    const x = 4 + (i / N) * 92;
    const y = 72 + Math.sin(i * 1.3) * 2 + jig(seed, i, jitter);
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return pts.join(' ');
}

function arrowPath(seed: string, jitter: number): string {
  // Shaft from lower-left to a target near upper-right, plus a two-stroke head.
  const j = (i: number): number => jig(seed, i, jitter);
  return [
    `M6 ${86 + j(0)} L82 ${20 + j(1)}`,
    `M82 ${20 + j(1)} L64 ${22 + j(2)}`,
    `M82 ${20 + j(1)} L80 ${40 + j(3)}`,
  ].join(' ');
}

function bracketPath(seed: string, jitter: number): string {
  const j = (i: number): number => jig(seed, i, jitter);
  return `M28 6 L10 ${8 + j(0)} L8 ${50 + j(1)} L10 ${92 + j(2)} L28 94 ` +
    `M72 6 L90 ${8 + j(3)} L92 ${50 + j(4)} L90 ${92 + j(5)} L72 94`;
}

export interface DrawOnProps {
  shape?: DrawShape;
  /** Frame the draw-on starts. Default 0. */
  at?: number;
  /** Frames the stroke takes to draw. Default 24. */
  durationInFrames?: number;
  color?: string;
  strokeWidth?: number;
  /** Seed for the deterministic hand-drawn jitter. */
  seed?: string;
  /** Jitter amount in viewBox units. Default 1.6. */
  jitter?: number;
  style?: CSSProperties;
}

/**
 * A hand-drawn annotation that draws itself on via SVG stroke-dashoffset
 * (SPEC-EDITORIAL §B.3). Deterministic sketchy jitter (core random, seed-controlled —
 * no rough.js dep, per O4). Place it over the thing you're pointing at and size the box.
 */
export function DrawOn({
  shape = 'circle',
  at = 0,
  durationInFrames = 24,
  color = tokens.palette.accent,
  strokeWidth = 4,
  seed = 'drawon',
  jitter = 1.6,
  style,
}: DrawOnProps) {
  const frame = useCurrentFrame();
  const p = easeInOut(clamp01((frame - at) / durationInFrames));
  const d =
    shape === 'circle'
      ? circlePath(seed, jitter)
      : shape === 'underline'
        ? underlinePath(seed, jitter)
        : shape === 'arrow'
          ? arrowPath(seed, jitter)
          : bracketPath(seed, jitter);
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', ...style }}
    >
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        pathLength={100}
        strokeDasharray={100}
        strokeDashoffset={100 * (1 - p)}
      />
    </svg>
  );
}

export interface SpotlightProps {
  children?: ReactNode;
  /** Focus center as fractions of the frame. Default center. */
  x?: number;
  y?: number;
  /** Hole radius as a fraction of the frame width. Default 0.22. */
  radius?: number;
  /** Frame the spotlight animates in. Default 0. */
  at?: number;
  durationInFrames?: number;
  /** Dim opacity outside the hole. Default 0.72. */
  dim?: number;
  style?: CSSProperties;
}

/**
 * Dim the frame and cut an animated soft-edged hole to focus attention
 * (SPEC-EDITORIAL §B.3). Pure radial-gradient mask, driven by the frame.
 */
export function Spotlight({ children, x = 0.5, y = 0.5, radius = 0.22, at = 0, durationInFrames = 18, dim = 0.72, style }: SpotlightProps) {
  const frame = useCurrentFrame();
  const p = easeInOut(clamp01((frame - at) / durationInFrames));
  const r = radius * 100 * p;
  const mask = `radial-gradient(circle at ${x * 100}% ${y * 100}%, transparent ${r}%, black ${r + 12}%)`;
  return (
    <>
      {children}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `rgba(3,4,8,${dim * p})`,
          WebkitMaskImage: mask,
          maskImage: mask,
          pointerEvents: 'none',
          ...style,
        }}
      />
    </>
  );
}

export interface PunchInProps {
  children: ReactNode;
  /** Frame the punch-in starts. Default 0. */
  at?: number;
  durationInFrames?: number;
  /** Target scale. Default 1.35. */
  scale?: number;
  /** Focal point (fractions) the zoom centers on. Default center. */
  focal?: { x: number; y: number };
  style?: CSSProperties;
}

/** Scale + focal zoom-to-detail on a cue (SPEC-EDITORIAL §B.3). */
export function PunchIn({ children, at = 0, durationInFrames = 20, scale = 1.35, focal = { x: 0.5, y: 0.5 }, style }: PunchInProps) {
  const frame = useCurrentFrame();
  const p = easeInOut(clamp01((frame - at) / durationInFrames));
  const s = 1 + (scale - 1) * p;
  // No willChange: promoting the scaled subtree to a composited layer re-rasters its
  // contents (text/gradients) non-deterministically across chunks (§11). Scaling stays
  // deterministic for <img> children; for live text, pre-rasterize to an image first.
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', ...style }}>
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${s})`, transformOrigin: `${focal.x * 100}% ${focal.y * 100}%` }}>
        {children}
      </div>
    </div>
  );
}

export interface BlurToFocusProps {
  children: ReactNode;
  at?: number;
  durationInFrames?: number;
  /** Starting blur in px. Default 16. */
  blur?: number;
  style?: CSSProperties;
}

/** Children resolve from blurred to sharp (SPEC-EDITORIAL §B.3). */
export function BlurToFocus({ children, at = 0, durationInFrames = 18, blur = 16, style }: BlurToFocusProps) {
  const frame = useCurrentFrame();
  const p = easeInOut(clamp01((frame - at) / durationInFrames));
  return (
    <div style={{ filter: `blur(${(1 - p) * blur}px)`, opacity: 0.3 + 0.7 * p, ...style }}>{children}</div>
  );
}
