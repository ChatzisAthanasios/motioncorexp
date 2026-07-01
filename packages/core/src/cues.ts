/**
 * Cue markers + audio-time addressing (SPEC-EDITORIAL §3.2 / §A.3). The voiceover
 * is the master clock, so v2 lets you place things on the timeline by *seconds* or
 * by *named cue* instead of hand-counting frames:
 *
 *   defineCues({ 'us-doubled': 12.4, 'cut-to-map': 18.0 });  // seconds
 *   cue('us-doubled');   // → frame number
 *   useAudioTime();      // → current time in seconds
 *   <RevealAt cue="cut-to-map"> … </RevealAt>
 *
 * `cue()` / `secondsToFrames()` are plain functions (usable inline as
 * `from={cue('x')}`), so they read the *active composition fps* from a global that
 * the render bootstrap and Studio's Player both set before mounting a composition.
 * The hook forms (`useAudioTime`) read fps from React context and are always safe.
 */
import { useCurrentFrame, useVideoConfig } from './contexts';

interface CueState {
  cues: Map<string, number>; // name → seconds
  fps: number;
}

const KEY = '__motioncore_cues__';

function state(): CueState {
  const g = globalThis as Record<string, unknown>;
  if (!g[KEY]) g[KEY] = { cues: new Map<string, number>(), fps: 30 } satisfies CueState;
  return g[KEY] as CueState;
}

/**
 * Set the fps that `cue()`/`secondsToFrames()` use to convert seconds → frames.
 * The render bootstrap and the Studio Player call this when mounting a composition,
 * so the plain (non-hook) helpers resolve against the right timeline. Internal.
 */
export function setActiveFps(fps: number): void {
  if (typeof fps === 'number' && Number.isFinite(fps) && fps > 0) state().fps = fps;
}

/** Register named cue points (seconds). Merges with any previously defined cues. */
export function defineCues(map: Record<string, number>): void {
  const { cues } = state();
  for (const [name, seconds] of Object.entries(map)) {
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
      throw new Error(`defineCues(): cue "${name}" must be a non-negative number of seconds (got ${seconds}).`);
    }
    cues.set(name, seconds);
  }
}

/** The seconds value a cue was defined at, or throws if it is unknown. */
export function cueSeconds(name: string): number {
  const s = state().cues.get(name);
  if (s === undefined) {
    const known = [...state().cues.keys()].join(', ') || '(none defined)';
    throw new Error(`cue("${name}") is not defined. Call defineCues() first. Known cues: ${known}.`);
  }
  return s;
}

/** Resolve a named cue to a composition frame (rounded), using the active fps. */
export function cue(name: string): number {
  return Math.round(cueSeconds(name) * state().fps);
}

/** True if a cue name has been defined. */
export function hasCue(name: string): boolean {
  return state().cues.has(name);
}

/** All defined cues as `{ name: seconds }`. */
export function listCues(): Record<string, number> {
  return Object.fromEntries(state().cues);
}

/** Seconds → frames at the active composition fps (rounded). */
export function secondsToFrames(seconds: number): number {
  return Math.round(seconds * state().fps);
}

/** Frames → seconds at the active composition fps. */
export function framesToSeconds(frames: number): number {
  return frames / state().fps;
}

/** Current time in seconds (frame / fps), relative to the nearest <Sequence>. Hook. */
export function useAudioTime(): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return frame / fps;
}

/** Resolve a cue name to a frame from within a component (context-driven fps). Hook. */
export function useCue(name: string): number {
  const { fps } = useVideoConfig();
  return Math.round(cueSeconds(name) * fps);
}
