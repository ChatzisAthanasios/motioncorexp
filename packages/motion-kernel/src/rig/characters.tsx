import type { CSSProperties, ReactNode } from 'react';
import type { SpringConfig } from '@motioncore/core';
import { Bone, Rig, Socket, useRigIdle } from './rig';
import { round3 } from './poses';
import type { Pose, PoseCue } from './poses';
import type { IdleState, IdleTuning } from './idle';
import { tokens } from '../tokens';
import { shade } from '../iso';

/**
 * Reference characters for the Rig2D kit (Tier 4, IMPROVEMENTS.md P5a §5.1):
 * 'Bean' (a Kurzgesagt-ish rounded bird) and 'Stick' (a CGP-Grey-ish stick
 * figure). Both are pure vector inline SVG — no text, no decorated HTML — built
 * from <Bone>/<Socket>, so every part moves by translate/rotate-only group
 * transforms and stays chunk-deterministic (SPEC §3.5). Zero-config output is
 * the contract: default proportions, palette, and the seeded idle layer
 * (breathe, blink, eye-dart) are tuned to look finished with no props at all.
 */

// ─── Shared character prop surface ────────────────────────────────────────────

export interface CharacterBaseProps<T extends string = string> {
  /** Named pose library (from definePoses()) addressing this character's bones. */
  poses?: Record<T, Pose>;
  /** Pose schedule (frames, Sequence-relative); the character springs pose-to-pose at each cue. */
  cues?: ReadonlyArray<PoseCue<T>>;
  /** Pose held before the first cue (and forever if there are no cues). Default: the bind pose. */
  pose?: T;
  /** Spring for pose transitions. Default { mass: 1, stiffness: 170, damping: 26 } — no overshoot, ~0.4s settle. */
  transition?: SpringConfig;
  /** Idle life layer: true = character-tuned defaults, an IdleTuning object = overrides on top of them, false = statue. Default true. */
  idle?: boolean | IdleTuning;
  /** Seeds the idle schedules. Vary to decorrelate characters in one scene. Default: the character name. */
  seed?: string | number;
  /** Rendered height in px. Default 320. */
  size?: number;
  style?: CSSProperties;
}

function mergeIdle(idle: boolean | IdleTuning, tuned: IdleTuning): boolean | IdleTuning {
  if (idle === false) return false;
  return idle === true ? tuned : { ...tuned, ...idle };
}

function sanitizeSeed(seed: string | number): string {
  return String(seed).replace(/[^a-zA-Z0-9_-]/g, '') || 'x';
}

// ─── Bean — the Kurzgesagt-ish rounded bird ───────────────────────────────────

/** Bean's poseable bones. Sockets: 'eyeL' 'eyeR' 'mouth' 'crown' 'handL' 'handR'. */
export type BeanBone = 'body' | 'wingL' | 'wingR' | 'legL' | 'legR';
/** Bean's socket names. Mouth is a 100×60 LipSync-compatible box; eyes render at their center. */
export type BeanSocket = 'mouth' | 'eyeL' | 'eyeR' | 'crown' | 'handL' | 'handR';

export interface BeanPalette {
  /** Body fill. Default tokens.palette.accent. */
  body: string;
  /** Belly patch. Default: body lightened 32%. */
  belly: string;
  /** Wing fill. Default: body darkened 18%. */
  wing: string;
  /** Beak fill. Default '#ffb454'. */
  beak: string;
  /** Leg stroke. Default '#d98a2b'. */
  legs: string;
  /** Eye white. Default '#ffffff'. */
  eyeWhite: string;
  /** Pupil. Default tokens.palette.ink. */
  pupil: string;
  /** Cheek blush. Default '#ff8fa3'. */
  cheek: string;
}

export interface BeanProps<T extends string = string> extends CharacterBaseProps<T> {
  /** Override any subset of the default palette. */
  palette?: Partial<BeanPalette>;
  /** Socket overrides: mouth (100×60 box), eyeL/eyeR (origin = eye center, ~60px circle), crown (top of head), handL/handR (wing tips). null hides a default. */
  sockets?: Partial<Record<BeanSocket, ReactNode>>;
}

function beanPalette(p?: Partial<BeanPalette>): BeanPalette {
  const body = p?.body ?? tokens.palette.accent;
  return {
    body,
    belly: p?.belly ?? shade(body, 0.32),
    wing: p?.wing ?? shade(body, -0.18),
    beak: p?.beak ?? '#ffb454',
    legs: p?.legs ?? '#d98a2b',
    eyeWhite: p?.eyeWhite ?? '#ffffff',
    pupil: p?.pupil ?? tokens.palette.ink,
    cheek: p?.cheek ?? '#ff8fa3',
  };
}

const BEAN_VIEWBOX = '0 0 360 420';
const BEAN_IDLE: IdleTuning = { breatheAmplitudePx: 3, dartRadiusPx: 5.5 };

// Egg silhouette in body-bone local coords: origin at bottom-center, top at y=-290,
// widest ±104 around y≈-120.
const BEAN_BODY_D =
  'M0,-290 C64,-288 98,-226 104,-148 C108,-88 106,-22 88,-4 C58,8 -58,8 -88,-4 C-106,-22 -108,-88 -104,-148 C-98,-226 -64,-288 0,-290 Z';
const BEAN_WING_L_D = 'M0,0 C-30,8 -40,46 -30,80 C-25,94 -9,95 -4,80 C5,56 8,22 0,0 Z';
const BEAN_WING_R_D = 'M0,0 C30,8 40,46 30,80 C25,94 9,95 4,80 C-5,56 -8,22 0,0 Z';

function BeanEye({ clipId, pal, idle }: { clipId: string; pal: BeanPalette; idle: IdleState }) {
  // Body-colored lid slides down over the eye inside a static circular clip;
  // rect `y` is SVG geometry, not a CSS transform — chunk-safe.
  const lidY = round3(-94 + idle.blink * 63);
  const pdx = round3(idle.pupilDx);
  const pdy = round3(idle.pupilDy);
  return (
    <g>
      <circle r={30} fill={pal.eyeWhite} />
      <g clipPath={`url(#${clipId})`}>
        <circle cx={pdx} cy={pdy} r={11.5} fill={pal.pupil} />
        <circle cx={round3(pdx + 4.5)} cy={round3(pdy - 4.5)} r={3.8} fill={pal.eyeWhite} />
        <rect x={-32} y={lidY} width={64} height={62} fill={pal.body} />
      </g>
      <defs>
        <clipPath id={clipId}>
          <circle r={30} />
        </clipPath>
      </defs>
    </g>
  );
}

function BeanBody({ pal, uid }: { pal: BeanPalette; uid: string }) {
  const idle = useRigIdle();
  const leg = {
    stroke: pal.legs,
    strokeWidth: 9,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    fill: 'none',
  } as const;
  return (
    <>
      {/* Static ground-contact shadow (never animated — safe). */}
      <ellipse cx={180} cy={402} rx={78} ry={10} fill={tokens.palette.ink} opacity={0.12} />
      <Bone name="legL" pivot={[152, 348]}>
        <path d="M0,0 L-3,44 L-16,49" {...leg} />
      </Bone>
      <Bone name="legR" pivot={[208, 348]}>
        <path d="M0,0 L3,44 L16,49" {...leg} />
      </Bone>
      <Bone name="body" pivot={[180, 352]} breathe={1}>
        <path d={BEAN_BODY_D} fill={pal.body} />
        <ellipse cx={0} cy={-74} rx={70} ry={76} fill={pal.belly} />
        <Bone name="wingL" pivot={[-98, -138]}>
          <path d={BEAN_WING_L_D} fill={pal.wing} />
          <Socket name="handL" x={-26} y={84} />
        </Bone>
        <Bone name="wingR" pivot={[98, -138]}>
          <path d={BEAN_WING_R_D} fill={pal.wing} />
          <Socket name="handR" x={26} y={84} />
        </Bone>
        <ellipse cx={-60} cy={-160} rx={15} ry={9} fill={pal.cheek} opacity={0.55} />
        <ellipse cx={60} cy={-160} rx={15} ry={9} fill={pal.cheek} opacity={0.55} />
        <Socket name="eyeL" x={-38} y={-206}>
          <BeanEye clipId={`${uid}-eL`} pal={pal} idle={idle} />
        </Socket>
        <Socket name="eyeR" x={38} y={-206}>
          <BeanEye clipId={`${uid}-eR`} pal={pal} idle={idle} />
        </Socket>
        <Socket name="mouth" x={-50} y={-186}>
          <path d="M27,14 L73,14 L50,46 Z" fill={pal.beak} stroke={pal.beak} strokeWidth={10} strokeLinejoin="round" />
        </Socket>
        <Socket name="crown" x={0} y={-292} />
      </Bone>
    </>
  );
}

/**
 * A rounded Kurzgesagt-ish bird. ~320px tall with zero config; breathes,
 * blinks, and glances around out of the box. Bones: body (pivot at its base —
 * rotate to lean, dy to hop), wingL/wingR (pivot at the shoulder; rotate ±40°
 * lifts them outward, ±140° points them up), legL/legR (pivot at the hip).
 *
 *   const poses = definePoses({ rest: {}, excited: { body: { dy: -14 }, wingL: { rotate: 50 }, wingR: { rotate: -50 } } });
 *   <Bean poses={poses} pose="rest" cues={[{ pose: 'excited', at: 45 }]}
 *         sockets={{ mouth: <LipSync track={visemes} width={100} /> }} />
 */
export function Bean<T extends string = string>({
  poses,
  cues,
  pose,
  transition,
  idle = true,
  seed = 'bean',
  palette,
  sockets,
  size = 320,
  style,
}: BeanProps<T>) {
  const pal = beanPalette(palette);
  const uid = `mk-bean-${sanitizeSeed(seed)}`;
  return (
    <Rig
      poses={poses}
      cues={cues}
      pose={pose}
      transition={transition}
      idle={mergeIdle(idle, BEAN_IDLE)}
      seed={seed}
      sockets={sockets}
      viewBox={BEAN_VIEWBOX}
      height={size}
      width={(size * 360) / 420}
      style={style}
    >
      <BeanBody pal={pal} uid={uid} />
    </Rig>
  );
}

// ─── Stick — the CGP-Grey-ish stick figure ────────────────────────────────────

/** Stick's poseable bones (elbows and knees included). Sockets: 'mouth' 'hat' 'handL' 'handR'. */
export type StickBone =
  | 'root'
  | 'torso'
  | 'head'
  | 'upperArmL'
  | 'lowerArmL'
  | 'upperArmR'
  | 'lowerArmR'
  | 'upperLegL'
  | 'lowerLegL'
  | 'upperLegR'
  | 'lowerLegR';
/** Stick's socket names. Mouth is a 100×60 LipSync-compatible box; hands sit at the wrist ends. */
export type StickSocket = 'mouth' | 'hat' | 'handL' | 'handR';

export interface StickPalette {
  /** Limb and outline stroke. Default tokens.palette.ink. */
  stroke: string;
  /** Head fill. Default tokens.palette.paper. */
  fill: string;
}

export interface StickProps<T extends string = string> extends CharacterBaseProps<T> {
  /** Override any subset of the default palette. */
  palette?: Partial<StickPalette>;
  /** Socket overrides: mouth (100×60 box), hat (top of head), handL/handR (wrists). null hides a default. */
  sockets?: Partial<Record<StickSocket, ReactNode>>;
  /** Limb stroke width in viewBox px. Default 10. */
  lineWidth?: number;
}

const STICK_VIEWBOX = '0 0 300 460';
const STICK_IDLE: IdleTuning = { breatheAmplitudePx: 2.2, dartRadiusPx: 2.2 };

function StickEye({ cx, cy, pal, idle }: { cx: number; cy: number; pal: StickPalette; idle: IdleState }) {
  // Blink narrows the ellipse's ry (SVG geometry — not a scale transform).
  const ry = round3(5.5 * Math.max(0.1, 1 - idle.blink));
  return (
    <ellipse
      cx={round3(cx + idle.pupilDx * 0.6)}
      cy={round3(cy + idle.pupilDy * 0.6)}
      rx={5.5}
      ry={ry}
      fill={pal.stroke}
    />
  );
}

function StickBody({ pal, lw }: { pal: StickPalette; lw: number }) {
  const idle = useRigIdle();
  const limb = {
    stroke: pal.stroke,
    strokeWidth: lw,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    fill: 'none',
  } as const;
  return (
    <>
      <ellipse cx={150} cy={452} rx={64} ry={8} fill={tokens.palette.ink} opacity={0.1} />
      <Bone name="root" pivot={[150, 300]}>
        <Bone name="upperLegL" rotate={7}>
          <path d="M0,0 L0,74" {...limb} />
          <Bone name="lowerLegL" pivot={[0, 74]} rotate={-3}>
            <path d="M0,0 L0,70 L-19,74" {...limb} />
          </Bone>
        </Bone>
        <Bone name="upperLegR" rotate={-7}>
          <path d="M0,0 L0,74" {...limb} />
          <Bone name="lowerLegR" pivot={[0, 74]} rotate={3}>
            <path d="M0,0 L0,70 L19,74" {...limb} />
          </Bone>
        </Bone>
        <Bone name="torso" breathe={0.5}>
          <path d="M0,0 L0,-124" {...limb} />
          <Bone name="upperArmL" pivot={[0, -114]} rotate={16}>
            <path d="M0,0 L0,64" {...limb} />
            <Bone name="lowerArmL" pivot={[0, 64]} rotate={6}>
              <path d="M0,0 L0,58" {...limb} />
              <Socket name="handL" x={0} y={58} />
            </Bone>
          </Bone>
          <Bone name="upperArmR" pivot={[0, -114]} rotate={-16}>
            <path d="M0,0 L0,64" {...limb} />
            <Bone name="lowerArmR" pivot={[0, 64]} rotate={-6}>
              <path d="M0,0 L0,58" {...limb} />
              <Socket name="handR" x={0} y={58} />
            </Bone>
          </Bone>
          <Bone name="head" pivot={[0, -124]} breathe={0.5}>
            <circle cx={0} cy={-58} r={54} fill={pal.fill} stroke={pal.stroke} strokeWidth={lw * 0.8} />
            <StickEye cx={-19} cy={-66} pal={pal} idle={idle} />
            <StickEye cx={19} cy={-66} pal={pal} idle={idle} />
            <Socket name="mouth" x={-50} y={-70}>
              <path d="M33,28 Q50,37 67,28" fill="none" stroke={pal.stroke} strokeWidth={5} strokeLinecap="round" />
            </Socket>
            <Socket name="hat" x={0} y={-116} />
          </Bone>
        </Bone>
      </Bone>
    </>
  );
}

/**
 * A CGP-Grey-ish stick figure with a big readable head, elbow and knee joints,
 * and a simple face. ~320px tall with zero config; breathes, blinks, and
 * glances around. Bones: root (whole figure; pivot at the hips), torso, head
 * (pivot at the neck), upperArmL/R + lowerArmL/R (shoulder/elbow pivots),
 * upperLegL/R + lowerLegL/R (hip/knee pivots). Limbs hang along local +y, so
 * e.g. upperArmR: { rotate: -160 } raises the right arm overhead.
 *
 *   const poses = definePoses({ rest: {}, shrug: { upperArmL: { rotate: 150 }, upperArmR: { rotate: -150 }, head: { rotate: 6 } } });
 *   <Stick poses={poses} pose="rest" cues={[{ pose: 'shrug', at: cue('who-knows') }]} />
 */
export function Stick<T extends string = string>({
  poses,
  cues,
  pose,
  transition,
  idle = true,
  seed = 'stick',
  palette,
  sockets,
  size = 320,
  lineWidth = 10,
  style,
}: StickProps<T>) {
  const pal: StickPalette = { stroke: palette?.stroke ?? tokens.palette.ink, fill: palette?.fill ?? tokens.palette.paper };
  return (
    <Rig
      poses={poses}
      cues={cues}
      pose={pose}
      transition={transition}
      idle={mergeIdle(idle, STICK_IDLE)}
      seed={seed}
      sockets={sockets}
      viewBox={STICK_VIEWBOX}
      height={size}
      width={(size * 300) / 460}
      style={style}
    >
      <StickBody pal={pal} lw={lineWidth} />
    </Rig>
  );
}
