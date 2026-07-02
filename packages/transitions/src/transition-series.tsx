import { Children, isValidElement, useContext } from 'react';
import type { CSSProperties, FC, ReactElement, ReactNode } from 'react';
import { Sequence, AudioDelay, useCurrentFrame, useVideoConfig } from '@motioncore/core';
import type { TransitionTiming } from './timings';
import type { Presentation } from './presentations';

const ROLE = '__mcTransitionRole';

export interface TransitionSeriesSceneProps {
  durationInFrames: number;
  /** Frames to delay this scene's AUDIO (visuals unaffected) so narration stays
   *  sequential across the transition overlap — the audio-stacking gotcha (§3.5). */
  audioDelay?: number;
  children: ReactNode;
}

/** A scene in a <TransitionSeries>. Rendered/positioned by the parent. */
const Scene: FC<TransitionSeriesSceneProps> = ({ children }) => <>{children}</>;
(Scene as unknown as Record<string, string>)[ROLE] = 'scene';

export interface TransitionSeriesTransitionProps {
  timing: TransitionTiming;
  /** The visual transition. Prop name `presentation` (or the shorthand `present`). */
  presentation?: Presentation;
  present?: Presentation;
}

/** A transition between two scenes. Carries config only; the parent orchestrates it. */
const Transition: FC<TransitionSeriesTransitionProps> = () => null;
(Transition as unknown as Record<string, string>)[ROLE] = 'transition';

interface ParsedScene {
  durationInFrames: number;
  audioDelay: number;
  children: ReactNode;
}
interface ParsedTransition {
  timing: TransitionTiming;
  presentation: Presentation;
}

function roleOf(el: ReactElement): string | undefined {
  return (el.type as unknown as Record<string, string>)?.[ROLE];
}

export interface TransitionSeriesProps {
  children: ReactNode;
  style?: CSSProperties;
}

/**
 * Lays scenes back-to-back with overlapping transitions (SPEC-EDITORIAL §B.1). A
 * transition of duration D overlaps the two scenes it sits between by D frames, so
 * total length = Σ scene durations − Σ transition durations. During an overlap the
 * outgoing scene is styled by the presentation's `exit` and the incoming by `enter`.
 *
 * Audio nested in scenes would stack during the overlap; set `audioDelay` on a scene
 * to keep its narration sequential (the field-tested gotcha, §3.5).
 *
 * @example
 *   <TransitionSeries>
 *     <TransitionSeries.Scene durationInFrames={120}>…</TransitionSeries.Scene>
 *     <TransitionSeries.Transition timing={springTiming()} presentation={whipPan('from-left')} />
 *     <TransitionSeries.Scene durationInFrames={150} audioDelay={12}>…</TransitionSeries.Scene>
 *   </TransitionSeries>
 */
export function TransitionSeries({ children, style }: TransitionSeriesProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const scenes: ParsedScene[] = [];
  const transitions: ParsedTransition[] = []; // transitions[i] is between scenes[i] and scenes[i+1]

  for (const child of Children.toArray(children)) {
    if (!isValidElement(child)) continue;
    const role = roleOf(child);
    if (role === 'scene') {
      const p = child.props as TransitionSeriesSceneProps;
      scenes.push({ durationInFrames: p.durationInFrames, audioDelay: p.audioDelay ?? 0, children: p.children });
    } else if (role === 'transition') {
      const p = child.props as TransitionSeriesTransitionProps;
      const presentation = p.presentation ?? p.present;
      if (!presentation) throw new Error('<TransitionSeries.Transition> requires a `presentation`.');
      transitions.push({ timing: p.timing, presentation });
    }
  }

  // Absolute [start,end) per scene, pulling each scene earlier by the previous
  // transition's duration so they overlap.
  const layout: Array<{ start: number; end: number }> = [];
  let prevEnd = 0;
  scenes.forEach((sc, i) => {
    const before = transitions[i - 1];
    const dBefore = before ? before.timing.getDurationInFrames(fps) : 0;
    const start = i === 0 ? 0 : prevEnd - dBefore;
    const end = start + sc.durationInFrames;
    layout.push({ start, end });
    prevEnd = end;
  });

  return (
    <div style={{ position: 'absolute', inset: 0, ...style }}>
      {scenes.map((sc, i) => {
        const { start, end } = layout[i]!;
        if (frame < start || frame >= end) return null;

        let css: CSSProperties = {};
        const incoming = transitions[i - 1];
        if (incoming) {
          const d = incoming.timing.getDurationInFrames(fps);
          if (frame < start + d) {
            css = { ...css, ...incoming.presentation.enter(incoming.timing.getProgress(frame - start, fps)) };
          }
        }
        const outgoing = transitions[i];
        if (outgoing) {
          const d = outgoing.timing.getDurationInFrames(fps);
          if (frame >= end - d) {
            css = { ...css, ...outgoing.presentation.exit(outgoing.timing.getProgress(frame - (end - d), fps)) };
          }
        }

        return (
          <Sequence key={i} from={start} durationInFrames={end - start}>
            <AudioDelay frames={sc.audioDelay}>
              <div style={{ position: 'absolute', inset: 0, zIndex: i, ...css }}>{sc.children}</div>
            </AudioDelay>
          </Sequence>
        );
      })}

      {/* Presentation overlays (film burns, light leaks) sit above both scenes
          during their overlap window. */}
      {transitions.map((tr, i) => {
        if (!tr.presentation.overlay || !layout[i + 1]) return null;
        const d = tr.timing.getDurationInFrames(fps);
        const start = layout[i + 1]!.start;
        if (frame < start || frame >= start + d) return null;
        const css = tr.presentation.overlay(tr.timing.getProgress(frame - start, fps));
        return <div key={`ov-${i}`} style={{ position: 'absolute', inset: 0, zIndex: scenes.length + 1, pointerEvents: 'none', ...css }} />;
      })}
    </div>
  );
}

TransitionSeries.Scene = Scene;
TransitionSeries.Transition = Transition;
