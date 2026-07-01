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
import type { CSSProperties } from 'react';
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
