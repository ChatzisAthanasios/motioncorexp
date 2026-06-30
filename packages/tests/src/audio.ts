/**
 * Unit test for the offline audio analysis (SPEC §8.3/§13.4). Pure math — no
 * browser, no audio file — so it runs anywhere and pins the FFT + feature
 * extraction that AudioReactive depends on.
 *
 * Run: pnpm --filter @motioncore/tests audio
 */
import { computeFeatures, fft } from '../../motion-kernel/src/audio-analysis';

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) {
    process.stdout.write(`  ✓ ${name}\n`);
  } else {
    failures++;
    process.stdout.write(`  ✗ ${name}${detail ? ` — ${detail}` : ''}\n`);
  }
}

function argmax(values: number[] | Float64Array): number {
  let best = 0;
  for (let i = 1; i < values.length; i++) if (values[i]! > values[best]!) best = i;
  return best;
}

// 1. FFT puts a pure cosine's energy at exactly its bin.
{
  const N = 1024;
  const k = 64;
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = Math.cos((2 * Math.PI * k * i) / N);
  fft(re, im);
  const mag = Array.from({ length: N / 2 }, (_, i) => Math.hypot(re[i]!, im[i]!));
  mag[0] = 0; // ignore DC
  check('fft: cosine energy lands at its bin', argmax(mag) === k, `argmax=${argmax(mag)} expected ${k}`);
}

// 2. A 440Hz tone is loudest in the band that contains 440Hz, with stable loudness.
{
  const sampleRate = 44_100;
  const fps = 30;
  const frames = 30;
  const freq = 440;
  const n = Math.round((frames / fps) * sampleRate) + 4096;
  const samples = new Float32Array(n);
  for (let i = 0; i < n; i++) samples[i] = Math.sin((2 * Math.PI * freq * i) / sampleRate) * 0.8;

  const f = computeFeatures(samples, { sampleRate, fps, frames, bands: 8 });

  check('features: amplitude has one value per frame', f.amplitude.length === frames);
  check('features: peak amplitude normalised to 1', Math.abs(Math.max(...f.amplitude) - 1) < 1e-6);
  const mid = f.amplitude[15]!;
  check('features: steady tone ⇒ steady loudness mid-clip', mid > 0.9, `mid=${mid.toFixed(3)}`);

  // Log-spaced edges (40Hz→Nyquist, 8 bands): 440Hz sits in band index 3.
  const midBands = f.bands[15]!;
  check('features: 440Hz dominates band 3', argmax(midBands) === 3, `argmax=${argmax(midBands)} bands=${midBands.map((b) => b.toFixed(2)).join(',')}`);
  check('features: bands normalised to [0,1]', Math.max(...f.bands.flat()) <= 1 + 1e-9 && Math.min(...f.bands.flat()) >= 0);
}

// 3. Silence is all zeros and never NaN.
{
  const f = computeFeatures(new Float32Array(44_100), { sampleRate: 44_100, fps: 30, frames: 10, bands: 8 });
  const allFinite = f.amplitude.every(Number.isFinite) && f.bands.flat().every(Number.isFinite);
  const allZero = Math.max(...f.amplitude) === 0 && Math.max(...f.bands.flat()) === 0;
  check('features: silence ⇒ finite', allFinite);
  check('features: silence ⇒ all zero', allZero);
}

if (failures === 0) {
  process.stdout.write('\n✔ PASS — audio analysis\n');
} else {
  process.stdout.write(`\n✖ FAIL — ${failures} assertion(s)\n`);
  process.exit(1);
}
