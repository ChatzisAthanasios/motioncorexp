import { registerComposition } from '@motioncore/core';
import { MorphPath, GlitchText, PostProcessLayer } from '@motioncore/motion-kernel';
import { TransitionSeries, CameraTrack, Parallax, linearTiming, filmBurn } from '@motioncore/transitions';

// Tier 2 kit gate: MorphPath (parser incl. arcs + resample + lerp), Parallax under a
// CameraTrack, the filmBurn presentation overlay, GlitchText slices, and the
// PostProcessLayer v2 chain (grade curves + chromatic aberration + letterbox).
// All frame-pure → concurrency 1 vs 8 must be byte-identical.
const FPS = 30;
const SCENE = 60;

const SQUARE = 'M4,4 H20 V20 H4 Z';
const CIRCLE = 'M2,12 A10,10 0 1 1 22,12 A10,10 0 1 1 2,12 Z';
const STAR = 'M12,2 L14.9,8.6 22,9.3 16.7,14.1 18.2,21.2 12,17.5 5.8,21.2 7.3,14.1 2,9.3 9.1,8.6 Z';

// Text stays OUT of the camera-zoomed scene (fractional text scale is forbidden);
// parallax layers hold only shapes.
function SceneA() {
  return (
    <CameraTrack keyframes={[{ at: 0, zoom: 1, x: 0 }, { at: SCENE, zoom: 1.25, x: -30 }]}>
      <div style={{ position: 'absolute', inset: 0, background: '#0b1024' }} />
      <Parallax depth={0.3}>
        <div style={{ position: 'absolute', top: 30, left: 60, width: 50, height: 50, borderRadius: 25, background: '#1b2447' }} />
        <div style={{ position: 'absolute', top: 90, left: 300, width: 34, height: 34, borderRadius: 17, background: '#223061' }} />
      </Parallax>
      <Parallax depth={0.7}>
        <div style={{ position: 'absolute', bottom: 40, left: 40, width: 140, height: 60, borderRadius: 12, background: '#182042' }} />
      </Parallax>
      <div style={{ position: 'absolute', top: 60, left: 200, width: 120, height: 120 }}>
        <MorphPath paths={[SQUARE, CIRCLE, STAR]} at={6} stepFrames={16} holdFrames={8} width={120} height={120} fill="#23d5ab" />
      </div>
      <Parallax depth={1.4}>
        <div style={{ position: 'absolute', bottom: 20, right: 60, width: 70, height: 70, borderRadius: 10, background: '#6f4cff' }} />
      </Parallax>
    </CameraTrack>
  );
}

function SceneB() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#05070d', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <GlitchText at={4} durationInFrames={24} fontSize={40} seed="t2" intensity={8}>
        SIGNAL LOST
      </GlitchText>
    </div>
  );
}

function T() {
  return (
    <PostProcessLayer grade="teal-orange" chromaticAberration={1.2} letterbox={2.39} grainOpacity={0.07}>
      <TransitionSeries>
        <TransitionSeries.Scene durationInFrames={SCENE}>
          <SceneA />
        </TransitionSeries.Scene>
        <TransitionSeries.Transition timing={linearTiming({ durationInFrames: 12 })} presentation={filmBurn()} />
        <TransitionSeries.Scene durationInFrames={SCENE}>
          <SceneB />
        </TransitionSeries.Scene>
      </TransitionSeries>
    </PostProcessLayer>
  );
}

registerComposition({ id: 'tier2-kit', component: T, fps: FPS, width: 480, height: 270, durationInFrames: SCENE * 2 - 12 });
