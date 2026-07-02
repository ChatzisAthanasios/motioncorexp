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
    // Release the barrier exactly once — on image load/error OR on unmount. Releasing
    // on unmount is essential for chunked/parallel rendering: a worker cold-loads the
    // bundle at frame 0 (mounting this image) and then SEEKS to its chunk, unmounting
    // this instance before `load` fires. Without the unmount release the delayRender
    // handle leaks and the whole chunk's barrier times out (SPEC §3.8 async-gate rule).
    let released = false;
    const release = (): void => {
      if (released) return;
      released = true;
      continueRender(handle);
    };
    const img = imgRef.current;
    if (!img || (img.complete && img.naturalWidth > 0)) {
      release();
      return;
    }
    img.addEventListener('load', release);
    img.addEventListener('error', release);
    return () => {
      img.removeEventListener('load', release);
      img.removeEventListener('error', release);
      release();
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
