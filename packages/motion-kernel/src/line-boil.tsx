// LineBoil — the hand-drawn wobble ("line boil"): wraps SVG children in a
// filtered <g> whose feTurbulence + feDisplacementMap jitters every edge, the
// way an animator's re-traced pencil lines never quite land in the same place
// twice. Boiled on threes by default, like a pencil test.
//
// Determinism argument (SPEC §3.5): the ONLY thing that changes over time is
// the integer `seed` attribute of feTurbulence, and it changes in STEPS —
// Math.floor(frame / holdFrames) indexes a fixed cycle of integer seeds
// derived from random(seed) from @motioncore/core — so every frame within one
// hold emits the byte-identical filter markup on every render chunk, and the
// noise field for any step is a pure function of the frame number. No wall
// clock, no accumulated state, no Math.random. The filter def id derives from
// the `seed` prop (never a module counter), so ids are stable across chunks.
import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame, random } from '@motioncore/core';

/** How many distinct noise fields the boil cycles through before repeating. */
const SEED_CYCLE = 5;

/** Sanitize a seed into an id-safe fragment for deterministic SVG def ids. */
const idSafe = (seed: string | number): string =>
  String(seed).replace(/[^a-zA-Z0-9_-]/g, '') || 'x';

export interface LineBoilProps {
  /**
   * feDisplacementMap `scale` in px — edges shift up to about half this in
   * each direction. 2–4 reads as a pencil test; 6+ reads as jelly. Default 2.5.
   */
  amount?: number;
  /**
   * Frames each noise field is held before swapping — 3 boils "on threes"
   * (the classic look), 2 boils "on twos" (more nervous). Default 3.
   */
  holdFrames?: number;
  /** feTurbulence baseFrequency — lower = broader, lazier wobble; higher = tight sketchy jitter. Default 0.02. */
  frequency?: number;
  /**
   * Vary to decorrelate multiple boils in one scene — it also namespaces the
   * SVG filter def id, so give simultaneous instances distinct seeds.
   * Default 'line-boil'.
   */
  seed?: string | number;
  /** SVG children to boil — paths, strokes, groups. See the text warning in the component JSDoc. */
  children?: ReactNode;
  /** Spread last onto the root `<g>` so callers can override. */
  style?: CSSProperties;
}

/**
 * Hand-drawn line boil: displaces the edges of its SVG children with a
 * feTurbulence + feDisplacementMap filter whose noise field swaps in STEPS —
 * every `holdFrames` frames the feTurbulence integer seed advances through a
 * small fixed cycle derived from `seed` — so the drawing wobbles like a
 * re-traced pencil test while every held frame stays byte-stable across
 * render chunks (SPEC §3.5).
 *
 * MUST be rendered inside an `<svg>` element: it emits a `<g>`, not its own
 * `<svg>`, so it composes with the rest of the scene's geometry.
 *
 * SVG children only — do NOT wrap live text (HTML or SVG `<text>`): filtering
 * glyph rasters breaks chunk continuity the same way blur/scale on text does.
 * If type must boil, convert it to outlines first (see `<TextOutline>`) and
 * boil the resulting paths.
 *
 * @example
 *   <svg viewBox="0 0 800 450">
 *     <LineBoil amount={3}>
 *       <path d={sketchD} fill="none" stroke="#1a1a2e" strokeWidth={3} />
 *     </LineBoil>
 *   </svg>
 */
export function LineBoil({
  amount = 2.5,
  holdFrames = 3,
  frequency = 0.02,
  seed = 'line-boil',
  children,
  style,
}: LineBoilProps) {
  const frame = useCurrentFrame();
  const hold = Math.max(1, Math.round(holdFrames));
  const scale = Math.max(0, amount);

  // Fixed cycle of integer turbulence seeds, derived once per render from the
  // seed prop — pure math, identical on every chunk. (Two entries colliding is
  // harmless: that step simply repeats a field.)
  const step = Math.floor(Math.max(0, frame) / hold) % SEED_CYCLE;
  const turbSeed = 1 + Math.floor(random(`${seed}:boil:${step}`) * 9999);

  const fid = `mc-boil-${idSafe(seed)}`;

  return (
    <g style={style}>
      <defs>
        {/* Region padded so displaced edges never clip at the child's bbox. */}
        <filter id={fid} x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency={frequency}
            numOctaves={2}
            seed={turbSeed}
            stitchTiles="stitch"
            result="boil-noise"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="boil-noise"
            scale={scale}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
      <g filter={`url(#${fid})`}>{children}</g>
    </g>
  );
}
