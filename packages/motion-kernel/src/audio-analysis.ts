/**
 * Offline audio feature extraction (SPEC §8.3 / §13.4). Pure math, no DOM and no
 * Web Audio — the caller decodes the file to PCM (deterministically) and hands the
 * samples here. Kept dependency-free (a compact radix-2 FFT, not fft.js) so it adds
 * no install surface and is unit-testable in plain Node.
 *
 * Determinism: features are a pure function of (samples, sampleRate, fps, frames,
 * startFrom, bands). Identical inputs ⇒ identical `features[frame]` on every render
 * chunk, which is what keeps an AudioReactive visual frame-identical in parallel
 * rendering (SPEC §9.3). The analysis fps + start offset MUST equal the composition
 * fps + audio start or sound and picture drift (SPEC §13.4) — hence both are inputs.
 */

export interface AudioFeatures {
  /** RMS loudness per frame, normalised to its own peak → [0,1]. */
  amplitude: number[];
  /** `bands` log-spaced frequency-band magnitudes per frame, normalised → [0,1]. */
  bands: number[][];
  frames: number;
  bandCount: number;
}

export interface AnalyzeOptions {
  sampleRate: number;
  fps: number;
  frames: number;
  /** Composition frame at which the audio starts (like <Audio startFrom>). Default 0. */
  startFrom?: number;
  /** Number of log-spaced frequency bands. Default 8. */
  bands?: number;
  /** FFT window size (power of two). Default 1024. */
  fftSize?: number;
}

const isPow2 = (n: number): boolean => n > 0 && (n & (n - 1)) === 0;

/** In-place iterative radix-2 Cooley–Tukey FFT. `re`/`im` are length n (power of two). */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  if (!isPow2(n)) throw new Error(`fft: length must be a power of two, got ${n}`);

  // Bit-reversal permutation.
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let k = 0; k < len >> 1; k++) {
        const a = i + k;
        const b = i + k + (len >> 1);
        const tRe = re[b]! * curRe - im[b]! * curIm;
        const tIm = re[b]! * curIm + im[b]! * curRe;
        re[b] = re[a]! - tRe;
        im[b] = im[a]! - tIm;
        re[a] = re[a]! + tRe;
        im[a] = im[a]! + tIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}

/** Sample value at an absolute index, treating out-of-range as silence. */
function at(samples: Float32Array, i: number): number {
  return i >= 0 && i < samples.length ? samples[i]! : 0;
}

/**
 * Compute per-frame loudness + frequency bands for a mono PCM signal.
 * Both amplitude and each band are peak-normalised across the whole timeline so the
 * zero-config output is immediately useful to drive a visual (premium-by-default).
 */
export function computeFeatures(samples: Float32Array, opts: AnalyzeOptions): AudioFeatures {
  const { sampleRate, fps, frames } = opts;
  const startFrom = opts.startFrom ?? 0;
  const bandCount = Math.max(1, opts.bands ?? 8);
  const fftSize = opts.fftSize && isPow2(opts.fftSize) ? opts.fftSize : 1024;
  const samplesPerFrame = sampleRate / fps;

  // Log-spaced band edges from ~40Hz to Nyquist, expressed as FFT bin indices.
  const nyquist = sampleRate / 2;
  const minHz = 40;
  const binEdges: number[] = [];
  for (let i = 0; i <= bandCount; i++) {
    const hz = minHz * Math.pow(nyquist / minHz, i / bandCount);
    binEdges.push(Math.min(fftSize / 2, Math.max(1, Math.round((hz / nyquist) * (fftSize / 2)))));
  }

  // Precompute a Hann window.
  const hann = new Float64Array(fftSize);
  for (let i = 0; i < fftSize; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (fftSize - 1));

  const amplitude = new Array<number>(frames).fill(0);
  const bands: number[][] = Array.from({ length: frames }, () => new Array<number>(bandCount).fill(0));

  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);

  for (let f = 0; f < frames; f++) {
    const center = Math.round((f + startFrom) * samplesPerFrame);

    // RMS loudness over exactly one frame's worth of samples.
    let sumSq = 0;
    const half = Math.floor(samplesPerFrame / 2);
    const lo = center - half;
    const hi = center + (Math.round(samplesPerFrame) - half);
    for (let i = lo; i < hi; i++) {
      const s = at(samples, i);
      sumSq += s * s;
    }
    amplitude[f] = Math.sqrt(sumSq / Math.max(1, hi - lo));

    // Windowed FFT centred on the frame for the frequency bands.
    const start = center - (fftSize >> 1);
    for (let i = 0; i < fftSize; i++) {
      re[i] = at(samples, start + i) * hann[i]!;
      im[i] = 0;
    }
    fft(re, im);

    const out = bands[f]!;
    for (let band = 0; band < bandCount; band++) {
      const from = binEdges[band]!;
      const to = Math.max(from + 1, binEdges[band + 1]!);
      let sum = 0;
      for (let bin = from; bin < to; bin++) sum += Math.hypot(re[bin]!, im[bin]!);
      out[band] = sum / (to - from);
    }
  }

  normalizeInPlace(amplitude);
  normalizeBandsInPlace(bands, bandCount);

  return { amplitude, bands, frames, bandCount };
}

/** Peak-normalise an array to [0,1] (no-op if it is all zeros). */
function normalizeInPlace(values: number[]): void {
  let max = 0;
  for (const v of values) if (v > max) max = v;
  if (max <= 0) return;
  for (let i = 0; i < values.length; i++) values[i] = values[i]! / max;
}

/** Peak-normalise all bands by a single global max, preserving relative band balance. */
function normalizeBandsInPlace(bands: number[][], bandCount: number): void {
  let max = 0;
  for (const frame of bands) for (const v of frame) if (v > max) max = v;
  if (max <= 0) return;
  for (const frame of bands) for (let b = 0; b < bandCount; b++) frame[b] = frame[b]! / max;
}
