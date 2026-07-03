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

export { PostProcessLayer, GRADES } from './post-process-layer';
export type { PostProcessLayerProps, GradeSpec, GradeName } from './post-process-layer';

// Tier 3 — viseme lip sync
export { LipSync } from './lip-sync';
export type { LipSyncProps, Viseme, VisemeEvent } from './lip-sync';

// Tier 3 — isometric diorama kit
export { IsoGrid, IsoTile, IsoFloor, IsoBox, isoProject, shade } from './iso';
export type { IsoGridProps, IsoTileProps, IsoFloorProps, IsoBoxProps, IsoGridState } from './iso';

// Tier 2 — deterministic glitch title treatment
export { GlitchText } from './glitch-text';
export type { GlitchTextProps } from './glitch-text';

export { GlowCard } from './glow-card';
export type { GlowCardProps } from './glow-card';

export { NoiseGradientBackground } from './noise-gradient-background';
export type { NoiseGradientBackgroundProps } from './noise-gradient-background';

export { AudioReactive } from './audio-reactive';
export type { AudioReactiveProps, AudioFrame } from './audio-reactive';

// Tier 2 — icon-to-icon shape morphing
export { MorphPath, interpolatePath, createPathInterpolator } from './morph-path';
export type { MorphPathProps, PathInterpolatorOptions } from './morph-path';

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

// Tier 4 — Rig2D character/pose kit (IMPROVEMENTS.md P5a §5.1)
export { Rig, Bone, Socket, useRigIdle, definePoses, resolvePoseAt, DEFAULT_RIG_TRANSITION, idleAt, breatheAt, blinkAt, dartAt, IDLE_ZERO, Bean, Stick } from './rig';
export type { RigProps, BoneProps, SocketProps, Pose, BonePose, PoseCue, ResolvedBonePose, ResolvePoseOptions, IdleState, IdleTuning, IdleOptions, CharacterBaseProps, BeanProps, BeanPalette, BeanBone, BeanSocket, StickProps, StickPalette, StickBone, StickSocket } from './rig';

// Tier 4 — flipbook image-sequence player (IMPROVEMENTS §P5a 5.2)
export { Flipbook, flipbookFrames } from './flipbook';
export type { FlipbookProps, FlipbookMode } from './flipbook';

// Tier 4 — arc-length path following (IMPROVEMENTS 5.3)
export { FollowPath, createPathSampler, pointOnPath } from './follow-path';
export type { FollowPathProps, FollowPathEase, PathSampler, PathPoint } from './follow-path';

// Tier 4 — text as SVG path geometry (camera-zoom-safe type)
export { useTextOutline, TextOutline, ScalePop, ChromeText, OutlineWriteOn } from './text-outline';
export type { UseTextOutlineOptions, TextOutlineGlyph, TextOutlineMetrics, TextOutlineProps, ScalePopProps, ChromeTextProps, OutlineWriteOnProps } from './text-outline';

// Tier 4 — whiteboard pack (RSA-Animate/VideoScribe: sketch, hand, wipe)
export { SketchReveal, DrawingHand, WipeAway } from './whiteboard';
export type { SketchRevealProps, DrawingHandProps, WipeAwayProps, SketchStroke, WipeDirection } from './whiteboard';

// Tier 5 — continuous particles (IMPROVEMENTS.md 5.7): ambient field, point emitter, seeded boids
export { ParticleField, Emitter } from './particle-field';
export type { ParticleFieldProps, EmitterProps, ParticleArea, ParticleSnapshot, ParticleShape } from './particle-field';

export { Swarm } from './swarm';
export type { SwarmProps, SwarmBounds, SwarmWeights } from './swarm';

// Tier 5 — impact + collage + boil (IMPROVEMENTS.md P5 §5.11 kit A)
export { ArchivalStack, TapeStrip } from './archival-stack';
export type { ArchivalStackProps, ArchivalItem, TapeStripProps } from './archival-stack';
export { LineBoil } from './line-boil';
export type { LineBoilProps } from './line-boil';
export { shake, SpeedLines, MotionTrail } from './impact';
export type { ShakeOptions, ShakeOffset, SpeedLinesProps, MotionTrailProps, MotionTrailGhost } from './impact';

// Tier 5 — structure kit (IMPROVEMENTS.md 5.11): multi-subpath morphing, staged-LOD zoom, hard cuts, visualizer prefabs
export { MorphGroup } from './morph-group';
export type { MorphGroupProps } from './morph-group';

export { ZoomPortal } from './zoom-portal';
export type { ZoomPortalProps, ZoomStage, ZoomPortalEase } from './zoom-portal';

export { CutList, cutsFromTranscript, poseTrack } from './cut-list';
export type { CutListProps, CutSpec, TranscriptWord, TranscriptGroupBy, CutsFromTranscriptOptions, PoseEvent } from './cut-list';

export { SpectrumBars, WaveformLine, PulseRing } from './visualizers';
export type { SpectrumBarsProps, WaveformLineProps, PulseRingProps } from './visualizers';

export { useAudioFeatures } from './audio-reactive';
export type { UseAudioFeaturesOptions, AudioFeatures } from './audio-reactive';
