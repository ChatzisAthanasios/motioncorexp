import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame, useVideoConfig, random } from '@motioncore/core';
import { tokens } from './tokens';

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
// Ease-out-back-ish (small overshoot), deterministic.
const easeOut = (t: number): number => 1 - Math.pow(1 - t, 3);

export interface KineticWord {
  text: string;
  /** Optional word-timing (ms) — reveal fires at fromMs instead of by stagger. */
  fromMs?: number;
  toMs?: number;
}

export interface KineticTextProps {
  /** Words to reveal — plain strings or timed tokens (e.g. caption.tokens). */
  words: Array<string | KineticWord>;
  /** Frames between successive word reveals when words are untimed. Default 2. */
  stagger?: number;
  /** Rise distance (px) each word travels up as it appears. Default 18. */
  y?: number;
  /** Frames each word takes to settle. Default 10. */
  revealInFrames?: number;
  style?: CSSProperties;
  wordStyle?: CSSProperties;
}

/**
 * Word-by-word reveal (SPEC-EDITORIAL §B.2). Feed it caption tokens and each word
 * pops up as it is spoken; feed it plain strings and they stagger in. Premium by
 * default — a rise + fade with a soft overshoot, driven purely by the frame.
 */
export function KineticText({ words, stagger = 2, y = 18, revealInFrames = 10, style, wordStyle }: KineticTextProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  return (
    <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: '0 0.28em', ...style }}>
      {words.map((w, i) => {
        const word = typeof w === 'string' ? { text: w } : w;
        const startFrame = word.fromMs != null ? (word.fromMs / 1000) * fps : i * stagger;
        const p = clamp01((frame - startFrame) / revealInFrames);
        const e = easeOut(p);
        const ws: CSSProperties = {
          display: 'inline-block',
          opacity: e,
          transform: `translateY(${((1 - e) * y).toFixed(3)}px)`,
          // NB: no willChange here — promoting animated TEXT to a composited layer
          // makes its raster non-deterministic across parallel render chunks (§11).
          // (It's fine on image layers like KenBurnsImage.)
          ...wordStyle,
        };
        return (
          <span key={i} style={ws}>
            {word.text}
          </span>
        );
      })}
    </span>
  );
}

export interface HighlighterProps {
  children: ReactNode;
  /** Swipe color. Default tokens.palette.mint. */
  color?: string;
  /** Frame (or cue-resolved frame) the swipe starts at. Default 0. */
  at?: number;
  /** Frames the swipe takes. Default 12. */
  durationInFrames?: number;
  /** Quantize the frame to this fps for the Vox hand-made stutter (still deterministic). */
  stepFps?: number;
  style?: CSSProperties;
}

/**
 * The Vox marker-swipe (SPEC-EDITORIAL §B.2): an animated brush behind the text that
 * wipes on left→right (scaleX 0→1). Optional `stepFps` quantizes the frame so the
 * swipe advances in hand-made steps rather than smoothly — fully deterministic.
 */
export function Highlighter({ children, color = tokens.palette.mint, at = 0, durationInFrames = 12, stepFps, style }: HighlighterProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const q = stepFps && stepFps > 0 ? Math.floor(frame / (fps / stepFps)) * (fps / stepFps) : frame;
  const p = clamp01((q - at) / durationInFrames);
  return (
    <span style={{ position: 'relative', display: 'inline-block', ...style }}>
      <span
        aria-hidden
        style={{
          position: 'absolute',
          left: '-0.1em',
          // Animate WIDTH, not scaleX — a growing solid box rasters deterministically
          // across parallel render contexts; a fractional transform can not (§11).
          width: `calc((100% + 0.2em) * ${p})`,
          top: '0.1em',
          bottom: '0.05em',
          background: color,
          borderRadius: 4,
          zIndex: 0,
          overflow: 'hidden',
        }}
      />
      <span style={{ position: 'relative', zIndex: 1 }}>{children}</span>
    </span>
  );
}

export interface EmphasisProps {
  children: ReactNode;
  /** Frame (or cue-resolved frame) the emphasis fires at. Default 0. */
  at?: number;
  /** Peak scale. Default 1.18. */
  scale?: number;
  /** Accent color applied at the peak. Default tokens.palette.accent. */
  color?: string;
  style?: CSSProperties;
}

/**
 * A punchy word emphasis on a cue (SPEC-EDITORIAL §B.2): a quick scale + color pop
 * that settles. `<Emphasis at={cue('doubled')}>doubled</Emphasis>`.
 */
export function Emphasis({ children, at = 0, scale = 1.18, color = tokens.palette.accent, style }: EmphasisProps) {
  const frame = useCurrentFrame();
  const local = frame - at;
  // Pop up over 6 frames, settle back over 10; a smooth deterministic bump.
  const up = clamp01(local / 6);
  const down = clamp01((local - 6) / 10);
  const bump = local < 0 ? 0 : easeOut(up) * (1 - 0.6 * easeOut(down));
  // Convey emphasis with a translateY bounce + color/weight, NOT scale: fractional
  // scale() on text re-rasters glyphs non-deterministically across parallel chunks,
  // whereas translate/opacity/color do not (§11). `scale` sets the bounce height.
  const rise = -(scale - 1) * 40 * bump;
  return (
    <span
      style={{
        display: 'inline-block',
        transform: `translateY(${rise.toFixed(3)}px)`,
        color: bump > 0.15 ? color : undefined,
        fontWeight: bump > 0.15 ? 800 : 700,
        ...style,
      }}
    >
      {children}
    </span>
  );
}

export interface JitterTextProps {
  children: ReactNode;
  /** Seed for the deterministic per-frame jitter. */
  seed?: string;
  /** Max offset in px. Default 1.2. */
  amount?: number;
  style?: CSSProperties;
}

/** Subtle deterministic hand-made jitter (uses core random, never Math.random). */
export function JitterText({ children, seed = 'jitter', amount = 1.2, style }: JitterTextProps) {
  const frame = useCurrentFrame();
  const dx = (random(`${seed}-x-${frame}`) - 0.5) * 2 * amount;
  const dy = (random(`${seed}-y-${frame}`) - 0.5) * 2 * amount;
  return <span style={{ display: 'inline-block', transform: `translate(${dx}px, ${dy}px)`, ...style }}>{children}</span>;
}
