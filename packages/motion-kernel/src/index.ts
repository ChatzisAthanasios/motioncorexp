// @motioncore/motion-kernel — premium-by-default animation components.
//
// Design thesis (SPEC §1): every component here must produce acceptable output
// with ZERO configuration. Props exist to override, not to complete, the default.
// If a component looks unfinished with only its required props, that is a defect
// in the component, not a documentation gap.

export { useSeekedTimeline } from './use-seeked-timeline';
export { loadFont } from './load-font';
export type { LoadFontOptions } from './load-font';
export { tokens } from './tokens';
export type { Tokens } from './tokens';

export { KenBurnsImage } from './ken-burns-image';
export type { KenBurnsImageProps } from './ken-burns-image';

export { AnimatedCounter } from './animated-counter';
export type { AnimatedCounterProps } from './animated-counter';

export { FadeIn } from './fade-in';
export type { FadeInProps } from './fade-in';

export { PostProcessLayer } from './post-process-layer';
export type { PostProcessLayerProps } from './post-process-layer';

export { GlowCard } from './glow-card';
export type { GlowCardProps } from './glow-card';

export { NoiseGradientBackground } from './noise-gradient-background';
export type { NoiseGradientBackgroundProps } from './noise-gradient-background';

export { AudioReactive } from './audio-reactive';
export type { AudioReactiveProps, AudioFrame } from './audio-reactive';
