import { useCurrentFrame, staticFile, Audio } from '@motioncore/core';
import { WIDTH, HEIGHT, C, SANS, MONO, appearAt, PixelArt, MARIO, MARIO_PAL, REVEAL, MARIO_W, MARIO_H, Stage, Eyebrow, Line, Caption, Header, Halo, type SceneProps } from '../../_mario-kit';

const DUR = 469; // = WhyMatters's durationInFrames in src/mario.tsx

function WhyMatters({ dur }: SceneProps) {
  const frame = useCurrentFrame();
  const cell = 15;
  const mx = 300;
  const my = 430;
  const stats = [
    { big: '200+', small: 'games starring Mario', c: C.red, d: 60 },
    { big: '800M+', small: 'copies sold worldwide', c: C.gold, d: 100 },
    { big: '#1', small: 'best-known face in games', c: C.blue, d: 140 },
  ];
  return (
    <Stage dur={dur}>
      <Header top={112}><Eyebrow delay={4} color={C.gold}>From a warehouse to the world</Eyebrow><Line delay={12} size={40} font={SANS} weight={700} style={{ marginTop: 4 }}>The most recognizable character on Earth.</Line></Header>
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        <Halo cx={mx + MARIO_W * cell / 2} cy={my + MARIO_H * cell / 2} r={210} color={C.gold} strength={0.6} />
        <PixelArt art={MARIO} pal={MARIO_PAL} cell={cell} x={mx} y={my} only={REVEAL.full} opacity={appearAt(frame, 30, 18)} />
        {/* arrow warehouse -> world */}
        <g opacity={appearAt(frame, 40, 16)}>
          <text x={mx + MARIO_W * cell / 2} y={my - 30} textAnchor="middle" fontFamily={MONO} fontSize={18} fill={C.dim}>1981 · unsold cabinets</text>
          <text x={mx + MARIO_W * cell / 2} y={my + MARIO_H * cell + 44} textAnchor="middle" fontFamily={MONO} fontSize={18} fill={C.gold}>→ a global icon</text>
        </g>
      </svg>
      <div style={{ position: 'absolute', left: 760, top: 400, display: 'flex', flexDirection: 'column', gap: 30 }}>
        {stats.map((s, i) => {
          const a = appearAt(frame, s.d, 16);
          return (
            <div key={i} style={{ opacity: a, transform: `translateX(${(1 - a) * 24}px)`, display: 'flex', alignItems: 'baseline', gap: 24 }}>
              <div style={{ fontFamily: MONO, fontWeight: 700, fontSize: 76, color: s.c, minWidth: 220, textShadow: `0 0 26px ${s.c}44` }}>{s.big}</div>
              <div style={{ fontFamily: SANS, fontSize: 28, color: C.dim }}>{s.small}</div>
            </div>
          );
        })}
      </div>
      <Caption top={898}><Line delay={170} size={28} color={C.ink} font={SANS} weight={600}>Not bad for a nameless carpenter built from spare pixels.</Line></Caption>
    </Stage>
  );
}

export function WhyMattersScene() {
  return (
    <>
      <Audio src={staticFile('mario/vo/s18.wav')} />
      <WhyMatters dur={DUR} />
    </>
  );
}
