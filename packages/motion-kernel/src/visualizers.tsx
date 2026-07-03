import type { CSSProperties } from 'react';
import { useCurrentFrame } from '@motioncore/core';
import { useAudioFeatures } from './audio-reactive';
import type { AudioFeatures } from './audio-analysis';
import { tokens } from './tokens';

/**
 * Audio visualizer prefabs (Tier 5 kit, IMPROVEMENTS.md 5.11) — premium
 * zero-config skins over the EXISTING offline analysis machinery. All three
 * consume useAudioFeatures() (the analysis half of <AudioReactive>: one
 * decode + feature pass per src behind a shared globalThis cache and its
 * delayRender barrier; decode failure degrades to a flat zero signal). There
 * is NO second analysis pipeline here — just per-frame lookups into the
 * precomputed table, so every frame is a pure function of useCurrentFrame()
 * (SPEC §3.5).
 *
 * - <SpectrumBars>  — N rounded frequency bars with a dimmed mirror reflection.
 * - <WaveformLine>  — polyline of a sliding window over per-frame loudness,
 *                     centered on the current frame (needs the WHOLE feature
 *                     table, which is exactly why useAudioFeatures exists).
 * - <PulseRing>     — concentric rings pulsing on a peak-hold loudness
 *                     envelope with exponential decay (closed-form bounded
 *                     lookback, no accumulated state).
 *
 * Everything drawn is SVG geometry (rects/polylines/circles) — moving
 * decorated shapes are never HTML boxes — and no <defs> are emitted, so there
 * are no SVG ids to keep deterministic. Before the analysis lands (Studio
 * only; render mode blocks on the barrier) each prefab shows its idle
 * zero-level state, which is designed to look intentional.
 */

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

/** Stable number formatting — byte-identical attribute strings on every chunk. */
const fmt = (v: number): string => {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? '0' : String(r);
};

const round3 = (v: number): number => {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
};

/** Amplitude at frame `f`, treating out-of-range and pre-`at` frames as silence. */
const ampAt = (features: AudioFeatures | null, f: number, at: number): number => {
  if (!features || f < at || f < 0 || f >= features.frames) return 0;
  return features.amplitude[f] ?? 0;
};

/**
 * Peak-hold envelope with exponential decay: max over a bounded lookback of
 * amplitude[frame-k] · 0.5^(k/halfLifeFrames). Punchy attack, smooth release —
 * closed form at every frame, no integration state.
 */
const peakEnv = (features: AudioFeatures | null, frame: number, at: number, halfLifeFrames: number): number => {
  const half = Math.max(1, halfLifeFrames);
  const lookback = Math.min(150, Math.ceil(half * 5));
  let env = 0;
  for (let k = 0; k <= lookback; k++) {
    const f = frame - k;
    if (f < 0 || f < at) break; // everything further back is silent too
    const v = ampAt(features, f, at) * Math.pow(0.5, k / half);
    if (v > env) env = v;
  }
  return env;
};

/** Lerp two #rrggbb (or #rgb) colors; returns `a` verbatim if either is not plain hex. */
const lerpHex = (a: string, b: string, t: number): string => {
  const expand = (h: string): string | null => {
    const m3 = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(h);
    if (m3) return `#${m3[1]}${m3[1]}${m3[2]}${m3[2]}${m3[3]}${m3[3]}`;
    return /^#[0-9a-f]{6}$/i.test(h) ? h : null;
  };
  const ha = expand(a);
  const hb = expand(b);
  if (!ha || !hb) return a;
  const p = clamp01(t);
  let out = '#';
  for (let c = 0; c < 3; c++) {
    const ca = parseInt(ha.slice(1 + c * 2, 3 + c * 2), 16);
    const cb = parseInt(hb.slice(1 + c * 2, 3 + c * 2), 16);
    out += Math.round(ca + (cb - ca) * p).toString(16).padStart(2, '0');
  }
  return out;
};

// ---------------------------------------------------------------------------
// SpectrumBars
// ---------------------------------------------------------------------------

export interface SpectrumBarsProps {
  /** Audio URL — a staticFile() path or a data: URI (same input as <AudioReactive>). */
  src: string;
  /** Composition frame at which the audio starts (like <Audio startFrom>). Default 0. */
  startFrom?: number;
  /** Number of bars = frequency bands (low → high, left → right). Default 16. */
  bars?: number;
  /** Frame the visual wakes up; earlier frames show the idle (zero-level) dots. Default 0. */
  at?: number;
  /** Rendered width in px. Default 640. */
  width?: number;
  /** Rendered height in px (includes the mirror reflection when enabled). Default 180. */
  height?: number;
  /** Gap between bars in px. Default 4. */
  gap?: number;
  /** Bar color at the low-frequency end. Default tokens.palette.accent. */
  fill?: string;
  /** Bar color at the high-frequency end; bars blend low → high. Both colors must be #rrggbb/#rgb hex for the blend, otherwise `fill` is used flat. Default tokens.palette.accentSoft. */
  fillEnd?: string;
  /** Draw the dimmed reflection below the baseline. Default true. */
  mirror?: boolean;
  style?: CSSProperties;
}

/**
 * Mirrored rounded spectrum bars — the music-channel staple. Zero config:
 *
 *   <SpectrumBars src={staticFile('track.wav')} />
 *
 * Bars are SVG rects with capsule corners, growing from a baseline with a
 * faded reflection below it; silent bands rest as dots so the idle state still
 * looks designed.
 */
export function SpectrumBars({
  src,
  startFrom = 0,
  bars = 16,
  at = 0,
  width = 640,
  height = 180,
  gap = 4,
  fill = tokens.palette.accent,
  fillEnd = tokens.palette.accentSoft,
  mirror = true,
  style,
}: SpectrumBarsProps) {
  const frame = useCurrentFrame();
  const n = Math.max(1, Math.round(bars));
  const features = useAudioFeatures(src, { startFrom, bands: n });

  const barW = (width - gap * (n - 1)) / n;
  if (!(barW > 0)) {
    throw new Error(`SpectrumBars: \`gap\`=${gap} leaves no room for ${n} bars in \`width\`=${width}.`);
  }

  const clamped = features ? Math.min(features.frames - 1, Math.max(0, frame)) : 0;
  const bandVals = features && frame >= at ? features.bands[clamped] ?? [] : [];

  const y0 = mirror ? height * 0.66 : height; // baseline the bars grow up from
  const maxH = Math.max(1, y0 - 2);
  const minH = Math.min(barW, maxH); // resting dot
  const mirrorScale = mirror ? Math.max(0, (height - y0 - 2) / maxH) : 0;

  const rects = [];
  for (let i = 0; i < n; i++) {
    const level = clamp01(bandVals[i] ?? 0) ** 0.75; // perceptual lift for quiet bands
    const h = minH + (maxH - minH) * level;
    const x = i * (barW + gap);
    const color = n === 1 ? fill : lerpHex(fill, fillEnd, i / (n - 1));
    rects.push(
      <rect
        key={`b${i}`}
        x={fmt(x)}
        y={fmt(y0 - h)}
        width={fmt(barW)}
        height={fmt(h)}
        rx={fmt(Math.min(barW, h) / 2)}
        fill={color}
      />,
    );
    const mh = h * mirrorScale;
    if (mirror && mh > 0.5) {
      rects.push(
        <rect
          key={`m${i}`}
          x={fmt(x)}
          y={fmt(y0 + 2)}
          width={fmt(barW)}
          height={fmt(mh)}
          rx={fmt(Math.min(barW, mh) / 2)}
          fill={color}
          opacity={0.3}
        />,
      );
    }
  }

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      aria-hidden
      style={{ display: 'block', ...style }}
    >
      {rects}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// WaveformLine
// ---------------------------------------------------------------------------

export interface WaveformLineProps {
  /** Audio URL — a staticFile() path or a data: URI (same input as <AudioReactive>). */
  src: string;
  /** Composition frame at which the audio starts (like <Audio startFrom>). Default 0. */
  startFrom?: number;
  /** Width of the sliding window in frames, centered on the current frame (half history, half lookahead). Default 48 (~1.6s at 30fps). */
  windowInFrames?: number;
  /** Frame the visual wakes up; earlier frames show a flat midline. Default 0. */
  at?: number;
  /** Rendered width in px. Default 640. */
  width?: number;
  /** Rendered height in px. Default 120. */
  height?: number;
  /** Line color. Default tokens.palette.accent. */
  stroke?: string;
  /** Line width in px. Default 3. */
  strokeWidth?: number;
  /** Draw the dimmed mirrored polyline below the midline. Default true. */
  mirror?: boolean;
  style?: CSSProperties;
}

/**
 * Scrolling loudness waveform — a polyline over a sliding window of the
 * per-frame amplitude table, centered on the current frame so upcoming hits
 * are visible before they land:
 *
 *   <WaveformLine src={staticFile('voiceover.wav')} />
 *
 * The window needs amplitude at MANY frames per render, which is why this
 * reads the whole feature table via useAudioFeatures() instead of the
 * single-frame <AudioReactive> render prop. Frames outside the clip (and
 * before `at`) read as silence.
 */
export function WaveformLine({
  src,
  startFrom = 0,
  windowInFrames = 48,
  at = 0,
  width = 640,
  height = 120,
  stroke = tokens.palette.accent,
  strokeWidth = 3,
  mirror = true,
  style,
}: WaveformLineProps) {
  const frame = useCurrentFrame();
  // bands: 8 = AudioReactive's default, so this shares one cached analysis run
  // with default <AudioReactive>/<WaveformLine>/<PulseRing> instances on the same src.
  const features = useAudioFeatures(src, { startFrom, bands: 8 });

  const w = Math.max(2, Math.round(windowInFrames));
  const mid = height / 2;
  const swing = Math.max(0, mid - strokeWidth); // peak deflection in px

  const top: string[] = [];
  const bottom: string[] = [];
  for (let i = 0; i < w; i++) {
    const f = frame - (w >> 1) + i;
    const a = clamp01(ampAt(features, f, at));
    const x = (i / (w - 1)) * width;
    top.push(`${fmt(x)},${fmt(mid - a * swing)}`);
    if (mirror) bottom.push(`${fmt(x)},${fmt(mid + a * swing)}`);
  }

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      aria-hidden
      style={{ display: 'block', ...style }}
    >
      {mirror ? (
        <polyline
          points={bottom.join(' ')}
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={0.3}
        />
      ) : null}
      <polyline
        points={top.join(' ')}
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// PulseRing
// ---------------------------------------------------------------------------

export interface PulseRingProps {
  /** Audio URL — a staticFile() path or a data: URI (same input as <AudioReactive>). */
  src: string;
  /** Composition frame at which the audio starts (like <Audio startFrom>). Default 0. */
  startFrom?: number;
  /** Number of concentric rings. Default 3. */
  rings?: number;
  /** Frame the visual wakes up; earlier frames show the faint resting rings. Default 0. */
  at?: number;
  /** Square box size in px. Default 240. */
  size?: number;
  /** Ring color. Default tokens.palette.accent. */
  color?: string;
  /** Frames for a loudness peak to decay to half strength (envelope release). Default 12 (~0.4s at 30fps). */
  decayFrames?: number;
  /** Radial growth at full level, as a fraction of each ring's base radius. Default 0.45. */
  gain?: number;
  style?: CSSProperties;
}

/**
 * Concentric rings pulsing on loudness — beat-reactive podcast/music badge:
 *
 *   <PulseRing src={staticFile('track.wav')} />
 *
 * Each ring reads a peak-hold envelope (exponential decay, closed-form bounded
 * lookback) a few frames later than the ring inside it, so beats visibly
 * ripple outward and then breathe back down. Radius pulses are vector
 * geometry — scaling circles is chunk-safe.
 */
export function PulseRing({
  src,
  startFrom = 0,
  rings = 3,
  at = 0,
  size = 240,
  color = tokens.palette.accent,
  decayFrames = 12,
  gain = 0.45,
  style,
}: PulseRingProps) {
  const frame = useCurrentFrame();
  // bands: 8 = AudioReactive's default, so this shares one cached analysis run
  // with default <AudioReactive>/<WaveformLine>/<PulseRing> instances on the same src.
  const features = useAudioFeatures(src, { startFrom, bands: 8 });

  const n = Math.max(1, Math.round(rings));
  const c = size / 2;
  const baseR = size * 0.16;
  const gapR = size * 0.11;
  const sw = Math.max(1.5, size * 0.016);
  const lag = Math.max(1, Math.round(Math.max(1, decayFrames) / 4)); // per-ring ripple delay

  const env0 = peakEnv(features, frame, at, decayFrames);
  const circles = [];
  for (let j = 0; j < n; j++) {
    const env = j === 0 ? env0 : peakEnv(features, frame - j * lag, at, decayFrames);
    const r = (baseR + gapR * j) * (1 + gain * env);
    const opacity = (0.9 - (n > 1 ? (0.55 * j) / (n - 1) : 0)) * (0.25 + 0.75 * env);
    circles.push(
      <circle
        key={j}
        cx={fmt(c)}
        cy={fmt(c)}
        r={fmt(r)}
        fill="none"
        stroke={color}
        strokeWidth={fmt(sw)}
        opacity={round3(opacity)}
      />,
    );
  }

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width={size}
      height={size}
      aria-hidden
      style={{ display: 'block', overflow: 'visible', ...style }}
    >
      <circle cx={fmt(c)} cy={fmt(c)} r={fmt(baseR * (0.42 + 0.35 * env0))} fill={color} opacity={0.9} />
      {circles}
    </svg>
  );
}
