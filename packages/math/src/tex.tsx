// <Tex> and <TexTransform> — typeset math as inline SVG path geometry.
//
// Determinism: conversion is synchronous + order-independent (see mathjax.ts);
// glyphs are vector paths, so they may translate and scale freely — the
// "no fractional scale on text" rule applies to live text nodes, not path
// geometry (SPEC §3.5 / GUIDE §8). All emitted numbers go through a stable
// 3-decimal rounder with -0 normalization, so any chunk renders any frame
// byte-identically. TeX errors degrade to a visible error box + console.warn —
// never a throw mid-render.
import type { CSSProperties } from 'react';
import { useMemo } from 'react';
import { useCurrentFrame } from '@motioncore/core';
import { extractGlyphs, matchGlyphs, texToSvg } from './mathjax';
import type { GlyphMatch, GlyphMatrix, TexSvg } from './mathjax';
import { INK, clamp01, lerp, round3, smoothstep } from './util';

// Warn once per unique message — render functions run per frame.
const warnOnce = (key: string, message: string): void => {
  const g = globalThis as unknown as { __motioncoreMathWarned?: Set<string> };
  const seen = (g.__motioncoreMathWarned ??= new Set());
  if (!seen.has(key)) {
    seen.add(key);
    console.warn(message);
  }
};

interface TexErrorBoxProps {
  component: string;
  message: string;
  tex: string;
  opacity: number;
  style?: CSSProperties;
}

// Static decorated HTML box (opacity-only animation — allowed; it never moves).
function TexErrorBox({ component, message, tex, opacity, style }: TexErrorBoxProps) {
  return (
    <div
      style={{
        display: 'inline-block',
        padding: '14px 18px',
        border: '2px solid rgba(255,107,107,0.85)',
        borderRadius: 8,
        background: 'rgba(255,107,107,0.12)',
        color: '#ff8f8f',
        fontFamily: 'ui-monospace, Consolas, "Courier New", monospace',
        fontSize: 15,
        lineHeight: 1.5,
        maxWidth: 640,
        fontVariantLigatures: 'none',
        opacity,
        ...style,
      }}
    >
      <div style={{ fontWeight: 700 }}>
        {component}: {message}
      </div>
      <div style={{ opacity: 0.85, whiteSpace: 'pre-wrap' }}>{tex}</div>
    </div>
  );
}

// ─── Tex ─────────────────────────────────────────────────────────────────────

export interface TexProps {
  /** The TeX source, e.g. 'e^{i\\pi} + 1 = 0'. All MathJax TeX packages are loaded. */
  tex: string;
  /** Font size in px of 1 em of typeset math. Default 48. */
  fontSize?: number;
  /** Glyph color (output uses currentColor). Default '#e8ebff'. */
  color?: string;
  /** Frame the entrance fade starts (Sequence-relative). Default 0. */
  at?: number;
  /** Entrance fade length in frames (0 = appear instantly at `at`). Default 8. */
  fadeInFrames?: number;
  /** Typeset in display style (block math). Default true. */
  display?: boolean;
  /** Merged last onto the root div. */
  style?: CSSProperties;
}

/**
 * Typeset TeX -> inline SVG paths (MathJax, synchronous, deterministic).
 * Zero-config: drop it in a centered flex parent and it looks finished.
 * Invalid TeX renders a visible error box and warns — it never throws.
 */
export function Tex({ tex, fontSize = 48, color = INK, at = 0, fadeInFrames = 8, display = true, style }: TexProps) {
  const frame = useCurrentFrame();
  const result = useMemo(() => texToSvg(tex, display), [tex, display]);
  const opacity = fadeInFrames > 0 ? clamp01((frame - at) / fadeInFrames) : frame >= at ? 1 : 0;

  if (result.error !== null) {
    warnOnce(`Tex|${tex}`, `Tex: TeX error in ${JSON.stringify(tex)} — ${result.error}`);
    return <TexErrorBox component="Tex" message={result.error} tex={tex} opacity={opacity} style={style} />;
  }

  const pxPerEx = fontSize / 2; // pinned metrics: em 16 / ex 8
  const [vx, vy, vw, vh] = result.viewBox;
  return (
    <div aria-hidden style={{ display: 'inline-block', lineHeight: 0, color, opacity, ...style }}>
      <svg
        viewBox={`${vx} ${vy} ${vw} ${vh}`}
        width={round3(result.exWidth * pxPerEx)}
        height={round3(result.exHeight * pxPerEx)}
        style={{ display: 'block', overflow: 'visible' }}
        dangerouslySetInnerHTML={{ __html: result.inner }}
      />
    </div>
  );
}

// ─── TexTransform ────────────────────────────────────────────────────────────

export interface TexTransformProps {
  /** TeX source of the starting formula. */
  from: string;
  /** TeX source of the target formula. */
  to: string;
  /** Frame the morph starts (Sequence-relative). Default 0. */
  at?: number;
  /** Morph length in frames. Default 30. */
  durationInFrames?: number;
  /** Font size in px of 1 em of typeset math. Default 48. */
  fontSize?: number;
  /** Glyph color. Default '#e8ebff'. */
  color?: string;
  /** Typeset in display style. Default true. */
  display?: boolean;
  /** Merged last onto the root div. */
  style?: CSSProperties;
}

const lerp6 = (a: GlyphMatrix, b: GlyphMatrix, t: number): GlyphMatrix => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
  lerp(a[3], b[3], t),
  lerp(a[4], b[4], t),
  lerp(a[5], b[5], t),
];

const fmtMatrix = (m: GlyphMatrix): string =>
  `matrix(${round3(m[0])} ${round3(m[1])} ${round3(m[2])} ${round3(m[3])} ${round3(m[4])} ${round3(m[5])})`;

// Unmatched glyphs fade out over the first 40% / in over the last 40% of the morph.
const FADE_WINDOW = 0.4;

function MorphGlyph({ match, p }: { match: GlyphMatch; p: number }) {
  const gf = match.from;
  const gt = match.to;
  let m: GlyphMatrix;
  let op: number;
  if (gf && gt) {
    m = lerp6(gf.m, gt.m, p);
    op = 1;
  } else if (gf) {
    m = gf.m;
    op = 1 - clamp01(p / FADE_WINDOW);
  } else if (gt) {
    m = gt.m;
    op = clamp01((p - (1 - FADE_WINDOW)) / FADE_WINDOW);
  } else {
    return null;
  }
  if (op <= 0) return null; // fully faded glyphs are dropped — rest frames match a plain render
  const g = (gt ?? gf)!;
  const opacity = op >= 1 ? undefined : round3(op);
  if (g.kind === 'path') {
    return <path d={g.d} transform={fmtMatrix(m)} opacity={opacity} />;
  }
  const rf = gf ?? g;
  const rt = gt ?? g;
  return (
    <rect
      x={round3(lerp(rf.x, rt.x, p))}
      y={round3(lerp(rf.y, rt.y, p))}
      width={round3(lerp(rf.w, rt.w, p))}
      height={round3(lerp(rf.h, rt.h, p))}
      transform={fmtMatrix(m)}
      opacity={opacity}
    />
  );
}

interface TransformPlan {
  a: TexSvg;
  b: TexSvg;
  error: string | null;
  matches: GlyphMatch[];
}

/**
 * The Manim TransformMatchingTex look: glyphs shared between `from` and `to`
 * (matched by an LCS over their path-data streams) slide to their new
 * positions; everything else crossfades. All arithmetic is closed-form with
 * 3-decimal rounding — at p<=0 / p>=1 the output equals a plain render of the
 * respective formula's glyph list.
 */
export function TexTransform({ from, to, at = 0, durationInFrames = 30, fontSize = 48, color = INK, display = true, style }: TexTransformProps) {
  const frame = useCurrentFrame();
  const plan = useMemo<TransformPlan>(() => {
    const a = texToSvg(from, display);
    const b = texToSvg(to, display);
    const error = a.error ?? b.error;
    if (error !== null) return { a, b, error, matches: [] };
    return { a, b, error: null, matches: matchGlyphs(extractGlyphs(a.inner), extractGlyphs(b.inner)) };
  }, [from, to, display]);

  if (plan.error !== null) {
    const bad = plan.a.error !== null ? from : to;
    warnOnce(`TexTransform|${bad}`, `TexTransform: TeX error in ${JSON.stringify(bad)} — ${plan.error}`);
    return <TexErrorBox component="TexTransform" message={plan.error} tex={bad} opacity={1} style={style} />;
  }

  const p = smoothstep(clamp01((frame - at) / Math.max(1, durationInFrames)));
  const { a, b } = plan;
  const pxPerEx = fontSize / 2;
  const vb = [0, 1, 2, 3].map((i) => round3(lerp(a.viewBox[i as 0 | 1 | 2 | 3], b.viewBox[i as 0 | 1 | 2 | 3], p)));
  return (
    <div aria-hidden style={{ display: 'inline-block', lineHeight: 0, color, ...style }}>
      <svg
        viewBox={vb.join(' ')}
        width={round3(lerp(a.exWidth, b.exWidth, p) * pxPerEx)}
        height={round3(lerp(a.exHeight, b.exHeight, p) * pxPerEx)}
        style={{ display: 'block', overflow: 'visible' }}
      >
        <g stroke="currentColor" fill="currentColor" strokeWidth={0}>
          {plan.matches.map((gm, i) => (
            <MorphGlyph key={i} match={gm} p={p} />
          ))}
        </g>
      </svg>
    </div>
  );
}
