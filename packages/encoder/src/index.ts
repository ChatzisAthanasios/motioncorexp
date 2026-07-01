import ffmpegStatic from 'ffmpeg-static';
import { spawn } from 'node:child_process';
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
  /** Output image path (extension decides the format; .png recommended for lossless). */
  outPath: string;
  logger?: Logger;
}

/**
 * Extract the exact source frame at `timeSeconds` out-of-process (SPEC-EDITORIAL
 * §3.8). This is the seam that makes video import deterministic: HTML <video> seek
 * is imprecise (→ flicker), so <OffthreadVideo> asks the renderer to pull the exact
 * frame via ffmpeg and presents it as a still. Same inputs → byte-identical output,
 * which is what the video-import determinism test asserts.
 */
export async function extractVideoFrame(opts: ExtractFrameOptions): Promise<{ outPath: string }> {
  const ffmpeg = (process.env.FFMPEG_BIN ?? ffmpegStatic) as string | null;
  if (!ffmpeg) throw new Error('No ffmpeg binary available for frame extraction.');
  const t = Math.max(0, opts.timeSeconds);
  // Accurate seek: -ss before -i (modern ffmpeg decodes to the exact timestamp),
  // one frame, overwrite. -an drops audio; -update writes a single image.
  const args = ['-y', '-ss', t.toFixed(6), '-i', opts.src, '-frames:v', '1', '-an', '-update', '1', opts.outPath];
  const log = opts.logger ? opts.logger.child('extract') : createLogger({ name: 'encoder' });
  log.debug('extract frame', { src: path.basename(opts.src), t });
  await new Promise<void>((resolve, reject) => {
    const child = spawn(ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString()));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`ffmpeg frame-extract exited ${code}\n${stderr.slice(-2000)}`)),
    );
  });
  return { outPath: opts.outPath };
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
