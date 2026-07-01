// Generates the Phase A `explainer` acceptance assets under public/explainer/:
//   vo.wav        — 4s narration bed (its length drives durationInFrames)
//   music.wav     — 6s music pad (ducked under the VO)
//   broll.mp4     — 5s deterministic test-pattern clip (composited via <OffthreadVideo>)
//   captions.json — word-level Caption[] spanning the VO (stands in for `transcribe`)
//
//   node scripts/make-explainer-assets.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(here, '..', 'public', 'explainer');
mkdirSync(outDir, { recursive: true });

const TAU = Math.PI * 2;

function writeWav(file, seconds, sampleRate, fn) {
  const n = Math.round(seconds * sampleRate);
  const pcm = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const s = fn(i / sampleRate);
    pcm[i] = Math.max(-1, Math.min(1, s)) * 0x7fff;
  }
  const dataBytes = pcm.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < pcm.length; i++) buf.writeInt16LE(pcm[i], 44 + i * 2);
  writeFileSync(file, buf);
  console.log(`  wrote ${path.basename(file)} (${seconds}s, ${(buf.length / 1024).toFixed(0)}KB)`);
}

// VO: a 4s "spoken" cadence — bursts of a formant-ish tone with gaps between words.
writeWav(path.join(outDir, 'vo.wav'), 4, 22050, (t) => {
  const word = Math.floor(t / 0.5); // a new "word" every 0.5s
  const inWord = (t % 0.5) < 0.36;
  const f = 180 + (word % 4) * 40;
  const env = inWord ? Math.min(1, (t % 0.5) * 20) * Math.exp(-((t % 0.5)) * 3) : 0;
  return (Math.sin(TAU * f * t) * 0.6 + Math.sin(TAU * f * 2 * t) * 0.2) * env;
});

// Music bed: a 6s sustained pad (two detuned oscillators + slow swell).
writeWav(path.join(outDir, 'music.wav'), 6, 22050, (t) => {
  const swell = 0.4 + 0.3 * Math.sin(TAU * 0.15 * t);
  return (Math.sin(TAU * 110 * t) + Math.sin(TAU * 110.6 * t) * 0.7 + Math.sin(TAU * 220 * t) * 0.3) * 0.25 * swell;
});

// Captions spanning the VO (word-level; leading spaces as Whisper emits).
const words = ['Cinematic', 'video,', 'edited', 'to', 'a', 'locked', 'voiceover.'];
const captions = words.map((w, i) => {
  const startMs = 300 + i * 500;
  return { text: (i === 0 ? '' : ' ') + w, startMs, endMs: startMs + 420, timestampMs: null, confidence: null };
});
writeFileSync(path.join(outDir, 'captions.json'), JSON.stringify(captions, null, 2));
console.log(`  wrote captions.json (${captions.length} tokens)`);

// B-roll: a deterministic 5s test-pattern clip via ffmpeg-static.
const ffmpeg = require('ffmpeg-static');
const brollPath = path.join(outDir, 'broll.mp4');
const res = spawnSync(
  ffmpeg,
  [
    '-y',
    '-f', 'lavfi',
    '-i', 'testsrc2=size=1280x720:rate=30:duration=5',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '20', '-pix_fmt', 'yuv420p',
    brollPath,
  ],
  { stdio: 'ignore' },
);
if (res.status === 0) console.log(`  wrote broll.mp4 (5s testsrc2)`);
else console.error('  ✗ ffmpeg failed to make broll.mp4', res.status);
