// Public API for @motioncore/core. No browser, no GSAP, no ffmpeg — importable
// in any React environment (including server components).

export { useCurrentFrame, useVideoConfig } from './contexts';
export type { VideoConfig } from './contexts';

export { registerComposition, getComposition, listCompositions, resolveMetadata } from './registry';
export type {
  CompositionConfig,
  CompositionMeta,
  ResolvedMetadata,
  CalculateMetadataArgs,
} from './registry';

export { Sequence, Series, Loop, Audio, RevealAt, AudioDelay, Sfx } from './components';
export type {
  SequenceProps,
  SeriesProps,
  LoopProps,
  AudioProps,
  RevealAtProps,
  AudioDelayProps,
  SfxProps,
} from './components';

export { getAudioDurationInSeconds } from './audio-duration';

export { duckUnder } from './duck';
export type { DuckWindow, DuckUnderOptions } from './duck';

export {
  defineCues,
  cue,
  useCue,
  cueSeconds,
  hasCue,
  listCues,
  defineBeats,
  beat,
  beatSeconds,
  useBeat,
  useAudioTime,
  secondsToFrames,
  framesToSeconds,
  setActiveFps,
} from './cues';

export {
  createTikTokStyleCaptions,
  parseSrt,
  serializeSrt,
} from './captions';
export type {
  Caption,
  TikTokPage,
  TikTokToken,
  CreateTikTokStyleCaptionsOptions,
} from './captions';

export { getAudioManifest } from './audio-manifest';
export type { AudioAssetDeclaration } from './audio-manifest';

export { parseAspect, aspectDimensions, useAspect, SafeArea } from './aspect';
export type { AspectRatio, SafeAreaProps } from './aspect';

export { interpolate } from './interpolate';
export type { InterpolateOptions, ExtrapolateType } from './interpolate';

export { spring, measureSpring } from './spring';
export type { SpringConfig, SpringOptions } from './spring';

export { random } from './random';
export { staticFile } from './static-file';

export { delayRender, continueRender, cancelRender } from './delay-render';
export type { DelayRenderOptions } from './delay-render';

export { isRendering, isStudio } from './environment';
