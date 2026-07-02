// Transition timings (SPEC-EDITORIAL §B.1). A timing maps a frame within a transition
// to a progress in [0,1] (springs may briefly overshoot), and reports its own duration
// so <TransitionSeries> can lay scenes out with the correct overlap. All frame-pure.
import { spring, measureSpring, type SpringConfig } from '@motioncore/core';

export type { SpringConfig };

export interface TransitionTiming {
  /** Transition length in frames (may depend on fps for springs). */
  getDurationInFrames: (fps: number) => number;
  /** Progress at `frameInTransition` (0 at start → 1 at end; springs can overshoot). */
  getProgress: (frameInTransition: number, fps: number) => number;
}

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

/** Constant-rate transition over `durationInFrames`. */
export function linearTiming({ durationInFrames }: { durationInFrames: number }): TransitionTiming {
  const dur = Math.max(1, Math.round(durationInFrames));
  return {
    getDurationInFrames: () => dur,
    getProgress: (f) => clamp01(f / dur),
  };
}

/**
 * Spring-driven transition. If `durationInFrames` is omitted, it is derived from the
 * settle time of the spring at the composition fps (so the transition ends when the
 * spring has essentially come to rest). Solver lives in @motioncore/core `spring()`;
 * transitions default to damping 26 (settle without overshoot) vs core's bouncy 12.
 */
export function springTiming(opts: { config?: SpringConfig; durationInFrames?: number } = {}): TransitionTiming {
  const config: SpringConfig = { mass: 1, stiffness: 100, damping: 26, ...opts.config };
  const settleFrames = (fps: number): number => {
    if (opts.durationInFrames) return Math.max(1, Math.round(opts.durationInFrames));
    return measureSpring({ config, fps });
  };
  return {
    getDurationInFrames: (fps) => settleFrames(fps),
    getProgress: (f, fps) => spring({ frame: f, fps, config }),
  };
}
