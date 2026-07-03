import { createContext, useContext } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame, useVideoConfig } from '@motioncore/core';
import type { SpringConfig } from '@motioncore/core';
import { DEFAULT_RIG_TRANSITION, resolvePoseAt, resolveStaticPose, round3 } from './poses';
import type { Pose, PoseCue, ResolvedBonePose } from './poses';
import { IDLE_ZERO, idleAt } from './idle';
import type { IdleState, IdleTuning } from './idle';

/**
 * Rig2D (Tier 4, IMPROVEMENTS.md P5a §5.1) — a bone hierarchy over nested SVG
 * <g> elements, the sanctioned Pin/Route translate-group pattern generalized to
 * characters. Each <Bone> contributes EXACTLY `translate(pivot + offsets)
 * rotate(deg)` — translate/rotate only, never scale — so socket content
 * (including SVG text a user might mount) is chunk-safe by construction.
 * Per frame, <Rig> resolves the pose chain (closed-form springs, poses.ts) and
 * the seeded idle layer (idle.ts) and serves both through context; every frame
 * is a pure function of useCurrentFrame() (SPEC §3.5).
 *
 * Pivot semantics: `pivot` is the bone's attachment point in the PARENT bone's
 * local coordinate space (px, y down). The bone's own origin (0,0) is placed at
 * that point and the bone rotates around it; children inherit the frame.
 * Rotations are degrees, clockwise in SVG screen space.
 *
 * NOTE: <Rig> scales its drawing to `width`/`height` via the SVG viewBox. That
 * is safe for vector geometry (paths, circles — everything the shipped
 * characters use), but if you mount live SVG <text> inside a socket, render the
 * rig at its natural viewBox size (no fractional viewBox scale on text).
 */

interface RigState {
  bones: Record<string, ResolvedBonePose>;
  idle: IdleState;
  sockets: Record<string, ReactNode>;
}

const RigContext = createContext<RigState | null>(null);
const BoneContext = createContext<{ length?: number } | null>(null);

const EMPTY_BONES: Record<string, ResolvedBonePose> = {};
const EMPTY_SOCKETS: Record<string, ReactNode> = {};
const ZERO_BONE: ResolvedBonePose = { rotate: 0, dx: 0, dy: 0 };

function useRig(component: string): RigState {
  const ctx = useContext(RigContext);
  if (!ctx) throw new Error(`${component}: must be used inside a <Rig> (or a rig-based character).`);
  return ctx;
}

/** The rig's idle channels this frame (breathe/blink/eye-dart). For wiring custom faces. Hook. */
export function useRigIdle(): IdleState {
  return useRig('useRigIdle').idle;
}

export interface RigProps<T extends string = string> {
  /** Named pose library (from definePoses()). Required when `cues` or `pose` is set. */
  poses?: Record<T, Pose>;
  /** Pose schedule (frames, Sequence-relative). At each cue the rig springs from its in-flight pose toward `cue.pose`. Before the first cue the first cue's pose is held (or `pose`, if given); after the last it settles and holds. */
  cues?: ReadonlyArray<PoseCue<T>>;
  /** Pose held before the first cue — and forever, if `cues` is empty. Default: the bind pose (all bones as drawn). */
  pose?: T;
  /** Spring for pose-to-pose transitions. Default { mass: 1, stiffness: 170, damping: 26 } — a ~0.4s no-overshoot settle. */
  transition?: SpringConfig;
  /** Idle life layer (breathe/blink/eye-dart): true = defaults, an IdleTuning object = tuned, false = statue. Default true. */
  idle?: boolean | IdleTuning;
  /** Seeds the idle schedules. Vary to decorrelate characters in one scene. Default 'rig'. */
  seed?: string | number;
  /** Socket overrides by name, e.g. { mouth: <LipSync track={t} width={100} /> }. Pass null to hide a socket's default content. */
  sockets?: Record<string, ReactNode>;
  /** SVG coordinate system the bones are authored in. Default '0 0 400 400'. */
  viewBox?: string;
  /** Rendered height in px. Default 320. */
  height?: number;
  /** Rendered width in px. Default: height × viewBox aspect ratio. */
  width?: number;
  children: ReactNode;
  style?: CSSProperties;
}

/**
 * The character stage: an <svg> whose children are <Bone>/<Socket> trees.
 *
 *   const poses = definePoses({ rest: {}, wave: { armR: { rotate: -130 } } });
 *   <Rig poses={poses} pose="rest" cues={[{ pose: 'wave', at: cue('hello') }]}>
 *     <Bone name="armR" pivot={[210, 140]}>…</Bone>
 *   </Rig>
 */
export function Rig<T extends string = string>({
  poses,
  cues,
  pose,
  transition,
  idle = true,
  seed = 'rig',
  sockets,
  viewBox = '0 0 400 400',
  height = 320,
  width,
  children,
  style,
}: RigProps<T>) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  if ((pose !== undefined || (cues && cues.length > 0)) && !poses) {
    throw new Error('Rig: `pose`/`cues` require `poses` (build the library with definePoses()).');
  }
  if (poses && pose !== undefined && !(pose in poses)) {
    const known = Object.keys(poses).join(', ') || '(none)';
    throw new Error(`Rig: pose "${pose}" is not defined in \`poses\`. Known poses: ${known}.`);
  }

  let bones = EMPTY_BONES;
  if (poses && cues && cues.length > 0) {
    // A `pose` prop acts as a virtual cue in the far past: held before the
    // first real cue, which then becomes a genuine transition target.
    const all: PoseCue<T>[] = pose !== undefined ? [{ pose, at: -1e9 }, ...cues] : [...cues];
    bones = resolvePoseAt({ frame, fps, poses, cues: all, transition });
  } else if (poses && pose !== undefined) {
    bones = resolveStaticPose(poses[pose]);
  }

  const idleState =
    idle === false ? IDLE_ZERO : idleAt(frame, { fps, seed, ...(idle === true ? undefined : idle) });

  const parts = viewBox.trim().split(/\s+/).map(Number);
  const vw = parts[2];
  const vh = parts[3];
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n)) || !vw || !vh || vw <= 0 || vh <= 0) {
    throw new Error(`Rig: invalid \`viewBox\` "${viewBox}" (expected 'minX minY width height').`);
  }
  const w = width ?? (height * vw) / vh;

  return (
    <RigContext.Provider value={{ bones, idle: idleState, sockets: sockets ?? EMPTY_SOCKETS }}>
      <svg
        viewBox={viewBox}
        width={w}
        height={height}
        style={{ display: 'block', overflow: 'visible', ...style }}
        aria-hidden
      >
        {children}
      </svg>
    </RigContext.Provider>
  );
}

export interface BoneProps {
  /** Bone name — the key poses address it by. */
  name: string;
  /** Attachment point in the PARENT bone's local coordinates (px, y down); the bone rotates around it. Default: [parentLength, 0] if the parent declared `length`, else [0, 0]. */
  pivot?: [number, number];
  /** Advisory bone length in px along the local +x axis; child bones default their pivot to [length, 0] for chain rigs. */
  length?: number;
  /** Rest rotation in degrees (clockwise, y-down) applied under the pose value. Default 0. */
  rotate?: number;
  /** Rest horizontal offset in px applied under the pose value. Default 0. */
  dx?: number;
  /** Rest vertical offset in px (down-positive) applied under the pose value. Default 0. */
  dy?: number;
  /** Multiplier on the rig's idle breathing dy applied to this bone (nested bones accumulate: chest 0.5 + head 0.5 = head bobs 1.0). Default 0. */
  breathe?: number;
  children?: ReactNode;
  style?: CSSProperties;
}

/**
 * One joint of the hierarchy — an SVG <g> whose transform is exactly
 * `translate(pivot + dx + pose.dx [+ breathe], pivot + dy + pose.dy)
 * rotate(rotate + pose.rotate)`. Draw the bone's artwork in its LOCAL space
 * (origin = pivot); nest child <Bone>s to inherit the frame.
 */
export function Bone({ name, pivot, length, rotate = 0, dx = 0, dy = 0, breathe = 0, children, style }: BoneProps) {
  const rig = useRig('Bone');
  const parent = useContext(BoneContext);
  const v = rig.bones[name] ?? ZERO_BONE;
  const [px, py] = pivot ?? (parent && parent.length !== undefined ? ([parent.length, 0] as [number, number]) : ([0, 0] as [number, number]));
  const tx = round3(px + dx + v.dx);
  const ty = round3(py + dy + v.dy + breathe * rig.idle.breatheDy);
  const deg = round3(rotate + v.rotate);
  return (
    <g transform={`translate(${tx}, ${ty}) rotate(${deg})`} style={style}>
      <BoneContext.Provider value={{ length }}>{children}</BoneContext.Provider>
    </g>
  );
}

export interface SocketProps {
  /** Socket name — the key of the rig's `sockets` override map. */
  name: string;
  /** Socket origin in the enclosing bone's local coordinates, px. Default 0. */
  x?: number;
  /** Socket origin in the enclosing bone's local coordinates, px (down-positive). Default 0. */
  y?: number;
  /** Default content, rendered when no override for `name` was passed to the rig. */
  children?: ReactNode;
}

/**
 * A named mount point characters expose (mouth, eyes, hands, hats…). Content —
 * default or override — renders with its (0,0) at the socket origin. Mouth
 * sockets on the shipped characters are a 100×60 design box (top-left at the
 * socket origin), matching <LipSync>'s sprite box: `sockets={{ mouth:
 * <LipSync track={t} width={100} /> }}` drops in aligned.
 */
export function Socket({ name, x = 0, y = 0, children }: SocketProps) {
  const rig = useRig('Socket');
  const overridden = Object.prototype.hasOwnProperty.call(rig.sockets, name);
  return <g transform={`translate(${round3(x)}, ${round3(y)})`}>{overridden ? rig.sockets[name] : children}</g>;
}
