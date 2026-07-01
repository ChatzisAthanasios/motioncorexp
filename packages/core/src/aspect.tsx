// Multi-aspect layout (SPEC-EDITORIAL §E.3). One composition, every placement: the
// renderer can override width/height per aspect ratio, the composition adapts via
// useVideoConfig(), and <SafeArea> marks the title-safe region for vertical/square.
import type { CSSProperties, ReactNode } from 'react';
import { useVideoConfig } from './contexts';

export type AspectRatio = '16:9' | '9:16' | '1:1' | '4:5' | '21:9' | (string & {});

/** Parse "W:H" → numeric ratio (W/H). */
export function parseAspect(aspect: AspectRatio): number {
  const [w, h] = aspect.split(':').map(Number);
  if (!w || !h) throw new Error(`Invalid aspect ratio: "${aspect}" (use e.g. 16:9).`);
  return w / h;
}

/**
 * Dimensions for an aspect ratio, derived from a base size (the composition's larger
 * edge), rounded to even numbers (h.264 needs even dimensions). Landscape/square keep
 * the base as width; portrait keeps it as height.
 */
export function aspectDimensions(aspect: AspectRatio, baseWidth: number, baseHeight: number): { width: number; height: number } {
  const r = parseAspect(aspect);
  const size = Math.max(baseWidth, baseHeight);
  const even = (n: number): number => Math.round(n / 2) * 2;
  return r >= 1 ? { width: even(size), height: even(size / r) } : { width: even(size * r), height: even(size) };
}

/** The current composition's aspect classification, for conditional layout. */
export function useAspect(): { ratio: number; isPortrait: boolean; isSquare: boolean; isLandscape: boolean } {
  const { width, height } = useVideoConfig();
  const ratio = width / height;
  return { ratio, isPortrait: ratio < 0.95, isSquare: Math.abs(ratio - 1) <= 0.05, isLandscape: ratio > 1.05 };
}

export interface SafeAreaProps {
  children?: ReactNode;
  /** Inset as a fraction of the smaller edge. Default 0.06 (≈ title-safe). */
  inset?: number;
  /** Draw a guide outline (dev only; off by default). */
  guide?: boolean;
  style?: CSSProperties;
}

/**
 * Positions children inside the title-safe region (SPEC-EDITORIAL §E.3) — critical for
 * 9:16/1:1 where platform UI (captions bar, buttons) overlaps the edges. Centers a
 * safe box and lays children out top-to-bottom by default.
 */
export function SafeArea({ children, inset = 0.06, guide = false, style }: SafeAreaProps) {
  const { width, height } = useVideoConfig();
  const pad = Math.round(Math.min(width, height) * inset);
  return (
    <div
      style={{
        position: 'absolute',
        inset: pad,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        ...(guide ? { outline: '2px dashed rgba(255,255,255,0.4)' } : null),
        ...style,
      }}
    >
      {children}
    </div>
  );
}
