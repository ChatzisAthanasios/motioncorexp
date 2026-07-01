import {
  registerComposition,
  staticFile,
  getAudioDurationInSeconds,
  defineCues,
  Audio,
  RevealAt,
} from '@motioncore/core';
import { OffthreadVideo } from '@motioncore/media';
import { TikTokCaptions } from '@motioncore/captions';
import { PostProcessLayer, tokens } from '@motioncore/motion-kernel';

/**
 * Phase A acceptance composition (SPEC-EDITORIAL §5). Exercises the whole VO & media
 * spine at once:
 *   (a) durationInFrames set from the VO length (calculateMetadata + getAudioDurationInSeconds)
 *   (b) a ducked music bed (Audio with a per-frame volume envelope)
 *   (c) auto word-level TikTok captions synced to the VO (captions.json)
 *   (d) an element revealed on a named cue (RevealAt)
 *   (e) a stock/AI b-roll clip composited UNDER the captions (OffthreadVideo)
 *
 * There is no hand-counted frame math anywhere: the VO is the master clock.
 */

const FPS = 30;
const WIDTH = 1280;
const HEIGHT = 720;

const VO = 'explainer/vo.wav';
const MUSIC = 'explainer/music.wav';

defineCues({ 'badge-in': 1.5 }); // seconds

/** Duck the music under narration: a deterministic per-frame gain (exercises the volume expr). */
function duckUnderVO(frame: number): number {
  const t = frame / FPS;
  return 0.16 + 0.12 * Math.max(0, Math.sin(t * 0.9)); // ~0.16–0.28, smoothly varying
}

function Explainer() {
  return (
    <PostProcessLayer grain vignette>
      <div style={{ position: 'absolute', inset: 0, background: tokens.palette.ink }}>
        {/* (e) b-roll as the bottom layer */}
        <OffthreadVideo src={staticFile('explainer/broll.mp4')} />
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(5,7,13,0.25), rgba(5,7,13,0.72))' }} />

        {/* (a) narration — its length set the composition duration */}
        <Audio src={staticFile(VO)} />
        {/* (b) music bed, ducked under the VO */}
        <Audio src={staticFile(MUSIC)} volume={duckUnderVO} />

        {/* (d) a badge revealed on a named cue */}
        <RevealAt cue="badge-in">
          <div
            style={{
              position: 'absolute',
              top: 40,
              left: 40,
              padding: '10px 18px',
              borderRadius: tokens.radius.md,
              background: tokens.palette.accent,
              color: '#fff',
              fontFamily: 'Inter, Segoe UI, sans-serif',
              fontWeight: 700,
              fontSize: 22,
              letterSpacing: 0.3,
            }}
          >
            motioncore · editorial
          </div>
        </RevealAt>

        {/* (c) word-level captions on top of the b-roll */}
        <TikTokCaptions src={staticFile('explainer/captions.json')} combineWithinMs={400} accent={tokens.palette.mint} />
      </div>
    </PostProcessLayer>
  );
}

registerComposition({
  id: 'explainer',
  component: Explainer,
  fps: FPS,
  width: WIDTH,
  height: HEIGHT,
  durationInFrames: 1, // placeholder — overridden by calculateMetadata below
  calculateMetadata: async () => {
    const seconds = await getAudioDurationInSeconds(staticFile(VO));
    return { durationInFrames: Math.ceil(seconds * FPS) };
  },
});
