import { useId } from 'react';
import type { ReactNode } from 'react';
import { useCurrentFrame, useVideoConfig } from '@motioncore/core';

/**
 * A LUT-style color grade expressed as per-channel transfer tables (values in
 * [0,1], linearly interpolated — exactly SVG feComponentTransfer type="table"
 * semantics) plus an optional saturation multiplier. 3–5 points per channel is
 * plenty: [shadows, …mids…, highlights].
 */
export interface GradeSpec {
  r?: number[];
  g?: number[];
  b?: number[];
  /** 1 = untouched, 0 = grayscale, >1 = juiced. */
  saturate?: number;
}

export type GradeName = 'teal-orange' | 'noir' | 'bleach' | 'warm' | 'cool';

/**
 * Named grade presets (Tier 2 / SPEC-EDITORIAL §"PostProcessLayer v2"). Curves are
 * hand-tuned to read as *finishing*, not as an Instagram filter, at default strength.
 */
export const GRADES: Record<GradeName, GradeSpec> = {
  // Teal shadows, warm skin/highlights — the ubiquitous cinematic split-tone.
  'teal-orange': { r: [0.0, 0.52, 1.0], g: [0.03, 0.5, 0.97], b: [0.1, 0.46, 0.88], saturate: 1.06 },
  // Near-mono with a hard S-curve.
  noir: { r: [0.0, 0.32, 0.68, 1.0], g: [0.0, 0.32, 0.68, 1.0], b: [0.02, 0.34, 0.68, 0.98], saturate: 0.12 },
  // Bleach bypass — crushed saturation, lifted contrast.
  bleach: { r: [0.0, 0.3, 0.72, 1.0], g: [0.0, 0.3, 0.72, 1.0], b: [0.0, 0.3, 0.72, 1.0], saturate: 0.55 },
  warm: { r: [0.02, 0.54, 1.0], g: [0.01, 0.5, 0.98], b: [0.0, 0.45, 0.92], saturate: 1.02 },
  cool: { r: [0.0, 0.46, 0.94], g: [0.01, 0.5, 0.99], b: [0.04, 0.54, 1.0], saturate: 1.0 },
};

export interface PostProcessLayerProps {
  children: ReactNode;
  grain?: boolean;
  grainOpacity?: number;
  vignette?: boolean;
  vignetteStrength?: number;
  /** Color grade: a preset name or custom per-channel curves. Default: none. */
  grade?: GradeName | GradeSpec;
  /** 0..1 mix of the grade against the ungraded image. Default 1. */
  gradeStrength?: number;
  /** RGB fringe offset in px (red right, blue left). 1–3 is tasteful. Default 0 (off). */
  chromaticAberration?: number;
  /** Cinematic bars: the aspect ratio to letterbox to (e.g. 2.39). Default: none. */
  letterbox?: number;
}

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

function resolveGrade(grade: GradeName | GradeSpec): GradeSpec {
  return typeof grade === 'string' ? (GRADES[grade] ?? {}) : grade;
}

/** Mix a transfer table toward identity by `s` (s=1 → table, s=0 → identity). */
function mixTable(table: number[] | undefined, s: number): number[] | null {
  if (!table || table.length < 2) return null;
  const n = table.length;
  return table.map((v, i) => {
    const identity = i / (n - 1);
    return identity + (clamp01(v) - identity) * s;
  });
}

/**
 * Wraps a composition with the finishing pass (SPEC §8.3, extended by Tier 2):
 * film grain, vignette, LUT-style color grading, chromatic aberration, and a
 * letterbox. Everything is a pure function of props + frame:
 *
 * - Grain animates by seeding feTurbulence with the frame number (each integer
 *   seed is a distinct, reproducible noise field).
 * - The grade is per-channel feComponentTransfer tables + a saturate matrix —
 *   the same math a 1D LUT applies, deterministic and cheap.
 * - Chromatic aberration isolates R/B, offsets them ±px, and screens them back
 *   over G — fringes appear at hard edges exactly like a cheap lens.
 *
 *   <PostProcessLayer grade="teal-orange" chromaticAberration={1.5} letterbox={2.39}>
 */
export function PostProcessLayer({
  children,
  grain = true,
  grainOpacity = 0.09,
  vignette = true,
  vignetteStrength = 0.55,
  grade,
  gradeStrength = 1,
  chromaticAberration = 0,
  letterbox,
}: PostProcessLayerProps) {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const uid = useId().replace(/:/g, '');
  const grainId = `mc-grain-${uid}`;
  const fxId = `mc-fx-${uid}`;

  const spec = grade ? resolveGrade(grade) : null;
  const s = clamp01(gradeStrength);
  const rT = spec ? mixTable(spec.r, s) : null;
  const gT = spec ? mixTable(spec.g, s) : null;
  const bT = spec ? mixTable(spec.b, s) : null;
  const sat = spec?.saturate !== undefined ? 1 + (spec.saturate - 1) * s : null;
  const ca = Math.max(0, chromaticAberration);
  const hasFx = Boolean(rT || gT || bT || sat !== null || ca > 0);

  // Build the shared filter chain: grade → saturate → chromatic aberration.
  let lastResult = 'SourceGraphic';
  const fxNodes: ReactNode[] = [];
  if (rT || gT || bT) {
    fxNodes.push(
      <feComponentTransfer key="grade" in={lastResult} result="graded">
        {rT && <feFuncR type="table" tableValues={rT.map((v) => v.toFixed(4)).join(' ')} />}
        {gT && <feFuncG type="table" tableValues={gT.map((v) => v.toFixed(4)).join(' ')} />}
        {bT && <feFuncB type="table" tableValues={bT.map((v) => v.toFixed(4)).join(' ')} />}
      </feComponentTransfer>,
    );
    lastResult = 'graded';
  }
  if (sat !== null) {
    fxNodes.push(<feColorMatrix key="sat" in={lastResult} type="saturate" values={String(sat)} result="satd" />);
    lastResult = 'satd';
  }
  if (ca > 0) {
    fxNodes.push(
      <feColorMatrix key="car" in={lastResult} type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="chR" />,
      <feColorMatrix key="cag" in={lastResult} type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="chG" />,
      <feColorMatrix key="cab" in={lastResult} type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="chB" />,
      <feOffset key="caro" in="chR" dx={ca} dy={0} result="chRo" />,
      <feOffset key="cabo" in="chB" dx={-ca} dy={0} result="chBo" />,
      <feBlend key="cam1" in="chRo" in2="chG" mode="screen" result="chRG" />,
      <feBlend key="cam2" in="chRG" in2="chBo" mode="screen" result="ca-out" />,
    );
    lastResult = 'ca-out';
  }

  // Letterbox bar height: bars = (1 − (composition AR / target AR)) / 2 of height.
  // A target narrower than the composition gets no bars (that would be a pillarbox).
  const barPct = letterbox ? 50 * Math.max(0, 1 - width / height / letterbox) : 0;

  return (
    <div style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'hidden' }}>
      {hasFx && (
        <svg aria-hidden width={0} height={0} style={{ position: 'absolute' }}>
          <filter id={fxId} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            {fxNodes}
          </filter>
        </svg>
      )}
      <div style={{ position: 'absolute', inset: 0, filter: hasFx ? `url(#${fxId})` : undefined }}>{children}</div>

      {vignette && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,${vignetteStrength}) 100%)`,
          }}
        />
      )}

      {grain && (
        <svg
          aria-hidden
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', opacity: grainOpacity, mixBlendMode: 'overlay' }}
        >
          <filter id={grainId} x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={1} seed={frame} stitchTiles="stitch" />
            <feColorMatrix type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" />
          </filter>
          <rect width="100%" height="100%" filter={`url(#${grainId})`} />
        </svg>
      )}

      {barPct > 0 && (
        <>
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: `${barPct}%`, background: '#000', pointerEvents: 'none' }} />
          <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: `${barPct}%`, background: '#000', pointerEvents: 'none' }} />
        </>
      )}
    </div>
  );
}
