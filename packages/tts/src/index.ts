// @motioncore/tts — thin Node TTS adapters for the build step (SPEC-EDITORIAL §D / O3).
// Generate a voiceover WAV from text; the VO length then drives the video via
// calculateMetadata. Motioncore ships adapters, never hosts TTS — keys come from .env.
// Output is normalized to a 48 kHz mono WAV (ffmpeg) so getAudioDurationInSeconds and
// the encoder mux behave consistently.
import ffmpegStatic from 'ffmpeg-static';
import { spawn } from 'node:child_process';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { mkdtemp } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

export type TtsProvider = 'elevenlabs' | 'openai' | 'playht';

export interface TtsOptions {
  text: string;
  provider: TtsProvider;
  /** Output WAV path. */
  output: string;
  /** Provider voice id/name. */
  voice?: string;
  /** API key (or the provider's env var: ELEVENLABS_API_KEY / OPENAI_API_KEY / PLAYHT_*). */
  apiKey?: string;
  /** PlayHT also needs a user id (PLAYHT_USER_ID). */
  userId?: string;
  model?: string;
}

function ffmpeg(): string {
  const bin = (process.env.FFMPEG_BIN ?? ffmpegStatic) as string | null;
  if (!bin) throw new Error('ffmpeg-static unavailable for WAV normalization.');
  return bin;
}

/** Normalize any audio bytes to a 48 kHz mono 16-bit WAV. */
async function toWav(inputBytes: Buffer, output: string): Promise<string> {
  await mkdir(path.dirname(output), { recursive: true });
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'motioncore-tts-'));
  const raw = path.join(tmp, 'in.audio');
  await writeFile(raw, inputBytes);
  await new Promise<void>((resolve, reject) => {
    const child = spawn(ffmpeg(), ['-y', '-i', raw, '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', output], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d: Buffer) => (err += d.toString()));
    child.on('error', reject);
    child.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg wav convert exited ${c}\n${err.slice(-1500)}`))));
  });
  await rm(tmp, { recursive: true, force: true }).catch(() => {});
  return output;
}

async function elevenlabs(o: TtsOptions): Promise<Buffer> {
  const key = o.apiKey ?? process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error('ElevenLabs needs an API key (ELEVENLABS_API_KEY).');
  const voice = o.voice ?? '21m00Tcm4TlvDq8ikWAM';
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text: o.text, model_id: o.model ?? 'eleven_multilingual_v2' }),
  });
  if (!res.ok) throw new Error(`ElevenLabs → ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return Buffer.from(await res.arrayBuffer());
}

async function openai(o: TtsOptions): Promise<Buffer> {
  const key = o.apiKey ?? process.env.OPENAI_API_KEY;
  if (!key) throw new Error('OpenAI TTS needs an API key (OPENAI_API_KEY).');
  const res = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: o.model ?? 'tts-1', voice: o.voice ?? 'alloy', input: o.text, response_format: 'wav' }),
  });
  if (!res.ok) throw new Error(`OpenAI TTS → ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return Buffer.from(await res.arrayBuffer());
}

async function playht(o: TtsOptions): Promise<Buffer> {
  const key = o.apiKey ?? process.env.PLAYHT_API_KEY;
  const user = o.userId ?? process.env.PLAYHT_USER_ID;
  if (!key || !user) throw new Error('PlayHT needs PLAYHT_API_KEY and PLAYHT_USER_ID.');
  const res = await fetch('https://api.play.ht/api/v2/tts/stream', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'X-User-Id': user, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text: o.text, voice: o.voice ?? 's3://voice-cloning-zero-shot/…/manifest.json', voice_engine: o.model ?? 'PlayHT2.0' }),
  });
  if (!res.ok) throw new Error(`PlayHT → ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Synthesize `text` to a normalized WAV at `opts.output`. Build-time only.
 *
 * @example
 *   await synthesize({ text: script, provider: 'elevenlabs', output: 'public/vo.wav' });
 *   // then: motioncore transcribe public/vo.wav --words  (captions)
 */
export async function synthesize(opts: TtsOptions): Promise<{ output: string }> {
  const bytes = opts.provider === 'elevenlabs' ? await elevenlabs(opts) : opts.provider === 'openai' ? await openai(opts) : await playht(opts);
  return { output: await toWav(bytes, opts.output) };
}

// ─── Timed synthesis + viseme track (Tier 3 lip sync) ─────────────────────────

/** ElevenLabs character alignment (their with-timestamps response shape). */
export interface CharAlignment {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
}

export interface WordTiming {
  word: string;
  /** Seconds into the audio. */
  start: number;
  end: number;
}

/**
 * The mouth-shape alphabet <LipSync> renders (kept as a plain string union so the
 * browser-side component in @motioncore/motion-kernel matches it structurally
 * without a package dependency on this Node-only adapter).
 */
export type Viseme = 'rest' | 'AH' | 'EE' | 'OH' | 'OO' | 'MBP' | 'FV' | 'L' | 'ETC';

export interface VisemeEvent {
  /** Seconds into the audio. */
  start: number;
  end: number;
  viseme: Viseme;
}

/** Group character timings into word timings (whitespace-delimited). */
export function wordTimingsFromAlignment(a: CharAlignment): WordTiming[] {
  const words: WordTiming[] = [];
  let word = '';
  let start = 0;
  for (let i = 0; i < a.characters.length; i++) {
    const ch = a.characters[i]!;
    if (/\s/.test(ch)) {
      if (word) words.push({ word, start, end: a.character_end_times_seconds[i - 1] ?? start });
      word = '';
    } else {
      if (!word) start = a.character_start_times_seconds[i] ?? 0;
      word += ch;
    }
  }
  if (word) words.push({ word, start, end: a.character_end_times_seconds[a.characters.length - 1] ?? start });
  return words;
}

/**
 * Grapheme → viseme class. A pragmatic approximation (no phonemizer): vowels map
 * to their mouth shape, bilabials close the lips, labiodentals bite the lip,
 * everything else is a neutral consonant. It reads correctly at explainer sizes —
 * swap in real phoneme timestamps later without touching the component.
 */
function visemeOf(ch: string): Viseme | null {
  const c = ch.toLowerCase();
  if (!/[a-záàâäéèêëíìîïóòôöúùûüωαεηιουy]/.test(c)) return null; // not a letter we can mouth
  if ('mbp'.includes(c)) return 'MBP';
  if ('fv'.includes(c)) return 'FV';
  if (c === 'l') return 'L';
  if ('aáàâäα'.includes(c)) return 'AH';
  if ('eéèêëiíìîïyεηι'.includes(c)) return 'EE';
  if ('oóòôöωο'.includes(c)) return 'OH';
  if ('uúùûüwυ'.includes(c)) return 'OO';
  return 'ETC';
}

/**
 * Character alignment → a merged viseme track for <LipSync>. Consecutive equal
 * shapes merge; blips shorter than `minSeconds` fold into their neighbor so the
 * mouth doesn't strobe. Silences are simply uncovered time (the component rests).
 */
export function visemeTrackFromAlignment(a: CharAlignment, { minSeconds = 0.045 }: { minSeconds?: number } = {}): VisemeEvent[] {
  const raw: VisemeEvent[] = [];
  for (let i = 0; i < a.characters.length; i++) {
    const v = visemeOf(a.characters[i]!);
    if (!v) continue;
    const start = a.character_start_times_seconds[i] ?? 0;
    const end = a.character_end_times_seconds[i] ?? start;
    const prev = raw[raw.length - 1];
    if (prev && prev.viseme === v && start - prev.end < 0.05) prev.end = end;
    else raw.push({ start, end, viseme: v });
  }
  // Fold too-short blips into the previous event.
  const track: VisemeEvent[] = [];
  for (const e of raw) {
    const prev = track[track.length - 1];
    if (e.end - e.start < minSeconds && prev && e.start - prev.end < 0.05) prev.end = e.end;
    else track.push({ ...e });
  }
  return track;
}

export interface TimedTtsResult {
  output: string;
  words: WordTiming[];
  visemes: VisemeEvent[];
  alignment: CharAlignment;
}

/**
 * Like synthesize(), but also returns word timings and a viseme track —
 * ElevenLabs only (its with-timestamps endpoint returns character alignment).
 * Feed `visemes` straight into <LipSync> and `words` into caption timing:
 *
 *   const { words, visemes } = await synthesizeWithTimings({ text, provider: 'elevenlabs', output: 'public/vo.wav' });
 *   await writeFile('public/vo-visemes.json', JSON.stringify(visemes));
 */
export async function synthesizeWithTimings(opts: TtsOptions): Promise<TimedTtsResult> {
  if (opts.provider !== 'elevenlabs') {
    throw new Error(`synthesizeWithTimings(): only 'elevenlabs' returns timestamps (got '${opts.provider}').`);
  }
  const key = opts.apiKey ?? process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error('ElevenLabs needs an API key (ELEVENLABS_API_KEY).');
  const voice = opts.voice ?? '21m00Tcm4TlvDq8ikWAM';
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}/with-timestamps`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: opts.text, model_id: opts.model ?? 'eleven_multilingual_v2' }),
  });
  if (!res.ok) throw new Error(`ElevenLabs with-timestamps → ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = (await res.json()) as { audio_base64: string; alignment?: CharAlignment; normalized_alignment?: CharAlignment };
  const alignment = json.normalized_alignment ?? json.alignment;
  if (!alignment) throw new Error('ElevenLabs with-timestamps returned no alignment.');
  const output = await toWav(Buffer.from(json.audio_base64, 'base64'), opts.output);
  return {
    output,
    words: wordTimingsFromAlignment(alignment),
    visemes: visemeTrackFromAlignment(alignment),
    alignment,
  };
}
