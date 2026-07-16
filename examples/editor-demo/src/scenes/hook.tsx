import { useCurrentFrame, interpolate } from '@motioncore/core';
import { NoiseGradientBackground, FadeIn, tokens } from '@motioncore/motion-kernel';

/** Scene 1 — cold open. Pure kernel components, no assets (SPEC-EDITOR M1 example). */
export function Hook() {
  const frame = useCurrentFrame();
  const drift = interpolate(frame, [0, 90], [0, -18]);
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <NoiseGradientBackground seed="demo-hook" colors={['#12082b', '#3a1d8a', '#6f4cff']} />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'grid',
          placeItems: 'center',
          textAlign: 'center',
        }}
      >
        <FadeIn delayInFrames={6}>
          <h1
            style={{
              fontSize: tokens.typeScale.hero,
              color: tokens.palette.paper,
              margin: 0,
              transform: `translateY(${drift}px)`,
            }}
          >
            Edit video like code.
          </h1>
        </FadeIn>
      </div>
    </div>
  );
}
