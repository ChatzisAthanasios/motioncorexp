// ParticleField / Emitter — continuous ambient particles: dust motes, spores,
// snow, embers, chimney smoke, welding sparks. The Kurzgesagt ambience layer,
// generalizing the one-shot <Burst> schedule to an endless stream.
//
// Determinism argument (SPEC §3.5): there is NO simulation state. Particle i's
// birth frame, lifetime, and every trajectory coefficient are seeded closed-form
// functions of (seed, i), and its position at any age is a closed-form function
// of that age — constant drift + gravity + sinusoidal sway, and in <Emitter> an
// analytic exponential-decay drag term (e^(-k·age) integrated symbolically,
// never numerically). Any render chunk can therefore evaluate any frame in
// isolation and emit byte-identical SVG. The live set at a frame is recovered by
// scanning a bounded index window (see the bound math at `liveWindow`), never by
// integrating from frame 0. All emitted numbers are rounded to 3 decimals with
// -0 normalized so the markup is byte-stable across contexts.
import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame, useVideoConfig, random } from '@motioncore/core';
import { tokens } from './tokens';

const TAU = Math.PI * 2;
const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

/** Round to 3 decimals, normalizing -0 → 0, so emitted markup is byte-stable. */
const round3 = (v: number): number => {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
};

// ---------------------------------------------------------------------------
// Shared particle vocabulary
// ---------------------------------------------------------------------------

/** Axis-aligned region in composition px. */
export interface ParticleArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What a custom `shape` render prop receives. Draw centered on (0, 0) — the node is placed inside a pre-translated, pre-faded `<g>`. */
export interface ParticleSnapshot {
  /** Stable particle index (constant across the particle's whole life). */
  index: number;
  /** Frames since this particle was born. */
  age: number;
  /** Total lifetime in frames. */
  life: number;
  /** age / life, 0 → 1. */
  progress: number;
  /** Resolved size in px (radius for 'dot', arm length for 'spark'). */
  size: number;
  /** Resolved color. */
  color: string;
}

/** Built-in glyphs, or a render prop drawing a custom particle centered on (0, 0). */
export type ParticleShape = 'dot' | 'spark' | ((particle: ParticleSnapshot) => ReactNode);

function pickColor(color: string | readonly string[], rv: number): string {
  if (typeof color === 'string') return color;
  if (color.length === 0) return tokens.palette.accentSoft;
  return color[Math.floor(rv * color.length)] ?? color[0]!;
}

function shapeNode(shape: ParticleShape, p: ParticleSnapshot): ReactNode {
  if (typeof shape === 'function') return shape(p);
  const s = round3(p.size);
  if (shape === 'spark') {
    // Plus glyph — the second Kurzgesagt particle shape (see <Burst>).
    return (
      <path
        d={`M0,${round3(-s)} V${s} M${round3(-s)},0 H${s}`}
        stroke={p.color}
        strokeWidth={round3(Math.max(1, p.size * 0.5))}
        strokeLinecap="round"
        fill="none"
      />
    );
  }
  return <circle r={s} fill={p.color} />;
}

/**
 * Bounded live-set window. With birth_i = i·spawnEvery + jitter_i,
 * jitter_i ∈ [0, spawnEvery), a particle is live at schedule-frame f iff
 * 0 <= f − birth_i < life_i <= lifeMax. Bound math:
 *
 *   live ⇒ birth_i <= f, and birth_i >= i·spawnEvery      ⇒ i <= ⌊f / spawnEvery⌋
 *   dead if birth_i + lifeMax <= f; birth_i < (i+1)·spawnEvery, so every live i
 *   has (i+1)·spawnEvery > f − lifeMax                    ⇒ i > (f − lifeMax)/spawnEvery − 1
 *
 * So scanning i ∈ [max(0, ⌈(f − lifeMax)/spawnEvery⌉ − 1), ⌊f/spawnEvery⌋] covers
 * every live particle with at most lifeMax/spawnEvery + 2 candidates — a constant
 * (≈ 2·count + 2 for <ParticleField>, ≈ rate·lifeMax/fps + 2 for <Emitter>),
 * independent of how far into the schedule the frame is.
 */
function liveWindow(f: number, lifeMax: number, spawnEvery: number): [number, number] {
  const first = Math.max(0, Math.ceil((f - lifeMax) / spawnEvery) - 1);
  const last = Math.floor(f / spawnEvery);
  return [first, last];
}

/** Fade in over the first 15% of life, out over the last 25% — no popping. */
const fadeEnvelope = (age: number, life: number): number =>
  clamp01(Math.min(1, age / (life * 0.15), (life - age) / (life * 0.25)));

/** Seeded sinusoidal sway (per-particle amplitude, period, and phase). */
function swayAt(amp: number, tSec: number, r: (k: string) => number): number {
  if (amp <= 0) return 0;
  const period = 2.2 + 2.6 * r('sp'); // seconds
  return amp * (0.5 + r('sa')) * Math.sin(TAU * (tSec / period) + r('ph') * TAU);
}

// ---------------------------------------------------------------------------
// <ParticleField>
// ---------------------------------------------------------------------------

export interface ParticleFieldProps {
  /** Steady-state concurrent particle count (the instantaneous count breathes slightly with seeded lifetimes). Default 24. */
  count?: number;
  /** Spawn region in composition px. Default: the full frame (0, 0, width, height — 1920x1080 on the standard comp). */
  area?: ParticleArea;
  /** Drift preset: 'up' (spores/embers), 'down' (snow), 'drift' (weightless motes). Default 'drift'. */
  direction?: 'up' | 'down' | 'drift';
  /** Constant horizontal wind added to every particle, px/second. Default 0. */
  windX?: number;
  /** Base drift speed, px/second; each particle varies ±40% around it. Default 60. */
  speed?: number;
  /** Constant downward pull, px/second² (negative = buoyant). Default 0. */
  gravity?: number;
  /** Sinusoidal sway amplitude in px (0 disables; per-particle amplitude/period/phase are seeded). Default 14. */
  sway?: number;
  /** [min, max] particle lifetime in frames. Default [90, 180] (3–6s at 30fps). */
  lifeRange?: readonly [number, number];
  /** [min, max] particle size in px (radius for 'dot'). Default [2, 5]. */
  sizeRange?: readonly [number, number];
  /** [min, max] peak particle opacity (each fades in/out at its life edges). Default [0.25, 0.7]. */
  opacityRange?: readonly [number, number];
  /** Particle color, or a palette sampled per particle. Default tokens.palette.accentSoft. */
  color?: string | readonly string[];
  /** 'dot', 'spark' (plus glyph), or a render prop drawn centered on the particle. Default 'dot'. */
  shape?: ParticleShape;
  /** Run the schedule lifeMax frames early so the field is already fully populated at `at`. Default true. */
  prewarm?: boolean;
  /** Frame the field appears, relative to the enclosing Sequence. Default 0. */
  at?: number;
  /** Vary to decorrelate multiple fields in one scene. Default 'particle-field'. */
  seed?: string | number;
  style?: CSSProperties;
}

/**
 * Continuous ambient particle field — dust, spores, snow, embers. Particles are
 * born on a fixed seeded schedule, drift along a closed-form trajectory
 * (direction + wind + gravity + seeded sinusoidal sway), and fade in/out at
 * their life edges, so the field never pops and runs forever. Particles that
 * drift past the spawn region are clipped by the SVG edge.
 *
 * Zero-config: a gentle field of drifting accent-blue motes over the full frame.
 *
 * @example
 *   <ParticleField />                                       // ambient motes
 *   <ParticleField direction="down" speed={90} sway={30}
 *                  color="#fff" sizeRange={[2, 6]} />       // snowfall
 *   <ParticleField direction="up" shape="spark"
 *                  color={['#ffb454', '#ff7a3d']} />        // rising embers
 */
export function ParticleField({
  count = 24,
  area,
  direction = 'drift',
  windX = 0,
  speed = 60,
  gravity = 0,
  sway = 14,
  lifeRange = [90, 180],
  sizeRange = [2, 5],
  opacityRange = [0.25, 0.7],
  color = tokens.palette.accentSoft,
  shape = 'dot',
  prewarm = true,
  at = 0,
  seed = 'particle-field',
  style,
}: ParticleFieldProps) {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const [lifeMin, lifeMax] = lifeRange;
  if (!(lifeMin > 0) || lifeMax < lifeMin) {
    throw new Error(`ParticleField: \`lifeRange\` must satisfy 0 < min <= max — got [${lifeMin}, ${lifeMax}].`);
  }
  if (count < 1) {
    throw new Error(`ParticleField: \`count\` must be >= 1 — got ${count}.`);
  }

  if (frame < at) return null;

  const box = area ?? { x: 0, y: 0, width, height };
  // Births are spaced so that meanLife / spawnEvery ≈ count concurrent particles.
  const meanLife = (lifeMin + lifeMax) / 2;
  const spawnEvery = meanLife / Math.floor(count); // frames between births (fractional is fine — the schedule is float math)
  // Schedule time. With prewarm the schedule has already run for lifeMax frames
  // when the field becomes visible, so frame `at` shows a steady-state field.
  const f = frame - at + (prewarm ? lifeMax : 0);
  const [first, last] = liveWindow(f, lifeMax, spawnEvery);

  const particles: ReactNode[] = [];
  for (let i = first; i <= last; i++) {
    const r = (k: string): number => random(`${seed}:${i}:${k}`);
    const birth = i * spawnEvery + r('jt') * spawnEvery;
    const life = lifeMin + r('life') * (lifeMax - lifeMin);
    const age = f - birth;
    if (age < 0 || age >= life) continue;

    const t = age / fps; // seconds
    const x0 = r('x') * box.width;
    const y0 = r('y') * box.height;
    const vary = 0.6 + 0.8 * r('v'); // ±40% per-particle speed variance
    let vx = windX;
    let vy = 0;
    if (direction === 'up') {
      vy = -speed * vary;
    } else if (direction === 'down') {
      vy = speed * vary;
    } else {
      // Weightless wander: a seeded slow heading, vertically flattened so motes
      // hang in the air instead of raining.
      const ang = r('ang') * TAU;
      const mag = speed * vary * 0.6;
      vx += Math.cos(ang) * mag;
      vy = Math.sin(ang) * mag * 0.5;
    }
    const x = x0 + vx * t + swayAt(sway, t, r);
    const y = y0 + vy * t + 0.5 * gravity * t * t;

    const progress = age / life;
    const [oMin, oMax] = opacityRange;
    const opacity = (oMin + r('o') * (oMax - oMin)) * fadeEnvelope(age, life);
    const [sMin, sMax] = sizeRange;
    const size = sMin + r('s') * (sMax - sMin);
    const c = pickColor(color, r('c'));

    particles.push(
      <g key={i} transform={`translate(${round3(x)} ${round3(y)})`} opacity={round3(opacity)}>
        {shapeNode(shape, { index: i, age, life, progress, size, color: c })}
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
        display: 'block',
        pointerEvents: 'none',
        ...style,
      }}
    >
      {particles}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// <Emitter>
// ---------------------------------------------------------------------------

export interface EmitterProps {
  /** Emission point [x, y] in composition px. Default: the composition center. */
  origin?: readonly [number, number];
  /** Emission direction in degrees, screen coords: 0 = right, 90 = down, -90 = up. Default -90. */
  angleDeg?: number;
  /** Full cone width in degrees (each particle picks a seeded heading inside it). Default 30. */
  spreadDeg?: number;
  /** Particles emitted per second (converted to a per-frame schedule via fps). Default 12. */
  rate?: number;
  /** Initial particle speed, px/second; each particle varies ±30% around it. Default 180. */
  speed?: number;
  /** Constant downward pull, px/second² (negative = buoyant). Default 0. */
  gravity?: number;
  /** Air drag k in 1/second — velocity decays as e^(-k·age), integrated analytically. 0 = ballistic. Default 1.2. */
  drag?: number;
  /** Sinusoidal horizontal sway amplitude in px (0 disables). Default 0. */
  sway?: number;
  /** Size multiplier reached at end of life: >1 grows (smoke), <1 shrinks (sparks), 1 = constant. Default 1.6. */
  grow?: number;
  /** [min, max] particle lifetime in frames. Default [45, 90] (1.5–3s at 30fps). */
  lifeRange?: readonly [number, number];
  /** [min, max] base particle size in px (radius for 'dot'). Default [3, 7]. */
  sizeRange?: readonly [number, number];
  /** [min, max] peak particle opacity. Default [0.3, 0.8]. */
  opacityRange?: readonly [number, number];
  /** Particle color, or a palette sampled per particle. Default tokens.palette.accentSoft. */
  color?: string | readonly string[];
  /** 'dot', 'spark' (plus glyph), or a render prop drawn centered on the particle. Default 'dot'. */
  shape?: ParticleShape;
  /** Run the schedule lifeMax frames early so the plume already exists at `at`. Default false (the source visibly switches on). */
  prewarm?: boolean;
  /** Frame emission starts, relative to the enclosing Sequence. Default 0. */
  at?: number;
  /** Vary to decorrelate multiple emitters in one scene. Default 'emitter'. */
  seed?: string | number;
  style?: CSSProperties;
}

/**
 * Point-source continuous emission — chimney smoke, sparks, steam, exhaust.
 * Same seeded birth schedule as <ParticleField>, but every particle launches
 * from `origin` into a radial cone and follows an ANALYTIC drag trajectory:
 *
 *   v(t) = v_t + (v0 − v_t)·e^(−k·t)          v_t = gravity/k (terminal velocity)
 *   p(t) = p0 + v_t·t + (v0 − v_t)·(1 − e^(−k·t))/k
 *
 * (k = 0 falls back to the ballistic closed form p0 + v0·t + g·t²/2.) No
 * numeric integration ever runs, so any chunk evaluates any frame independently.
 * Steady-state concurrency ≈ rate · meanLife / fps — keep that under a few
 * hundred (it is also the per-frame scan bound, see `liveWindow`).
 *
 * Zero-config: a soft upward puff train from the frame center.
 *
 * @example
 *   <Emitter origin={[520, 340]} rate={8} speed={90} gravity={-30}
 *            grow={2.2} color="#9aa3b2" />                   // chimney smoke
 *   <Emitter origin={[960, 900]} angleDeg={-90} spreadDeg={70} rate={40}
 *            speed={420} gravity={520} drag={0.6} grow={0.4}
 *            shape="spark" color={['#ffb454', '#ff7a3d']}
 *            lifeRange={[20, 45]} />                          // welding sparks
 */
export function Emitter({
  origin,
  angleDeg = -90,
  spreadDeg = 30,
  rate = 12,
  speed = 180,
  gravity = 0,
  drag = 1.2,
  sway = 0,
  grow = 1.6,
  lifeRange = [45, 90],
  sizeRange = [3, 7],
  opacityRange = [0.3, 0.8],
  color = tokens.palette.accentSoft,
  shape = 'dot',
  prewarm = false,
  at = 0,
  seed = 'emitter',
  style,
}: EmitterProps) {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const [lifeMin, lifeMax] = lifeRange;
  if (!(lifeMin > 0) || lifeMax < lifeMin) {
    throw new Error(`Emitter: \`lifeRange\` must satisfy 0 < min <= max — got [${lifeMin}, ${lifeMax}].`);
  }
  if (!(rate > 0)) {
    throw new Error(`Emitter: \`rate\` must be > 0 particles/second — got ${rate}.`);
  }

  if (frame < at) return null;

  const [ox, oy] = origin ?? [width / 2, height / 2];
  const spawnEvery = fps / rate; // frames between births
  const f = frame - at + (prewarm ? lifeMax : 0);
  const [first, last] = liveWindow(f, lifeMax, spawnEvery);

  const particles: ReactNode[] = [];
  for (let i = first; i <= last; i++) {
    const r = (k: string): number => random(`${seed}:${i}:${k}`);
    const birth = i * spawnEvery + r('jt') * spawnEvery;
    const life = lifeMin + r('life') * (lifeMax - lifeMin);
    const age = f - birth;
    if (age < 0 || age >= life) continue;

    const t = age / fps; // seconds
    const theta = ((angleDeg + (r('a') - 0.5) * spreadDeg) * Math.PI) / 180;
    const s0 = speed * (0.7 + 0.6 * r('v')); // ±30% per-particle launch speed
    const v0x = Math.cos(theta) * s0;
    const v0y = Math.sin(theta) * s0;
    // Tiny seeded muzzle jitter so the stream doesn't launch from one exact pixel.
    const jx = (r('jx') - 0.5) * 4;
    const jy = (r('jy') - 0.5) * 4;

    let x: number;
    let y: number;
    if (drag > 1e-6) {
      const decay = (1 - Math.exp(-drag * t)) / drag; // ∫₀ᵗ e^(−k·τ) dτ, analytic
      const vtY = gravity / drag; // terminal velocity
      x = ox + jx + v0x * decay;
      y = oy + jy + vtY * t + (v0y - vtY) * decay;
    } else {
      x = ox + jx + v0x * t;
      y = oy + jy + v0y * t + 0.5 * gravity * t * t;
    }
    x += swayAt(sway, t, r);

    const progress = age / life;
    const [oMin, oMax] = opacityRange;
    const opacity = (oMin + r('o') * (oMax - oMin)) * fadeEnvelope(age, life);
    const [sMin, sMax] = sizeRange;
    const size = (sMin + r('s') * (sMax - sMin)) * (1 + (grow - 1) * progress);
    const c = pickColor(color, r('c'));

    particles.push(
      <g key={i} transform={`translate(${round3(x)} ${round3(y)})`} opacity={round3(opacity)}>
        {shapeNode(shape, { index: i, age, life, progress, size, color: c })}
      </g>,
    );
  }

  // Full-frame overlay with visible overflow: the cone may travel anywhere.
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${round3(width)} ${round3(height)}`}
      aria-hidden
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        overflow: 'visible',
        display: 'block',
        pointerEvents: 'none',
        ...style,
      }}
    >
      {particles}
    </svg>
  );
}
