import { NoiseGradientBackground, GlowCard, AnimatedCounter, FadeIn, tokens } from '@motioncore/motion-kernel';

/** Scene 2 — a stat card. The editor's per-scene AI prompt targets THIS file (§F4). */
export function Feature() {
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <NoiseGradientBackground seed="demo-feature" colors={['#081a2b', '#0f3a5c', '#3ddc97']} />
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
        <GlowCard>
          <div style={{ padding: '28px 48px', textAlign: 'center' }}>
            <FadeIn delayInFrames={4}>
              <div style={{ fontSize: tokens.typeScale.hero, color: tokens.palette.paper }}>
                <AnimatedCounter
                  from={0}
                  to={40000}
                  durationInFrames={70}
                  format={(v) => Math.round(v).toLocaleString('en-US')}
                />
              </div>
              <div style={{ fontSize: 24, color: '#b9f2da', marginTop: 8 }}>
                renders, byte-identical
              </div>
            </FadeIn>
          </div>
        </GlowCard>
      </div>
    </div>
  );
}
