// Public API for @motioncore/core. No browser, no GSAP, no ffmpeg — importable
// in any React environment (including server components).

export { useCurrentFrame, useVideoConfig } from './contexts';
export type { VideoConfig } from './contexts';

export { registerComposition, getComposition, listCompositions } from './registry';
export type { CompositionConfig, CompositionMeta } from './registry';

export { Sequence, Series, Audio } from './components';
export type { SequenceProps, SeriesProps, AudioProps } from './components';

export { interpolate } from './interpolate';
export type { InterpolateOptions, ExtrapolateType } from './interpolate';

export { random } from './random';
export { staticFile } from './static-file';

export { delayRender, continueRender, cancelRender } from './delay-render';
export type { DelayRenderOptions } from './delay-render';

export { isRendering, isStudio } from './environment';
