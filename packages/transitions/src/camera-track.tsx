import { createContext, useContext } from 'react';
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

/** The camera transform sampled at the current frame — what <Parallax> layers read. */
export interface CameraSample {
  x: number;
  y: number;
  zoom: number;
  rotate: number;
}

const CameraContext = createContext<CameraSample | null>(null);

/** The enclosing <CameraTrack>'s transform at the current frame, or null outside one. */
export function useCamera(): CameraSample | null {
  return useContext(CameraContext);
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
        <CameraContext.Provider value={{ x, y, zoom, rotate }}>{children}</CameraContext.Provider>
      </div>
    </div>
  );
}

export interface ParallaxProps {
  /**
   * How strongly this layer follows the camera. 1 = glued to the camera (neutral,
   * same as no wrapper), <1 = distant background (moves/zooms less), >1 = near
   * foreground (moves/zooms more). Typical stack: sky 0.2, midground 0.6,
   * subject 1, foreground props 1.4.
   */
  depth?: number;
  children: ReactNode;
  style?: CSSProperties;
}

/**
 * A depth layer inside a <CameraTrack> (Tier 2). Every layer already inherits the
 * full camera transform; <Parallax> adds the differential so a layer at depth d
 * effectively pans by d·(camera pan) and zooms by zoom^d — the 2.5D depth cue
 * every Kurzgesagt/Vox composited scene rides on. Pure function of the frame.
 *
 * Determinism: a depth ≠ 1 layer takes a fractional scale whenever the camera
 * zooms — keep TEXT out of such layers (or keep the camera zoom-free) per the
 * no-fractional-text-scale rule.
 *
 * @example
 *   <CameraTrack keyframes={kf}>
 *     <Parallax depth={0.25}><Stars /></Parallax>
 *     <Parallax depth={0.6}><Hills /></Parallax>
 *     <Subject />                            // depth 1 — no wrapper needed
 *     <Parallax depth={1.5}><Foreground /></Parallax>
 *   </CameraTrack>
 */
export function Parallax({ depth = 1, children, style }: ParallaxProps) {
  const cam = useCamera();
  // Outside a CameraTrack (or at neutral depth) this is just a positioned box.
  const d = depth - 1;
  const transform =
    cam && d !== 0
      ? `scale(${Math.pow(cam.zoom, d)}) translate(${cam.x * d}px, ${cam.y * d}px) rotate(${cam.rotate * d}deg)`
      : undefined;
  return (
    <div style={{ position: 'absolute', inset: 0, transform, transformOrigin: 'center center', ...style }}>
      {children}
    </div>
  );
}
