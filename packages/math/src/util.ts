// Shared pure helpers for @motioncore/math. Everything is closed-form math —
// no DOM measurement, no wall clock — so any render chunk can evaluate any
// frame independently (SPEC §3.5).

export const INK = '#e8ebff';
export const ACCENT = '#6f4cff';
export const GRID_BLUE = 'rgba(91,140,255,0.28)';
export const AXIS_INK = 'rgba(232,235,255,0.85)';
export const FONT = 'Inter, Segoe UI, Helvetica, Arial, sans-serif';

export const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (t: number): number => t * t * (3 - 2 * t);
export const easeInOut = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/** Stable 3-decimal rounder with -0 normalization — keeps emitted SVG numbers byte-stable. */
export const round3 = (v: number): number => {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
};

/** Stable 2-decimal rounder with -0 normalization (px-space polyline points). */
export const round2 = (v: number): number => {
  const r = Math.round(v * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
};
