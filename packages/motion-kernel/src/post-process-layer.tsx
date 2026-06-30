import { useId } from 'react';
import type { ReactNode } from 'react';
import { useCurrentFrame } from '@motioncore/core';

export interface PostProcessLayerProps {
  children: ReactNode;
  grain?: boolean;
  grainOpacity?: number;
  vignette?: boolean;
  vignetteStrength?: number;
}

/**
 * Wraps a composition with the highest-ROI/lowest-cost finishing touches: an SVG
 * feTurbulence film-grain overlay and a radial vignette (SPEC §8.3). The grain is
 * animated deterministically by setting the turbulence `seed` to the current
 * frame — each integer seed is a distinct, reproducible noise field (better than
 * morphing baseFrequency, which crawls).
 *
 * Perf note (SPEC §8.3 / R4): per-frame feTurbulence is CPU-expensive. numOctaves
 * is kept at 1. If render time becomes a problem, swap this for pre-baked raster
 * grain frames — the public surface stays the same.
 */
export function PostProcessLayer({
  children,
  grain = true,
  grainOpacity = 0.09,
  vignette = true,
  vignetteStrength = 0.55,
}: PostProcessLayerProps) {
  const frame = useCurrentFrame();
  const filterId = `mc-grain-${useId().replace(/:/g, '')}`;

  return (
    <div style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'hidden' }}>
      {children}

      {vignette && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,${vignetteStrength}) 100%)`,
          }}
        />
      )}

      {grain && (
        <svg
          aria-hidden
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', opacity: grainOpacity, mixBlendMode: 'overlay' }}
        >
          <filter id={filterId} x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={1} seed={frame} stitchTiles="stitch" />
            <feColorMatrix type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" />
          </filter>
          <rect width="100%" height="100%" filter={`url(#${filterId})`} />
        </svg>
      )}
    </div>
  );
}
