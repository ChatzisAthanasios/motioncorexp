// Generates public/tone.wav — a short, deterministic audio bed for the `showcase`
// composition's <AudioReactive>. Not a composition (lives outside src/, so the
// determinism lint does not apply); just a build helper that writes a PCM WAV.
//
//   node scripts/make-tone.mjs
//
// The signal is designed so the analysis has something to show: a pulsing low kick,
// a mid sweep that rises over time (bands climb the spectrum), and a tremolo on top
// (overall loudness breathes). 16-bit mono, kept small enough to commit.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SAMPLE_RATE = 22_050;
const SECONDS = 5;
const TAU = Math.PI * 2;
const n = SAMPLE_RATE * SECONDS;

const pcm = new Int16Array(n);
for (let i = 0; i < n; i++) {
  const t = i / SAMPLE_RATE;
  // Kick every 0.5s: a fast-decaying 110Hz thump.
  const beat = t % 0.5;
  const kick = Math.sin(TAU * 110 * t) * Math.exp(-beat * 18) * 0.9;
  // Mid tone sweeping 300Hz → ~2.2kHz across the clip.
  const sweepHz = 300 * Math.pow(2200 / 300, t / SECONDS);
  const mid = Math.sin(TAU * sweepHz * t) * 0.35;
  // Shimmer + a slow tremolo so amplitude breathes.
  const high = Math.sin(TAU * 5200 * t) * 0.12;
  const tremolo = 0.6 + 0.4 * Math.sin(TAU * 1.5 * t);
  const s = (kick + mid + high) * tremolo;
  pcm[i] = Math.max(-1, Math.min(1, s)) * 0x7fff;
}

const dataBytes = pcm.length * 2;
const buf = Buffer.alloc(44 + dataBytes);
buf.write('RIFF', 0);
buf.writeUInt32LE(36 + dataBytes, 4);
buf.write('WAVE', 8);
buf.write('fmt ', 12);
buf.writeUInt32LE(16, 16); // fmt chunk size
buf.writeUInt16LE(1, 20); // PCM
buf.writeUInt16LE(1, 22); // mono
buf.writeUInt32LE(SAMPLE_RATE, 24);
buf.writeUInt32LE(SAMPLE_RATE * 2, 28); // byte rate
buf.writeUInt16LE(2, 32); // block align
buf.writeUInt16LE(16, 34); // bits per sample
buf.write('data', 36);
buf.writeUInt32LE(dataBytes, 40);
for (let i = 0; i < pcm.length; i++) buf.writeInt16LE(pcm[i], 44 + i * 2);

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'tone.wav');
writeFileSync(out, buf);
console.log(`wrote ${out} (${(buf.length / 1024).toFixed(0)} KB, ${SECONDS}s @ ${SAMPLE_RATE}Hz mono)`);
