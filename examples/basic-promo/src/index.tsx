import type { ReactNode } from 'react';
import { registerComposition, Sequence, staticFile } from '@motioncore/core';
import { KenBurnsImage, AnimatedCounter, FadeIn, PostProcessLayer, tokens } from '@motioncore/motion-kernel';
// Phase 3 showcase composition (registers the `showcase` id as a side effect).
import './showcase';
// Phase A editorial spine composition (registers the `explainer` id as a side effect).
import './explainer';
// Phase E batch/matrix acceptance composition (registers the `tiny` id as a side effect).
import './tiny';
// Glossary explainers, each inspired by a famous YouTube animated-explainer style.
import './sha256'; // Kurzgesagt — SHA-256 (one-way hash)
import './cscriptnum'; // 3Blue1Brown — CScriptNum (integer encoding)
import './multisig'; // TED-Ed — OP_CHECKMULTISIG (M-of-N fable)
import './booleans'; // Vox — Boolean truthiness (flat/typographic version)
import './booleans-vox'; // Vox — Boolean truthiness (FULL collage: every Vox signature)
import './pharma-vox'; // Vox — ΑΣΔΑ pharma-export report (every Vox signature, real data)
import './thestack'; // Friendly startup explainer — the Stack (LIFO)
import './kurzgesagt-style'; // Kurzgesagt — Tier 1–3 flagship (springs/particles/morphs/parallax/iso/lip-sync)

/**
 * Phase 1 acceptance composition: a 15-second fake-SaaS promo built with ONLY
 * motion-kernel components (KenBurnsImage, FadeIn, AnimatedCounter, PostProcessLayer)
 * and core sequencing. There is intentionally no raw interpolate() anywhere
 * (SPEC §15 Phase 1 acceptance).
 */

const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 30;
const SCENE = 150; // 5s per scene × 3 = 15s

const overlayCenter = {
  position: 'absolute' as const,
  inset: 0,
  display: 'flex',
  flexDirection: 'column' as const,
  alignItems: 'center',
  justifyContent: 'center',
  textAlign: 'center' as const,
  padding: 80,
};

const scrim = {
  position: 'absolute' as const,
  inset: 0,
  background: 'linear-gradient(180deg, rgba(0,0,0,0.15), rgba(0,0,0,0.55))',
};

function Scene({ src, focal, children }: { src: string; focal?: { x: number; y: number }; children: ReactNode }) {
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <KenBurnsImage src={src} durationInFrames={SCENE} focalPoint={focal} />
      <div style={scrim} />
      <div style={overlayCenter}>{children}</div>
    </div>
  );
}

function Promo() {
  return (
    <PostProcessLayer grain vignette>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: tokens.palette.ink,
          color: tokens.palette.paper,
          fontFamily: 'Segoe UI, Helvetica, Arial, sans-serif',
        }}
      >
        {/* Scene 1 — hero */}
        <Sequence from={0} durationInFrames={SCENE}>
          <Scene src={staticFile('hero-1.svg')} focal={{ x: 0.42, y: 0.45 }}>
            <FadeIn delayInFrames={6}>
              <h1 style={{ margin: 0, fontSize: tokens.typeScale.hero, fontWeight: tokens.fontWeights.bold, lineHeight: 1.05, letterSpacing: -1.5 }}>
                Cinematic video,
                <br />
                straight from code.
              </h1>
            </FadeIn>
            <FadeIn delayInFrames={24}>
              <p style={{ marginTop: 24, fontSize: tokens.typeScale.body, opacity: 0.82, maxWidth: 720 }}>
                Premium motion, typography, and grain — on by default.
              </p>
            </FadeIn>
          </Scene>
        </Sequence>

        {/* Scene 2 — stat */}
        <Sequence from={SCENE} durationInFrames={SCENE}>
          <Scene src={staticFile('hero-2.svg')} focal={{ x: 0.62, y: 0.4 }}>
            <FadeIn delayInFrames={6}>
              <div style={{ fontSize: tokens.typeScale.caption, textTransform: 'uppercase', letterSpacing: 4, opacity: 0.7 }}>
                Rendered last month
              </div>
            </FadeIn>
            <FadeIn delayInFrames={16}>
              <div style={{ fontSize: 132, fontWeight: tokens.fontWeights.bold, lineHeight: 1, marginTop: 8 }}>
                <AnimatedCounter
                  from={0}
                  to={40000}
                  durationInFrames={100}
                  format={(v) => Math.round(v).toLocaleString('en-US')}
                />
              </div>
            </FadeIn>
            <FadeIn delayInFrames={30}>
              <p style={{ marginTop: 16, fontSize: tokens.typeScale.body, opacity: 0.82 }}>videos, fully automated.</p>
            </FadeIn>
          </Scene>
        </Sequence>

        {/* Scene 3 — CTA */}
        <Sequence from={SCENE * 2} durationInFrames={SCENE}>
          <Scene src={staticFile('hero-3.svg')} focal={{ x: 0.5, y: 0.42 }}>
            <FadeIn delayInFrames={6} y={32}>
              <div style={{ fontSize: 96, fontWeight: tokens.fontWeights.bold, letterSpacing: -2 }}>Motioncore</div>
            </FadeIn>
            <FadeIn delayInFrames={22}>
              <div
                style={{
                  marginTop: 28,
                  display: 'inline-block',
                  padding: '16px 34px',
                  borderRadius: tokens.radius.lg,
                  background: tokens.palette.paper,
                  color: tokens.palette.ink,
                  fontSize: tokens.typeScale.body,
                  fontWeight: tokens.fontWeights.medium,
                }}
              >
                npm i motioncore
              </div>
            </FadeIn>
          </Scene>
        </Sequence>
      </div>
    </PostProcessLayer>
  );
}

registerComposition({
  id: 'promo',
  component: Promo,
  durationInFrames: SCENE * 3,
  fps: FPS,
  width: WIDTH,
  height: HEIGHT,
});
