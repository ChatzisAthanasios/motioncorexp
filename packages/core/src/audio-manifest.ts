/**
 * Audio manifest collection (SPEC-EDITORIAL §3.5 / §A.1). `<Audio>` renders no
 * pixels; instead, in render mode it registers a *declaration* — src, timing,
 * per-frame volume envelope, playback rate — into this page-side store. The
 * renderer reads the store from every parallel chunk and unions them (each chunk
 * only mounts the audio whose window intersects its frame range), producing the
 * complete manifest that the encoder muxes with ffmpeg.
 *
 * Determinism: the volume envelope for the *whole* active window is precomputed
 * at registration time from the (pure) volume function + fps, so it does not
 * depend on which frames a given chunk happened to render.
 */

export interface AudioAssetDeclaration {
  /** Source URL exactly as passed to <Audio src> (a staticFile() path or data: URI). */
  src: string;
  /** Composition frame at which playback begins (the enclosing <Sequence> offset). */
  startInVideoFrame: number;
  /** Active window length, in composition frames. */
  durationInFrames: number;
  /** Seconds into the source track to start (the <Audio startFrom> trim). */
  startFromSeconds: number;
  /** Seconds into the source track to stop, or null for "until the end". */
  endAtSeconds: number | null;
  /** Speed multiplier (1 = normal). Encoder applies it via atempo. */
  playbackRate: number;
  /** Loop the source to fill the window. */
  loop: boolean;
  /** Muted tracks are dropped from the mux entirely. */
  muted: boolean;
  /** Per-frame linear gain over [startInVideoFrame, startInVideoFrame+durationInFrames). */
  volume: number[];
}

interface AudioStore {
  assets: Map<string, AudioAssetDeclaration>;
}

const KEY = '__motioncore_audio_manifest__';

function store(): AudioStore {
  const g = globalThis as Record<string, unknown>;
  if (!g[KEY]) g[KEY] = { assets: new Map<string, AudioAssetDeclaration>() } satisfies AudioStore;
  return g[KEY] as AudioStore;
}

/** Stable across parallel chunks: same logical <Audio> → same key → deduped on union. */
function keyFor(a: AudioAssetDeclaration): string {
  return `${a.src}@${a.startInVideoFrame}+${a.durationInFrames}#${a.startFromSeconds}`;
}

/** Register (or overwrite) an audio declaration. Called by <Audio> on mount in render mode. */
export function registerAudioAsset(asset: AudioAssetDeclaration): void {
  store().assets.set(keyFor(asset), asset);
}

/** The declarations collected so far in this page/context. The renderer unions these across chunks. */
export function getAudioManifest(): AudioAssetDeclaration[] {
  return [...store().assets.values()];
}

/** Clear the store (the renderer calls the equivalent when recycling a context). */
export function resetAudioManifest(): void {
  store().assets.clear();
}
