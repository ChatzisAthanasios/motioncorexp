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
}
export const SequenceContext = createContext<SequenceContextValue | null>(null);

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
