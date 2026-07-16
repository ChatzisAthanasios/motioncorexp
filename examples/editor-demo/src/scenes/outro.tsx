import { NoiseGradientBackground, FadeIn, GlitchText, tokens } from '@motioncore/motion-kernel';

/** Scene 3 — sign-off. */
export function Outro() {
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <NoiseGradientBackground seed="demo-outro" colors={['#1c0b0b', '#5c0f2f', '#ff5470']} />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'grid',
          placeItems: 'center',
          textAlign: 'center',
        }}
      >
        <FadeIn delayInFrames={8}>
          <GlitchText seed="demo-outro">motioncore</GlitchText>
          <div style={{ fontSize: 22, color: tokens.palette.paper, opacity: 0.7, marginTop: 12 }}>
            drag · trim · prompt
          </div>
        </FadeIn>
      </div>
    </div>
  );
}
