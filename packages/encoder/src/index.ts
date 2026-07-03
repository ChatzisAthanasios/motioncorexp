import ffmpegStatic from 'ffmpeg-static';
import { spawn } from 'node:child_process';
import { unlink } from 'node:fs/promises';
import path from 'node:path';
import { createLogger, type Logger } from '@motioncore/logger';

/**
 * One muxed audio track (SPEC-EDITORIAL §3.5). The encoder applies operations in
 * the fixed order trim → stretch → volume → offset:
 *   - trim:    startFromSeconds/endAtSeconds select the source span (input -ss/-t)
 *   - stretch: playbackRate via atempo
 *   - volume:  per-frame linear-gain envelope → a piecewise-linear volume expression
 *   - offset:  startInVideoSeconds via adelay (keeps narration sequential across
 *              transitioning scenes — the audio-stacking gotcha)
 */
export interface AudioTrackInput {
  /** Local file path to the decoded/downloaded source. */
  file: string;
  /** Output-timeline seconds at which this track begins. */
  startInVideoSeconds: number;
  /** Seconds into the source to start (trim head). */
  startFromSeconds: number;
  /** Seconds into the source to stop, or null for the source end. */
  endAtSeconds: number | null;
  /** Speed multiplier (1 = normal). */
  playbackRate: number;
  /** Loop the source to fill the window. */
  loop: boolean;
  /** Per-frame linear gain over the active window. */
  volume: number[];
  /** fps the volume envelope is sampled at (= composition fps). */
  fps: number;
}

export interface EncodeOptions {
  frameDir: string;
  fps: number;
  outputPath: string;
  imageFormat?: 'png' | 'jpeg';
  /** h264 CRF; default 18 (≈ visually lossless). See SPEC §11.2. */
  crf?: number;
  preset?: string;
  /** Legacy single-track convenience. Prefer `audioTracks`. */
  audioTrack?: string;
  /** Seconds into the legacy audio track to start. */
  audioOffsetSeconds?: number;
  /** Multi-track audio manifest (SPEC-EDITORIAL §3.5). Muxed with a filter graph. */
  audioTracks?: AudioTrackInput[];
  /** Log the exact ffmpeg invocation at info level (otherwise it's logged at debug). */
  verbose?: boolean;
  /** Structured logger; default: a logger named 'encoder'. */
  logger?: Logger;
  onLog?: (chunk: string) => void;
}

export interface EncodeResult {
  outputPath: string;
}

export interface ExtractFrameOptions {
  /** Local video file path. */
  src: string;
  /** Exact timestamp (seconds) to extract. */
  timeSeconds: number;
  /** Output image path (extension decides the format; .png recommended for lossless + alpha). */
  outPath: string;
  /**
   * Chroma-key the frame during extraction (`chromakey` → optional `despill` →
   * `format=rgba`). A fully RESOLVED spec: the caller fills every field (defaults
   * live in @motioncore/media's `canonicalChroma`), so the ffmpeg filter string —
   * and therefore the output bytes — is pinned by the cache key alone.
   */
  chromaKey?: {
    /** Key color, '#rrggbb' (lowercase). */
    color: string;
    /** chromakey similarity, 0.01 (exact color only) – 1 (everything). */
    similarity: number;
    /** chromakey blend (edge softness), 0–1. */
    blend: number;
    /** Despill pass after keying, or false to skip it. */
    despill: false | { type: 'green' | 'blue'; mix: number };
  };
  /** Force RGBA output (preserve source alpha) even without keying. */
  transparent?: boolean;
  logger?: Logger;
}

/** '#rrggbb' → 'rrggbb' for ffmpeg's 0xRRGGBB color syntax. */
const hex6 = (color: string): string => color.replace(/^#/, '').toLowerCase();

/**
 * Guard the key color before it is interpolated into the `-vf` filter string. Commas
 * and colons are filtergraph syntax, so an unvalidated color (e.g. from a direct
 * programmatic caller — the bundler's network path already validates) could inject
 * filter nodes. The color is expected pre-resolved to '#rrggbb', but re-checking here
 * is defense-in-depth that costs nothing.
 */
const HEX6 = /^#?[0-9a-f]{6}$/i;

/** True for .webm sources, which need the libvpx decoder family to keep alpha. */
const isWebm = (src: string): boolean => src.toLowerCase().endsWith('.webm');

/**
 * The `-vf` chain for keying/alpha, or null for the plain path. `format=rgba` is
 * load-bearing: it pins the PNG encoder to RGBA regardless of the decoder's pixel
 * format, so output bytes never depend on ffmpeg's automatic format negotiation.
 */
function buildExtractFilter(opts: ExtractFrameOptions): string | null {
  if (opts.chromaKey) {
    const { color, similarity, blend, despill } = opts.chromaKey;
    if (!HEX6.test(color.trim())) {
      throw new Error(`extractVideoFrame: chromaKey.color must be a '#rrggbb' hex color, got '${color}'.`);
    }
    if (!Number.isFinite(similarity) || !Number.isFinite(blend)) {
      throw new Error('extractVideoFrame: chromaKey.similarity and .blend must be finite numbers.');
    }
    if (despill && !Number.isFinite(despill.mix)) {
      throw new Error('extractVideoFrame: chromaKey.despill.mix must be a finite number.');
    }
    const parts = [`chromakey=0x${hex6(color)}:${similarity.toFixed(6)}:${blend.toFixed(6)}`];
    if (despill) parts.push(`despill=type=${despill.type}:mix=${despill.mix.toFixed(6)}`);
    parts.push('format=rgba');
    return parts.join(',');
  }
  if (opts.transparent) return 'format=rgba';
  return null;
}

/** Run one ffmpeg invocation, rejecting with the tail of stderr on a non-zero exit. */
function runExtract(ffmpeg: string, args: string[]): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString()));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`ffmpeg frame-extract exited ${code}\n${stderr.slice(-2000)}`)),
    );
  });
}

/**
 * Extract the exact source frame at `timeSeconds` out-of-process (SPEC-EDITORIAL
 * §3.8). This is the seam that makes video import deterministic: HTML <video> seek
 * is imprecise (→ flicker), so <OffthreadVideo> asks the renderer to pull the exact
 * frame via ffmpeg and presents it as a still. Same inputs → byte-identical output,
 * which is what the video-import determinism test asserts.
 *
 * .webm decoder ladder: ffmpeg's NATIVE vp9 decoder silently drops the VP9-alpha
 * side stream (transparent webms extract opaque — the confirmed 5.10 bug); only
 * `libvpx-vp9` decodes yuva420p. A .webm may instead be VP8-alpha (`libvpx`), and
 * ffmpeg-static ships no ffprobe, so we probe by decoding with a FIXED retry
 * ladder: libvpx-vp9 → libvpx → default. The order never changes, so which decoder
 * wins is a pure function of the input file — output stays input-determined.
 */
export async function extractVideoFrame(opts: ExtractFrameOptions): Promise<{ outPath: string }> {
  const ffmpeg = (process.env.FFMPEG_BIN ?? ffmpegStatic) as string | null;
  if (!ffmpeg) throw new Error('No ffmpeg binary available for frame extraction.');
  const t = Math.max(0, opts.timeSeconds);
  const filter = buildExtractFilter(opts);
  const decoderLadder: string[][] = isWebm(opts.src) ? [['-c:v', 'libvpx-vp9'], ['-c:v', 'libvpx'], []] : [[]];
  const log = opts.logger ? opts.logger.child('extract') : createLogger({ name: 'encoder' });

  let lastError: unknown;
  for (const decoder of decoderLadder) {
    // Accurate seek: -ss before -i (modern ffmpeg decodes to the exact timestamp),
    // one frame, overwrite. -an drops audio; -update writes a single image. Decoder
    // args are INPUT options and must precede -i; the -vf chain follows the input.
    const args = ['-y', ...decoder, '-ss', t.toFixed(6), '-i', opts.src];
    if (filter) args.push('-vf', filter);
    args.push('-frames:v', '1', '-an', '-update', '1', opts.outPath);
    log.debug('extract frame', { src: path.basename(opts.src), t, decoder: decoder.join(' ') || 'default', filter: filter ?? 'none' });
    try {
      await runExtract(ffmpeg, args);
      return { outPath: opts.outPath };
    } catch (err) {
      lastError = err;
    }
  }
  // Never leave a partial image behind — the bundler's frame cache treats an
  // existing outPath as a finished extraction.
  await unlink(opts.outPath).catch(() => undefined);
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

/** Max breakpoints in a volume expression before uniform downsampling (keeps the filter string bounded). */
const MAX_VOLUME_BREAKPOINTS = 400;
const EPS = 1e-4;

/** Reduce a per-frame envelope to (time, gain) breakpoints, dropping near-collinear points. */
function simplifyEnvelope(volume: number[], fps: number): Array<[number, number]> {
  const pts: Array<[number, number]> = volume.map((v, f) => [f / fps, v] as [number, number]);
  if (pts.length <= 2) return pts;
  const keep: Array<[number, number]> = [pts[0]!];
  for (let i = 1; i < pts.length - 1; i++) {
    const [t0, v0] = keep[keep.length - 1]!;
    const [t1, v1] = pts[i]!;
    const [t2, v2] = pts[i + 1]!;
    // Predicted v1 if it lay on the line t0→t2; keep the point only if it deviates.
    const predicted = t2 === t0 ? v0 : v0 + ((v2 - v0) * (t1 - t0)) / (t2 - t0);
    if (Math.abs(v1 - predicted) > EPS) keep.push(pts[i]!);
  }
  keep.push(pts[pts.length - 1]!);

  if (keep.length <= MAX_VOLUME_BREAKPOINTS) return keep;
  // Uniform downsample (deterministic) if still too many.
  const out: Array<[number, number]> = [];
  const stride = keep.length / MAX_VOLUME_BREAKPOINTS;
  for (let i = 0; i < MAX_VOLUME_BREAKPOINTS; i++) out.push(keep[Math.floor(i * stride)]!);
  out[out.length - 1] = keep[keep.length - 1]!;
  return out;
}

const fmt = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(6));

/**
 * Build an ffmpeg `volume` filter arg for a per-frame envelope. Constant envelopes
 * collapse to `volume=<c>`; varying ones become a piecewise-linear expression in the
 * local stream time `t` (evaluated per audio frame).
 */
function buildVolumeFilter(volume: number[], fps: number): string | null {
  if (volume.length === 0) return null;
  const allSame = volume.every((v) => Math.abs(v - volume[0]!) < EPS);
  if (allSame) {
    const c = volume[0]!;
    return Math.abs(c - 1) < EPS ? null : `volume=${fmt(c)}`;
  }
  const pts = simplifyEnvelope(volume, fps);
  // Nested if() ladder: for t < t[i+1], linear-interpolate between point i and i+1.
  let expr = fmt(pts[pts.length - 1]![1]); // tail: hold the last value
  for (let i = pts.length - 2; i >= 0; i--) {
    const [t0, v0] = pts[i]!;
    const [t1, v1] = pts[i + 1]!;
    const seg =
      t1 === t0
        ? fmt(v1)
        : `${fmt(v0)}+(${fmt(v1 - v0)})*(t-${fmt(t0)})/${fmt(t1 - t0)}`;
    expr = `if(lt(t,${fmt(t1)}),${seg},${expr})`;
  }
  return `volume=eval=frame:volume='${expr}'`;
}

/** atempo chain for a playback-rate multiplier (atempo per-stage is limited to [0.5,2]). */
function buildAtempoChain(rate: number): string[] {
  if (Math.abs(rate - 1) < EPS || rate <= 0) return [];
  let r = rate;
  const stages: number[] = [];
  while (r > 2) {
    stages.push(2);
    r /= 2;
  }
  while (r < 0.5) {
    stages.push(0.5);
    r /= 0.5;
  }
  stages.push(r);
  return stages.map((s) => `atempo=${fmt(s)}`);
}

/** Assemble ffmpeg args (inputs + filter graph) for the audio tracks. */
function buildAudioArgs(tracks: AudioTrackInput[]): { inputs: string[]; filter: string | null; map: string[] } {
  const active = tracks.filter((t) => t.volume.length > 0);
  if (active.length === 0) return { inputs: [], filter: null, map: [] };

  const inputs: string[] = [];
  const chains: string[] = [];
  const labels: string[] = [];

  active.forEach((t, i) => {
    const rate = t.playbackRate > 0 ? t.playbackRate : 1;
    const windowSeconds = t.volume.length / t.fps;
    // Source span to read = window length in *source* time = window * rate.
    const srcSpan = windowSeconds * rate;
    if (t.loop) inputs.push('-stream_loop', '-1');
    if (t.startFromSeconds > 0) inputs.push('-ss', fmt(t.startFromSeconds));
    inputs.push('-t', fmt(srcSpan), '-i', t.file);

    // filter_complex input index is i+1 (input 0 is the frame sequence).
    const parts: string[] = [];
    parts.push(...buildAtempoChain(rate));
    const vol = buildVolumeFilter(t.volume, t.fps);
    if (vol) parts.push(vol);
    // Trim to the exact window after tempo, then delay to the track's start.
    parts.push(`atrim=0:${fmt(windowSeconds)}`, 'asetpts=PTS-STARTPTS');
    const delayMs = Math.round(t.startInVideoSeconds * 1000);
    if (delayMs > 0) parts.push(`adelay=${delayMs}:all=1`);

    const label = `a${i}`;
    labels.push(`[${label}]`);
    chains.push(`[${i + 1}:a]${parts.join(',')}[${label}]`);
  });

  if (active.length === 1) {
    // Single track: expose it directly as [aout].
    const chain = chains[0]!.replace(/\[a0\]$/, '[aout]');
    return { inputs, filter: chain, map: ['-map', '[aout]'] };
  }

  const mix = `${labels.join('')}amix=inputs=${active.length}:duration=longest:normalize=0[aout]`;
  return { inputs, filter: [...chains, mix].join(';'), map: ['-map', '[aout]'] };
}

/**
 * Encode a numbered frame sequence to h264/mp4. Critically (SPEC §3.4 / §11.3):
 * browser frames are full-range sRGB RGB; we BOTH convert (scale filter) AND tag
 * (container + x264 VUI) to BT.709 limited yuv420p so colors don't wash out.
 * Output is forced CFR (SPEC §11.4). Multi-track audio (SPEC-EDITORIAL §3.5) is
 * muxed via a filter graph (trim → stretch → volume → offset → amix).
 */
export async function encode(opts: EncodeOptions): Promise<EncodeResult> {
  const ffmpeg = (process.env.FFMPEG_BIN ?? ffmpegStatic) as string | null;
  if (!ffmpeg) {
    throw new Error('No ffmpeg binary available: ffmpeg-static returned null and FFMPEG_BIN is unset.');
  }

  const {
    frameDir,
    fps,
    outputPath,
    imageFormat = 'png',
    crf = 18,
    preset = 'slow',
    audioTrack,
    audioOffsetSeconds,
    audioTracks,
  } = opts;

  const ext = imageFormat === 'jpeg' ? 'jpg' : 'png';
  const inputPattern = path.join(frameDir, `frame_%06d.${ext}`);

  const args: string[] = ['-y', '-framerate', String(fps), '-i', inputPattern];

  // Resolve the audio inputs: the multi-track manifest, or the legacy single track.
  const tracks: AudioTrackInput[] = audioTracks ?? [];
  const useLegacy = tracks.length === 0 && !!audioTrack;
  const audio = tracks.length > 0 ? buildAudioArgs(tracks) : { inputs: [], filter: null, map: [] };

  if (audio.inputs.length > 0) args.push(...audio.inputs);
  if (useLegacy) {
    if (audioOffsetSeconds && audioOffsetSeconds > 0) args.push('-ss', String(audioOffsetSeconds));
    args.push('-i', audioTrack!);
  }

  const videoFilter = 'scale=in_range=full:out_range=tv:in_color_matrix=bt709:out_color_matrix=bt709,format=yuv420p';

  if (audio.filter) {
    // Video filter must run in the same graph when filter_complex is present.
    args.push('-filter_complex', `[0:v]${videoFilter}[v];${audio.filter}`, '-map', '[v]', ...audio.map);
  } else {
    args.push('-vf', videoFilter);
  }

  args.push(
    '-c:v', 'libx264',
    '-preset', preset,
    '-crf', String(crf),
    '-tune', 'animation',
    '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709:range=tv',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-colorspace', 'bt709',
    '-color_range', 'tv',
    '-fps_mode', 'cfr',
    '-r', String(fps),
  );

  const hasAudio = audio.filter !== null || useLegacy;
  if (hasAudio) {
    if (useLegacy) args.push('-map', '0:v');
    args.push('-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-shortest');
  }

  args.push('-movflags', '+faststart', outputPath);

  const log = opts.logger ? opts.logger.child('encoder') : createLogger({ name: 'encoder' });
  const invocation = `${ffmpeg} ${args.join(' ')}`;
  if (opts.verbose) log.info('ffmpeg invocation', { cmd: invocation });
  else log.debug('ffmpeg invocation', { cmd: invocation });

  const startedAt = Date.now();
  await new Promise<void>((resolve, reject) => {
    const child = spawn(ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (d: Buffer) => {
      const s = d.toString();
      stderr += s;
      opts.onLog?.(s);
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}\n${stderr.slice(-4000)}`));
    });
  });

  log.info('encode complete', { output: path.basename(outputPath), ms: Date.now() - startedAt });
  return { outputPath };
}
