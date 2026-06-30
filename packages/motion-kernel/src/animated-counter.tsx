import gsap from 'gsap';
import type { CSSProperties } from 'react';
import { useCurrentFrame } from '@motioncore/core';

export interface AnimatedCounterProps {
  from: number;
  to: number;
  durationInFrames: number;
  /** Maps the current numeric value to display text (e.g. currency, %, commas). */
  format?: (value: number) => string;
  /** GSAP ease name; default decelerates like a real counter, not a linear tick. */
  ease?: string;
  style?: CSSProperties;
}

/**
 * A number that animates from `from` to `to` with GSAP easing. Scalar components
 * use GSAP's easing engine directly (gsap.parseEase) rather than the DOM-mutating
 * useSeekedTimeline — the value is a pure, synchronous function of the frame, so
 * it renders correctly under the renderer's per-frame re-render with no state race.
 */
export function AnimatedCounter({ from, to, durationInFrames, format, ease = 'power1.out', style }: AnimatedCounterProps) {
  const frame = useCurrentFrame();
  const last = Math.max(1, durationInFrames - 1);
  const progress = Math.min(1, Math.max(0, frame / last));
  const easeFn = gsap.parseEase(ease) as (t: number) => number;
  const value = from + easeFn(progress) * (to - from);
  const text = format ? format(value) : String(Math.round(value));
  return <span style={{ fontVariantNumeric: 'tabular-nums', ...style }}>{text}</span>;
}
