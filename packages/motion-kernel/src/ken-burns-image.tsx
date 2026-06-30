import gsap from 'gsap';
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useVideoConfig, delayRender, continueRender } from '@motioncore/core';
import { useSeekedTimeline } from './use-seeked-timeline';

export interface KenBurnsImageProps {
  src: string;
  durationInFrames: number;
  /** Focal point in 0..1 coordinates; the zoom pulls toward it. */
  focalPoint?: { x: number; y: number };
  startScale?: number;
  endScale?: number;
  style?: CSSProperties;
}

/**
 * Slow cinematic zoom/pan on an image. Built on useSeekedTimeline (GSAP owns the
 * transform). Blocks frame capture until the image has loaded via delayRender()
 * so the first frame is never blank. Quality rule (SPEC §8.3): source the image
 * at ≥ its on-screen size at peak zoom so you scale down, never up.
 */
export function KenBurnsImage({
  src,
  durationInFrames,
  focalPoint = { x: 0.5, y: 0.5 },
  startScale = 1.05,
  endScale = 1.2,
  style,
}: KenBurnsImageProps) {
  const { fps } = useVideoConfig();
  const imgRef = useRef<HTMLImageElement>(null);
  // delayRender once on mount; cleared on load/error so capture can proceed.
  const [handle] = useState(() => delayRender(`KenBurnsImage: ${src}`));

  useEffect(() => {
    const img = imgRef.current;
    if (!img) {
      continueRender(handle);
      return;
    }
    if (img.complete && img.naturalWidth > 0) {
      continueRender(handle);
      return;
    }
    const done = () => continueRender(handle);
    img.addEventListener('load', done);
    img.addEventListener('error', done);
    return () => {
      img.removeEventListener('load', done);
      img.removeEventListener('error', done);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useSeekedTimeline(
    (tl) => {
      const img = imgRef.current;
      if (!img) return;
      const durationSec = durationInFrames / fps;
      gsap.set(img, {
        transformOrigin: `${focalPoint.x * 100}% ${focalPoint.y * 100}%`,
        scale: startScale,
        willChange: 'transform',
      });
      tl.to(img, { scale: endScale, duration: durationSec, ease: 'none' });
    },
    [src, durationInFrames, fps, focalPoint.x, focalPoint.y, startScale, endScale],
  );

  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', ...style }}>
      <img
        ref={imgRef}
        src={src}
        draggable={false}
        alt=""
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
      />
    </div>
  );
}
