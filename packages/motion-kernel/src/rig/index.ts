// Rig2D character/pose kit (Tier 4, IMPROVEMENTS.md P5a §5.1) — public surface.
// The package index re-exports from './rig'.

export { Rig, Bone, Socket, useRigIdle } from './rig';
export type { RigProps, BoneProps, SocketProps } from './rig';

export { definePoses, resolvePoseAt, DEFAULT_RIG_TRANSITION } from './poses';
export type { Pose, BonePose, PoseCue, ResolvedBonePose, ResolvePoseOptions } from './poses';

export { idleAt, breatheAt, blinkAt, dartAt, IDLE_ZERO } from './idle';
export type { IdleState, IdleTuning, IdleOptions } from './idle';

export { Bean, Stick } from './characters';
export type {
  CharacterBaseProps,
  BeanProps,
  BeanPalette,
  BeanBone,
  BeanSocket,
  StickProps,
  StickPalette,
  StickBone,
  StickSocket,
} from './characters';
