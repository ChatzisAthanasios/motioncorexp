import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame, useVideoConfig, spring, measureSpring, Sfx } from '@motioncore/core';
import type { SpringConfig } from '@motioncore/core';

export interface PopProps {
  children: ReactNode;
  /** Frames to wait (relative to the enclosing Sequence) before the pop starts. */
  delayInFrames?: number;
  /** Frames until the spring settles. Default: the spring's natural settle time. */
  durationInFrames?: number;
  /** Rise distance in px (element springs up from this far below, overshooting). */
  y?: number;
  /**
   * Scale entrance start (e.g. 0.6 grows 0.6 → ~1.06 → 1). OFF by default and must
   * stay off for text: fractional transform scale on text breaks chunk continuity
   * (SPEC §11). Use only on icons, cards, images.
   */
  scaleFrom?: number;
  /** Spring feel. Default is the core bouncy spring (~10% overshoot); damping ≥ 26 removes the bounce. */
  config?: SpringConfig;
  /** One-shot SFX (staticFile path) fired at the pop's start frame — the "plop" every channel puts under entrances. */
  sfx?: string;
  sfxVolume?: number;
  style?: CSSProperties;
}

/**
 * Overshoot entrance: the element springs up (and optionally scales) past its resting
 * spot and settles — the Kurzgesagt/Infographics-Show emphasis vocabulary. Frame-pure
 * (closed-form spring, no GSAP), so it is safe on any render chunk. Opacity ramps over
 * the first few frames so the element doesn't flash in at full strength.
 */
export function Pop({
  children,
  delayInFrames = 0,
  durationInFrames,
  y = 28,
  scaleFrom,
  config,
  sfx,
  sfxVolume,
  style,
}: PopProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const dur = durationInFrames ?? measureSpring({ config, fps });
  const p = spring({ frame, fps, config, delay: delayInFrames, durationInFrames: dur });
  const local = frame - delayInFrames;
  const opacity = Math.min(1, Math.max(0, local / Math.min(6, dur)));

  const transforms = [`translateY(${(1 - p) * y}px)`];
  if (scaleFrom !== undefined) transforms.push(`scale(${scaleFrom + (1 - scaleFrom) * p})`);

  return (
    <div style={{ opacity, transform: transforms.join(' '), ...style }}>
      {sfx && <Sfx src={sfx} at={delayInFrames} volume={sfxVolume} />}
      {children}
    </div>
  );
}
