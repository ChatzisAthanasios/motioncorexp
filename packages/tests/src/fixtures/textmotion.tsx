import { registerComposition, useCurrentFrame } from '@motioncore/core';

/**
 * Determinism probe for animated TEXT (SPEC-EDITORIAL §11). Fractional transforms on
 * text can re-raster glyphs non-deterministically across parallel render contexts.
 * This fixture animates text three ways so the continuity gate tells us which are safe:
 *   row 1: fractional translateY (what a naive rise-in uses)
 *   row 2: integer-rounded translateY
 *   row 3: opacity-only
 */
const WIDTH = 480;
const HEIGHT = 270;
const FPS = 30;
const DURATION = 48;

const base = { position: 'absolute' as const, left: 20, fontFamily: 'sans-serif', fontWeight: 800, fontSize: 28, color: '#fff' };

function TextMotion() {
  const f = useCurrentFrame();
  const t = (f % 24) / 24; // 0→1 sawtooth
  const rise = (1 - t) * 17.3; // fractional px
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#0b1020' }}>
      <div style={{ ...base, top: 30, transform: `translateY(${rise}px)`, opacity: t }}>fractional translateY</div>
      <div style={{ ...base, top: 110, transform: `translateY(${Math.round(rise)}px)`, opacity: t }}>integer translateY</div>
      <div style={{ ...base, top: 190, opacity: t }}>opacity only</div>
    </div>
  );
}

registerComposition({ id: 'textmotion', component: TextMotion, fps: FPS, width: WIDTH, height: HEIGHT, durationInFrames: DURATION });
