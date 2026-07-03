import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame } from '@motioncore/core';

/**
 * Staged-LOD deep zoom (Tier 5 kit, IMPROVEMENTS.md 5.11) — the CGP-Grey /
 * Kurzgesagt continuous dive. One eased master zoom z(frame) runs from the
 * first stage's native scale to the last's, interpolated EXPONENTIALLY
 * (linear in log space ⇒ constant perceived zoom speed). Each stage is
 * authored at scale 1 for its own level of detail and declares the master-zoom
 * factor at which it reads 1:1; layer k is drawn at the composed factor
 * z / nativeScale_k about the shared focal point (the root master scale and the
 * per-layer counter-scale 1/nativeScale_k collapse into a single transform per
 * layer). Around the log-space midpoint between consecutive native scales the
 * two layers crossfade by opacity over a `handoff` band; the up- and down-ramps
 * share one smoothstep and are exact complements (they sum to 1), so there is
 * no double-exposure dip. Everything is closed-form math on the frame number —
 * no state, no measurement — so any chunk evaluates any frame identically
 * (SPEC §3.5).
 *
 * ██ NO LIVE TEXT INSIDE A ZOOMPORTAL — EVER ██
 * Every layer rides a fractional transform scale on every frame. Fractional
 * scale on live text (HTML text or SVG <text>) re-rasterizes glyphs
 * non-deterministically per browser context and breaks chunk continuity — the
 * hard no-text-scale rule. Stage children must be vector geometry
 * (<path>/<circle>/<rect>/…) or bitmaps (<image>). For labels that must
 * survive the dive, convert them to path geometry with <TextOutline> /
 * useTextOutline (text-outline.tsx): outlined glyphs are vector paths, exempt
 * from the rule, and stay crisp at any zoom.
 */

export type ZoomPortalEase = 'linear' | 'inOut' | 'out';

const EASE: Record<ZoomPortalEase, (t: number) => number> = {
  linear: (t) => t,
  inOut: (t) => t * t * (3 - 2 * t), // smoothstep
  out: (t) => 1 - (1 - t) ** 3,
};

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

/** Smoothstep of a clamped ramp — used for the complementary crossfade pair. */
const smooth01 = (t: number): number => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};

/** Stable number formatting for transforms — byte-identical output on every chunk. 6 decimals: zoom factors need more precision than positions. */
const fmt = (v: number): string => {
  const r = Math.round(v * 1e6) / 1e6;
  return Object.is(r, -0) ? '0' : String(r);
};

const round3 = (v: number): number => {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
};

export interface ZoomStage {
  /** Master-zoom factor at which this layer is native (drawn 1:1). Must be strictly increasing across `stages`; the first stage's scale is where the dive starts, the last's is where it ends. */
  scale: number;
  /** Layer content, authored at scale 1 in the shared viewBox space, centered on the focal point. Vector/bitmap ONLY — live text is forbidden (see module docs; use TextOutline). */
  children: ReactNode;
}

export interface ZoomPortalProps {
  /** LOD stages, ordered shallow → deep by `scale`. At least one. */
  stages: ZoomStage[];
  /** Explicit master progress 0..1 (clamped); overrides `at`/`durationInFrames`/`ease` timing. */
  progress?: number;
  /** Frame the dive starts (relative to the enclosing Sequence). Default 0. */
  at?: number;
  /** Frames the full dive takes. Default 150 (5s at 30fps). */
  durationInFrames?: number;
  /** Easing on the master progress: 'linear', 'inOut' (smoothstep), or 'out' (cubic). Default 'inOut'. */
  ease?: ZoomPortalEase;
  /** Fraction of each log-space gap between adjacent native scales used for the opacity crossfade, clamped to [0.01, 1]. Default 0.5. */
  handoff?: number;
  /** Focal point of the zoom in viewBox units. Default: the viewBox center. */
  center?: [number, number];
  /** Shared coordinate box of all stage layers. Default '0 0 1280 720'. */
  viewBox?: string;
  /** Rendered width in px (or any CSS length). Default: intrinsic SVG sizing. */
  width?: number | string;
  /** Rendered height in px (or any CSS length). Default: intrinsic SVG sizing. */
  height?: number | string;
  style?: CSSProperties;
}

/**
 * Staged-LOD deep zoom: a continuous eased dive through layers authored at
 * different levels of detail, with opacity handoffs where the LODs swap.
 *
 *   <ZoomPortal
 *     at={30}
 *     durationInFrames={180}
 *     stages={[
 *       { scale: 1,    children: <CityBlockVectors /> },
 *       { scale: 12,   children: <BuildingCutaway /> },
 *       { scale: 140,  children: <RoomInterior /> },
 *     ]}
 *   />
 *
 * Children must be vector or bitmap only — NO live text (module docs; use
 * <TextOutline> for zoomable labels).
 */
export function ZoomPortal({
  stages,
  progress,
  at = 0,
  durationInFrames = 150,
  ease = 'inOut',
  handoff = 0.5,
  center,
  viewBox = '0 0 1280 720',
  width,
  height,
  style,
}: ZoomPortalProps) {
  const frame = useCurrentFrame();

  if (!stages || stages.length === 0) {
    throw new Error('ZoomPortal: `stages` needs at least one stage.');
  }
  for (let k = 0; k < stages.length; k++) {
    const s = stages[k]!.scale;
    if (!Number.isFinite(s) || s <= 0) {
      throw new Error(`ZoomPortal: stages[${k}].scale must be a finite positive number (got ${s}).`);
    }
    if (k > 0 && s <= stages[k - 1]!.scale) {
      throw new Error(
        `ZoomPortal: stages[].scale must be strictly increasing — stages[${k}].scale=${s} follows ${stages[k - 1]!.scale}.`,
      );
    }
  }
  const vb = viewBox.trim().split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || vb.some((n) => !Number.isFinite(n))) {
    throw new Error(`ZoomPortal: invalid \`viewBox\` "${viewBox}".`);
  }
  const cx = center ? center[0] : vb[0]! + vb[2]! / 2;
  const cy = center ? center[1] : vb[1]! + vb[3]! / 2;

  // Master zoom, linear in log space (constant perceived speed).
  const logs = stages.map((s) => Math.log(s.scale));
  const p = progress !== undefined
    ? clamp01(progress)
    : EASE[ease](clamp01((frame - at) / Math.max(1, durationInFrames)));
  const L = logs[0]! + (logs[logs.length - 1]! - logs[0]!) * p;
  const band = Math.min(1, Math.max(0.01, handoff));

  return (
    <svg viewBox={viewBox} width={width} height={height} style={{ display: 'block', overflow: 'hidden', ...style }}>
      {stages.map((stage, k) => {
        // Closed-form LOD opacity: fade in across the log-midpoint band shared
        // with the previous stage, fade out across the band shared with the
        // next. Adjacent ramps are complements of the SAME smoothstep, so the
        // pair always sums to exactly 1.
        let opacity = 1;
        if (k > 0) {
          const m = (logs[k - 1]! + logs[k]!) / 2;
          const hb = (band * (logs[k]! - logs[k - 1]!)) / 2;
          opacity *= smooth01((L - (m - hb)) / (2 * hb));
        }
        if (k < stages.length - 1) {
          const m = (logs[k]! + logs[k + 1]!) / 2;
          const hb = (band * (logs[k + 1]! - logs[k]!)) / 2;
          opacity *= 1 - smooth01((L - (m - hb)) / (2 * hb));
        }
        if (opacity <= 0.001) return null; // dormant LOD: skip (also avoids extreme scale factors)

        // Layer k's effective factor: master z over its native scale, in log
        // space exp(L - log s_k) — the master scale and the 1/s_k counter-scale
        // composed into one numerically tame transform.
        const rel = Math.exp(L - logs[k]!);
        return (
          <g
            key={k}
            opacity={round3(opacity)}
            transform={`translate(${fmt(cx)} ${fmt(cy)}) scale(${fmt(rel)}) translate(${fmt(-cx)} ${fmt(-cy)})`}
          >
            {stage.children}
          </g>
        );
      })}
    </svg>
  );
}
