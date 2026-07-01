// @motioncore/captions/transcribe — Node-only VO → Caption[] (SPEC-EDITORIAL §3.3 / §A.4).
//
// Wraps Whisper.cpp (local, word-level via --dtw) with an OpenAI-Whisper-API adapter
// as a fallback. Emits the browser-safe Caption[] interchange (from @motioncore/core)
// so the animated components can sync to speech. A transcription failure should be
// treated as non-blocking by the caller (degrade to no captions).
import ffmpegStatic from 'ffmpeg-static';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, mkdtemp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import type { Caption } from '@motioncore/core';

export type TranscribeAdapter = 'whisper.cpp' | 'openai';

export interface TranscribeOptions {
  /** Audio file to transcribe. */
  input: string;
  /** Whisper model name (e.g. 'base.en', 'small'). Default 'base.en'. */
  model?: string;
  /** Word-level timing (Whisper.cpp --dtw / OpenAI word granularity). Default true. */
  words?: boolean;
  /** Language hint (e.g. 'en'). Optional. */
  language?: string;
  /** Which backend to use. Default 'whisper.cpp'. */
  adapter?: TranscribeAdapter;
  /** OpenAI API key (for the 'openai' adapter). Via .env — never hard-code. */
  openaiApiKey?: string;
  /** Override the Whisper.cpp binary path (else MOTIONCORE_WHISPER or PATH). */
  whisperBin?: string;
  /** Override the ggml model path (else ~/.motioncore/whisper/ggml-<model>.bin). */
  whisperModelPath?: string;
  onLog?: (s: string) => void;
}

function run(bin: string, args: string[], onLog?: (s: string) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    child.stdout.on('data', (d: Buffer) => onLog?.(d.toString()));
    child.stderr.on('data', (d: Buffer) => {
      err += d.toString();
      onLog?.(d.toString());
    });
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`${path.basename(bin)} exited ${code}\n${err.slice(-2000)}`)),
    );
  });
}

/** Convert any audio to the 16 kHz mono 16-bit WAV Whisper.cpp requires. */
async function toWav16k(input: string, outPath: string, onLog?: (s: string) => void): Promise<string> {
  const ffmpeg = (process.env.FFMPEG_BIN ?? ffmpegStatic) as string | null;
  if (!ffmpeg) throw new Error('ffmpeg-static unavailable for audio conversion.');
  await run(ffmpeg, ['-y', '-i', input, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', outPath], onLog);
  return outPath;
}

function resolveWhisperBin(override?: string): string {
  const candidates = [override, process.env.MOTIONCORE_WHISPER, 'whisper-cli', 'whisper-cpp', 'main'].filter(
    Boolean,
  ) as string[];
  for (const c of candidates) {
    if (path.isAbsolute(c) && existsSync(c)) return c;
  }
  // Fall back to the first name; spawn will surface ENOENT with guidance if absent.
  return candidates[0] ?? 'whisper-cli';
}

function resolveModelPath(model: string, override?: string): string {
  if (override) return override;
  return path.join(os.homedir(), '.motioncore', 'whisper', `ggml-${model}.bin`);
}

interface WhisperFullToken {
  text: string;
  offsets?: { from: number; to: number };
  t_dtw?: number;
  p?: number;
}
interface WhisperSegment {
  text: string;
  offsets: { from: number; to: number };
  tokens?: WhisperFullToken[];
}
interface WhisperJson {
  transcription: WhisperSegment[];
}

function isWordToken(t: WhisperFullToken): boolean {
  // whisper.cpp emits special tokens like "[_BEG_]" / "[_TT_..]" — skip them.
  return !!t.text && !/^\[_|^<\|/.test(t.text.trim());
}

/** Map Whisper.cpp full-JSON to Caption[] (word-level if tokens/DTW are present). */
function whisperJsonToCaptions(json: WhisperJson, words: boolean): Caption[] {
  const captions: Caption[] = [];
  for (const seg of json.transcription ?? []) {
    const tokens = (seg.tokens ?? []).filter(isWordToken);
    if (words && tokens.length > 0 && tokens.some((t) => t.offsets)) {
      for (const t of tokens) {
        const from = t.offsets?.from ?? seg.offsets.from;
        const to = t.offsets?.to ?? seg.offsets.to;
        captions.push({
          text: t.text,
          startMs: from,
          endMs: to,
          timestampMs: typeof t.t_dtw === 'number' && t.t_dtw >= 0 ? t.t_dtw * 10 : null,
          confidence: typeof t.p === 'number' ? t.p : null,
        });
      }
    } else {
      captions.push({
        text: seg.text.trim(),
        startMs: seg.offsets.from,
        endMs: seg.offsets.to,
        timestampMs: null,
        confidence: null,
      });
    }
  }
  return captions;
}

async function transcribeWhisperCpp(opts: TranscribeOptions, workDir: string): Promise<Caption[]> {
  const model = opts.model ?? 'base.en';
  const bin = resolveWhisperBin(opts.whisperBin);
  const modelPath = resolveModelPath(model, opts.whisperModelPath);
  if (!existsSync(modelPath)) {
    throw new Error(
      `Whisper model not found at ${modelPath}. Download it (~ up to 1.5GB for base) and place it there, ` +
        `or pass whisperModelPath. See SPEC-EDITORIAL O2.`,
    );
  }
  const wav = await toWav16k(opts.input, path.join(workDir, 'audio-16k.wav'), opts.onLog);
  const outBase = path.join(workDir, 'out');
  const args = ['-m', modelPath, '-f', wav, '--output-json-full', '-of', outBase];
  if (opts.words ?? true) args.push('-ml', '1', '--dtw', model);
  if (opts.language) args.push('-l', opts.language);
  await run(bin, args, opts.onLog);
  const jsonPath = `${outBase}.json`;
  if (!existsSync(jsonPath)) throw new Error(`Whisper.cpp produced no JSON at ${jsonPath}.`);
  const json = JSON.parse(await readFile(jsonPath, 'utf8')) as WhisperJson;
  return whisperJsonToCaptions(json, opts.words ?? true);
}

interface OpenAIWord {
  word: string;
  start: number;
  end: number;
}
interface OpenAIVerbose {
  words?: OpenAIWord[];
  text?: string;
}

async function transcribeOpenAI(opts: TranscribeOptions): Promise<Caption[]> {
  const key = opts.openaiApiKey ?? process.env.OPENAI_API_KEY;
  if (!key) throw new Error('OpenAI adapter requires openaiApiKey (or OPENAI_API_KEY).');
  const bytes = await readFile(opts.input);
  if (bytes.byteLength > 25 * 1024 * 1024) {
    throw new Error('OpenAI transcription is capped at 25 MB (~13 min). Chunk the audio or use Whisper.cpp.');
  }
  const form = new FormData();
  form.append('file', new Blob([bytes]), path.basename(opts.input));
  form.append('model', 'whisper-1');
  form.append('response_format', 'verbose_json');
  if (opts.words ?? true) form.append('timestamp_granularities[]', 'word');
  if (opts.language) form.append('language', opts.language);

  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
    body: form,
  });
  if (!res.ok) throw new Error(`OpenAI transcription → ${res.status}: ${(await res.text()).slice(0, 400)}`);
  const data = (await res.json()) as OpenAIVerbose;
  if (data.words && data.words.length > 0) {
    return data.words.map((w) => ({
      text: ` ${w.word}`,
      startMs: Math.round(w.start * 1000),
      endMs: Math.round(w.end * 1000),
      timestampMs: null,
      confidence: null,
    }));
  }
  return data.text
    ? [{ text: data.text.trim(), startMs: 0, endMs: 0, timestampMs: null, confidence: null }]
    : [];
}

/** Transcribe an audio file to Caption[] using the selected adapter. */
export async function transcribe(opts: TranscribeOptions): Promise<Caption[]> {
  const adapter = opts.adapter ?? 'whisper.cpp';
  if (adapter === 'openai') return transcribeOpenAI(opts);
  const workDir = await mkdtemp(path.join(os.tmpdir(), 'motioncore-transcribe-'));
  return transcribeWhisperCpp(opts, workDir);
}

/** Transcribe and write the Caption[] JSON to `output` (creating parent dirs). */
export async function transcribeToFile(
  opts: TranscribeOptions & { output: string },
): Promise<{ output: string; captions: Caption[] }> {
  const captions = await transcribe(opts);
  await mkdir(path.dirname(opts.output), { recursive: true });
  await writeFile(opts.output, JSON.stringify(captions, null, 2), 'utf8');
  return { output: opts.output, captions };
}
