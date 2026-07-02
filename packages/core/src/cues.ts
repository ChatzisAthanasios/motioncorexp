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
  beats: { bpm: number; offsetSec: number } | null;
}

const KEY = '__motioncore_cues__';

function state(): CueState {
  const g = globalThis as Record<string, unknown>;
  if (!g[KEY]) g[KEY] = { cues: new Map<string, number>(), fps: 30, beats: null } satisfies CueState;
  const s = g[KEY] as CueState;
  if (s.beats === undefined) s.beats = null; // state created by an older module instance
  return s;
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

/**
 * Register the music bed's beat grid so visual events can land on downbeats — the
 * one production habit every top explainer channel shares (SPEC-EDITORIAL §3.2
 * companion). `offsetSec` is where beat 0 falls in the composition (the first
 * downbeat of the bed, often not 0.0 — check the waveform once and hardcode it).
 *
 *   defineBeats(96, { offsetSec: 0.42 });
 *   <RevealAt from={beat(8)}> … </RevealAt>   // lands on bar 3
 */
export function defineBeats(bpm: number, opts: { offsetSec?: number } = {}): void {
  if (typeof bpm !== 'number' || !Number.isFinite(bpm) || bpm <= 0) {
    throw new Error(`defineBeats(): bpm must be a positive number (got ${bpm}).`);
  }
  const offsetSec = opts.offsetSec ?? 0;
  if (!Number.isFinite(offsetSec) || offsetSec < 0) {
    throw new Error(`defineBeats(): offsetSec must be a non-negative number (got ${offsetSec}).`);
  }
  state().beats = { bpm, offsetSec };
}

/** The seconds value of the nth beat (n may be fractional for off-beats: beat 1.5). */
export function beatSeconds(n: number): number {
  const b = state().beats;
  if (!b) throw new Error('beat()/beatSeconds() requires defineBeats(bpm, { offsetSec }) to be called first.');
  return b.offsetSec + (n * 60) / b.bpm;
}

/** Resolve the nth beat to a composition frame (rounded), using the active fps. */
export function beat(n: number): number {
  return Math.round(beatSeconds(n) * state().fps);
}

/** Resolve the nth beat to a frame from within a component (context-driven fps). Hook. */
export function useBeat(n: number): number {
  const { fps } = useVideoConfig();
  return Math.round(beatSeconds(n) * fps);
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
