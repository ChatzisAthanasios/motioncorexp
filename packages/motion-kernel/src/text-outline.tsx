// Text as SVG path geometry (Tier 4) — the camera-zoom-safe type treatment.
//
// The kernel's hardest text rule is "no fractional transform:scale() on live text"
// (SPEC §11): Chrome re-rasterizes glyphs non-deterministically per browser
// context, so scaled text drifts between render chunks. This module sidesteps the
// rule at the root: it converts text into SVG <path> outlines with opentype.js, so
// what ends up on screen is vector geometry, not live text. Path geometry paints
// byte-identically everywhere, which makes outlined text EXEMPT from the
// no-text-scale rule — it can sit under scaling cameras, parallax rigs, and
// spring-overshoot pops.
//
// Determinism: glyph outlines and metrics are a pure function of the font file's
// bytes + (text, fontSize, letterSpacing) — no DOM measurement, no
// getTotalLength(), fixed 3-decimal path output — so any render chunk computes
// identical geometry (SPEC §3.5). The async font fetch/parse is gated behind
// delayRender with the layout-arm/passive-release pattern and the parsed Font is
// cached on globalThis keyed by source (shiki-style), so warm and cold contexts
// agree.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import {
  useCurrentFrame,
  useVideoConfig,
  spring,
  measureSpring,
  random,
  delayRender,
  continueRender,
  isRendering,
  Sfx,
} from '@motioncore/core';
import type { SpringConfig } from '@motioncore/core';
import { tokens } from './tokens';

// opentype.js@2.0.0 ships no type declarations (no "types" field, no v2 @types
// package), so the import is untyped and cast to the minimal structural surface
// used below — verified against dist/opentype.mjs in opentype.js@2.0.0.
// @ts-expect-error -- untyped module: opentype.js@2.0.0 has no .d.ts
import * as opentypeUntyped from 'opentype.js';

interface OpentypePathLike {
  /** Integer argument = v1-compat form: fixed decimal places, no extra y-flip. */
  toPathData(decimalPlaces: number): string;
}

interface OpentypeGlyphLike {
  /** Horizontal advance in font units. */
  advanceWidth?: number;
  /** Primary code point mapped to this glyph (undefined for unmapped, e.g. some ligatures). */
  unicode?: number;
  /** All code points mapped to this glyph. */
  unicodes?: number[];
  /** Screen-space outline (y already flipped, baseline at `y`). */
  getPath(x: number, y: number, fontSize: number, options?: Record<string, unknown>, font?: OpentypeFontLike): OpentypePathLike;
}

interface OpentypeFontLike {
  unitsPerEm: number;
  /** Font units above the baseline. */
  ascender: number;
  /** Font units below the baseline (negative in the font file). */
  descender: number;
  /**
   * Walks the shaped glyph run (ligatures + kerning applied), calling back with
   * each glyph and its pen x/y in px. Returns the final pen x.
   */
  forEachGlyph(
    text: string,
    x: number,
    y: number,
    fontSize: number,
    options: Record<string, unknown>,
    callback: (glyph: OpentypeGlyphLike, x: number, y: number, fontSize: number) => void,
  ): number;
}

const opentype = opentypeUntyped as unknown as {
  parse: (buffer: ArrayBuffer) => OpentypeFontLike;
};

/* ------------------------------------------------------------------------- *
 * Font cache + async barrier
 * ------------------------------------------------------------------------- */

interface FontEntry {
  font?: OpentypeFontLike;
  /** Set when fetch/parse failed — consumers degrade to empty metrics, never hang. */
  failed?: boolean;
  promise: Promise<OpentypeFontLike>;
}

/** Parsed fonts cached on globalThis so every instance/context shares one parse per source. */
function fontCache(): Map<string, FontEntry> {
  const g = globalThis as Record<string, unknown>;
  const k = '__motioncore_text_outline_fonts__';
  if (!g[k]) g[k] = new Map<string, FontEntry>();
  return g[k] as Map<string, FontEntry>;
}

function getFontEntry(source: string): FontEntry {
  const cache = fontCache();
  const hit = cache.get(source);
  if (hit) return hit;
  const promise = (async (): Promise<OpentypeFontLike> => {
    const res = await fetch(source);
    if (!res.ok) throw new Error(`fetch → HTTP ${res.status}`);
    return opentype.parse(await res.arrayBuffer());
  })();
  const entry: FontEntry = { promise };
  promise
    .then((font) => {
      entry.font = font;
    })
    .catch((err: unknown) => {
      entry.failed = true;
      // Degrade, never hang. WOFF2 is the classic trip-up: opentype.js cannot
      // decompress it — serve TTF/OTF/WOFF instead.
      console.warn(
        `useTextOutline: could not load font "${source.slice(0, 96)}" — ${err instanceof Error ? err.message : String(err)}. Rendering no glyphs. (TTF/OTF/WOFF are supported; WOFF2 is not.)`,
      );
    });
  cache.set(source, entry);
  return entry;
}

/* ------------------------------------------------------------------------- *
 * useTextOutline
 * ------------------------------------------------------------------------- */

export interface UseTextOutlineOptions {
  /** The string to outline. The font's ligatures and kerning are applied. */
  text: string;
  /**
   * Font binary source — a staticFile() path or a data: URI (TTF/OTF/WOFF; not
   * WOFF2). Remote http(s) URLs throw (SPEC §13.2: self-host all fonts).
   */
  fontSource: string;
  /** Em size in px the outlines are generated at. */
  fontSize: number;
  /** Extra tracking between glyphs in px (negative tightens). Default 0. */
  letterSpacing?: number;
}

export interface TextOutlineGlyph {
  /** SVG path data for the glyph, absolutely positioned (pen offset baked in, baseline at y = ascent). */
  d: string;
  /** Pen x offset in px where the glyph starts (kerning + letter-spacing applied). */
  x: number;
  /** Horizontal advance of the glyph in px (excludes kerning/letter-spacing). */
  advance: number;
  /** Source character of the glyph (primary code point); '' when the font has no unicode mapping for it (e.g. some ligature glyphs). */
  char: string;
}

export interface TextOutlineMetrics {
  /** One entry per shaped glyph, in visual order. */
  glyphs: TextOutlineGlyph[];
  /** Total advance width in px. */
  width: number;
  /** Px above the baseline (font ascender), positive. */
  ascent: number;
  /** Px below the baseline (font descender magnitude), positive. */
  descent: number;
  /** True once the font is parsed; false while loading or after a failed load. */
  ready: boolean;
}

/**
 * Convert text to SVG path outlines using a self-hosted font parsed with
 * opentype.js. Glyph geometry and metrics are computed purely from the font
 * file's bytes — byte-stable per font file, hence chunk-deterministic — and the
 * parsed Font is cached on globalThis keyed by `fontSource`. In render mode the
 * fetch/parse is gated behind delayRender (armed in a layout effect before first
 * paint, released passively once ready, and released on unmount so a seeking
 * worker never leaks the handle); on failure the barrier is released and the
 * hook degrades to empty metrics — it never hangs the render.
 */
export function useTextOutline({ text, fontSource, fontSize, letterSpacing = 0 }: UseTextOutlineOptions): TextOutlineMetrics {
  if (/^(https?:)?\/\//i.test(fontSource)) {
    throw new Error(
      `useTextOutline: remote font URLs are forbidden — self-host the file under public/ and pass staticFile('fonts/…'), or embed it as a data: URI (SPEC §13.2). Got "${fontSource.slice(0, 96)}".`,
    );
  }
  if (!(fontSize > 0)) {
    throw new Error('useTextOutline: `fontSize` must be a positive number of px.');
  }

  // Re-render trigger: which source has settled (loaded OR failed). Comparing
  // against the current fontSource keeps the passive release from firing early
  // when the prop changes to a not-yet-loaded font.
  const [readySource, setReadySource] = useState<string | null>(() => {
    const e = fontCache().get(fontSource);
    return e && (e.font || e.failed) ? fontSource : null;
  });
  const handleRef = useRef<number | undefined>(undefined);

  useLayoutEffect(() => {
    if (typeof document === 'undefined' || typeof fetch === 'undefined') return; // SSR/metadata guard
    const entry = getFontEntry(fontSource);
    if (entry.font || entry.failed) {
      setReadySource(fontSource);
      return;
    }
    if (isRendering() && handleRef.current === undefined) {
      handleRef.current = delayRender(`useTextOutline: ${fontSource.slice(0, 96)}`, { timeoutInMilliseconds: 30_000 });
    }
    let cancelled = false;
    const done = (): void => {
      if (!cancelled) setReadySource(fontSource);
    };
    entry.promise.then(done, done);
    return () => {
      cancelled = true;
      // Release on unmount: a parallel worker cold-mounts the bundle at frame 0,
      // then seeks to its chunk, unmounting us before the font resolves — leaking
      // the handle would time out the whole chunk (SPEC §3.8).
      if (handleRef.current !== undefined) {
        continueRender(handleRef.current);
        handleRef.current = undefined;
      }
    };
  }, [fontSource]);

  // Passive release: drop the barrier only after the ready state has committed,
  // so the first captured frame already shows the outlined glyphs.
  useEffect(() => {
    if (readySource === fontSource && handleRef.current !== undefined) {
      continueRender(handleRef.current);
      handleRef.current = undefined;
    }
  });

  const font = fontCache().get(fontSource)?.font;

  return useMemo<TextOutlineMetrics>(() => {
    if (!font) return { glyphs: [], width: 0, ascent: 0, descent: 0, ready: false };
    const scale = fontSize / font.unitsPerEm;
    const ascent = font.ascender * scale;
    const descent = Math.abs(font.descender) * scale;
    const options: Record<string, unknown> = {
      kerning: true,
      hinting: false,
      // Force plain outline geometry even for color fonts (COLR/SVG layers carry
      // no usable `d`); opentype.js merges these over its defaultRenderOptions.
      drawSVG: false,
      drawLayers: false,
    };
    // opentype.js expresses letterSpacing in em; the prop is px.
    if (letterSpacing !== 0) options.letterSpacing = letterSpacing / fontSize;

    const glyphs: TextOutlineGlyph[] = [];
    font.forEachGlyph(text, 0, ascent, fontSize, options, (glyph, gx, gy, gFontSize) => {
      glyphs.push({
        // Integer arg = fixed 3-decimal output with no extra y-flip (glyph.getPath
        // already returns screen-space, baseline-at-y coordinates).
        d: glyph.getPath(gx, gy, gFontSize, options, font).toPathData(3),
        x: gx,
        advance: (glyph.advanceWidth ?? 0) * scale,
        // Prefer the glyph's primary code point (several code points can share one
        // glyph, e.g. space and no-break space); fall back to '' for unmapped glyphs.
        char: glyph.unicode !== undefined ? String.fromCodePoint(glyph.unicode) : '',
      });
    });
    const last = glyphs[glyphs.length - 1];
    return { glyphs, width: last ? last.x + last.advance : 0, ascent, descent, ready: true };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, fontSize, letterSpacing, font]);
}

/* ------------------------------------------------------------------------- *
 * Shared helpers
 * ------------------------------------------------------------------------- */

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;

/** Stable 3-decimal number formatting (mirrors morph-path) for byte-stable attributes. */
const fmt = (v: number): string => {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? '0' : String(r);
};

const svgStyle = (style?: CSSProperties): CSSProperties => ({
  display: 'block',
  overflow: 'visible',
  ...style,
});

/* ------------------------------------------------------------------------- *
 * <TextOutline>
 * ------------------------------------------------------------------------- */

export interface TextOutlineProps {
  /** The string to outline. The font's ligatures and kerning are applied. */
  text: string;
  /** Font binary: staticFile() path or data: URI (TTF/OTF/WOFF; not WOFF2). Remote http(s) URLs throw. */
  fontSource: string;
  /** Em size in px the outlines are generated at. Default tokens.typeScale.headline (44). */
  fontSize?: number;
  /** Extra tracking between glyphs in px (negative tightens). Default 0. */
  letterSpacing?: number;
  /** Glyph fill color. Default tokens.palette.ink. */
  fill?: string;
  /** Glyph stroke color. Default 'none'. */
  stroke?: string;
  /** Glyph stroke width in px. Default 0. */
  strokeWidth?: number;
  /** Frame the text becomes visible (Sequence-relative). Default 0. */
  at?: number;
  style?: CSSProperties;
}

/**
 * Text rendered as SVG path geometry — one <path> per glyph inside an inline
 * <svg> sized to the measured text. THE POINT: this is geometry, EXEMPT from the
 * no-text-scale rule, camera-zoom-safe. Because the glyphs are vector outlines
 * (not live text), fractional transform:scale() on this component — or on any
 * camera/parallax rig containing it — cannot break chunk continuity (SPEC §11
 * forbids scaling live text only; path geometry paints byte-identically).
 *
 * @example
 *   <TextOutline text="ZOOM SAFE" fontSource={staticFile('fonts/inter-bold.ttf')} fontSize={96} />
 */
export function TextOutline({
  text,
  fontSource,
  fontSize = tokens.typeScale.headline,
  letterSpacing = 0,
  fill = tokens.palette.ink,
  stroke = 'none',
  strokeWidth = 0,
  at = 0,
  style,
}: TextOutlineProps) {
  const frame = useCurrentFrame();
  const m = useTextOutline({ text, fontSource, fontSize, letterSpacing });
  if (frame < at) return null;

  const h = m.ascent + m.descent;
  return (
    <svg width={fmt(m.width)} height={fmt(h)} viewBox={`0 0 ${fmt(m.width)} ${fmt(h)}`} aria-hidden style={svgStyle(style)}>
      {m.glyphs.map((g, i) =>
        g.d === '' ? null : <path key={i} d={g.d} fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />,
      )}
    </svg>
  );
}

/* ------------------------------------------------------------------------- *
 * <ScalePop>
 * ------------------------------------------------------------------------- */

export interface ScalePopProps {
  /** The string to outline. The font's ligatures and kerning are applied. */
  text: string;
  /** Font binary: staticFile() path or data: URI (TTF/OTF/WOFF; not WOFF2). Remote http(s) URLs throw. */
  fontSource: string;
  /** Em size in px the outlines are generated at. Default tokens.typeScale.headline (44). */
  fontSize?: number;
  /** Extra tracking between glyphs in px (negative tightens). Default 0. */
  letterSpacing?: number;
  /** Glyph fill color. Default tokens.palette.accent. */
  fill?: string;
  /** Glyph stroke color. Default 'none'. */
  stroke?: string;
  /** Glyph stroke width in px. Default 0. */
  strokeWidth?: number;
  /** Frame the boing fires (Sequence-relative). Default 0. */
  at?: number;
  /** Frames until the spring settles. Default: the spring's natural settle time. */
  durationInFrames?: number;
  /** Scale the pop starts from. Default 0. */
  from?: number;
  /** Entry rotation in degrees, wobbling back to 0 (overshoot flips it slightly past). Default: seeded in [-6, -2]. */
  rotateDeg?: number;
  /** Spring feel. Default: the core bouncy spring (~10% overshoot); damping ≥ 26 removes the bounce. */
  config?: SpringConfig;
  /** Vary to decorrelate multiple instances in one scene. Default 'scale-pop'. */
  seed?: string | number;
  /** One-shot SFX (staticFile path) fired at `at` — the boing every channel puts under a pop. */
  sfx?: string;
  sfxVolume?: number;
  style?: CSSProperties;
}

/**
 * The Bill Wurtz boing: spring-overshoot scale + a slight rotation wobble on
 * OUTLINED text. Scale IS allowed here — the glyphs are SVG path geometry, not
 * live text, so the no-text-scale rule (SPEC §11) does not apply; the transform
 * lives on an SVG <g>, which paints byte-identically on every render chunk.
 * Once the spring settles the transform is dropped entirely, so rest frames
 * keep crisp, byte-stable geometry.
 *
 * @example
 *   <ScalePop text="boing!" fontSource={staticFile('fonts/inter-black.ttf')} fontSize={120} at={12} />
 */
export function ScalePop({
  text,
  fontSource,
  fontSize = tokens.typeScale.headline,
  letterSpacing = 0,
  fill = tokens.palette.accent,
  stroke = 'none',
  strokeWidth = 0,
  at = 0,
  durationInFrames,
  from = 0,
  rotateDeg,
  config,
  seed = 'scale-pop',
  sfx,
  sfxVolume,
  style,
}: ScalePopProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const m = useTextOutline({ text, fontSource, fontSize, letterSpacing });

  const dur = durationInFrames ?? measureSpring({ config, fps });
  const p = spring({ frame, fps, config, delay: at, durationInFrames: dur });
  const rot0 = rotateDeg ?? -(2 + random(`${seed}:rot`) * 4); // seeded wobble in [-6, -2]
  const local = frame - at;
  const settled = local >= dur;
  const opacity = clamp01(local / Math.min(4, dur));

  const h = m.ascent + m.descent;
  const cx = m.width / 2;
  const cy = h / 2;
  const s = from + (1 - from) * p;
  const r = (1 - p) * rot0;
  const transform = settled
    ? undefined // rest frames render the untransformed authored geometry
    : `translate(${fmt(cx)} ${fmt(cy)}) rotate(${fmt(r)}) scale(${fmt(s)}) translate(${fmt(-cx)} ${fmt(-cy)})`;

  return (
    <>
      {sfx && <Sfx src={sfx} at={at} volume={sfxVolume} />}
      <svg width={fmt(m.width)} height={fmt(h)} viewBox={`0 0 ${fmt(m.width)} ${fmt(h)}`} aria-hidden style={svgStyle(style)}>
        <g transform={transform} opacity={settled ? undefined : fmt(opacity)}>
          {m.glyphs.map((g, i) =>
            g.d === '' ? null : <path key={i} d={g.d} fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />,
          )}
        </g>
      </svg>
    </>
  );
}

/* ------------------------------------------------------------------------- *
 * <ChromeText>
 * ------------------------------------------------------------------------- */

/** Default face ramp: polished chrome with a dark horizon band just below center. */
const CHROME_RAMP: ReadonlyArray<{ offset: number; color: string }> = [
  { offset: 0, color: '#f6f9fd' },
  { offset: 0.42, color: '#b9c9de' },
  { offset: 0.5, color: '#33435f' },
  { offset: 0.58, color: '#5d7392' },
  { offset: 1, color: '#dce6f3' },
];

const safeIdPart = (s: string): string => s.replace(/[^a-zA-Z0-9_-]/g, '-');

export interface ChromeTextProps {
  /** The string to outline. The font's ligatures and kerning are applied. */
  text: string;
  /** Font binary: staticFile() path or data: URI (TTF/OTF/WOFF; not WOFF2). Remote http(s) URLs throw. */
  fontSource: string;
  /** Em size in px the outlines are generated at. Default tokens.typeScale.hero (76). */
  fontSize?: number;
  /** Extra tracking between glyphs in px (negative tightens). Default 0. */
  letterSpacing?: number;
  /** Face gradient stops, top→bottom, evenly spaced. Default: a polished chrome ramp with a horizon band. */
  colors?: readonly string[];
  /** Contour + extrusion color. Default tokens.palette.ink. */
  outline?: string;
  /** Contour stroke thickness in px. Default max(2, fontSize / 16). */
  outlineWidth?: number;
  /** Vertical drop of the extruded under-layer in px. Default max(3, fontSize / 12). */
  depth?: number;
  /**
   * Stable base for the SVG gradient def ids. Default: a deterministic hash of
   * text + fontSize + colors, so two instances collide only when their defs are
   * identical anyway (a harmless collision). Set explicitly if you restyle one
   * of two otherwise-identical instances.
   */
  id?: string;
  /** Frame the treatment appears; fades in over 6 frames (Sequence-relative). Default 0. */
  at?: number;
  style?: CSSProperties;
}

/**
 * Premium layered type treatment on outlined text: an extruded under-layer,
 * a thick contour, a vertical gradient face (SVG <linearGradient>) and a glassy
 * top sheen. Geometry only — safe under scaling cameras. Gradient def ids are
 * instance-stable and deterministic (derived from the `id` prop or a content
 * hash — never a counter), so parallel chunks and repeated mounts agree.
 *
 * @example
 *   <ChromeText text="MOTIONCORE" fontSource={staticFile('fonts/inter-black.ttf')} fontSize={110} />
 */
export function ChromeText({
  text,
  fontSource,
  fontSize = tokens.typeScale.hero,
  letterSpacing = 0,
  colors,
  outline = tokens.palette.ink,
  outlineWidth,
  depth,
  id,
  at = 0,
  style,
}: ChromeTextProps) {
  const frame = useCurrentFrame();
  const m = useTextOutline({ text, fontSource, fontSize, letterSpacing });

  const ow = outlineWidth ?? Math.max(2, fontSize / 16);
  const dz = depth ?? Math.max(3, fontSize / 12);
  const stops = colors
    ? colors.map((color, i) => ({ offset: colors.length <= 1 ? 0 : i / (colors.length - 1), color }))
    : CHROME_RAMP;
  const base =
    id !== undefined
      ? `mk-chrome-${safeIdPart(id)}`
      : `mk-chrome-${Math.floor(random(`chrome-text:${text}:${fontSize}:${stops.map((st) => st.color).join(',')}`) * 0xffffffff).toString(36)}`;
  const faceId = `${base}-face`;
  const sheenId = `${base}-sheen`;

  const dAll = m.glyphs.map((g) => g.d).join(' ');
  const opacity = clamp01((frame - at) / 6);
  const h = m.ascent + m.descent + dz;

  return (
    <svg width={fmt(m.width)} height={fmt(h)} viewBox={`0 0 ${fmt(m.width)} ${fmt(h)}`} aria-hidden style={svgStyle(style)}>
      <defs>
        <linearGradient id={faceId} x1="0" y1="0" x2="0" y2="1">
          {stops.map((st, i) => (
            <stop key={i} offset={fmt(st.offset)} stopColor={st.color} />
          ))}
        </linearGradient>
        <linearGradient id={sheenId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.6" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      {dAll.trim() !== '' && (
        <g opacity={opacity >= 1 ? undefined : fmt(opacity)}>
          <path
            d={dAll}
            transform={`translate(0 ${fmt(dz)})`}
            fill={outline}
            stroke={outline}
            strokeWidth={ow * 2}
            strokeLinejoin="round"
            paintOrder="stroke"
          />
          <path
            d={dAll}
            fill={`url(#${faceId})`}
            stroke={outline}
            strokeWidth={ow * 2}
            strokeLinejoin="round"
            paintOrder="stroke"
          />
          <path d={dAll} fill={`url(#${sheenId})`} />
        </g>
      )}
    </svg>
  );
}

/* ------------------------------------------------------------------------- *
 * <OutlineWriteOn>
 * ------------------------------------------------------------------------- */

export interface OutlineWriteOnProps {
  /** The string to outline. The font's ligatures and kerning are applied. */
  text: string;
  /** Font binary: staticFile() path or data: URI (TTF/OTF/WOFF; not WOFF2). Remote http(s) URLs throw. */
  fontSource: string;
  /** Em size in px the outlines are generated at. Default tokens.typeScale.headline (44). */
  fontSize?: number;
  /** Extra tracking between glyphs in px (negative tightens). Default 0. */
  letterSpacing?: number;
  /** Pen stroke color. Default tokens.palette.ink. */
  stroke?: string;
  /** Pen stroke width in px. Default 2. */
  strokeWidth?: number;
  /** Fill that fades in after each glyph's stroke completes. Default: the stroke color. */
  fill?: string;
  /** Frame the write-on starts (Sequence-relative). Default 0. */
  at?: number;
  /** Frames each glyph's outline takes to draw. Default 12. */
  drawInFrames?: number;
  /** Frames each glyph's fill takes to fade in after its stroke completes. Default 8. */
  fillInFrames?: number;
  /** Pen speed: frames of stagger per em of horizontal advance — wider glyphs start later, like real handwriting. Default 6. */
  framesPerEm?: number;
  style?: CSSProperties;
}

/**
 * Per-glyph stroke write-on for outlined text: each glyph's contour draws itself
 * via the pathLength={1} stroke-dash idiom (the dash space is normalized, so no
 * getTotalLength() and no DOM measurement — SPEC §3.5), staggered by pen
 * position so the word is written at constant speed; the fill fades in per glyph
 * after its stroke completes. All closed form. Once a glyph is fully drawn its
 * dash attributes are dropped, so rest frames keep crisp byte-stable geometry.
 *
 * @example
 *   <OutlineWriteOn text="handwritten" fontSource={staticFile('fonts/caveat.ttf')} fontSize={72} at={10} />
 */
export function OutlineWriteOn({
  text,
  fontSource,
  fontSize = tokens.typeScale.headline,
  letterSpacing = 0,
  stroke = tokens.palette.ink,
  strokeWidth = 2,
  fill,
  at = 0,
  drawInFrames = 12,
  fillInFrames = 8,
  framesPerEm = 6,
  style,
}: OutlineWriteOnProps) {
  const frame = useCurrentFrame();
  const m = useTextOutline({ text, fontSource, fontSize, letterSpacing });
  const fillColor = fill ?? stroke;
  const h = m.ascent + m.descent;

  return (
    <svg width={fmt(m.width)} height={fmt(h)} viewBox={`0 0 ${fmt(m.width)} ${fmt(h)}`} aria-hidden style={svgStyle(style)}>
      {m.glyphs.map((g, i) => {
        if (g.d === '') return null;
        // Stagger derived from advances: start ∝ pen x, i.e. constant writing speed.
        const start = at + (g.x / fontSize) * framesPerEm;
        const drawP = clamp01((frame - start) / Math.max(1, drawInFrames));
        if (drawP <= 0) return null;
        const fillP = clamp01((frame - start - drawInFrames) / Math.max(1, fillInFrames));
        const drawing = drawP < 1;
        return (
          <path
            key={i}
            d={g.d}
            fill={fillColor}
            fillOpacity={fillP >= 1 ? undefined : fmt(easeOutCubic(fillP))}
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
            strokeLinecap="round"
            pathLength={drawing ? 1 : undefined}
            strokeDasharray={drawing ? 1 : undefined}
            strokeDashoffset={drawing ? fmt(1 - drawP) : undefined}
          />
        );
      })}
    </svg>
  );
}
