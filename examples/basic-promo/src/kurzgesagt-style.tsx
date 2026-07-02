import type { CSSProperties, ReactNode } from 'react';
import { registerComposition, defineBeats, beat, random, useCurrentFrame, Sequence } from '@motioncore/core';
import {
  Pop,
  Burst,
  MorphPath,
  IsoGrid,
  IsoFloor,
  IsoBox,
  IsoTile,
  LipSync,
  PostProcessLayer,
  shade,
  tokens,
} from '@motioncore/motion-kernel';
import type { VisemeEvent } from '@motioncore/motion-kernel';
import { TransitionSeries, CameraTrack, Parallax, linearTiming, springTiming, filmBurn, lightLeak } from '@motioncore/transitions';

/**
 * `kurzgesagt-style` — the Tier 1–3 flagship (roadmap item 6): a 21-second
 * illustration-family piece the way `booleans-vox.tsx` is the journalism-family
 * one. Every illustration-kit signature in one composition:
 *
 *   springs (Pop) · particles (Burst) · beat grid · icon morphs (MorphPath) ·
 *   2.5D parallax under a CameraTrack · isometric diorama (IsoGrid/Box/Floor) ·
 *   a lip-synced mascot (LipSync) · film-burn / light-leak cuts ·
 *   PostProcessLayer v2 grade
 *
 * No assets, no audio — pure code, renderable anywhere. Drop a music bed +
 * duckUnder() envelope in when you have one; the beat grid is already defined.
 */

const FPS = 30;
const W = 1920;
const H = 1080;
const S1 = 240; // the diorama rises
const S2 = 210; // ideas morph
const S3 = 180; // mascot + title
const T1 = 18;
const T2 = 16;
const DUR = S1 + S2 + S3 - T1 - T2;

defineBeats(120, { offsetSec: 0.2 }); // 120 bpm → a beat every 15 frames

const NIGHT = '#0b1437';
const SKY: CSSProperties = {
  position: 'absolute',
  inset: 0,
  background: `linear-gradient(180deg, ${NIGHT} 0%, #1a1a4e 55%, #3b1d6e 100%)`,
};

// ─── Icon paths (24-box), morphed in scene 2 ─────────────────────────────────
const BULB =
  'M12,2 C8,2 5,5 5,9 C5,11.4 6.2,13.2 7.5,14.5 C8.3,15.3 9,16.5 9,17.5 L9,19 C9,20 10,21 11,21 L13,21 C14,21 15,20 15,19 L15,17.5 C15,16.5 15.7,15.3 16.5,14.5 C17.8,13.2 19,11.4 19,9 C19,5 16,2 12,2 Z';
const ROCKET =
  'M12,2 C15,4 16.5,8 16.5,12 L16.5,15 L19.5,18.5 L14.5,17.5 C13.8,18.8 13,20 12,21.5 C11,20 10.2,18.8 9.5,17.5 L4.5,18.5 L7.5,15 L7.5,12 C7.5,8 9,4 12,2 Z';
const HEART =
  'M12,21 C5,14 2,10.5 2,7.5 C2,4.4 4.4,2 7.5,2 C9.4,2 11.1,3 12,4.5 C12.9,3 14.6,2 16.5,2 C19.6,2 22,4.4 22,7.5 C22,10.5 19,14 12,21 Z';

// ─── Backdrop: seeded starfield + parallax hills ─────────────────────────────
function Stars({ count = 90, seed = 'stars' }: { count?: number; seed?: string }) {
  const frame = useCurrentFrame();
  return (
    <svg width={W} height={H} style={{ position: 'absolute', inset: 0 }} aria-hidden>
      {Array.from({ length: count }, (_, i) => {
        const r = (k: string): number => random(`${seed}:${i}:${k}`);
        const tw = 0.55 + 0.45 * Math.sin((frame / FPS) * (1 + r('w')) * 2 + r('p') * Math.PI * 2);
        return <circle key={i} cx={r('x') * W} cy={r('y') * H * 0.7} r={1 + r('r') * 2.2} fill="#e8ecff" opacity={0.25 + 0.5 * tw} />;
      })}
    </svg>
  );
}

function Hills({ color, height, seed }: { color: string; height: number; seed: string }) {
  // A soft rolling silhouette built from seeded bumps — same every render.
  const bumps = Array.from({ length: 6 }, (_, i) => {
    const r = (k: string): number => random(`${seed}:${i}:${k}`);
    return { cx: (i + 0.5) * (W / 6) + (r('x') - 0.5) * 120, rx: 260 + r('rx') * 200, ry: height * (0.6 + 0.5 * r('ry')) };
  });
  return (
    <svg width={W} height={H} style={{ position: 'absolute', inset: 0 }} aria-hidden>
      <rect x={0} y={H - height * 0.55} width={W} height={height} fill={color} />
      {bumps.map((b, i) => (
        <ellipse key={i} cx={b.cx} cy={H - height * 0.5} rx={b.rx} ry={b.ry} fill={color} />
      ))}
    </svg>
  );
}

// ─── Scene 1 — the diorama rises on the beat grid ────────────────────────────
function SceneDiorama() {
  return (
    <CameraTrack keyframes={[{ at: 0, zoom: 1, y: 0 }, { at: S1, zoom: 1.14, y: -26 }]}>
      <div style={SKY} />
      <Parallax depth={0.22}>
        <Stars />
      </Parallax>
      <Parallax depth={0.45}>
        <Hills color="#221a52" height={340} seed="far-hills" />
      </Parallax>
      <Parallax depth={0.7}>
        <Hills color="#2c2266" height={230} seed="near-hills" />
      </Parallax>

      <IsoGrid tile={190} origin={['50%', '64%']}>
        <IsoFloor cols={5} rows={5} color="#2e2a6e" at={beat(1)} revealFrames={34} />
        <IsoBox at={[1, 1]} riseAt={beat(4)} h={120} color={tokens.palette.accent} />
        <IsoBox at={[3, 0]} w={1} d={2} riseAt={beat(5)} h={80} color={tokens.palette.mint} />
        <IsoBox at={[0, 3]} riseAt={beat(6)} h={150} color="#ffb454" />
        <IsoBox at={[2, 2]} w={2} d={1} riseAt={beat(7)} h={100} color={tokens.palette.accentSoft}>
          <Sequence from={beat(8) - beat(7)} durationInFrames={40}>
            <Burst at={0} seed="rooftop" radius={130} count={14} size={9} />
          </Sequence>
        </IsoBox>
        <IsoTile at={[4, 3]} z={6}>
          <Pop delayInFrames={beat(9)} y={40} scaleFrom={0.5} style={{ position: 'absolute', left: -28, top: -56 }}>
            <svg width={56} height={56} viewBox="0 0 24 24" aria-hidden>
              <path d={BULB} fill="#ffe27a" stroke={shade('#ffe27a', -0.4)} strokeWidth={0.8} />
            </svg>
          </Pop>
        </IsoTile>
      </IsoGrid>
    </CameraTrack>
  );
}

// ─── Scene 2 — one idea becomes another ──────────────────────────────────────
function SceneMorph() {
  const frame = useCurrentFrame();
  const STEP = 34;
  const HOLD = 26;
  const morphAt = 20;
  // A burst punctuates the END of each morph step (shape arrival), on the grid.
  const arrivals = [morphAt + HOLD + STEP, morphAt + 2 * (HOLD + STEP)];
  return (
    <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, #101a3d, ${NIGHT})` }}>
      <Stars count={50} seed="s2-stars" />
      <div style={{ position: 'absolute', left: W / 2 - 240, top: H / 2 - 300, width: 480, height: 480 }}>
        <MorphPath paths={[BULB, ROCKET, HEART]} at={morphAt} stepFrames={STEP} holdFrames={HOLD} width={480} height={480} fill={tokens.palette.mint} />
        {arrivals.map((f, i) => (
          <Sequence key={i} from={f} durationInFrames={36}>
            <Burst at={0} seed={`arrive-${i}`} radius={240} count={16} size={11} />
          </Sequence>
        ))}
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: H / 2 + 230, textAlign: 'center' }}>
        <Pop delayInFrames={morphAt} y={30}>
          <div style={{ fontFamily: 'Inter, sans-serif', fontWeight: 800, fontSize: 64, color: '#f5f6fb', letterSpacing: -1 }}>
            {frame < arrivals[0]! ? 'An idea sparks.' : frame < arrivals[1]! ? 'It takes off.' : 'People love it.'}
          </div>
        </Pop>
      </div>
    </div>
  );
}

// ─── Scene 3 — the mascot sums it up ─────────────────────────────────────────
// A synthetic narration mouth loop (swap in synthesizeWithTimings() output +
// the real WAV for a voiced version).
const MASCOT_TRACK: VisemeEvent[] = [
  { start: 0.2, end: 0.38, viseme: 'MBP' }, { start: 0.38, end: 0.62, viseme: 'AH' },
  { start: 0.62, end: 0.8, viseme: 'EE' }, { start: 0.86, end: 1.1, viseme: 'OH' },
  { start: 1.1, end: 1.3, viseme: 'ETC' }, { start: 1.36, end: 1.6, viseme: 'OO' },
  { start: 1.66, end: 1.84, viseme: 'FV' }, { start: 1.84, end: 2.1, viseme: 'AH' },
  { start: 2.16, end: 2.4, viseme: 'L' }, { start: 2.4, end: 2.7, viseme: 'EE' },
  { start: 2.8, end: 3.0, viseme: 'MBP' }, { start: 3.0, end: 3.3, viseme: 'AH' },
];

function Mascot() {
  return (
    <div style={{ position: 'relative', width: 360, height: 360 }}>
      <svg width={360} height={360} viewBox="0 0 360 360" aria-hidden>
        <circle cx={180} cy={190} r={140} fill="#ffb454" stroke={shade('#ffb454', -0.35)} strokeWidth={6} />
        <circle cx={132} cy={160} r={26} fill="#fff" />
        <circle cx={228} cy={160} r={26} fill="#fff" />
        <circle cx={138} cy={166} r={11} fill="#1a0f24" />
        <circle cx={234} cy={166} r={11} fill="#1a0f24" />
        <path d="M60,120 Q40,60 96,84 Z" fill={shade('#ffb454', -0.2)} />
        <path d="M300,120 Q320,60 264,84 Z" fill={shade('#ffb454', -0.2)} />
      </svg>
      <LipSync track={MASCOT_TRACK} at={12} width={120} style={{ position: 'absolute', left: 120, top: 210 }} />
    </div>
  );
}

function SceneTitle() {
  return (
    <div style={{ ...SKY }}>
      <Stars count={70} seed="s3-stars" />
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 24 }}>
        <Pop delayInFrames={8} y={46} scaleFrom={0.7}>
          <Mascot />
        </Pop>
        <Pop delayInFrames={26} y={34}>
          <div style={{ fontFamily: 'Inter, sans-serif', fontWeight: 800, fontSize: 96, color: '#f5f6fb', letterSpacing: -2 }}>
            Ideas, in a nutshell.
          </div>
        </Pop>
        <Pop delayInFrames={44} y={26}>
          <div style={{ fontFamily: 'Inter, sans-serif', fontWeight: 500, fontSize: 34, color: '#b9c2ee' }}>
            Made with motioncore — springs, particles, morphs & dioramas by default.
          </div>
        </Pop>
        <Sequence from={40} durationInFrames={44}>
          <div style={{ position: 'absolute', left: '50%', top: '30%' }}>
            <Burst at={0} seed="finale" radius={320} count={22} size={12} />
          </div>
        </Sequence>
      </div>
    </div>
  );
}

function Flagship() {
  return (
    <PostProcessLayer grade="teal-orange" gradeStrength={0.7} chromaticAberration={1} grainOpacity={0.07}>
      <TransitionSeries>
        <TransitionSeries.Scene durationInFrames={S1}>
          <SceneDiorama />
        </TransitionSeries.Scene>
        <TransitionSeries.Transition timing={linearTiming({ durationInFrames: T1 })} presentation={filmBurn()} />
        <TransitionSeries.Scene durationInFrames={S2}>
          <SceneMorph />
        </TransitionSeries.Scene>
        <TransitionSeries.Transition timing={springTiming({ durationInFrames: T2 })} presentation={lightLeak()} />
        <TransitionSeries.Scene durationInFrames={S3}>
          <SceneTitle />
        </TransitionSeries.Scene>
      </TransitionSeries>
    </PostProcessLayer>
  );
}

registerComposition({ id: 'kurzgesagt-style', component: Flagship, fps: FPS, width: W, height: H, durationInFrames: DUR });
