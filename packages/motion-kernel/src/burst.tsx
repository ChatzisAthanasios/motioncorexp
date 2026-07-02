import type { CSSProperties } from 'react';
import { useCurrentFrame, random, Sfx } from '@motioncore/core';
import { tokens } from './tokens';

export interface BurstProps {
  /** Frame the burst fires on (relative to the enclosing Sequence). Default 0. */
  at?: number;
  /** Life of the burst in frames. Default 18 (~0.6s at 30fps). */
  durationInFrames?: number;
  /** Particle count. Default 12. */
  count?: number;
  /** How far particles travel from the center, in px. Default 90. */
  radius?: number;
  /** Base particle size in px. Default 7. */
  size?: number;
  /** Palette to draw particle colors from. Default: accent / mint / accentSoft / amber. */
  colors?: string[];
  /** Vary to decorrelate multiple bursts in one scene. Default 'burst'. */
  seed?: string | number;
  /** One-shot SFX (staticFile path) fired at `at` — the pop under the burst. */
  sfx?: string;
  sfxVolume?: number;
  style?: CSSProperties;
}

const TAU = Math.PI * 2;
const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;
const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

/**
 * Radial particle burst — the Kurzgesagt emphasis accent: N particles shoot out,
 * decelerate, shrink, and vanish. Every per-particle attribute (angle, distance,
 * size, color, stagger, shape) comes from the seeded core random(), so the burst
 * is identical on every render chunk (Math.random is forbidden; SPEC §3.5).
 *
 * Positions itself at the center of its nearest positioned ancestor — drop it
 * inside the element being emphasized. Renders nothing outside its life window.
 */
export function Burst({
  at = 0,
  durationInFrames = 18,
  count = 12,
  radius = 90,
  size = 7,
  colors = [tokens.palette.accent, tokens.palette.mint, tokens.palette.accentSoft, '#ffb454'],
  seed = 'burst',
  sfx,
  sfxVolume,
  style,
}: BurstProps) {
  const frame = useCurrentFrame();
  const maxStagger = 3;
  if (frame < at || frame >= at + durationInFrames + maxStagger) {
    // SFX still needs to register during its window even before the visuals fire.
    return sfx ? <Sfx src={sfx} at={at} volume={sfxVolume} /> : null;
  }

  const box = (radius + size * 2) * 2;
  const half = box / 2;

  const particles = Array.from({ length: count }, (_, i) => {
    const r = (k: string): number => random(`${seed}:${i}:${k}`);
    const stagger = Math.floor(r('t') * (maxStagger + 1));
    const p = clamp01((frame - at - stagger) / Math.max(1, durationInFrames - stagger));
    if (p <= 0 || p >= 1) return null;

    const angle = (i / count) * TAU + (r('a') - 0.5) * (TAU / count);
    const dist = radius * (0.7 + 0.6 * r('d')) * easeOutCubic(p);
    const x = half + Math.cos(angle) * dist;
    const yy = half + Math.sin(angle) * dist;
    const s = size * (0.6 + 0.8 * r('s')) * (1 - p);
    const color = colors[Math.floor(r('c') * colors.length)] ?? colors[0]!;
    const opacity = p < 0.8 ? 1 : (1 - p) / 0.2;

    if (r('sh') < 0.7) {
      return <circle key={i} cx={x} cy={yy} r={s} fill={color} opacity={opacity} />;
    }
    // Plus sign — the second Kurzgesagt burst glyph.
    return (
      <path
        key={i}
        d={`M${x},${yy - s} V${yy + s} M${x - s},${yy} H${x + s}`}
        stroke={color}
        strokeWidth={Math.max(1, s * 0.5)}
        strokeLinecap="round"
        opacity={opacity}
        fill="none"
      />
    );
  });

  return (
    <>
      {sfx && <Sfx src={sfx} at={at} volume={sfxVolume} />}
      <svg
        width={box}
        height={box}
        viewBox={`0 0 ${box} ${box}`}
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          marginLeft: -half,
          marginTop: -half,
          overflow: 'visible',
          pointerEvents: 'none',
          ...style,
        }}
      >
        {particles}
      </svg>
    </>
  );
}
