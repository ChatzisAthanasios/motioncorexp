/**
 * Seeded idle layer for the Rig2D kit (Tier 4, IMPROVEMENTS.md P5a §5.1) — the
 * "alive at rest" signals every character channel relies on: breathing bob,
 * blinks, and eye-dart saccades. Every signal is a closed-form function of
 * (frame, seed): schedules are slot-based — time is cut into fixed windows and
 * each window's event (blink instant, gaze target) is derived from
 * random(`${seed}:kind:${slot}`) — so any chunk evaluates any frame with zero
 * cross-frame state (SPEC §3.5; Math.random is forbidden).
 */
import { random } from '@motioncore/core';

const TAU = Math.PI * 2;
const smooth = (t: number): number => t * t * (3 - 2 * t);
const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;

export interface IdleState {
  /** Vertical breathing offset in px (negative = up), sinusoidal. */
  breatheDy: number;
  /** Eyelid closure: 0 = open, 1 = fully closed. */
  blink: number;
  /** Pupil offset in px (gaze saccades). */
  pupilDx: number;
  /** Pupil offset in px, down-positive. */
  pupilDy: number;
}

export interface IdleTuning {
  /** Breathing bob amplitude in px. Default 2.5. */
  breatheAmplitudePx?: number;
  /** Breathing period in seconds. Default 3.4. */
  breathePeriodSec?: number;
  /** Length of one blink window in seconds (≤ one blink per window; ~14% of windows skip). Default 3.8. */
  blinkEverySec?: number;
  /** Length of one blink (close + open) in seconds. Default 0.22. */
  blinkDurationSec?: number;
  /** Length of one gaze window in seconds (the pupil re-targets each window). Default 1.9. */
  dartEverySec?: number;
  /** Max pupil offset in px. Default 3. */
  dartRadiusPx?: number;
}

export interface IdleOptions extends IdleTuning {
  fps: number;
  /** Seeds all idle schedules. Vary to decorrelate characters in one scene. Default 'rig'. */
  seed?: string | number;
}

const DEFAULTS: Required<IdleTuning> = {
  breatheAmplitudePx: 2.5,
  breathePeriodSec: 3.4,
  blinkEverySec: 3.8,
  blinkDurationSec: 0.22,
  dartEverySec: 1.9,
  dartRadiusPx: 3,
};

/** Breathing dy in px at `frame` — a seeded-phase sinusoid (negative = chest up). */
export function breatheAt(frame: number, opts: IdleOptions): number {
  const { fps, seed = 'rig' } = opts;
  const amp = opts.breatheAmplitudePx ?? DEFAULTS.breatheAmplitudePx;
  const period = Math.max(0.25, opts.breathePeriodSec ?? DEFAULTS.breathePeriodSec);
  const phase = random(`${seed}:breathe`) * TAU;
  return -amp * Math.sin((TAU * (frame / fps)) / period + phase);
}

/** Eyelid closure (0 open → 1 closed) at `frame` — seeded per-window blink schedule. */
export function blinkAt(frame: number, opts: IdleOptions): number {
  const { fps, seed = 'rig' } = opts;
  const every = Math.max(0.5, opts.blinkEverySec ?? DEFAULTS.blinkEverySec);
  const dur = Math.min(opts.blinkDurationSec ?? DEFAULTS.blinkDurationSec, every);
  const t = frame / fps;
  if (t < 0) return 0;
  const k = Math.floor(t / every);
  if (random(`${seed}:blink:${k}:go`) > 0.86) return 0; // some windows skip — organic cadence
  const offset = random(`${seed}:blink:${k}:at`) * (every - dur); // never spans a window edge
  const u = (t - k * every - offset) / dur;
  if (u <= 0 || u >= 1) return 0;
  // Close fast (40% of the blink), open slower (60%).
  return u < 0.4 ? smooth(u / 0.4) : smooth(1 - (u - 0.4) / 0.6);
}

function dartTarget(seed: string | number, k: number, radius: number): { dx: number; dy: number } {
  // Window 0 and ~40% of windows look dead ahead — characters mostly face camera.
  if (k <= 0 || random(`${seed}:dart:${k}:c`) < 0.4) return { dx: 0, dy: 0 };
  return {
    dx: (random(`${seed}:dart:${k}:x`) - 0.5) * 2 * radius,
    dy: (random(`${seed}:dart:${k}:y`) - 0.5) * 2 * radius * 0.6,
  };
}

/** Pupil offset in px at `frame` — seeded gaze targets with a quick (~0.12s) eased saccade between them. */
export function dartAt(frame: number, opts: IdleOptions): { dx: number; dy: number } {
  const { fps, seed = 'rig' } = opts;
  const every = Math.max(0.4, opts.dartEverySec ?? DEFAULTS.dartEverySec);
  const radius = opts.dartRadiusPx ?? DEFAULTS.dartRadiusPx;
  const t = Math.max(0, frame / fps);
  const k = Math.floor(t / every);
  const target = dartTarget(seed, k, radius);
  const easeSec = Math.min(0.12, every / 4);
  const local = t - k * every;
  if (k === 0 || local >= easeSec) return target;
  const prev = dartTarget(seed, k - 1, radius); // previous window is re-derivable — no carried state
  const p = easeOutCubic(local / easeSec);
  return { dx: prev.dx + (target.dx - prev.dx) * p, dy: prev.dy + (target.dy - prev.dy) * p };
}

/** All idle channels at `frame`. What <Rig> computes and serves via useRigIdle(). */
export function idleAt(frame: number, opts: IdleOptions): IdleState {
  const { dx, dy } = dartAt(frame, opts);
  return { breatheDy: breatheAt(frame, opts), blink: blinkAt(frame, opts), pupilDx: dx, pupilDy: dy };
}

/** The statue state — what useRigIdle() returns when <Rig idle={false}>. */
export const IDLE_ZERO: IdleState = Object.freeze({ breatheDy: 0, blink: 0, pupilDx: 0, pupilDy: 0 });
