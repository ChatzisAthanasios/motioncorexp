import ffmpegStatic from 'ffmpeg-static';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { createLogger, type Logger } from '@motioncore/logger';

export interface EncodeOptions {
  frameDir: string;
  fps: number;
  outputPath: string;
  imageFormat?: 'png' | 'jpeg';
  /** h264 CRF; default 18 (≈ visually lossless). See SPEC §11.2. */
  crf?: number;
  preset?: string;
  audioTrack?: string;
  /** Seconds into the audio track to start (the <Audio startFrom> use case). */
  audioOffsetSeconds?: number;
  /** Log the exact ffmpeg invocation at info level (otherwise it's logged at debug). */
  verbose?: boolean;
  /** Structured logger; default: a logger named 'encoder'. */
  logger?: Logger;
  onLog?: (chunk: string) => void;
}

export interface EncodeResult {
  outputPath: string;
}

/**
 * Encode a numbered frame sequence to h264/mp4. Critically (SPEC §3.4 / §11.3):
 * browser frames are full-range sRGB RGB; we BOTH convert (scale filter) AND tag
 * (container + x264 VUI) to BT.709 limited yuv420p so colors don't wash out.
 * Output is forced CFR (SPEC §11.4).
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
  } = opts;

  const ext = imageFormat === 'jpeg' ? 'jpg' : 'png';
  const inputPattern = path.join(frameDir, `frame_%06d.${ext}`);

  const args: string[] = ['-y', '-framerate', String(fps), '-i', inputPattern];

  if (audioTrack) {
    if (audioOffsetSeconds && audioOffsetSeconds > 0) args.push('-ss', String(audioOffsetSeconds));
    args.push('-i', audioTrack);
  }

  args.push(
    '-c:v', 'libx264',
    '-preset', preset,
    '-crf', String(crf),
    '-tune', 'animation',
    '-vf', 'scale=in_range=full:out_range=tv:in_color_matrix=bt709:out_color_matrix=bt709,format=yuv420p',
    '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709:range=tv',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-colorspace', 'bt709',
    '-color_range', 'tv',
    '-fps_mode', 'cfr',
    '-r', String(fps),
  );

  if (audioTrack) {
    args.push('-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-shortest');
  }

  args.push('-movflags', '+faststart', outputPath);

  const log = opts.logger ? opts.logger.child('encoder') : createLogger({ name: 'encoder' });
  // Log the exact invocation so it is inspectable/debuggable (SPEC §6/§11) — at info
  // when verbose, else debug.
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
