import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame } from '@motioncore/core';

export interface CameraKeyframe {
  /** Composition frame this keyframe applies at. */
  at: number;
  /** Pan, in px (of the untransformed layer). */
  x?: number;
  y?: number;
  /** Zoom factor (1 = 100%). */
  zoom?: number;
  /** Rotation, in degrees. */
  rotate?: number;
}

const smoothstep = (t: number): number => t * t * (3 - 2 * t);

function sample(keyframes: CameraKeyframe[], frame: number, key: keyof Omit<CameraKeyframe, 'at'>, dflt: number): number {
  if (keyframes.length === 0) return dflt;
  if (frame <= keyframes[0]!.at) return keyframes[0]![key] ?? dflt;
  const last = keyframes[keyframes.length - 1]!;
  if (frame >= last.at) return last[key] ?? dflt;
  for (let i = 0; i < keyframes.length - 1; i++) {
    const a = keyframes[i]!;
    const b = keyframes[i + 1]!;
    if (frame >= a.at && frame <= b.at) {
      const span = b.at - a.at || 1;
      const t = smoothstep((frame - a.at) / span);
      const va = a[key] ?? dflt;
      const vb = b[key] ?? dflt;
      return va + (vb - va) * t;
    }
  }
  return dflt;
}

export interface CameraTrackProps {
  keyframes: CameraKeyframe[];
  children: ReactNode;
  style?: CSSProperties;
}

/**
 * A persistent virtual-camera transform that continues across cuts — the Vox
 * continuous-move signature (SPEC-EDITORIAL §B.1). Wrap a <TransitionSeries> (or any
 * content) and the camera keeps panning/zooming through the cuts, smoothstep-eased
 * between keyframes. Pure function of the frame.
 *
 * @example
 *   <CameraTrack keyframes={[{ at: 0, zoom: 1 }, { at: 180, zoom: 1.3, x: -120 }]}>
 *     <TransitionSeries>…</TransitionSeries>
 *   </CameraTrack>
 */
export function CameraTrack({ keyframes, children, style }: CameraTrackProps) {
  const frame = useCurrentFrame();
  const sorted = [...keyframes].sort((a, b) => a.at - b.at);
  const x = sample(sorted, frame, 'x', 0);
  const y = sample(sorted, frame, 'y', 0);
  const zoom = sample(sorted, frame, 'zoom', 1);
  const rotate = sample(sorted, frame, 'rotate', 0);
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', ...style }}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          transform: `scale(${zoom}) translate(${x}px, ${y}px) rotate(${rotate}deg)`,
          transformOrigin: 'center center',
          // No willChange: layer-promoting scaled text/gradients breaks chunk-determinism (§11).
        }}
      >
        {children}
      </div>
    </div>
  );
}
