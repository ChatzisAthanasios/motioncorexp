// Swarm — seeded boids (flocking birds / fish / drones / packets), rendered
// from a precomputed lookup table.
//
// Determinism argument (SPEC §3.5): boids are stateful — each step depends on
// the previous one — so unlike <ParticleField> there is no per-frame closed
// form. Instead the ENTIRE simulation (fixed timestep dt = 1/fps, exactly one
// step per composition frame, durationInFrames steps) runs once in useMemo into
// a Float32Array table [(frame, i) → x, y, vx, vy], and rendering is a pure
// table lookup at useCurrentFrame(). The sim is plain double-precision JS
// arithmetic over seeded random() initial conditions — no Math.random, no Date,
// no DOM reads — executed in a fixed iteration order, so the exact same float64
// operation sequence runs in every browser context: same seed + props ⇒ a
// bit-identical table. That is also WHY the sim always runs from t = 0 to the
// full duration regardless of which frame a chunk mounts at: a parallel worker
// cold-mounting at frame 400 must reproduce the identical 0..399 prefix to
// agree with the worker that played through it. Cost is O(durationInFrames ·
// count²) — trivial at the default count 18 (a 900-frame sim is ~0.3M pair
// checks); keep count modest (≲ 60).
import { useMemo } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame, useVideoConfig, random } from '@motioncore/core';
import { tokens } from './tokens';

const TAU = Math.PI * 2;

/** Round to 3 decimals, normalizing -0 → 0, so emitted markup is byte-stable. */
const round3 = (v: number): number => {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
};

/** Axis-aligned flight box in composition px. */
export interface SwarmBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SwarmWeights {
  /** Pull toward the local flock center, 1/s². Default 0.6. */
  cohesion?: number;
  /** Velocity matching with neighbors, 1/s. Default 1.5. */
  alignment?: number;
  /** Short-range repulsion gain (scales a 1/distance push), px²/s². Default 8000. */
  separation?: number;
  /** Steer-back acceleration inside the edge margin, px/s². Default 600. */
  bounds?: number;
}

export interface SwarmProps {
  /** Table length in frames — the sim runs exactly this many steps. Lookups outside clamp to the table ends. */
  durationInFrames: number;
  /** Boid count. Default 18. Sim cost is O(durationInFrames · count²) — keep ≲ 60. */
  count?: number;
  /** Flight box in composition px; boids steer back inside it. Default: the full frame (0, 0, width, height). */
  bounds?: SwarmBounds;
  /** Steering weights (cohesion / alignment / separation / bounds). Defaults tuned for a 1080p frame at the default speed. */
  weights?: SwarmWeights;
  /** Cruise speed in px/second (velocities are clamped to [0.5·speed, 1.3·speed]). Default 150. */
  speed?: number;
  /** Neighbor radius in px (separation kicks in at 35% of it). Default 140. */
  perception?: number;
  /** Vary to decorrelate multiple swarms in one scene. Default 'swarm'. */
  seed?: string | number;
  /** Per-boid renderer, drawn centered on (0,0) pointing along +x — the component rotates it to the velocity heading. Default: a small accent triangle. */
  render?: (index: number) => ReactNode;
  /** Frame the table's step 0 maps to, relative to the enclosing Sequence. Default 0. */
  at?: number;
  style?: CSSProperties;
}

interface SimKey {
  steps: number;
  n: number;
  fps: number;
  bw: number;
  bh: number;
  wCoh: number;
  wAli: number;
  wSep: number;
  wBounds: number;
  speed: number;
  perception: number;
  seed: string;
}

/**
 * Run the full boids sim, frame 0 → steps-1, into a Float32Array
 * [(frame, i) → x, y, vx, vy] in bounds-local coordinates. Pure function of its
 * arguments: seeded inits, fixed iteration order, double-buffered float64 state
 * (reads always come from the previous step, so boid order never leaks into the
 * physics), snapshots truncated to float32 per IEEE-754 — deterministic
 * everywhere.
 */
function simulate({ steps, n, fps, bw, bh, wCoh, wAli, wSep, wBounds, speed, perception, seed }: SimKey): Float32Array {
  const table = new Float32Array(steps * n * 4);
  // Double buffers: prev (read) / next (write), swapped each step.
  let px = new Float64Array(n);
  let py = new Float64Array(n);
  let pvx = new Float64Array(n);
  let pvy = new Float64Array(n);
  let nx = new Float64Array(n);
  let ny = new Float64Array(n);
  let nvx = new Float64Array(n);
  let nvy = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    px[i] = random(`${seed}:${i}:x`) * bw;
    py[i] = random(`${seed}:${i}:y`) * bh;
    const heading = random(`${seed}:${i}:h`) * TAU;
    const sp = speed * (0.75 + 0.5 * random(`${seed}:${i}:v`));
    pvx[i] = Math.cos(heading) * sp;
    pvy[i] = Math.sin(heading) * sp;
    const base = i * 4;
    table[base] = px[i]!;
    table[base + 1] = py[i]!;
    table[base + 2] = pvx[i]!;
    table[base + 3] = pvy[i]!;
  }

  const dt = 1 / fps;
  const per2 = perception * perception;
  const sepR = perception * 0.35;
  const sepR2 = sepR * sepR;
  const margin = Math.min(80, bw / 4, bh / 4);
  const maxV = speed * 1.3;
  const minV = speed * 0.5;
  const maxF = speed * 6; // acceleration cap: full cruise-speed change in ~1/6 s

  for (let step = 1; step < steps; step++) {
    for (let i = 0; i < n; i++) {
      const xi = px[i]!;
      const yi = py[i]!;
      const vxi = pvx[i]!;
      const vyi = pvy[i]!;

      // Neighborhood scan — O(n) per boid, fixed j order.
      let cx = 0;
      let cy = 0;
      let avx = 0;
      let avy = 0;
      let sx = 0;
      let sy = 0;
      let nb = 0;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const dx = px[j]! - xi;
        const dy = py[j]! - yi;
        const d2 = dx * dx + dy * dy;
        if (d2 >= per2) continue;
        nb++;
        cx += px[j]!;
        cy += py[j]!;
        avx += pvx[j]!;
        avy += pvy[j]!;
        if (d2 < sepR2) {
          const d2c = Math.max(d2, 1); // 1/d push (dx/d² has magnitude 1/d), clamped near contact
          sx -= dx / d2c;
          sy -= dy / d2c;
        }
      }

      let fx = sx * wSep;
      let fy = sy * wSep;
      if (nb > 0) {
        fx += (cx / nb - xi) * wCoh + (avx / nb - vxi) * wAli;
        fy += (cy / nb - yi) * wCoh + (avy / nb - vyi) * wAli;
      }
      // Soft box: steer back with force proportional to margin penetration
      // (grows past 1 if a boid overshoots outside the box entirely).
      if (xi < margin) fx += wBounds * (1 - xi / margin);
      if (xi > bw - margin) fx -= wBounds * (1 - (bw - xi) / margin);
      if (yi < margin) fy += wBounds * (1 - yi / margin);
      if (yi > bh - margin) fy -= wBounds * (1 - (bh - yi) / margin);

      const fm = Math.hypot(fx, fy);
      if (fm > maxF) {
        fx *= maxF / fm;
        fy *= maxF / fm;
      }

      let vx = vxi + fx * dt;
      let vy = vyi + fy * dt;
      const sp = Math.hypot(vx, vy);
      if (sp > maxV) {
        vx *= maxV / sp;
        vy *= maxV / sp;
      } else if (sp < minV && sp > 1e-9) {
        vx *= minV / sp;
        vy *= minV / sp;
      }
      nx[i] = xi + vx * dt;
      ny[i] = yi + vy * dt;
      nvx[i] = vx;
      nvy[i] = vy;

      const base = (step * n + i) * 4;
      table[base] = nx[i]!;
      table[base + 1] = ny[i]!;
      table[base + 2] = vx;
      table[base + 3] = vy;
    }
    // Swap buffers — next becomes prev.
    [px, nx] = [nx, px];
    [py, ny] = [ny, py];
    [pvx, nvx] = [nvx, pvx];
    [pvy, nvy] = [nvy, pvy];
  }

  return table;
}

/** Default boid: a small triangle pointing along +x, with seeded per-boid size variance baked into the path numbers (vector geometry — safe to vary). */
function defaultBoid(index: number, seed: string): ReactNode {
  const sc = 0.85 + 0.3 * random(`${seed}:${index}:sz`);
  return (
    <path
      d={`M${round3(9 * sc)},0 L${round3(-7 * sc)},${round3(5.5 * sc)} L${round3(-7 * sc)},${round3(-5.5 * sc)} Z`}
      fill={tokens.palette.accent}
      strokeLinejoin="round"
    />
  );
}

/**
 * Seeded boids flock — classic cohesion / alignment / separation plus a soft
 * steer-back box. The whole sim is precomputed into a frame-indexed table (see
 * the module docblock for the determinism argument); rendering is a pure lookup,
 * with each boid rotated to its velocity heading via rotate(atan2(vy, vx)).
 * Before `at` the flock holds its initial formation (lookups clamp to step 0);
 * after the table ends it freezes on the last step — size `durationInFrames`
 * to your Sequence.
 *
 * Zero-config (plus the required duration): 18 accent-colored triangles
 * flocking across the full frame.
 *
 * @example
 *   <Swarm durationInFrames={300} />
 *   <Swarm durationInFrames={240} count={30} speed={220}
 *          bounds={{ x: 200, y: 100, width: 1520, height: 600 }}
 *          render={(i) => <circle r={i % 3 === 0 ? 6 : 4} fill="#23d5ab" />} />
 */
export function Swarm({
  durationInFrames,
  count = 18,
  bounds,
  weights,
  speed = 150,
  perception = 140,
  seed = 'swarm',
  render,
  at = 0,
  style,
}: SwarmProps) {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  if (!Number.isFinite(durationInFrames) || durationInFrames < 1) {
    throw new Error(`Swarm: \`durationInFrames\` must be >= 1 (it sizes the lookup table) — got ${durationInFrames}.`);
  }
  if (!Number.isFinite(count) || count < 1) {
    throw new Error(`Swarm: \`count\` must be >= 1 — got ${count}.`);
  }

  const box = bounds ?? { x: 0, y: 0, width, height };
  if (!(box.width > 0) || !(box.height > 0)) {
    throw new Error(`Swarm: \`bounds\` needs a positive width and height — got ${box.width}x${box.height}.`);
  }
  const { cohesion: wCoh = 0.6, alignment: wAli = 1.5, separation: wSep = 8000, bounds: wBounds = 600 } = weights ?? {};

  const steps = Math.floor(durationInFrames);
  const n = Math.floor(count);
  const seedKey = String(seed);
  // Memoized on value-stable primitives (never object identity) so a parent
  // re-render doesn't recompute — and so the same props always hash to the same
  // table.
  const table = useMemo(
    () =>
      simulate({
        steps,
        n,
        fps,
        bw: box.width,
        bh: box.height,
        wCoh,
        wAli,
        wSep,
        wBounds,
        speed,
        perception,
        seed: seedKey,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [steps, n, fps, box.width, box.height, wCoh, wAli, wSep, wBounds, speed, perception, seedKey],
  );

  // Pure lookup — clamped so frames outside [at, at + steps) hold the end poses.
  const stepIdx = Math.min(steps - 1, Math.max(0, Math.floor(frame - at)));

  const boids: ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    const base = (stepIdx * n + i) * 4;
    const x = table[base]!;
    const y = table[base + 1]!;
    const vx = table[base + 2]!;
    const vy = table[base + 3]!;
    const rot = round3((Math.atan2(vy, vx) * 180) / Math.PI);
    boids.push(
      <g key={i} transform={`translate(${round3(x)} ${round3(y)}) rotate(${rot})`}>
        {render ? render(i) : defaultBoid(i, seedKey)}
      </g>,
    );
  }

  return (
    <svg
      width={box.width}
      height={box.height}
      viewBox={`0 0 ${round3(box.width)} ${round3(box.height)}`}
      aria-hidden
      style={{
        position: 'absolute',
        left: box.x,
        top: box.y,
        overflow: 'visible',
        display: 'block',
        pointerEvents: 'none',
        ...style,
      }}
    >
      {boids}
    </svg>
  );
}
