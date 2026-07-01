/**
 * getAudioDurationInSeconds (SPEC-EDITORIAL §3.1 / §A.2) — the primitive that lets
 * the voiceover set the video length: `calculateMetadata` measures the VO and
 * returns `durationInFrames = ceil(seconds * fps)`.
 *
 * Browser-safe by design (SPEC-EDITORIAL O6): it decodes with OfflineAudioContext —
 * the same deterministic decode path AudioReactive uses — so it runs identically in
 * Studio's on-load metadata pass and in the renderer's pre-render pass, with no
 * Node-only media parsing. Results are cached per src so repeated calls are cheap.
 */

type OfflineCtor = new (channels: number, length: number, sampleRate: number) => {
  decodeAudioData: (data: ArrayBuffer) => Promise<{ duration: number }>;
};

function cache(): Map<string, Promise<number>> {
  const g = globalThis as Record<string, unknown>;
  const key = '__motioncore_audio_duration_cache__';
  if (!g[key]) g[key] = new Map<string, Promise<number>>();
  return g[key] as Map<string, Promise<number>>;
}

async function measure(src: string): Promise<number> {
  const Ctor =
    (globalThis as { OfflineAudioContext?: OfflineCtor; webkitOfflineAudioContext?: OfflineCtor })
      .OfflineAudioContext ??
    (globalThis as { webkitOfflineAudioContext?: OfflineCtor }).webkitOfflineAudioContext;
  if (!Ctor) {
    throw new Error(
      'getAudioDurationInSeconds() requires OfflineAudioContext (a browser context). It must run inside calculateMetadata, not in Node.',
    );
  }
  const res = await fetch(src);
  if (!res.ok) throw new Error(`getAudioDurationInSeconds: fetch ${src} → ${res.status}`);
  const bytes = await res.arrayBuffer();
  const ctx = new Ctor(1, 1, 44100);
  const buf = await ctx.decodeAudioData(bytes.slice(0));
  return buf.duration;
}

/** Duration, in seconds, of the audio at `src` (a staticFile() path or data: URI). */
export function getAudioDurationInSeconds(src: string): Promise<number> {
  const c = cache();
  const hit = c.get(src);
  if (hit) return hit;
  const p = measure(src);
  c.set(src, p);
  // Don't cache a rejection permanently (a transient fetch failure should be retryable).
  p.catch(() => c.delete(src));
  return p;
}
