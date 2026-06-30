import { useRef } from 'react';
import { registerComposition, useCurrentFrame, useVideoConfig, random } from '@motioncore/core';
import { useSeekedTimeline, AnimatedCounter, tokens } from '@motioncore/motion-kernel';

/**
 * Determinism fixture for the chunk-boundary continuity test (SPEC §9.3/§16).
 * Deliberately exercises the three things that can drift across parallel chunks:
 *   1. a GSAP-seeked timeline (must seek path-independently),
 *   2. random(seed) keyed on the frame (must be PRNG, not Math.random),
 *   3. an AnimatedCounter (GSAP numeric tween).
 *
 * 64 frames so that concurrency=8 yields eight 8-frame chunks — every multiple of
 * 8 is a chunk boundary whose two renderings (from frame 0 vs. fresh context) must
 * be pixel-identical.
 */

const WIDTH = 320;
const HEIGHT = 180;
const FPS = 30;
const DURATION = 64;

function MovingBox() {
  const ref = useRef<HTMLDivElement>(null);
  const { durationInFrames, fps } = useVideoConfig();
  useSeekedTimeline(
    (tl) => {
      const el = ref.current;
      if (!el) return;
      // tl.set/tl.to only — no gsap.* import needed, and no from() (SPEC §8.1).
      tl.set(el, { x: 0, rotation: 0, backgroundColor: '#3b82f6' });
      tl.to(el, {
        x: WIDTH - 60,
        rotation: 360,
        backgroundColor: '#ef4444',
        duration: durationInFrames / fps,
        ease: 'power2.inOut',
      });
    },
    [durationInFrames, fps],
  );
  return <div ref={ref} style={{ position: 'absolute', left: 0, top: 20, width: 40, height: 40, borderRadius: 8 }} />;
}

function Sparkles() {
  const frame = useCurrentFrame();
  // Seeded jitter — same (seed) ⇒ same value on every chunk/thread (SPEC §3.5).
  return (
    <>
      {Array.from({ length: 12 }, (_, i) => {
        const x = random(`x-${i}-${frame}`) * (WIDTH - 8);
        const y = random(`y-${i}-${frame}`) * 60 + 90;
        return (
          <div
            key={i}
            style={{ position: 'absolute', left: x, top: y, width: 6, height: 6, borderRadius: 3, background: '#fbbf24' }}
          />
        );
      })}
    </>
  );
}

function Determinism() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: tokens.palette.ink, color: tokens.palette.paper, fontFamily: 'monospace' }}>
      <MovingBox />
      <Sparkles />
      <div style={{ position: 'absolute', right: 10, bottom: 8, fontSize: 28, fontWeight: 700 }}>
        <AnimatedCounter from={0} to={9999} durationInFrames={DURATION} format={(v) => String(Math.round(v)).padStart(4, '0')} />
      </div>
    </div>
  );
}

registerComposition({
  id: 'determinism',
  component: Determinism,
  durationInFrames: DURATION,
  fps: FPS,
  width: WIDTH,
  height: HEIGHT,
});
