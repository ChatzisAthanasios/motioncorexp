/**
 * duckUnder() (Tier 2) — auto-generate the music-bed volume envelope that dips
 * under narration, the mix habit every produced video shares and every project
 * here was hand-writing. Returns a pure (frame) => gain function shaped for the
 * <Audio volume> prop, so the whole envelope is chunk-deterministic.
 *
 *   const vo = [{ from: cue('intro'), to: cue('intro-end') }, ...];
 *   <Audio src={staticFile('music.mp3')} loop volume={duckUnder({ windows: vo })} />
 *
 * The dip LEADS the voice: it starts `attackFrames` before each window so the bed
 * is already down when the first word lands, and recovers over `releaseFrames`
 * after — slower out than in, like a human hand on the fader.
 */

export interface DuckWindow {
  /** First frame of narration (relative to the audio element's start). */
  from: number;
  /** Frame the narration ends (exclusive). */
  to: number;
}

export interface DuckUnderOptions {
  /** Narration windows, in frames. `[from, to]` tuples also accepted. */
  windows: Array<DuckWindow | [number, number]>;
  /** Gain while ducked. Default 0.25. */
  duck?: number;
  /** Gain outside narration. Default 1. */
  base?: number;
  /** Frames to fade DOWN, ending as the window starts. Default 8. */
  attackFrames?: number;
  /** Frames to fade back UP after the window ends. Default 18. */
  releaseFrames?: number;
}

const smoothstep = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** Build the ducking envelope. Pure; safe to call at module scope or inline in JSX. */
export function duckUnder({ windows, duck = 0.25, base = 1, attackFrames = 8, releaseFrames = 18 }: DuckUnderOptions): (frame: number) => number {
  const ws: DuckWindow[] = windows.map((w) => (Array.isArray(w) ? { from: w[0], to: w[1] } : w));
  for (const w of ws) {
    if (!Number.isFinite(w.from) || !Number.isFinite(w.to) || w.to < w.from) {
      throw new Error(`duckUnder(): bad window [${w.from}, ${w.to}] — need finite frames with to >= from.`);
    }
  }
  const attack = Math.max(1, attackFrames);
  const release = Math.max(1, releaseFrames);

  return (frame: number): number => {
    // Duck depth is the max over all windows (overlapping windows don't double-dip).
    let depth = 0;
    for (const w of ws) {
      let d: number;
      if (frame < w.from) d = smoothstep(1 - (w.from - frame) / attack);
      else if (frame < w.to) d = 1;
      else d = smoothstep(1 - (frame - w.to) / release);
      if (d > depth) depth = d;
      if (depth >= 1) break;
    }
    return base - (base - duck) * depth;
  };
}
