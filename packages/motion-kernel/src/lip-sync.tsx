import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame, useVideoConfig } from '@motioncore/core';

/**
 * Viseme lip sync (Tier 3) — drive a character's mouth from a viseme track
 * generated at build time (synthesizeWithTimings() in @motioncore/tts, or any
 * phoneme pipeline mapped to this alphabet). The component is a pure function of
 * frame → active viseme → sprite; the track travels as plain JSON props, so the
 * render stays chunk-deterministic and needs no audio analysis in the browser.
 */

export type Viseme = 'rest' | 'AH' | 'EE' | 'OH' | 'OO' | 'MBP' | 'FV' | 'L' | 'ETC';

export interface VisemeEvent {
  /** Seconds into the voiceover. */
  start: number;
  end: number;
  viseme: Viseme | (string & {});
}

const LIP = '#2b1230';
const MOUTH = '#4a2137';
const TONGUE = '#e2607e';

/** Built-in cartoon mouths on a 100×60 box — replaceable per-viseme via `mouths`. */
const DEFAULT_MOUTHS: Record<Viseme, ReactNode> = {
  rest: <path d="M22,32 Q50,42 78,32" fill="none" stroke={LIP} strokeWidth={6} strokeLinecap="round" />,
  MBP: <path d="M24,34 Q50,37 76,34" fill="none" stroke={LIP} strokeWidth={7} strokeLinecap="round" />,
  AH: (
    <g>
      <ellipse cx={50} cy={34} rx={25} ry={18} fill={MOUTH} stroke={LIP} strokeWidth={5} />
      <path d="M32,44 Q50,54 68,44 L68,48 Q50,58 32,48 Z" fill={TONGUE} />
    </g>
  ),
  EE: (
    <g>
      <ellipse cx={50} cy={33} rx={30} ry={11} fill={MOUTH} stroke={LIP} strokeWidth={5} />
      <rect x={26} y={26} width={48} height={7} rx={3} fill="#fff" />
    </g>
  ),
  OH: <ellipse cx={50} cy={34} rx={15} ry={16} fill={MOUTH} stroke={LIP} strokeWidth={5} />,
  OO: <ellipse cx={50} cy={34} rx={9} ry={10} fill={MOUTH} stroke={LIP} strokeWidth={5} />,
  FV: (
    <g>
      <path d="M26,32 Q50,40 74,32" fill="none" stroke={LIP} strokeWidth={6} strokeLinecap="round" />
      <rect x={36} y={28} width={28} height={6} rx={3} fill="#fff" />
    </g>
  ),
  L: (
    <g>
      <ellipse cx={50} cy={34} rx={20} ry={14} fill={MOUTH} stroke={LIP} strokeWidth={5} />
      <path d="M42,40 Q50,24 58,40 Q50,46 42,40 Z" fill={TONGUE} />
    </g>
  ),
  ETC: <ellipse cx={50} cy={34} rx={17} ry={7} fill={MOUTH} stroke={LIP} strokeWidth={5} />,
};

export interface LipSyncProps {
  /** The viseme track (seconds into the voiceover). */
  track: VisemeEvent[];
  /** Composition frame the voiceover starts at. Default 0. */
  at?: number;
  width?: number;
  height?: number;
  /** Override any subset of the built-in mouth sprites (drawn in a 100×60 box). */
  mouths?: Partial<Record<Viseme, ReactNode>>;
  style?: CSSProperties;
}

/**
 * Renders the mouth for whatever viseme covers the current audio time; uncovered
 * time (silence between words) rests. Position it over your character's face:
 *
 *   <LipSync track={visemes} at={cue('vo')} width={90}
 *            style={{ position: 'absolute', left: 315, top: 208 }} />
 */
export function LipSync({ track, at = 0, width = 100, height, mouths, style }: LipSyncProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = (frame - at) / fps;

  let active: Viseme = 'rest';
  for (const e of track) {
    if (e.start > t) break; // track is time-sorted
    if (t < e.end) {
      active = (e.viseme in DEFAULT_MOUTHS ? e.viseme : 'ETC') as Viseme;
      break;
    }
  }

  const sprite = mouths?.[active] ?? DEFAULT_MOUTHS[active];
  return (
    <svg viewBox="0 0 100 60" width={width} height={height ?? width * 0.6} style={{ display: 'block', ...style }} aria-hidden>
      {sprite}
    </svg>
  );
}
