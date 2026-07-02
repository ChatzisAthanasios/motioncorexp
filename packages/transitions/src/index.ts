// @motioncore/transitions — scene transitions with correct overlap + audio-stacking
// handling (SPEC-EDITORIAL §B.1). Opt-in; depends only on @motioncore/core.

export { TransitionSeries } from './transition-series';
export type {
  TransitionSeriesProps,
  TransitionSeriesSceneProps,
  TransitionSeriesTransitionProps,
} from './transition-series';

export { CameraTrack, Parallax, useCamera } from './camera-track';
export type { CameraTrackProps, CameraKeyframe, ParallaxProps, CameraSample } from './camera-track';

export { linearTiming, springTiming } from './timings';
export type { TransitionTiming, SpringConfig } from './timings';

export { fade, slide, wipe, clockWipe, whipPan, morph, filmBurn, lightLeak } from './presentations';
export type { Presentation, Direction } from './presentations';
