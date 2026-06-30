import { useLayoutEffect, useMemo, useRef } from 'react';
import type { CSSProperties } from 'react';
import { useCurrentFrame, useVideoConfig, random } from '@motioncore/core';
import { tokens } from './tokens';

export interface NoiseGradientBackgroundProps {
  /** Seeds the blob layout/motion. Same seed + frame ⇒ same pixels (SPEC §8.3). */
  seed?: number | string;
  /** 2+ colours sampled into the drifting blobs. Defaults to a curated night palette. */
  colors?: readonly string[];
  /** Number of overlapping radial-gradient blobs. Default 5. */
  blobCount?: number;
  /** Drift speed in full cycles across the whole composition. Default 1. */
  speed?: number;
  /** Background fill behind the blobs. Defaults to the darkest supplied colour. */
  background?: string;
  style?: CSSProperties;
}

interface Blob {
  color: string;
  radius: number; // fraction of the diagonal
  baseX: number; // 0..1
  baseY: number; // 0..1
  ampX: number; // 0..1 of width
  ampY: number; // 0..1 of height
  freqX: number; // cycles across the comp
  freqY: number;
  phaseX: number; // radians
  phaseY: number;
}

const TAU = Math.PI * 2;

/**
 * A "mesh gradient": a handful of soft radial-gradient blobs drifting over a dark
 * base (SPEC §8.3). Canvas 2D (not WebGL — keeps the 3D dep out of v1). Every blob
 * parameter is derived once from `random(seed,…)`, and each blob's per-frame
 * position is a pure `sin/cos` of the frame — so the whole field is a deterministic
 * function of `(seed, frame)` and survives parallel-chunk rendering. The renderer
 * rasterises canvas on the CPU (`--disable-gpu`), so the pixels match across chunks.
 */
export function NoiseGradientBackground({
  seed = 'motioncore',
  colors = tokens.palette.gradients.night,
  blobCount = 5,
  speed = 1,
  background,
  style,
}: NoiseGradientBackgroundProps) {
  const { width, height, durationInFrames } = useVideoConfig();
  const frame = useCurrentFrame();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const palette = colors.length > 0 ? colors : tokens.palette.gradients.night;
  const baseFill = background ?? palette[0] ?? tokens.palette.ink;

  // Per-blob constants, derived deterministically from the seed. Recomputed only
  // when the seed/layout inputs change — never per frame.
  const blobs = useMemo<Blob[]>(() => {
    const out: Blob[] = [];
    for (let i = 0; i < Math.max(1, blobCount); i++) {
      const r = (k: string): number => random(`${seed}:${i}:${k}`);
      out.push({
        color: palette[i % palette.length] ?? '#ffffff',
        radius: 0.4 + r('rad') * 0.45,
        baseX: 0.15 + r('bx') * 0.7,
        baseY: 0.15 + r('by') * 0.7,
        ampX: 0.1 + r('ax') * 0.22,
        ampY: 0.1 + r('ay') * 0.22,
        freqX: 0.5 + Math.round(r('fx') * 3),
        freqY: 0.5 + Math.round(r('fy') * 3),
        phaseX: r('px') * TAU,
        phaseY: r('py') * TAU,
      });
    }
    return out;
    // palette is derived from `colors`; key on its joined value so prop changes refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed, blobCount, palette.join(',')]);

  // Draw synchronously on every frame change. useLayoutEffect runs inside the
  // renderer's flushSync commit, before the screenshot — so the canvas is always
  // painted for the frame being captured (same contract useSeekedTimeline relies on).
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const diag = Math.hypot(width, height);
    const total = Math.max(1, durationInFrames);
    // Loop seamlessly: t completes `speed` whole turns over the composition.
    const t = (frame / total) * speed;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = baseFill;
    ctx.fillRect(0, 0, width, height);

    ctx.globalCompositeOperation = 'lighter';
    for (const b of blobs) {
      const cx = (b.baseX + b.ampX * Math.sin(TAU * b.freqX * t + b.phaseX)) * width;
      const cy = (b.baseY + b.ampY * Math.cos(TAU * b.freqY * t + b.phaseY)) * height;
      const rad = b.radius * diag * 0.5;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      grad.addColorStop(0, hexWithAlpha(b.color, 0.55));
      grad.addColorStop(0.6, hexWithAlpha(b.color, 0.16));
      grad.addColorStop(1, hexWithAlpha(b.color, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.globalCompositeOperation = 'source-over';
  }, [frame, width, height, durationInFrames, speed, baseFill, blobs]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', ...style }}
    />
  );
}

/** Apply an alpha to a #rgb/#rrggbb colour, returning an rgba() string. */
function hexWithAlpha(color: string, alpha: number): string {
  const hex = color.trim().replace(/^#/, '');
  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
  const n = Number.parseInt(full, 16);
  if (full.length !== 6 || Number.isNaN(n)) return color; // non-hex input: trust the caller
  const r = (n >> 16) & 0xff;
  const g = (n >> 8) & 0xff;
  const b = n & 0xff;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
