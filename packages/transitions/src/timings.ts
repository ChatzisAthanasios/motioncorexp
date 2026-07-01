// Transition timings (SPEC-EDITORIAL §B.1). A timing maps a frame within a transition
// to a progress in [0,1] (springs may briefly overshoot), and reports its own duration
// so <TransitionSeries> can lay scenes out with the correct overlap. All frame-pure.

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

export interface SpringConfig {
  mass?: number;
  stiffness?: number;
  damping?: number;
}

/** Closed-form spring displacement from 0→1 at time t (seconds). Deterministic. */
function springValue(t: number, { mass = 1, stiffness = 100, damping = 26 }: SpringConfig): number {
  if (t <= 0) return 0;
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
  }
  if (zeta === 1) {
    return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  }
  // Overdamped.
  const wd = w0 * Math.sqrt(zeta * zeta - 1);
  const a = -zeta * w0 + wd;
  const b = -zeta * w0 - wd;
  const c1 = (b) / (b - a);
  const c2 = -(a) / (b - a);
  return 1 - (c1 * Math.exp(a * t) + c2 * Math.exp(b * t));
}

/**
 * Spring-driven transition. If `durationInFrames` is omitted, it is derived from the
 * settle time of the spring at the composition fps (so the transition ends when the
 * spring has essentially come to rest).
 */
export function springTiming(opts: { config?: SpringConfig; durationInFrames?: number } = {}): TransitionTiming {
  const config = opts.config ?? {};
  const settleFrames = (fps: number): number => {
    if (opts.durationInFrames) return Math.max(1, Math.round(opts.durationInFrames));
    const { mass = 1, stiffness = 100, damping = 26 } = config;
    const w0 = Math.sqrt(stiffness / mass);
    const zeta = damping / (2 * Math.sqrt(stiffness * mass));
    const decay = Math.max(0.0001, zeta * w0);
    const tSettle = -Math.log(0.005) / decay; // envelope below 0.5%
    return Math.max(1, Math.min(Math.round(tSettle * fps), Math.round(fps * 3)));
  };
  return {
    getDurationInFrames: (fps) => settleFrames(fps),
    getProgress: (f, fps) => {
      const dur = settleFrames(fps);
      // Sample the spring across [0, dur] in real seconds so it reaches ~1 by the end.
      const t = (f / dur) * (dur / fps);
      return springValue(t, config);
    },
  };
}
