import { registerComposition, staticFile, defineCues, Audio, RevealAt } from '@motioncore/core';
import { OffthreadVideo } from '@motioncore/media';
import { TikTokCaptions } from '@motioncore/captions';

/**
 * Fast Phase A determinism fixture (SPEC-EDITORIAL §11): a small, grain-free
 * composition that still exercises the chunk-boundary-sensitive editorial parts —
 * a frame-accurate <OffthreadVideo> b-roll and word-level captions — so the
 * continuity gate runs in seconds. Assets come from examples/basic-promo/public.
 *
 * 48 frames at concurrency=8 → six 6-frame chunks, so every multiple of 6 is a chunk
 * boundary whose two renderings must be byte-identical.
 */
const WIDTH = 480;
const HEIGHT = 270;
const FPS = 30;
const DURATION = 48;

defineCues({ badge: 0.4 });

function Editorial() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#05070d' }}>
      <OffthreadVideo src={staticFile('explainer/broll.mp4')} />
      <Audio src={staticFile('explainer/vo.wav')} />
      <RevealAt cue="badge">
        <div style={{ position: 'absolute', top: 16, left: 16, padding: '6px 10px', background: '#6f4cff', color: '#fff', fontFamily: 'sans-serif', fontWeight: 700, fontSize: 14, borderRadius: 6 }}>
          editorial
        </div>
      </RevealAt>
      <TikTokCaptions src={staticFile('explainer/captions.json')} combineWithinMs={400} />
    </div>
  );
}

registerComposition({ id: 'editorial', component: Editorial, fps: FPS, width: WIDTH, height: HEIGHT, durationInFrames: DURATION });
