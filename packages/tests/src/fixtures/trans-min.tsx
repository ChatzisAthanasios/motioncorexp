import { registerComposition } from '@motioncore/core';
import { TransitionSeries, springTiming, whipPan } from '@motioncore/transitions';

// Isolation: TransitionSeries + whipPan between two SOLID scenes (no kernel components).
const FPS = 30;
const SCENE = 48;

function T() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#000' }}>
      <TransitionSeries>
        <TransitionSeries.Scene durationInFrames={SCENE}>
          <div style={{ position: 'absolute', inset: 0, background: '#3b1d6e' }} />
        </TransitionSeries.Scene>
        <TransitionSeries.Transition timing={springTiming({ durationInFrames: 14 })} presentation={whipPan('from-right')} />
        <TransitionSeries.Scene durationInFrames={SCENE}>
          <div style={{ position: 'absolute', inset: 0, background: '#0f7a6b' }} />
        </TransitionSeries.Scene>
      </TransitionSeries>
    </div>
  );
}

registerComposition({ id: 'trans-min', component: T, fps: FPS, width: 480, height: 270, durationInFrames: SCENE * 2 - 14 });
