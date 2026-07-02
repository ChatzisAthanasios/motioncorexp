// @motioncore/media — frame-accurate video import (SPEC-EDITORIAL §3.8 / §A.5).
//
// HTML <video> is NOT frame-accurate (seek imprecision → flicker), so it can't be
// screenshotted deterministically. <OffthreadVideo> instead asks the renderer to
// extract the EXACT source frame out-of-process via ffmpeg (the bundler's
// /__motioncore_frame endpoint) and presents it as a still <img>, gated on the
// image load with delayRender. Studio previews with a real <video> for smoothness.
//
// This is the seam that lets a composition composite AI-generated clips (Runway/Veo/
// HeyGen) and stock footage as deterministic layers UNDER code-controlled captions,
// data, and brand — "own the parts AI gets wrong."
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame, useVideoConfig, delayRender, continueRender, isRendering } from '@motioncore/core';

export interface OffthreadVideoProps {
  /** Video URL — a staticFile() path (downloaded stock/AI b-roll under public/). */
  src: string;
  /** Frames into the source to start. Default 0. */
  startFrom?: number;
  /** Playback speed multiplier (source frames advanced per composition frame). Default 1. */
  playbackRate?: number;
  /** object-fit for the frame. Default 'cover'. */
  fit?: CSSProperties['objectFit'];
  style?: CSSProperties;
  className?: string;
}

function sourceTimeSeconds(startFrom: number, frame: number, playbackRate: number, fps: number): number {
  return Math.max(0, (startFrom + Math.max(0, frame) * playbackRate) / fps);
}

/**
 * Render-mode: an <img> of the exact extracted frame. A single element whose src
 * updates each frame; the async-asset barrier is armed in a layout effect keyed on
 * the url (so it re-arms when the target frame changes) and released either when the
 * image loads or when the url changes/unmounts — never leaked (which would hang the
 * barrier). onError also releases, so a missing clip degrades instead of timing out.
 */
function ExtractedFrame({ url, style }: { url: string; style: CSSProperties }) {
  const handleRef = useRef<number | undefined>(undefined);

  useLayoutEffect(() => {
    const handle = delayRender(`OffthreadVideo ${url}`, { timeoutInMilliseconds: 60_000 });
    handleRef.current = handle;
    return () => {
      continueRender(handle);
      if (handleRef.current === handle) handleRef.current = undefined;
    };
  }, [url]);

  const release = (): void => {
    if (handleRef.current !== undefined) {
      continueRender(handleRef.current);
      handleRef.current = undefined;
    }
  };
  // Release only once the bitmap is fully DECODED (not merely loaded), so the
  // compositor can paint it on the next frame without a decode race — otherwise a
  // fresh render context can capture a half-settled paint right after a chunk boundary.
  const onLoad = (e: React.SyntheticEvent<HTMLImageElement>): void => {
    const img = e.currentTarget;
    if (typeof img.decode === 'function') img.decode().then(release, release);
    else release();
  };
  // decoding="sync" forces the browser to decode synchronously (no progressive/async
  // decode that could race the screenshot); combined with img.decode() + the renderer's
  // double-rAF, a fresh context paints the frame identically to a warmed one.
  return <img src={url} style={style} decoding="sync" onLoad={onLoad} onError={release} draggable={false} />;
}

/** Studio preview: a real <video> seeked to the source time — smooth, not frame-exact. */
function PreviewVideo({ src, time, style }: { src: string; time: number; style: CSSProperties }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (v && Math.abs(v.currentTime - time) > 0.01) {
      try {
        v.currentTime = time;
      } catch {
        /* not seekable yet */
      }
    }
  }, [time]);
  return <video ref={ref} src={src} muted playsInline preload="auto" style={style} />;
}

/**
 * Composite a video clip as a deterministic layer. In render, the exact source frame
 * is extracted via ffmpeg and shown as a still (frame-identical across chunks); in
 * Studio, a <video> previews it smoothly.
 *
 * @example
 *   <OffthreadVideo src={staticFile('broll/city.mp4')} startFrom={30} />
 */
export function OffthreadVideo({ src, startFrom = 0, playbackRate = 1, fit = 'cover', style, className }: OffthreadVideoProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const time = sourceTimeSeconds(startFrom, frame, playbackRate, fps);

  const boxStyle: CSSProperties = {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: fit,
    display: 'block',
    ...style,
  };

  if (isRendering()) {
    const url = `/__motioncore_frame?src=${encodeURIComponent(src)}&t=${time.toFixed(6)}`;
    return <ExtractedFrame url={url} style={boxStyle} />;
  }
  return <div className={className} style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}><PreviewVideo src={src} time={time} style={boxStyle} /></div>;
}

/**
 * Semantic alias for AI-generated b-roll (Runway/Veo/HeyGen clips fetched to public/).
 * Identical behaviour to <OffthreadVideo>; the name documents intent at the call site.
 */
export const AIClip = OffthreadVideo;
export type AIClipProps = OffthreadVideoProps;

// ─── Flyover (Tier 3) — pre-rendered globe plates + camera-tracked labels ─────
//
// The pragmatic path to the Johnny Harris 3D-flyover look: render the camera move
// in Google Earth Studio (or any 3D tool) to an mp4 "plate", composite it as a
// deterministic layer via <OffthreadVideo>, and pin 2.5D labels to terrain
// features with screen-space tracks exported from the same camera. Labels move
// with translate/opacity ONLY (no scale) so text stays chunk-deterministic.
// See GUIDE.md §11 "Harris-style map flyover" for the full pipeline.

export interface FlyoverTrackPoint {
  /** Composition frame (relative to the enclosing Sequence / the Flyover start). */
  at: number;
  /** Screen position in composition px (where the tracked feature sits on the plate). */
  x: number;
  y: number;
  /** Optional per-keyframe opacity (fade a label out as it leaves frame). */
  opacity?: number;
}

export interface FlyoverProps extends OffthreadVideoProps {
  children?: ReactNode;
}

/**
 * A flyover shot: the pre-rendered plate underneath, tracked overlays on top.
 *
 *   <Flyover src={staticFile('plates/athens-orbit.mp4')}>
 *     <FlyoverLabel label="ACROPOLIS" track={acropolisTrack} />
 *   </Flyover>
 */
export function Flyover({ children, ...video }: FlyoverProps) {
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      <OffthreadVideo {...video} />
      {children}
    </div>
  );
}

const smoothstep = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

function sampleTrack(track: FlyoverTrackPoint[], frame: number): { x: number; y: number; opacity: number } {
  if (track.length === 0) return { x: 0, y: 0, opacity: 0 };
  const first = track[0]!;
  if (frame <= first.at) return { x: first.x, y: first.y, opacity: first.opacity ?? 1 };
  const last = track[track.length - 1]!;
  if (frame >= last.at) return { x: last.x, y: last.y, opacity: last.opacity ?? 1 };
  for (let i = 0; i < track.length - 1; i++) {
    const a = track[i]!;
    const b = track[i + 1]!;
    if (frame >= a.at && frame <= b.at) {
      const t = smoothstep((frame - a.at) / (b.at - a.at || 1));
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        opacity: (a.opacity ?? 1) + ((b.opacity ?? 1) - (a.opacity ?? 1)) * t,
      };
    }
  }
  return { x: last.x, y: last.y, opacity: last.opacity ?? 1 };
}

export interface FlyoverLabelProps {
  /** Screen-space keyframes of the tracked feature (sparse is fine — smoothstep-eased). */
  track: FlyoverTrackPoint[];
  /** Label text for the default pill. Ignored when children are given. */
  label?: string;
  color?: string;
  /** Frame the label fades in. Default: the first track keyframe. */
  at?: number;
  /** Fade-in length in frames. Default 10. */
  fadeFrames?: number;
  /** Stem height in px between the anchor dot and the pill. Default 34. */
  stemHeight?: number;
  /** Custom overlay (replaces dot+stem+pill) anchored at the tracked point. */
  children?: ReactNode;
  style?: CSSProperties;
}

/**
 * A 2.5D label glued to a terrain feature on the plate — anchor dot, stem, pill
 * (or your own children). Driven purely by the frame from its keyframe track.
 *
 * The default visual is a single SVG (like <Pin>/<Route> in @motioncore/maps):
 * HTML rounded/shadowed boxes moving under transform rasterize at chunk-dependent
 * phases (fresh vs warmed contexts disagree by ±1 AA pixel); inline SVG geometry
 * paints identically everywhere. Translate/opacity only — never scale — so any
 * text obeys the determinism rule.
 */
export function FlyoverLabel({
  track,
  label,
  color = '#ffb454',
  at,
  fadeFrames = 10,
  stemHeight = 34,
  children,
  style,
}: FlyoverLabelProps) {
  const frame = useCurrentFrame();
  const p = sampleTrack(track, frame);
  const start = at ?? track[0]?.at ?? 0;
  const fadeIn = Math.min(1, Math.max(0, (frame - start) / Math.max(1, fadeFrames)));
  const opacity = p.opacity * smoothstep(fadeIn);
  if (opacity <= 0) return null;

  if (children) {
    return (
      <div style={{ position: 'absolute', left: 0, top: 0, transform: `translate(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px)`, opacity, pointerEvents: 'none', ...style }}>
        {children}
      </div>
    );
  }

  const text = label ?? '';
  const fontSize = 22;
  // No DOM measurement (that would be nondeterministic across chunks) — estimate
  // the pill from the glyph count; Inter Bold uppercase runs ≈ 0.68em per char.
  const pillW = Math.round(text.length * fontSize * 0.68 + 26);
  const pillH = 36;
  const pillBottom = -(stemHeight + 3);

  return (
    <svg
      width={1}
      height={1}
      style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none', opacity, ...style }}
      aria-hidden={label ? undefined : true}
    >
      <g transform={`translate(${p.x.toFixed(2)},${p.y.toFixed(2)})`}>
        <circle r={5} fill={color} stroke="rgba(0,0,0,0.35)" strokeWidth={3} />
        <line x1={0} y1={-5} x2={0} y2={pillBottom} stroke={color} strokeWidth={2} />
        <rect x={-pillW / 2} y={pillBottom - pillH} width={pillW} height={pillH} rx={6} fill="rgba(5, 7, 13, 0.72)" stroke={color} strokeWidth={1.5} />
        <text
          x={0}
          y={pillBottom - pillH / 2}
          textAnchor="middle"
          dominantBaseline="central"
          fill="#fff"
          fontFamily="Inter, sans-serif"
          fontSize={fontSize}
          fontWeight={700}
          letterSpacing="0.08em"
        >
          {text}
        </text>
      </g>
    </svg>
  );
}
