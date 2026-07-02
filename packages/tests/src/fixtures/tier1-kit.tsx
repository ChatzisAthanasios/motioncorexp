import { registerComposition, defineBeats, beat, spring, useCurrentFrame, useVideoConfig, Sequence } from '@motioncore/core';
import { Pop, Burst } from '@motioncore/motion-kernel';
import { TransitionSeries, springTiming, whipPan } from '@motioncore/transitions';
import { GeoMap, Route } from '@motioncore/maps';

// Tier 1 kit gate: spring() (raw + Pop), Burst particles, beat() placement, and the
// Route path-following marker — all frame-pure, so concurrency 1 vs 8 must be
// byte-identical. No audio assets on purpose: beats are pure math, and the SFX
// path only affects the mux, not pixels.
const FPS = 30;
const SCENE = 60;

defineBeats(120, { offsetSec: 0.2 }); // beat every 15 frames from frame 6

// One synthetic landmass so the projection fitSize()s the routes into the viewBox.
const world = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      id: 'box',
      geometry: {
        type: 'Polygon',
        coordinates: [[[-120, 15], [150, 15], [150, 65], [-120, 65], [-120, 15]]],
      },
    },
  ],
} as never;

function RawSpringBox() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const x = spring({ frame, fps, delay: 4, from: -160, to: 0 });
  return <div style={{ position: 'absolute', top: 40, left: 200, width: 80, height: 80, background: '#23d5ab', transform: `translateX(${x}px)` }} />;
}

function SceneA() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#05070d' }}>
      <RawSpringBox />
      <Pop delayInFrames={Math.min(beat(1), 20)} y={40} scaleFrom={0.6} style={{ position: 'absolute', top: 150, left: 120, width: 120, height: 120, background: '#6f4cff', borderRadius: 16 }}>
        <Burst at={0} seed="tier1-a" radius={70} count={10} />
      </Pop>
      <Sequence from={beat(2)} durationInFrames={SCENE - beat(2)}>
        <div style={{ position: 'absolute', top: 60, left: 320, width: 60, height: 60 }}>
          <Burst at={0} seed="tier1-b" radius={50} count={8} />
        </div>
      </Sequence>
    </div>
  );
}

function SceneB() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#0b1024' }}>
      <GeoMap projection="mercator" features={world} width={480} height={270}>
        <Route from={[-74, 40.7]} to={[2.35, 48.85]} arc drawOn={{ from: 4, frames: 30 }} marker="plane" />
        <Route from={[-74, 40.7]} to={[139.7, 35.7]} arc={false} drawOn={{ from: 10, frames: 28 }} marker="arrow" color="#23d5ab" />
      </GeoMap>
    </div>
  );
}

function T() {
  return (
    <TransitionSeries>
      <TransitionSeries.Scene durationInFrames={SCENE}>
        <SceneA />
      </TransitionSeries.Scene>
      <TransitionSeries.Transition timing={springTiming({ durationInFrames: 12 })} presentation={whipPan('from-right')} />
      <TransitionSeries.Scene durationInFrames={SCENE}>
        <SceneB />
      </TransitionSeries.Scene>
    </TransitionSeries>
  );
}

registerComposition({ id: 'tier1-kit', component: T, fps: FPS, width: 480, height: 270, durationInFrames: SCENE * 2 - 12 });
