import { registerComposition, Sequence } from '@motioncore/core';
import { IsoGrid, IsoFloor, IsoBox, IsoTile, LipSync, Burst } from '@motioncore/motion-kernel';
import type { VisemeEvent } from '@motioncore/motion-kernel';
import { FlyoverLabel } from '@motioncore/media';

// Tier 3 kit gate: the isometric kit (floor ripple reveal, rising boxes, tile
// anchoring), viseme lip sync from an inline track, and the flyover label
// tracker — all frame-pure, so concurrency 1 vs 8 must be byte-identical.
// (No video plate here on purpose: <Flyover>'s plate is OffthreadVideo, already
// gated elsewhere; this fixture gates the overlay math.)
const FPS = 30;
const DUR = 90;

// A synthetic mouth loop exercising every built-in sprite.
const MOUTH_TRACK: VisemeEvent[] = [
  { start: 0.1, end: 0.3, viseme: 'MBP' },
  { start: 0.3, end: 0.5, viseme: 'AH' },
  { start: 0.5, end: 0.65, viseme: 'EE' },
  { start: 0.7, end: 0.9, viseme: 'OH' },
  { start: 0.9, end: 1.1, viseme: 'OO' },
  { start: 1.2, end: 1.35, viseme: 'FV' },
  { start: 1.35, end: 1.6, viseme: 'L' },
  { start: 1.7, end: 2.0, viseme: 'ETC' },
];

const LABEL_TRACK = [
  { at: 10, x: 360, y: 200 },
  { at: 50, x: 300, y: 120 },
  { at: 85, x: 260, y: 90, opacity: 0.4 },
];

function T() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, #0b1024, #182042)' }}>
      <IsoGrid tile={64} origin={['38%', '52%']}>
        <IsoFloor cols={4} rows={4} at={0} revealFrames={24} />
        <IsoBox at={[0, 1]} riseAt={14} h={40} color="#6f4cff" />
        <IsoBox at={[2, 0]} w={1} d={2} riseAt={22} h={26} color="#23d5ab" />
        <IsoBox at={[1, 2]} riseAt={30} h={54} color="#ffb454">
          <Sequence from={44} durationInFrames={DUR - 44}>
            <Burst at={0} seed="t3-top" radius={40} count={8} />
          </Sequence>
        </IsoBox>
        <IsoTile at={[3, 3]} z={8}>
          <div style={{ position: 'absolute', left: -8, top: -8, width: 16, height: 16, borderRadius: 8, background: '#ff6b9d' }} />
        </IsoTile>
      </IsoGrid>

      <LipSync track={MOUTH_TRACK} at={6} width={90} style={{ position: 'absolute', left: 350, top: 190 }} />

      <FlyoverLabel track={LABEL_TRACK} at={10} label="RIDGE" />
    </div>
  );
}

registerComposition({ id: 'tier3-kit', component: T, fps: FPS, width: 480, height: 270, durationInFrames: DUR });
