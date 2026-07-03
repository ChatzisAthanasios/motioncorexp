import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useCurrentFrame, useVideoConfig, delayRender, continueRender, isRendering } from '@motioncore/core';
import { computeFeatures, type AudioFeatures } from './audio-analysis';

export type { AudioFeatures } from './audio-analysis';

/** Features for the current frame, handed to the render function. */
export interface AudioFrame {
  /** RMS loudness now, in [0,1] (peak-normalised over the clip). */
  amplitude: number;
  /** Per-band magnitudes now, each in [0,1] (low → high frequency). */
  bands: number[];
}

export interface AudioReactiveProps {
  /** Audio URL — a staticFile() path or a data: URI. */
  src: string;
  /** Composition frame at which the audio starts (like <Audio startFrom>). Default 0. */
  startFrom?: number;
  /** Number of frequency bands exposed to the render fn. Default 8. */
  bands?: number;
  /** Render function (preferred as children). Receives the current frame's features. */
  children?: (frame: AudioFrame) => ReactNode;
  /** Render function (alternative to children, matching SPEC §8.3's `render` prop). */
  render?: (frame: AudioFrame) => ReactNode;
}

interface CacheEntry {
  features?: AudioFeatures;
  promise: Promise<AudioFeatures>;
}

function cache(): Map<string, CacheEntry> {
  const g = globalThis as Record<string, unknown>;
  const key = '__motioncore_audio_cache__';
  if (!g[key]) g[key] = new Map<string, CacheEntry>();
  return g[key] as Map<string, CacheEntry>;
}

type OfflineCtor = new (channels: number, length: number, sampleRate: number) => {
  decodeAudioData: (data: ArrayBuffer) => Promise<AudioBuffer>;
};

/** Decode an audio file to a mono Float32 PCM signal. Deterministic; no live playback. */
async function decodeMono(src: string): Promise<{ samples: Float32Array; sampleRate: number }> {
  const Ctor = (globalThis as { OfflineAudioContext?: OfflineCtor; webkitOfflineAudioContext?: OfflineCtor })
    .OfflineAudioContext ??
    (globalThis as { webkitOfflineAudioContext?: OfflineCtor }).webkitOfflineAudioContext;
  if (!Ctor) throw new Error('OfflineAudioContext unavailable');

  const res = await fetch(src);
  if (!res.ok) throw new Error(`fetch ${src} → ${res.status}`);
  const bytes = await res.arrayBuffer();

  const ctx = new Ctor(1, 1, 44100);
  const buf = await ctx.decodeAudioData(bytes.slice(0));

  const len = buf.length;
  const channels = buf.numberOfChannels;
  const mono = new Float32Array(len);
  for (let c = 0; c < channels; c++) {
    const data = buf.getChannelData(c);
    for (let i = 0; i < len; i++) mono[i] = (mono[i] ?? 0) + data[i]! / channels;
  }
  return { samples: mono, sampleRate: buf.sampleRate };
}

export interface UseAudioFeaturesOptions {
  /** Composition frame at which the audio starts (like <Audio startFrom>). Default 0. */
  startFrom?: number;
  /** Number of frequency bands to extract. Default 8. */
  bands?: number;
}

/**
 * The analysis half of <AudioReactive>, exposed as a hook: one offline
 * decode + feature pass per (src, startFrom, bands, fps, duration) behind the
 * same globalThis cache and delayRender barrier, returning the WHOLE per-frame
 * feature table (`null` until analysis lands — only observable in Studio;
 * render mode blocks capture until the table exists, and a failed decode
 * degrades to a flat zero signal). Prefer <AudioReactive> for single-frame
 * consumption; reach for the hook when a visual needs a WINDOW of frames
 * (WaveformLine's sliding window) or the full table. Instances that share the
 * same options share one analysis run.
 */
export function useAudioFeatures(src: string, options: UseAudioFeaturesOptions = {}): AudioFeatures | null {
  const { startFrom = 0, bands = 8 } = options;
  const { fps, durationInFrames } = useVideoConfig();
  const cacheKey = `${src}|${startFrom}|${bands}|${fps}|${durationInFrames}`;

  const [features, setFeatures] = useState<AudioFeatures | null>(() => cache().get(cacheKey)?.features ?? null);

  useEffect(() => {
    const existing = cache().get(cacheKey);
    if (existing?.features) {
      setFeatures(existing.features);
      return;
    }

    const blocking = isRendering();
    const handle = blocking ? delayRender(`AudioReactive: ${src}`, { timeoutInMilliseconds: 60_000 }) : -1;
    let cancelled = false;

    const analyze = async (): Promise<AudioFeatures> => {
      try {
        const { samples, sampleRate } = await decodeMono(src);
        return computeFeatures(samples, { sampleRate, fps, frames: durationInFrames, startFrom, bands });
      } catch {
        // Degrade to silence rather than hang the render (mirrors loadFont).
        return {
          amplitude: new Array<number>(durationInFrames).fill(0),
          bands: Array.from({ length: durationInFrames }, () => new Array<number>(bands).fill(0)),
          frames: durationInFrames,
          bandCount: bands,
        };
      }
    };

    const entry: CacheEntry = existing ?? { promise: analyze() };
    if (!existing) cache().set(cacheKey, entry);

    entry.promise
      .then((f) => {
        entry.features = f;
        if (!cancelled) setFeatures(f);
      })
      .finally(() => {
        if (blocking) continueRender(handle);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);

  return features;
}

/**
 * Drives any visual from audio (SPEC §8.3). On mount it runs a one-time OFFLINE
 * analysis pass — decode the file to PCM and precompute per-frame loudness +
 * frequency bands (see audio-analysis.ts) — then exposes `features[currentFrame]`
 * to a render function. There is no live Web Audio / AnalyserNode anywhere: the
 * signal is a pure function of the frame, so it is reproducible and survives
 * parallel-chunk rendering.
 *
 * The analysis is gated behind delayRender() in render mode, so capture waits until
 * features exist (frame 0 is never analysed-as-silence). If decode fails the barrier
 * is still released with a flat (zero) signal — a bad audio path degrades the visual,
 * it never hangs the render. In Studio it analyses without blocking preview.
 *
 * Analysis fps + start offset are taken from the composition, so sound and picture
 * stay aligned (SPEC §13.4).
 *
 * @example
 *   <AudioReactive src={staticFile('track.wav')}>
 *     {({ amplitude }) => <Bar scale={1 + amplitude} />}
 *   </AudioReactive>
 */
export function AudioReactive({ src, startFrom = 0, bands = 8, children, render }: AudioReactiveProps) {
  const { durationInFrames } = useVideoConfig();
  const frame = useCurrentFrame();
  const features = useAudioFeatures(src, { startFrom, bands });

  const clamped = Math.min(durationInFrames - 1, Math.max(0, frame));
  const current: AudioFrame = features
    ? {
        amplitude: features.amplitude[clamped] ?? 0,
        bands: features.bands[clamped] ?? new Array<number>(bands).fill(0),
      }
    : { amplitude: 0, bands: new Array<number>(bands).fill(0) };

  const fn = children ?? render;
  return <>{fn ? fn(current) : null}</>;
}
