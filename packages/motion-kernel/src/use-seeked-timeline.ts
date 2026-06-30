import gsap from 'gsap';
import { useLayoutEffect, useRef } from 'react';
import type { DependencyList } from 'react';
import { useCurrentFrame, useVideoConfig } from '@motioncore/core';

/**
 * Make GSAP fully frame-driven (SPEC §8.1). Run once:
 *  - lagSmoothing(0): never auto-correct timing after a stall.
 *  - ticker.sleep(): stop GSAP's internal rAF loop — nothing moves unless WE seek.
 * Without these, GSAP advances on wall-clock time between renders and breaks
 * frame purity. (The original brief's sample omitted both.)
 */
let gsapInitialized = false;
function initGsapForRendering(): void {
  if (gsapInitialized) return;
  gsapInitialized = true;
  gsap.ticker.lagSmoothing(0);
  gsap.ticker.sleep();
}

/**
 * The foundational primitive every animated kernel component is built on. Builds
 * a paused GSAP timeline once, then seeks it to the current (Sequence-relative)
 * frame on every render. `seek()` is path-independent, so the same frame always
 * produces the same visual state regardless of render order/chunk.
 *
 * Authoring rules (enforced by convention): avoid from() (use set()+to() or
 * fromTo({immediateRender:false})); avoid repeatRefresh / random / yoyoEase.
 */
export function useSeekedTimeline(
  build: (tl: gsap.core.Timeline) => void,
  deps: DependencyList = [],
): React.MutableRefObject<gsap.core.Timeline | null> {
  initGsapForRendering();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const tlRef = useRef<gsap.core.Timeline | null>(null);

  useLayoutEffect(() => {
    const tl = gsap.timeline({ paused: true });
    build(tl);
    tlRef.current = tl;
    tl.seek(Math.max(0, frame) / fps, true);
    return () => {
      tl.kill();
      tlRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useLayoutEffect(() => {
    tlRef.current?.seek(Math.max(0, frame) / fps, true);
  }, [frame, fps]);

  return tlRef;
}
