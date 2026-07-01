import { registerComposition } from '@motioncore/core';
import { KineticText, Highlighter, LowerThird } from '@motioncore/motion-kernel';

// Regression: scene-1 text components (KineticText translateY, Highlighter width,
// LowerThird) must be frame-identical across chunks — no scale()/willChange on text (§11).
function S1() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#101433', color: '#fff', fontFamily: 'sans-serif' }}>
      <div style={{ position: 'absolute', top: 40, left: 40, fontSize: 34, fontWeight: 800 }}>
        <KineticText words={['Editorial', 'video,', 'from', 'code']} stagger={4} />
      </div>
      <div style={{ position: 'absolute', top: 120, left: 40, fontSize: 28 }}>
        <Highlighter at={12} durationInFrames={12}>the Vox swipe</Highlighter>
      </div>
      <LowerThird name="Motioncore" subtitle="editorial kit" at={18} />
    </div>
  );
}

registerComposition({ id: 'kit-s1', component: S1, fps: 30, width: 480, height: 270, durationInFrames: 48 });
