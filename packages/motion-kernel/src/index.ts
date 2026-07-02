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

export { Pop } from './pop';
export type { PopProps } from './pop';

export { Burst } from './burst';
export type { BurstProps } from './burst';

export { PostProcessLayer } from './post-process-layer';
export type { PostProcessLayerProps } from './post-process-layer';

export { GlowCard } from './glow-card';
export type { GlowCardProps } from './glow-card';

export { NoiseGradientBackground } from './noise-gradient-background';
export type { NoiseGradientBackgroundProps } from './noise-gradient-background';

export { AudioReactive } from './audio-reactive';
export type { AudioReactiveProps, AudioFrame } from './audio-reactive';

// Editorial kit — kinetic typography (SPEC-EDITORIAL §B.2)
export { KineticText, Highlighter, Emphasis, JitterText } from './kinetic-text';
export type { KineticTextProps, KineticWord, HighlighterProps, EmphasisProps, JitterTextProps } from './kinetic-text';

// Editorial kit — annotations (SPEC-EDITORIAL §B.3)
export { DrawOn, Spotlight, PunchIn, BlurToFocus } from './annotations';
export type { DrawOnProps, DrawShape, SpotlightProps, PunchInProps, BlurToFocusProps } from './annotations';

// Editorial kit — lower-thirds & citations (SPEC-EDITORIAL §B.4)
export { LowerThird, SourceCard, Chyron } from './lower-thirds';
export type { LowerThirdProps, SourceCardProps, ChyronProps, Corner } from './lower-thirds';

// Editorial kit — callouts & quotes (SPEC-EDITORIAL §B.2)
export { Callout, QuoteCard } from './callout';
export type { CalloutProps, QuoteCardProps } from './callout';
