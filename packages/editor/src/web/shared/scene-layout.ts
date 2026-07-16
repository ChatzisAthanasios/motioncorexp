/**
 * Pure scene-layout math (SPEC-EDITOR §C5), shared by the SceneStack runtime, the
 * timeline UI, and the thumbnail service — one source of truth for the overlap
 * arithmetic so `render`, preview, and clip geometry can never disagree.
 *
 * Semantics mirror @motioncore/transitions' TransitionSeries: a transition of
 * duration D overlaps the two scenes it sits between by D frames, so
 * total = Σ scene durations − Σ transition durations. A scene's `transition` field
 * describes the transition INTO THE NEXT scene; a transition on the last scene is
 * ignored.
 */

export const TRANSITION_TYPES = [
  'fade',
  'slide',
  'wipe',
  'clockWipe',
  'whipPan',
  'morph',
  'filmBurn',
  'lightLeak',
] as const;

export type TransitionType = (typeof TRANSITION_TYPES)[number];

export interface SceneTimingLike {
  durationInFrames: number;
  transition?: { type: string; durationInFrames: number } | null;
}

export interface SceneSpan {
  start: number;
  end: number;
}

/** Absolute [start, end) frame window per scene, with transition overlaps applied. */
export function sceneLayout(scenes: readonly SceneTimingLike[]): SceneSpan[] {
  const layout: SceneSpan[] = [];
  let prevEnd = 0;
  scenes.forEach((sc, i) => {
    const prev = scenes[i - 1];
    const overlap = i === 0 ? 0 : Math.max(0, prev?.transition?.durationInFrames ?? 0);
    const start = i === 0 ? 0 : prevEnd - overlap;
    const end = start + Math.max(1, sc.durationInFrames);
    layout.push({ start, end });
    prevEnd = end;
  });
  return layout;
}

/** Composition duration for a scene list — feed this to registerComposition. */
export function totalDuration(scenes: readonly SceneTimingLike[]): number {
  const layout = sceneLayout(scenes);
  return layout.length === 0 ? 1 : (layout[layout.length - 1]?.end ?? 1);
}
