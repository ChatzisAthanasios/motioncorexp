import { createContext, useContext } from 'react';

export interface VideoConfig {
  fps: number;
  width: number;
  height: number;
  durationInFrames: number;
}

export const FrameContext = createContext<number>(0);
export const VideoConfigContext = createContext<VideoConfig | null>(null);

export interface SequenceContextValue {
  cumulatedFrom: number;
  /** Duration of the nearest enclosing <Sequence>, so children (e.g. <Audio>) can
   *  bound their active window without a separate prop. See SPEC-EDITORIAL §A.1. */
  durationInFrames: number;
}
export const SequenceContext = createContext<SequenceContextValue | null>(null);

/**
 * Extra frames added to nested <Audio> start times WITHOUT moving visuals. This is
 * how <TransitionSeries> keeps narration sequential across a transition overlap (the
 * audio-stacking gotcha, SPEC-EDITORIAL §3.5): scenes overlap visually, but their
 * audio is offset so it doesn't double. Accumulates through nesting.
 */
export const AudioOffsetContext = createContext<number>(0);

/**
 * True when the subtree sits inside a <Loop times={Infinity}> (accumulates through
 * nesting: a finite loop inside an infinite one is still unbounded). <Audio> reads
 * this to warn about unbounded manifest growth — every loop iteration registers a
 * separate manifest entry (one ffmpeg input each). Internal: not exported from the
 * package index.
 */
export const InsideInfiniteLoopContext = createContext<boolean>(false);

/**
 * The current frame, relative to the nearest enclosing <Sequence>. Pure: reads
 * only from React context, never from a clock. See SPEC §4.1.
 */
export function useCurrentFrame(): number {
  const frame = useContext(FrameContext);
  const seq = useContext(SequenceContext);
  return frame - (seq?.cumulatedFrom ?? 0);
}

export function useVideoConfig(): VideoConfig {
  const cfg = useContext(VideoConfigContext);
  if (!cfg) {
    throw new Error('useVideoConfig() must be called inside a registered composition.');
  }
  return cfg;
}
