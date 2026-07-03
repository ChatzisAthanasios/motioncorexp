import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame } from '@motioncore/core';
import type { PoseCue } from './rig';

/**
 * Frame-indexed hard-cut switching (Tier 5 kit, IMPROVEMENTS.md 5.11) — the
 * 400-cuts-per-video grammar (Infographics Show / storytime pacing). <CutList>
 * renders EXACTLY the active cut's children: a binary search over the sorted
 * `at` frames picks the cut; everything else stays unmounted. A hard cut needs
 * no interpolation, so the whole component is a pure lookup on
 * useCurrentFrame() — trivially chunk-deterministic (SPEC §3.5).
 *
 * cutsFromTranscript() turns caption/transcript word timings (seconds) into cut
 * points (frames): group words by sentence/clause/word, then clamp cut density
 * (merge cuts that land too close, split groups that run too long). The result
 * zips directly with visuals into `cuts`. poseTrack() maps the same
 * name-at-seconds timing shape onto Rig pose cues.
 *
 * NOTE: a cut's children mount only when the cut becomes active. Children that
 * gate on async assets (delayRender) arm their barrier at the cut boundary —
 * warm the globalThis cache (Flipbook-style preload, AudioReactive's shared
 * analysis cache) if a cut must land instantly on its first rendered frame.
 */

export interface CutSpec {
  /** Frame this cut takes over (relative to the enclosing Sequence). `cuts` must be strictly increasing on `at`. */
  at: number;
  /** Content shown from `at` until the next cut's `at` (exclusive). */
  children: ReactNode;
}

export interface CutListProps {
  /** The cut sheet, sorted by `at` (strictly increasing — validated). */
  cuts: CutSpec[];
  /** Content shown before the first cut's `at`. Default null (blank). */
  before?: ReactNode;
  /** Spread last onto the (unstyled) wrapper div. */
  style?: CSSProperties;
}

/**
 * Frame-indexed hard-cut switcher:
 *
 *   const cuts = cutsFromTranscript(words, { fps });
 *   <CutList cuts={cuts.map((c, i) => ({ at: c.at, children: visuals[i] }))} />
 *
 * Renders only the active cut — binary search on `at`, O(log n) per frame even
 * at 400-cut densities.
 */
export function CutList({ cuts, before = null, style }: CutListProps) {
  const frame = useCurrentFrame();

  if (!cuts || cuts.length === 0) throw new Error('CutList: `cuts` needs at least one cut.');
  for (let i = 0; i < cuts.length; i++) {
    const a = cuts[i]!.at;
    if (typeof a !== 'number' || !Number.isFinite(a)) {
      throw new Error(`CutList: cuts[${i}].at must be a finite frame number (got ${a}).`);
    }
    if (i > 0 && a <= cuts[i - 1]!.at) {
      throw new Error(
        `CutList: \`cuts\` must be sorted by \`at\`, strictly increasing — cuts[${i}].at=${a} follows cuts[${i - 1}].at=${cuts[i - 1]!.at}.`,
      );
    }
  }

  // Binary search: greatest index whose `at` <= frame (-1 = before the first cut).
  let lo = 0;
  let hi = cuts.length - 1;
  let active = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cuts[mid]!.at <= frame) {
      active = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  return <div style={style}>{active === -1 ? before : cuts[active]!.children}</div>;
}

// ---------------------------------------------------------------------------
// cutsFromTranscript — transcript word timings → cut points
// ---------------------------------------------------------------------------

export interface TranscriptWord {
  word: string;
  /** Seconds into the audio at which the word starts. */
  startSec: number;
  /** Seconds into the audio at which the word ends. */
  endSec: number;
}

export type TranscriptGroupBy = 'sentence' | 'clause' | 'word';

export interface CutsFromTranscriptOptions {
  /** Composition fps — converts word seconds to cut frames. Required. */
  fps: number;
  /** Minimum frames between consecutive cuts; closer groups merge into the earlier cut. Density floor — wins over `maxCutFrames` when they conflict. Default 8 (~0.27s at 30fps). */
  minCutFrames?: number;
  /** Maximum frames a cut may run; longer groups split at the first word boundary past the limit (a single long word cannot be split). Default 150 (5s at 30fps). */
  maxCutFrames?: number;
  /** Word grouping: 'sentence' (split after . ! ? …), 'clause' (also after , ; : —), or 'word' (every word). Default 'clause' — the fast-cut sweet spot. */
  groupBy?: TranscriptGroupBy;
}

/** Trailing sentence punctuation, allowing closing quotes/brackets after it. */
const SENTENCE_END = /[.!?…]["'”’)\]»]*$/;
/** Trailing clause punctuation (commas, semicolons, colons, dashes). */
const CLAUSE_END = /[,;:—–]["'”’)\]»]*$/;

/**
 * Pure helper: caption/transcript word timings → frame-indexed cut points,
 * ready to zip with visuals into <CutList cuts>. Deterministic: same words +
 * options ⇒ same cuts on every chunk (plain math, no clock, no randomness).
 *
 * Pipeline: sort words by start time → group (`groupBy`) → merge groups whose
 * cuts would land closer than `minCutFrames` → split groups running longer
 * than `maxCutFrames` at word boundaries → serialize to `{ at, text }` with a
 * final strict-increase pass (`minCutFrames` wins over `maxCutFrames`).
 */
export function cutsFromTranscript(
  words: ReadonlyArray<TranscriptWord>,
  opts: CutsFromTranscriptOptions,
): Array<{ at: number; text: string }> {
  const { fps, groupBy = 'clause' } = opts;
  if (typeof fps !== 'number' || !Number.isFinite(fps) || fps <= 0) {
    throw new Error(`CutList: cutsFromTranscript needs a finite positive \`fps\` (got ${fps}).`);
  }
  const minCutFrames = Math.max(1, Math.round(opts.minCutFrames ?? 8));
  const maxCutFrames = Math.round(opts.maxCutFrames ?? 150);
  if (maxCutFrames < minCutFrames) {
    throw new Error(
      `CutList: cutsFromTranscript needs maxCutFrames >= minCutFrames (got ${maxCutFrames} < ${minCutFrames}).`,
    );
  }
  if (words.length === 0) return [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    if (!Number.isFinite(w.startSec) || !Number.isFinite(w.endSec) || w.endSec < w.startSec) {
      throw new Error(
        `CutList: cutsFromTranscript — words[${i}] ("${w.word}") needs finite startSec <= endSec (got ${w.startSec}..${w.endSec}).`,
      );
    }
  }

  const sorted = [...words].sort((a, b) => a.startSec - b.startSec);
  const atOf = (w: TranscriptWord): number => Math.max(0, Math.round(w.startSec * fps));

  // 1. Group words.
  const groups: TranscriptWord[][] = [];
  let cur: TranscriptWord[] = [];
  for (const w of sorted) {
    cur.push(w);
    const text = w.word.trim();
    const boundary =
      groupBy === 'word' ||
      SENTENCE_END.test(text) ||
      (groupBy === 'clause' && CLAUSE_END.test(text));
    if (boundary) {
      groups.push(cur);
      cur = [];
    }
  }
  if (cur.length > 0) groups.push(cur);

  // 2. Density floor: merge groups whose cut would land < minCutFrames after
  //    the previous kept cut (text folds into the earlier cut).
  const merged: TranscriptWord[][] = [];
  for (const g of groups) {
    const prev = merged[merged.length - 1];
    if (prev && atOf(g[0]!) - atOf(prev[0]!) < minCutFrames) prev.push(...g);
    else merged.push([...g]);
  }

  // 3. Density ceiling: split groups at the first word starting >= maxCutFrames
  //    after the running cut point. Cuts land only on word starts, so one very
  //    long word (or a trailing silence) can still exceed the ceiling.
  const split: TranscriptWord[][] = [];
  for (const g of merged) {
    let piece: TranscriptWord[] = [g[0]!];
    let pieceAt = atOf(g[0]!);
    for (let i = 1; i < g.length; i++) {
      const w = g[i]!;
      if (atOf(w) - pieceAt >= maxCutFrames) {
        split.push(piece);
        piece = [w];
        pieceAt = atOf(w);
      } else {
        piece.push(w);
      }
    }
    split.push(piece);
  }

  // 4. Serialize; final strict-increase pass (splitting near a group boundary
  //    can violate the floor again — the floor wins, text folds backward).
  const out: Array<{ at: number; text: string }> = [];
  for (const g of split) {
    const at = atOf(g[0]!);
    const text = g.map((w) => w.word.trim()).filter((t) => t !== '').join(' ');
    const prev = out[out.length - 1];
    if (prev && at - prev.at < minCutFrames) prev.text = `${prev.text} ${text}`.trim();
    else out.push({ at, text });
  }
  return out;
}

// ---------------------------------------------------------------------------
// poseTrack — name-at-seconds events → Rig pose cues
// ---------------------------------------------------------------------------

export interface PoseEvent<T extends string = string> {
  /** Name of the pose (a key of the Rig's `poses` record). */
  poseName: T;
  /** Seconds into the audio at which the pose transition starts. */
  atSec: number;
}

/**
 * Pure helper: the transcript-style timing shape → <Rig cues>. Rounds each
 * event's seconds to frames and sorts by frame, so a pose track authored
 * against the voiceover drops straight onto a character:
 *
 *   <Bean poses={poses} cues={poseTrack(events, fps)} />
 */
export function poseTrack<T extends string>(
  events: ReadonlyArray<PoseEvent<T>>,
  fps: number,
): Array<PoseCue<T>> {
  if (typeof fps !== 'number' || !Number.isFinite(fps) || fps <= 0) {
    throw new Error(`PoseTrack: poseTrack needs a finite positive \`fps\` (got ${fps}).`);
  }
  const cues = events.map((e, i) => {
    if (!Number.isFinite(e.atSec)) {
      throw new Error(`PoseTrack: events[${i}] ("${e.poseName}") needs a finite \`atSec\` (got ${e.atSec}).`);
    }
    return { pose: e.poseName, at: Math.round(e.atSec * fps) };
  });
  return cues.sort((a, b) => a.at - b.at);
}
