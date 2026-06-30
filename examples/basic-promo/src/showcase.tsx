import { registerComposition, staticFile } from '@motioncore/core';
import {
  NoiseGradientBackground,
  GlowCard,
  AudioReactive,
  FadeIn,
  PostProcessLayer,
  tokens,
} from '@motioncore/motion-kernel';

/**
 * Phase 3 showcase: the three new kernel components (NoiseGradientBackground,
 * GlowCard, AudioReactive) composed with the Phase 1 set (FadeIn, PostProcessLayer)
 * — still zero raw interpolate(). It also gives the Studio composition picker a
 * second entry alongside `promo`.
 */

const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 30;
const DURATION = 150; // 5s — matches public/tone.wav

const center = {
  position: 'absolute' as const,
  inset: 0,
  display: 'flex',
  flexDirection: 'column' as const,
  alignItems: 'center',
  justifyContent: 'center',
  gap: 22,
  fontFamily: 'Segoe UI, Helvetica, Arial, sans-serif',
};

function Showcase() {
  return (
    <PostProcessLayer grain vignette>
      <div style={{ position: 'absolute', inset: 0, background: tokens.palette.ink }}>
        <NoiseGradientBackground
          seed="motioncore-showcase"
          colors={[tokens.palette.accent, tokens.palette.accentSoft, tokens.palette.mint, '#0b1437']}
          blobCount={5}
        />

        <div style={center}>
          <FadeIn delayInFrames={4}>
            <div style={{ fontSize: tokens.typeScale.caption, letterSpacing: 6, textTransform: 'uppercase', color: tokens.palette.paper, opacity: 0.7 }}>
              Motion Kernel
            </div>
          </FadeIn>

          <GlowCard delayInFrames={10} glow={tokens.palette.accent}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20, minWidth: 560 }}>
              <div style={{ fontSize: 46, fontWeight: tokens.fontWeights.bold, letterSpacing: -1, color: tokens.palette.paper }}>
                Sound, made visible
              </div>

              <AudioReactive src={staticFile('tone.wav')} bands={14}>
                {({ amplitude, bands }) => (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, width: '100%' }}>
                    {/* Frequency bands */}
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 7, height: 150 }}>
                      {bands.map((b, i) => (
                        <div
                          key={i}
                          style={{
                            width: 16,
                            height: 8 + b * 142,
                            borderRadius: 6,
                            background: `linear-gradient(180deg, ${tokens.palette.accentSoft}, ${tokens.palette.accent})`,
                            boxShadow: `0 0 ${5 + b * 22}px ${tokens.palette.accent}`,
                            opacity: 0.45 + 0.55 * b,
                          }}
                        />
                      ))}
                    </div>
                    {/* Overall level meter */}
                    <div style={{ width: '100%', height: 8, borderRadius: 4, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                      <div style={{ width: `${amplitude * 100}%`, height: '100%', background: tokens.palette.mint, boxShadow: `0 0 16px ${tokens.palette.mint}` }} />
                    </div>
                  </div>
                )}
              </AudioReactive>
            </div>
          </GlowCard>

          <FadeIn delayInFrames={26}>
            <div style={{ fontSize: tokens.typeScale.body, color: tokens.palette.paper, opacity: 0.78 }}>
              GlowCard · NoiseGradientBackground · AudioReactive
            </div>
          </FadeIn>
        </div>
      </div>
    </PostProcessLayer>
  );
}

registerComposition({
  id: 'showcase',
  component: Showcase,
  durationInFrames: DURATION,
  fps: FPS,
  width: WIDTH,
  height: HEIGHT,
});
