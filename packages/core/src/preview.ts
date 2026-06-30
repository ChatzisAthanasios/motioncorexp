// Frame-context providers for first-party preview hosts (Studio's <Player>, SPEC §10).
//
// Studio drives useCurrentFrame() by providing these contexts in REAL TIME off a
// requestAnimationFrame loop — the one place real-time frame updates are correct
// (preview, not capture). It deliberately re-exports straight from ./contexts and
// nothing else, so importing this entry does NOT install the deterministic clock
// shim (that lives in ./shim, pulled in only by the render bundle): the Studio
// preview must read the real wall clock to play back at the composition's fps.
//
// These are the SAME context objects useCurrentFrame()/useVideoConfig() read from
// — tsup code-splits ./contexts into a shared chunk, so the '.' and './preview'
// entries reference one instance. A Provider here therefore feeds a consumer there.
export { FrameContext, VideoConfigContext, SequenceContext } from './contexts';
export type { VideoConfig, SequenceContextValue } from './contexts';
