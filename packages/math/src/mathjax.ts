// TeX -> SVG via mathjax-full, fully synchronous and deterministic (SPEC §3.5).
//
// Determinism argument:
// - `fontCache: 'none'` makes every glyph an inline <path> — no shared <defs>,
//   no font-cache id counters. MathJax's 'local'/'global' caches mint ids from
//   a counter that depends on how many equations a browser context has already
//   typeset, so a warmed context and a fresh chunk worker would emit different
//   markup for the same frame — a chunk-continuity bug. 'none' sidesteps the
//   whole id space (verified: output contains no id=/url(#) at all).
// - A FRESH TeX input jax + SVG output jax + MathDocument is constructed per
//   conversion. The TeX jax accumulates \newcommand state and the output jax
//   owns per-document caches, so sharing them would make output depend on the
//   ORDER of prior conversions. With a fresh pipeline the emitted string is a
//   pure function of (tex, display) — verified byte-identical across repeated
//   AND interleaved conversions of the same input.
// - Fixed metrics (em: 16, ex: 8, containerWidth: 1280): the liteAdaptor has no
//   real viewport, so metrics are pinned rather than measured.
// - Conversion is synchronous (MathJax is bundled, no fetch), so components
//   call it inside useMemo — no delayRender barrier needed.
// - As insurance, normalizeIds() rewrites any id that ever does appear to a
//   content-hash-derived name (never a module counter).
import { mathjax } from 'mathjax-full/js/mathjax.js';
import { TeX } from 'mathjax-full/js/input/tex.js';
import { SVG } from 'mathjax-full/js/output/svg.js';
import { liteAdaptor } from 'mathjax-full/js/adaptors/liteAdaptor.js';
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js';
import { AllPackages } from 'mathjax-full/js/input/tex/AllPackages.js';
import { round3 } from './util';

// ─── Conversion pipeline ─────────────────────────────────────────────────────

/** Result of one TeX -> SVG conversion. */
export interface TexSvg {
  /** Inner markup of MathJax's root <svg> (a <g> tree of <path>/<rect> glyphs). */
  inner: string;
  /** viewBox of the root svg: [minX, minY, width, height] in MathJax internal units. */
  viewBox: [number, number, number, number];
  /** Width of the svg in ex units (1 ex = fontSize / 2 px under the pinned metrics). */
  exWidth: number;
  /** Height of the svg in ex units. */
  exHeight: number;
  /** TeX error message, or null. When set, the geometry fields are unusable. */
  error: string | null;
}

// The adaptor + handler are registered once per module instance; they carry no
// per-conversion state (the LiteAdaptor is a pure DOM shim). All stateful
// pieces (input jax, output jax, document) are rebuilt per conversion.
let adaptorSingleton: ReturnType<typeof liteAdaptor> | null = null;
const getAdaptor = (): ReturnType<typeof liteAdaptor> => {
  if (!adaptorSingleton) {
    adaptorSingleton = liteAdaptor();
    RegisterHTMLHandler(adaptorSingleton);
  }
  return adaptorSingleton;
};

// Pure value cache: conversion is deterministic, so a hit and a miss emit the
// same bytes — the cache only saves CPU. Global so parallel component
// instances in one context share it.
const getCache = (): Map<string, TexSvg> => {
  const g = globalThis as unknown as { __motioncoreMathTexCache?: Map<string, TexSvg> };
  return (g.__motioncoreMathTexCache ??= new Map());
};

const fnv1a = (s: string): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
};

/**
 * Rewrite any ids in an SVG string to deterministic, content-derived names
 * (`mjx-<hash(tex)>-<ordinal>`), including url(#...) / href="#..." references.
 * With fontCache 'none' MathJax emits no ids at all — this is defensive.
 */
const normalizeIds = (svg: string, tex: string): string => {
  if (!svg.includes('id="')) return svg;
  const prefix = `mjx-${fnv1a(tex)}`;
  const map = new Map<string, string>();
  const rename = (old: string): string => {
    let next = map.get(old);
    if (next === undefined) {
      next = `${prefix}-${map.size}`;
      map.set(old, next);
    }
    return next;
  };
  return svg
    .replace(/\bid="([^"]*)"/g, (_, old: string) => `id="${rename(old)}"`)
    .replace(/url\(#([^)]*)\)/g, (m, old: string) => (map.has(old) ? `url(#${map.get(old)!})` : m))
    .replace(/\bhref="#([^"]*)"/g, (m, old: string) => (map.has(old) ? `href="#${map.get(old)!}"` : m));
};

const decodeEntities = (s: string): string =>
  s.replace(/&(?:lt|gt|amp|quot|#39|#x27);/g, (m) => ({ '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"', '&#39;': "'", '&#x27;': "'" })[m] ?? m);

const failed = (error: string): TexSvg => ({ inner: '', viewBox: [0, 0, 0, 0], exWidth: 0, exHeight: 0, error });

const NUM = '(-?[\\d.]+(?:e-?\\d+)?)';

/**
 * Convert a TeX string to SVG markup synchronously. Deterministic: same
 * (tex, display) always yields byte-identical output, independent of what was
 * converted before (fresh MathJax pipeline per call, see module docblock).
 * Never throws — TeX errors (and hard MathJax throws) come back as `.error`.
 *
 * Caveat: characters outside the bundled TeX font (e.g. CJK, emoji) fall back
 * to SVG <text> nodes instead of glyph paths; prefer \text{} with ASCII, or
 * keep such content out of formulas.
 */
export function texToSvg(tex: string, display = true): TexSvg {
  const key = (display ? 'D|' : 'I|') + tex;
  const cache = getCache();
  const hit = cache.get(key);
  if (hit) return hit;

  let out: TexSvg;
  try {
    const adaptor = getAdaptor();
    const input = new TeX({ packages: AllPackages });
    const output = new SVG({ fontCache: 'none' });
    const doc = mathjax.document('', { InputJax: input, OutputJax: output });
    const node = doc.convert(tex, { display, em: 16, ex: 8, containerWidth: 1280 });
    const svg = normalizeIds(adaptor.innerHTML(node), tex);

    const err = /data-mjx-error="([^"]*)"/.exec(svg);
    if (err) {
      out = failed(decodeEntities(err[1] ?? 'TeX error'));
    } else {
      const open = /<svg[^>]*>/.exec(svg);
      const vb = new RegExp(`viewBox="${NUM} ${NUM} ${NUM} ${NUM}"`).exec(svg);
      const w = new RegExp(`width="${NUM}ex"`).exec(svg);
      const h = new RegExp(`height="${NUM}ex"`).exec(svg);
      if (!open || !vb || !w || !h) {
        out = failed('MathJax produced unexpected output.');
      } else {
        out = {
          inner: svg.slice(open.index + open[0].length, svg.lastIndexOf('</svg>')),
          viewBox: [Number(vb[1]), Number(vb[2]), Number(vb[3]), Number(vb[4])],
          exWidth: Number(w[1]),
          exHeight: Number(h[1]),
          error: null,
        };
      }
    }
  } catch (e) {
    out = failed(e instanceof Error ? e.message : String(e));
  }
  cache.set(key, out);
  return out;
}

// ─── Glyph extraction + matching (for TexTransform) ─────────────────────────

/** Affine transform [a, b, c, d, e, f]: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type GlyphMatrix = [number, number, number, number, number, number];

const IDENTITY6: GlyphMatrix = [1, 0, 0, 1, 0, 0];

/** A ∘ B — apply B first, then A (SVG child-under-parent composition). */
const mulMat = (A: GlyphMatrix, B: GlyphMatrix): GlyphMatrix => [
  A[0] * B[0] + A[2] * B[1],
  A[1] * B[0] + A[3] * B[1],
  A[0] * B[2] + A[2] * B[3],
  A[1] * B[2] + A[3] * B[3],
  A[0] * B[4] + A[2] * B[5] + A[4],
  A[1] * B[4] + A[3] * B[5] + A[5],
];

/** Parse an SVG transform list (translate/scale/matrix — all MathJax emits). */
const parseTransform = (t: string | null): GlyphMatrix => {
  if (!t) return IDENTITY6;
  let m = IDENTITY6;
  const fn = /(translate|scale|matrix)\(([^)]*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = fn.exec(t))) {
    const a = (match[2] ?? '').split(/[\s,]+/).filter(Boolean).map(Number);
    if (match[1] === 'translate') m = mulMat(m, [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0]);
    else if (match[1] === 'scale') m = mulMat(m, [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0]);
    else m = mulMat(m, [a[0] ?? 1, a[1] ?? 0, a[2] ?? 0, a[3] ?? 1, a[4] ?? 0, a[5] ?? 0]);
  }
  return m;
};

const getAttr = (attrs: string, name: string): string | null => {
  const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs);
  return m ? (m[1] ?? '') : null;
};

/** One glyph (or rule) of a typeset formula, with its cumulative transform. */
export interface TexGlyph {
  kind: 'path' | 'rect';
  /** LCS matching key: the path `d` for paths; `R|w|h` for rects. */
  key: string;
  /** Path data ('' for rects). */
  d: string;
  /** Rect geometry in MathJax internal units (0 for paths). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Cumulative affine transform (the root y-flip folded in). */
  m: GlyphMatrix;
}

/**
 * Flatten a `TexSvg.inner` markup string into a document-ordered list of
 * glyphs, each with its cumulative transform composed closed-form (no DOM).
 * SVG <text> fallback nodes (unmapped unicode) carry no path data and are
 * skipped — they simply crossfade in TexTransform.
 */
export function extractGlyphs(inner: string): TexGlyph[] {
  const out: TexGlyph[] = [];
  const stack: GlyphMatrix[] = [IDENTITY6];
  const tag = /<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|[^>"])*?)(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = tag.exec(inner))) {
    if (m[1] === '/') {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const name = m[2]!;
    const attrs = m[3] ?? '';
    const selfClosing = m[4] === '/';
    const cum = mulMat(stack[stack.length - 1]!, parseTransform(getAttr(attrs, 'transform')));
    if (name === 'path') {
      const d = getAttr(attrs, 'd') ?? '';
      if (d) out.push({ kind: 'path', key: d, d, x: 0, y: 0, w: 0, h: 0, m: cum });
    } else if (name === 'rect') {
      const x = Number(getAttr(attrs, 'x') ?? 0);
      const y = Number(getAttr(attrs, 'y') ?? 0);
      const w = Number(getAttr(attrs, 'width') ?? 0);
      const h = Number(getAttr(attrs, 'height') ?? 0);
      out.push({ kind: 'rect', key: `R|${round3(w)}|${round3(h)}`, d: '', x, y, w, h, m: cum });
    }
    if (!selfClosing) stack.push(cum);
  }
  return out;
}

/** A pairing produced by matchGlyphs: both sides = slide, one side = fade. */
export interface GlyphMatch {
  /** Glyph in the 'from' render; null = the glyph enters (fades in). */
  from: TexGlyph | null;
  /** Glyph in the 'to' render; null = the glyph exits (fades out). */
  to: TexGlyph | null;
}

/**
 * Longest-common-subsequence over the two glyph key streams (key = path `d`),
 * the TransformMatchingTex trick: identical glyphs slide to their new spot,
 * everything else fades out/in. O(n·m) closed-form DP — deterministic.
 */
export function matchGlyphs(from: TexGlyph[], to: TexGlyph[]): GlyphMatch[] {
  const n = from.length;
  const mLen = to.length;
  const W = mLen + 1;
  const dp = new Int32Array((n + 1) * W);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = mLen - 1; j >= 0; j--) {
      dp[i * W + j] =
        from[i]!.key === to[j]!.key
          ? dp[(i + 1) * W + j + 1]! + 1
          : Math.max(dp[(i + 1) * W + j]!, dp[i * W + j + 1]!);
    }
  }
  const out: GlyphMatch[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < mLen) {
    if (from[i]!.key === to[j]!.key) {
      out.push({ from: from[i]!, to: to[j]! });
      i++;
      j++;
    } else if (dp[(i + 1) * W + j]! >= dp[i * W + j + 1]!) {
      out.push({ from: from[i]!, to: null });
      i++;
    } else {
      out.push({ from: null, to: to[j]! });
      j++;
    }
  }
  for (; i < n; i++) out.push({ from: from[i]!, to: null });
  for (; j < mLen; j++) out.push({ from: null, to: to[j]! });
  return out;
}
