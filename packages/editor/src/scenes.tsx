import type { ComponentType } from 'react';
import { Sequence } from '@motioncore/core';
import {
  TransitionSeries,
  linearTiming,
  fade,
  slide,
  wipe,
  clockWipe,
  whipPan,
  morph,
  filmBurn,
  lightLeak,
} from '@motioncore/transitions';
import {
  sceneLayout,
  totalDuration,
  TRANSITION_TYPES,
  type TransitionType,
} from './web/shared/scene-layout';

/**
 * The editor scene convention (SPEC-EDITOR §C2) — plain motioncore code, new package
 * only (INV-1). `defineScenes` takes a LITERAL array so the editor server can parse
 * and rewrite it mechanically: drag-reorder = move an array element, trim = change one
 * integer literal. `SceneStack` renders the array through @motioncore/transitions'
 * TransitionSeries, so playback/render semantics are the existing, continuity-tested
 * ones. Rules the parser enforces (violations demote to view-only): array literal,
 * object literals, literal `id`/`durationInFrames`, `component` an imported
 * identifier, `transition.type` one of TRANSITION_TYPES.
 */

export { TRANSITION_TYPES };
export type { TransitionType };

export interface SceneTransition {
  type: TransitionType;
  durationInFrames: number;
}

export interface SceneDef {
  /** Unique, stable id — the editor keys prompts, thumbnails, and sessions by it. */
  id: string;
  /** Display name on the timeline. Defaults to the id. */
  title?: string;
  component: ComponentType<Record<string, never>>;
  durationInFrames: number;
  /** Transition INTO THE NEXT scene (ignored on the last scene). */
  transition?: SceneTransition;
}

export function defineScenes<const T extends readonly SceneDef[]>(scenes: T): T {
  return scenes;
}

export { sceneLayout, totalDuration };

const PRESENTATIONS: Record<TransitionType, () => ReturnType<typeof fade>> = {
  fade,
  slide: () => slide(),
  wipe: () => wipe(),
  clockWipe,
  whipPan: () => whipPan(),
  morph,
  filmBurn,
  lightLeak,
};

/**
 * Renders a defineScenes array. Deliberately thin: all timing math lives in
 * sceneLayout/TransitionSeries so `motioncore render`, the editor preview, and the
 * timeline geometry agree frame-for-frame.
 *
 * No-transition fast path: bare `<Sequence>` stacking, byte-exact with hand-written
 * scene code. TransitionSeries wraps each scene in a `zIndex: i` div, which promotes
 * scenes onto separate compositing layers and shifts text antialiasing by ±1 rounding
 * step — harmless for new videos, but it would break pixel baselines when MIGRATING
 * an existing composition (found converting `mario`). Only videos that actually use
 * transitions pay that (necessary) wrapper.
 */
export function SceneStack({ scenes }: { scenes: readonly SceneDef[] }) {
  const hasTransitions = scenes.some((s, i) => i < scenes.length - 1 && s.transition);
  if (!hasTransitions) {
    const layout = sceneLayout(scenes);
    return (
      <>
        {scenes.map((s, i) => {
          const Comp = s.component;
          const span = layout[i]!;
          return (
            <Sequence key={s.id} from={span.start} durationInFrames={span.end - span.start}>
              <Comp />
            </Sequence>
          );
        })}
      </>
    );
  }
  return (
    <TransitionSeries>
      {scenes.flatMap((s, i) => {
        const nodes = [];
        const prev = scenes[i - 1];
        if (i > 0 && prev?.transition) {
          const make = PRESENTATIONS[prev.transition.type];
          nodes.push(
            <TransitionSeries.Transition
              key={`t-${prev.id}`}
              timing={linearTiming({ durationInFrames: prev.transition.durationInFrames })}
              presentation={make()}
            />,
          );
        }
        const Comp = s.component;
        nodes.push(
          <TransitionSeries.Scene key={s.id} durationInFrames={s.durationInFrames}>
            <Comp />
          </TransitionSeries.Scene>,
        );
        return nodes;
      })}
    </TransitionSeries>
  );
}
