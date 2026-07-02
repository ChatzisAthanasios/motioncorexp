import gsap from 'gsap';
import { useRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useVideoConfig, Sfx } from '@motioncore/core';
import { useSeekedTimeline } from './use-seeked-timeline';
import { tokens } from './tokens';

export interface FadeInProps {
  children: ReactNode;
  /** Length of the fade itself (frames). Defaults to the `standard` token. */
  durationInFrames?: number;
  /** Frames to wait (relative to the enclosing Sequence) before the fade starts. */
  delayInFrames?: number;
  /** Vertical rise distance in px (element starts this far below its resting spot). */
  y?: number;
  ease?: string;
  /** One-shot SFX (staticFile path) fired when the fade starts. */
  sfx?: string;
  sfxVolume?: number;
  style?: CSSProperties;
}

/**
 * Entrance primitive: fade + rise. Uses set()+to() (not from()) so the element is
 * reliably hidden before its delay elapses and the start state is deterministic.
 * A small but high-ROI addition to the Phase 1 set so promos are expressible
 * without any raw interpolate().
 */
export function FadeIn({ children, durationInFrames, delayInFrames = 0, y = 24, ease = tokens.easing.entrance, sfx, sfxVolume, style }: FadeInProps) {
  const { fps } = useVideoConfig();
  const ref = useRef<HTMLDivElement>(null);
  const durationSec = (durationInFrames ?? Math.round(tokens.durations.standard * fps)) / fps;
  const delaySec = delayInFrames / fps;

  useSeekedTimeline(
    (tl) => {
      const el = ref.current;
      if (!el) return;
      gsap.set(el, { opacity: 0, y });
      tl.to(el, { opacity: 1, y: 0, duration: durationSec, ease }, delaySec);
    },
    [durationSec, delaySec, y, ease],
  );

  return (
    <div ref={ref} style={style}>
      {sfx && <Sfx src={sfx} at={delayInFrames} volume={sfxVolume} />}
      {children}
    </div>
  );
}
