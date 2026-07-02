/**
 * Frame-pure damped spring (closed form — no per-frame integration state, so any
 * frame can be evaluated independently on any render chunk; SPEC §3.5). This is
 * the "alive" motion primitive: the default config overshoots ~10% and settles,
 * which is the near-universal entrance vocabulary of top motion-graphics channels.
 *
 *   const p = spring({ frame, fps });                       // 0 → ~1.1 → 1
 *   const x = spring({ frame, fps, from: -40, to: 0 });     // px
 *
 * Pass `damping: 26` (or more) for a critically-damped, no-overshoot settle —
 * that is what <TransitionSeries>'s springTiming() uses by default.
 *
 * Determinism note: springs overshoot past 1, so a spring-driven transform:scale()
 * on TEXT is doubly forbidden (fractional text scale breaks chunk continuity).
 * Drive translate/opacity/width with springs; scale only non-text content.
 */

export interface SpringConfig {
  mass?: number;
  stiffness?: number;
  damping?: number;
}

const DEFAULTS: Required<SpringConfig> = { mass: 1, stiffness: 100, damping: 12 };

/** Displacement of a unit spring (0→1) at time t seconds. Closed form, deterministic. */
function springValue(t: number, { mass, stiffness, damping }: Required<SpringConfig>): number {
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
  const c1 = b / (b - a);
  const c2 = -a / (b - a);
  return 1 - (c1 * Math.exp(a * t) + c2 * Math.exp(b * t));
}

/** Seconds until the spring's envelope decays below 0.5% (i.e. visually at rest). */
function settleSeconds(config: Required<SpringConfig>): number {
  const w0 = Math.sqrt(config.stiffness / config.mass);
  const zeta = config.damping / (2 * Math.sqrt(config.stiffness * config.mass));
  const decay = Math.max(0.0001, zeta * w0);
  return -Math.log(0.005) / decay;
}

/**
 * Frames until the spring is visually at rest at `fps`, capped at 3 seconds
 * (a spring that takes longer than that to settle is a config bug, not a look).
 * Use it to size a <Sequence> around a spring-driven entrance.
 */
export function measureSpring({ config, fps }: { config?: SpringConfig; fps: number }): number {
  const c = { ...DEFAULTS, ...config };
  return Math.max(1, Math.min(Math.round(settleSeconds(c) * fps), Math.round(fps * 3)));
}

export interface SpringOptions {
  frame: number;
  fps: number;
  config?: SpringConfig;
  /** Frames to wait before the spring starts. Default 0. */
  delay?: number;
  /** Stretch/compress time so the spring settles in exactly this many frames. */
  durationInFrames?: number;
  /** Output range start. Default 0. */
  from?: number;
  /** Output range end. Default 1. */
  to?: number;
}

/** Sample the spring at `frame`. Frame-pure; safe on any render chunk. */
export function spring({ frame, fps, config, delay = 0, durationInFrames, from = 0, to = 1 }: SpringOptions): number {
  const c = { ...DEFAULTS, ...config };
  let t = (frame - delay) / fps;
  if (t <= 0) return from;
  if (durationInFrames !== undefined && durationInFrames > 0) {
    t *= settleSeconds(c) / (durationInFrames / fps);
  }
  return from + (to - from) * springValue(t, c);
}
