/**
 * Pose math for the Rig2D kit (Tier 4, IMPROVEMENTS.md P5a §5.1). A Pose is a
 * per-bone set of {rotate, dx, dy} OFFSETS from the bind (as-drawn) position;
 * pose-to-pose motion is resolved with the closed-form spring() from
 * @motioncore/core, evaluated independently at every frame — no integration
 * state, so any render chunk can evaluate any frame (SPEC §3.5). When a new cue
 * fires before the previous spring settles, the new transition starts from the
 * chain's value at that cue's frame, which is itself closed-form: one bounded
 * pass over the cue list, identical on every worker.
 *
 * Angles are DEGREES, clockwise in SVG screen space (y grows down). Offsets are
 * px in the bone's parent-local space.
 */
import { spring } from '@motioncore/core';
import type { SpringConfig } from '@motioncore/core';

export interface BonePose {
  /** Rotation offset in degrees (clockwise, SVG y-down) added to the bone's rest `rotate`. Default 0. */
  rotate?: number;
  /** Horizontal offset in px (parent-local space) added to the bone's pivot. Default 0. */
  dx?: number;
  /** Vertical offset in px (parent-local space, down-positive) added to the bone's pivot. Default 0. */
  dy?: number;
}

/**
 * A pose: per-bone offsets from the bind (as-drawn) position, keyed by bone
 * name. Omitted bones/channels mean 0 — the bind position — so interpolating
 * toward a pose that omits a bone returns that bone to rest.
 */
export type Pose = Record<string, BonePose>;

export interface PoseCue<T extends string = string> {
  /** Name of the pose (a key of the `poses` record) to spring toward. */
  pose: T;
  /** Frame (Sequence-relative) the transition starts. Pass cue('name') from @motioncore/core to key to audio cues. */
  at: number;
  /** Frames the transition takes to settle. Default: the transition spring's natural settle (~12 frames at 30fps). */
  durationInFrames?: number;
}

/**
 * Identity helper that pins the pose-name union, so `pose`/`cues[].pose` on
 * <Rig>/<Bean>/<Stick> autocomplete and typo-check:
 *
 *   const poses = definePoses({ rest: {}, wave: { wingR: { rotate: -140 } } });
 */
export function definePoses<T extends string>(poses: Record<T, Pose>): Record<T, Pose> {
  return poses;
}

export interface ResolvedBonePose {
  /** Degrees, clockwise (SVG y-down). */
  rotate: number;
  /** Px, parent-local. */
  dx: number;
  /** Px, parent-local, down-positive. */
  dy: number;
}

/**
 * The default pose-transition spring: effectively critically damped (zeta ≈ 1),
 * ~0.4s settle at 30fps, no overshoot — limbs ease into place without bounce.
 */
export const DEFAULT_RIG_TRANSITION: Required<SpringConfig> = { mass: 1, stiffness: 170, damping: 26 };

export interface ResolvePoseOptions {
  /** Current frame (Sequence-relative). */
  frame: number;
  fps: number;
  /** The pose library the cues address. */
  poses: Record<string, Pose>;
  /** Pose schedule. Sorted defensively by `at`; the first cue's pose is held before its `at`. */
  cues: ReadonlyArray<PoseCue<string>>;
  /** Spring for pose-to-pose transitions. Default DEFAULT_RIG_TRANSITION (no overshoot). */
  transition?: SpringConfig;
}

/**
 * Resolve the pose chain at one frame. Frame-pure: a single pass over the cues
 * with `at <= frame`, where each transition starts from the previous chain
 * value evaluated at the transition's own start frame. Frames before the first
 * cue hold the first cue's pose; frames after the last transition settle on the
 * last cue's pose.
 */
export function resolvePoseAt(opts: ResolvePoseOptions): Record<string, ResolvedBonePose> {
  const { frame, fps, poses, transition } = opts;
  const config = transition ?? DEFAULT_RIG_TRANSITION;
  const sorted = [...opts.cues].sort((a, b) => a.at - b.at);

  const out: Record<string, ResolvedBonePose> = {};
  const firstCue = sorted[0];
  if (!firstCue) return out;

  const names = new Set<string>();
  for (const c of sorted) {
    if (typeof c.at !== 'number' || !Number.isFinite(c.at)) {
      throw new Error(`Rig: cue for pose "${c.pose}" needs a finite \`at\` frame (got ${c.at}).`);
    }
    const p = poses[c.pose];
    if (!p) {
      const known = Object.keys(poses).join(', ') || '(none)';
      throw new Error(`Rig: cue pose "${c.pose}" is not defined in \`poses\`. Known poses: ${known}.`);
    }
    for (const bone of Object.keys(p)) names.add(bone);
  }

  const first = poses[firstCue.pose] ?? {};
  for (const bone of names) {
    const f = first[bone];
    let rotate = f?.rotate ?? 0;
    let dx = f?.dx ?? 0;
    let dy = f?.dy ?? 0;
    for (let i = 1; i < sorted.length; i++) {
      const c = sorted[i]!;
      if (c.at > frame) break;
      const target = (poses[c.pose] ?? {})[bone];
      const tr = target?.rotate ?? 0;
      const tx = target?.dx ?? 0;
      const ty = target?.dy ?? 0;
      // If the NEXT cue has also fired, this transition only runs until that
      // cue takes over (the handoff captures the in-flight value; closed form).
      const next = sorted[i + 1];
      const evalFrame = next && next.at <= frame ? next.at : frame;
      const p = spring({ frame: evalFrame - c.at, fps, config, durationInFrames: c.durationInFrames });
      rotate += (tr - rotate) * p;
      dx += (tx - dx) * p;
      dy += (ty - dy) * p;
    }
    out[bone] = { rotate, dx, dy };
  }
  return out;
}

/** Resolve a single static pose (no cues) to per-bone values. */
export function resolveStaticPose(pose: Pose): Record<string, ResolvedBonePose> {
  const out: Record<string, ResolvedBonePose> = {};
  for (const [bone, v] of Object.entries(pose)) {
    out[bone] = { rotate: v.rotate ?? 0, dx: v.dx ?? 0, dy: v.dy ?? 0 };
  }
  return out;
}

/** Byte-stable attribute rounding (3 decimals, `-0` normalized to 0). */
export function round3(v: number): number {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
}
