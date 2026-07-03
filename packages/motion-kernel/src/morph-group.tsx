import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import { useCurrentFrame } from '@motioncore/core';
import { parsePath, createPathInterpolator } from './morph-path';
import type { ParsedPath } from './morph-path';
import { tokens } from './tokens';

/**
 * Multi-subpath shape morphing (Tier 5 kit, IMPROVEMENTS.md 5.11) — fixes
 * MorphPath's documented "mushy for disjoint glyphs" limitation. Where MorphPath
 * treats a multi-subpath `d` as one concatenated ring, MorphGroup splits every
 * keyframe into its subpaths (parsePath returns one ParsedPath per subpath),
 * pairs subpaths between consecutive keyframes, and morphs each pair with the
 * existing morph-path interpolation machinery (imported, not duplicated).
 *
 * PAIRING RULE (deterministic, documented contract):
 * - Equal subpath counts: pair strictly by document order — the i-th subpath of
 *   keyframe k morphs into the i-th subpath of keyframe k+1 (glyph outlines and
 *   their holes are typically authored in matching order).
 * - Unequal counts: the smaller side's subpaths, walked in document order, each
 *   claim the unclaimed subpath on the larger side with the nearest centroid
 *   (squared distance; exact ties go to the lowest index). The larger side's
 *   unclaimed subpaths become "extras": they collapse to (when disappearing) or
 *   grow from (when appearing) their own centroid, with a matching opacity ramp.
 *   Centroids are the mean of a subpath's cubic anchor points — closed-form,
 *   no DOM measurement.
 *
 * Matched pairs render concatenated into ONE <path> with `fillRule` (default
 * 'evenodd'), so glyph holes survive the morph when counts match. Extras render
 * as separate <path> elements (they need their own opacity/transform), so a hole
 * that becomes an extra fills in while it fades — a known, deterministic
 * aesthetic of count-mismatched morphs.
 *
 * At rest (holds, and before/after the sequence) the ORIGINAL authored `d` is
 * rendered verbatim in a single <path>, so resting frames keep byte-stable,
 * crisp authored geometry (same guarantee as MorphPath). Everything is
 * closed-form math on strings — any frame evaluates identically on any render
 * chunk (SPEC §3.5).
 */

const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

/** Stable number formatting — byte-identical `d`/transform strings on every chunk. */
const fmt = (v: number): string => {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? '0' : String(r);
};

interface SubShape {
  /** The subpath re-serialized as an absolute-cubic `d` string. */
  d: string;
  /** Centroid (mean of cubic anchor points). */
  cx: number;
  cy: number;
}

/** Re-serialize one parsed subpath to a `d` string of absolute cubics. */
const serializeSubpath = (p: ParsedPath): string => {
  const first = p.segments[0]!;
  let d = `M${fmt(first.x0)},${fmt(first.y0)}`;
  for (const s of p.segments) {
    d += `C${fmt(s.x1)},${fmt(s.y1)} ${fmt(s.x2)},${fmt(s.y2)} ${fmt(s.x3)},${fmt(s.y3)}`;
  }
  return d + (p.closed ? 'Z' : '');
};

const toSubShape = (p: ParsedPath): SubShape => {
  let sx = 0;
  let sy = 0;
  for (const s of p.segments) {
    sx += s.x0;
    sy += s.y0;
  }
  const last = p.segments[p.segments.length - 1]!;
  sx += last.x3;
  sy += last.y3;
  const n = p.segments.length + 1;
  return { d: serializeSubpath(p), cx: sx / n, cy: sy / n };
};

interface TransitionPlan {
  /** One interpolator per matched subpath pair (from-keyframe → to-keyframe). */
  pairs: Array<(t: number) => string>;
  /** Unmatched subpaths of the FROM keyframe — collapse to their centroid, fade out. */
  fromExtras: SubShape[];
  /** Unmatched subpaths of the TO keyframe — grow from their centroid, fade in. */
  toExtras: SubShape[];
}

/** Build the pairing plan for one keyframe transition (see the pairing rule above). */
function buildPlan(a: SubShape[], b: SubShape[], samples: number | undefined): TransitionPlan {
  if (a.length === b.length) {
    return {
      pairs: a.map((sa, i) => createPathInterpolator(sa.d, b[i]!.d, { samples })),
      fromExtras: [],
      toExtras: [],
    };
  }

  const smallIsA = a.length < b.length;
  const small = smallIsA ? a : b;
  const large = smallIsA ? b : a;
  const claimed = new Array<boolean>(large.length).fill(false);
  const pairs: Array<(t: number) => string> = [];

  for (const s of small) {
    let best = -1;
    let bestDist = Infinity;
    for (let j = 0; j < large.length; j++) {
      if (claimed[j]) continue;
      const dist = (s.cx - large[j]!.cx) ** 2 + (s.cy - large[j]!.cy) ** 2;
      if (dist < bestDist) {
        // Strict `<` keeps the lowest index on exact ties — deterministic.
        bestDist = dist;
        best = j;
      }
    }
    claimed[best] = true;
    const partner = large[best]!;
    pairs.push(
      smallIsA
        ? createPathInterpolator(s.d, partner.d, { samples })
        : createPathInterpolator(partner.d, s.d, { samples }),
    );
  }

  const extras = large.filter((_, j) => !claimed[j]);
  return {
    pairs,
    fromExtras: smallIsA ? [] : extras,
    toExtras: smallIsA ? extras : [],
  };
}

export interface MorphGroupProps {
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
  /** Rendered width in px (or any CSS length). Default: intrinsic SVG sizing. */
  width?: number | string;
  /** Rendered height in px (or any CSS length). Default: intrinsic SVG sizing. */
  height?: number | string;
  /** Fill color. Default tokens.palette.accent. */
  fill?: string;
  /** Stroke color. Default 'none'. */
  stroke?: string;
  /** Stroke width in path units. Default 0. */
  strokeWidth?: number;
  /** Fill rule for the (single) matched-pairs path. Default 'evenodd' so glyph holes render. */
  fillRule?: 'evenodd' | 'nonzero';
  /** Sample points per subpath ring (passed to the morph-path interpolator). Default 128. */
  samples?: number;
  style?: CSSProperties;
}

/**
 * Multi-subpath icon/glyph morph — MorphPath's engine, subpath-aware. Give it
 * keyframe `d` strings whose subpaths should travel independently (letterforms,
 * multi-part logos, icon + badge):
 *
 *   <MorphGroup paths={[glyphA, glyphB]} at={beat(4)} viewBox="0 0 100 100" width={220} />
 *
 * Props mirror MorphPath's; see the module docblock for the pairing rule and
 * count-mismatch behavior.
 */
export function MorphGroup({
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
  fillRule = 'evenodd',
  samples,
  style,
}: MorphGroupProps) {
  const frame = useCurrentFrame();
  if (paths.length === 0) throw new Error('MorphGroup: `paths` needs at least one d string.');

  const plans = useMemo(() => {
    const shapes = paths.map((d) => parsePath(d).map(toSubShape));
    return shapes.slice(0, -1).map((a, i) => buildPlan(a, shapes[i + 1]!, samples));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paths.join(' '), samples]);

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

  const idx = Math.max(0, Math.min(plans.length - 1, Math.floor(pos)));
  const t = paths.length === 1 ? 0 : easeInOutCubic(clamp01(pos - idx));

  const svgStyle: CSSProperties = { display: 'block', overflow: 'visible', ...style };

  // Resting frames render the authored `d` verbatim — crisp, byte-stable.
  if (paths.length === 1 || t <= 0 || t >= 1) {
    const restD = paths.length === 1 ? paths[0]! : t <= 0 ? paths[idx]! : paths[idx + 1]!;
    return (
      <svg viewBox={viewBox} width={width} height={height} style={svgStyle}>
        <path d={restD} fill={fill} fillRule={fillRule} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
      </svg>
    );
  }

  const plan = plans[idx]!;
  const matched = plan.pairs.map((f) => f(t)).join('');

  // Extras scale toward/away from their own centroid (vector geometry may
  // scale) with a matching opacity ramp; skipped once invisible.
  const renderExtra = (s: SubShape, k: number, key: string) => {
    if (k <= 0.001) return null;
    return (
      <path
        key={key}
        d={s.d}
        transform={`translate(${fmt(s.cx)} ${fmt(s.cy)}) scale(${fmt(k)}) translate(${fmt(-s.cx)} ${fmt(-s.cy)})`}
        opacity={Math.round(k * 1000) / 1000}
        fill={fill}
        fillRule={fillRule}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
    );
  };

  return (
    <svg viewBox={viewBox} width={width} height={height} style={svgStyle}>
      {matched !== '' ? (
        <path d={matched} fill={fill} fillRule={fillRule} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
      ) : null}
      {plan.fromExtras.map((s, i) => renderExtra(s, 1 - t, `c${i}`))}
      {plan.toExtras.map((s, i) => renderExtra(s, t, `g${i}`))}
    </svg>
  );
}
