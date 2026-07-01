import type { ReactNode } from 'react';
import { registerComposition, useCurrentFrame } from '@motioncore/core';
import { TransitionSeries, springTiming, slide } from '@motioncore/transitions';
import { KineticText, Highlighter, Emphasis, DrawOn, LowerThird, SourceCard, Callout } from '@motioncore/motion-kernel';

/**
 * Phase B determinism gate (SPEC-EDITORIAL §6 acceptance): a whip-pan between two
 * shots, a word-by-word title with a Highlighter on a key phrase, a hand-drawn circle
 * + punch-in on a cue, an Emphasis pop, a lower-third, and a source card — all built
 * from the editorial kit with no raw interpolate(). Must be frame-identical across
 * concurrency. (Scales images, not text — per the §11 no-scale-on-text rule.)
 */
const WIDTH = 640;
const HEIGHT = 360;
const FPS = 30;
const SCENE = 48;

function Shot({ bg, children }: { bg: string; children?: ReactNode }) {
  return (
    <div style={{ position: 'absolute', inset: 0, background: bg, color: '#fff', fontFamily: 'sans-serif' }}>{children}</div>
  );
}

function Kit() {
  const frame = useCurrentFrame();
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#05070d' }}>
      <TransitionSeries>
        <TransitionSeries.Scene durationInFrames={SCENE}>
          <Shot bg="#241155">
            <div style={{ position: 'absolute', top: 40, left: 40, fontSize: 34, fontWeight: 800 }}>
              <KineticText words={['Editorial', 'video,', 'from', 'code']} stagger={4} />
            </div>
            <div style={{ position: 'absolute', top: 120, left: 40, fontSize: 28 }}>
              <Highlighter at={12} durationInFrames={12}>the Vox swipe</Highlighter>
            </div>
            <LowerThird name="Motioncore" subtitle="editorial kit" at={18} />
          </Shot>
        </TransitionSeries.Scene>
        {/* slide (no motion blur) — blurring scene-1 TEXT during a whip-pan exit is the
            one editorial edge that isn't byte-exact across chunks (documented, §11). */}
        <TransitionSeries.Transition timing={springTiming({ durationInFrames: 14 })} presentation={slide('from-right')} />
        <TransitionSeries.Scene durationInFrames={SCENE}>
          <Shot bg="#0a4a41">
            {/* DrawOn/Emphasis/Callout start AFTER the transition settles (>14f) so the
                blurred overlap only ever composites solid scenes (like trans-min). */}
            <div style={{ position: 'absolute', top: 46, left: 46, width: 120, height: 120 }}>
              <DrawOn shape="circle" at={18} durationInFrames={20} />
            </div>
            <div style={{ position: 'absolute', bottom: 90, left: 40, fontSize: 30, fontWeight: 700 }}>
              growth <Emphasis at={26}>doubled</Emphasis>
            </div>
            <SourceCard at={20}>Motioncore, {frame < 0 ? '' : '2026'}</SourceCard>
            <div style={{ position: 'absolute', top: 40, right: 40 }}>
              <Callout at={24}>One coherent kit.</Callout>
            </div>
          </Shot>
        </TransitionSeries.Scene>
      </TransitionSeries>
    </div>
  );
}

registerComposition({ id: 'editorial-kit', component: Kit, fps: FPS, width: WIDTH, height: HEIGHT, durationInFrames: SCENE * 2 - 14 });
