import type { CSSProperties } from 'react';
import { useCurrentFrame, random } from '@motioncore/core';
import { tokens } from './tokens';

export interface GlitchTextProps {
  /** The text. A plain string — slices are copies of the same glyph run. */
  children: string;
  /** Frame the glitch burst starts (relative to the enclosing Sequence). Default 0. */
  at?: number;
  /** Burst length in frames; after it the clean text remains. Default 18. */
  durationInFrames?: number;
  /** Horizontal displacement scale, in px. Default 10. */
  intensity?: number;
  /** Horizontal slice count. Default 6. */
  slices?: number;
  /** Frames per glitch state — offsets re-roll every tick (2 ≈ 15 states/s at 30fps). Default 2. */
  tickFrames?: number;
  /** Vary to decorrelate multiple glitches in one scene. Default 'glitch'. */
  seed?: string | number;
  /** RGB-split fringe offset in px. 0 disables. Default 2. */
  rgbSplit?: number;
  color?: string;
  fontSize?: number;
  fontWeight?: number;
  fontFamily?: string;
  style?: CSSProperties;
}

/**
 * Deterministic glitch text (Tier 2) — the digital-distortion title treatment,
 * built without any text scaling (fractional transform:scale() on text breaks
 * chunk continuity): horizontal clip-path slices of the SAME glyph run are
 * translated by seeded offsets that re-roll every `tickFrames`, over a magenta/
 * cyan RGB split. Every value comes from random(seed:tick:…), so any frame
 * renders identically on any chunk. Some ticks roll "clean" on purpose — real
 * glitches breathe.
 *
 *   <GlitchText at={cue('drop')} fontSize={72}>SYSTEM ERROR</GlitchText>
 */
export function GlitchText({
  children,
  at = 0,
  durationInFrames = 18,
  intensity = 10,
  slices = 6,
  tickFrames = 2,
  seed = 'glitch',
  rgbSplit = 2,
  color = tokens.palette.paper,
  fontSize = tokens.typeScale.headline,
  fontWeight = tokens.fontWeights.bold,
  fontFamily = 'Inter, sans-serif',
  style,
}: GlitchTextProps) {
  const frame = useCurrentFrame();

  const textStyle: CSSProperties = {
    color,
    fontSize,
    fontWeight,
    fontFamily,
    whiteSpace: 'pre',
    lineHeight: 1.15,
  };

  const active = frame >= at && frame < at + durationInFrames;
  if (!active) {
    return (
      <div style={{ position: 'relative', display: 'inline-block', ...textStyle, ...style }}>{children}</div>
    );
  }

  const tick = Math.floor((frame - at) / Math.max(1, tickFrames));
  const r = (k: string): number => random(`${seed}:${tick}:${k}`);
  // Ramp the violence down over the burst so it resolves instead of stopping dead.
  const decay = 1 - (frame - at) / durationInFrames;
  const amp = intensity * (0.35 + 0.65 * decay);
  // ~1 in 4 ticks is clean — the flicker that sells the effect.
  const clean = r('clean') < 0.25;

  const sliceEls = Array.from({ length: slices }, (_, i) => {
    const top = (i / slices) * 100;
    const bottom = 100 - ((i + 1) / slices) * 100;
    const dx = clean ? 0 : (r(`x${i}`) - 0.5) * 2 * amp * (r(`on${i}`) < 0.6 ? 1 : 0);
    return (
      <div
        key={i}
        aria-hidden
        style={{
          position: 'absolute',
          inset: 0,
          clipPath: `inset(${top}% 0 ${bottom}% 0)`,
          transform: `translateX(${dx.toFixed(2)}px)`,
          ...textStyle,
        }}
      >
        {children}
      </div>
    );
  });

  const split = clean ? 0 : rgbSplit;

  return (
    <div style={{ position: 'relative', display: 'inline-block', ...textStyle, ...style }}>
      {/* Invisible copy holds the layout box. */}
      <div style={{ visibility: 'hidden' }}>{children}</div>
      {split > 0 && (
        <div aria-hidden style={{ position: 'absolute', inset: 0, ...textStyle, color: '#ff2ba6', transform: `translateX(${-split}px)`, opacity: 0.8, mixBlendMode: 'screen' }}>
          {children}
        </div>
      )}
      {split > 0 && (
        <div aria-hidden style={{ position: 'absolute', inset: 0, ...textStyle, color: '#22e6ff', transform: `translateX(${split}px)`, opacity: 0.8, mixBlendMode: 'screen' }}>
          {children}
        </div>
      )}
      {sliceEls}
    </div>
  );
}
