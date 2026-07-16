import { useCurrentFrame, staticFile, Audio } from '@motioncore/core';
import { WIDTH, HEIGHT, C, SANS, MONO, appearAt, PixelArt, MARIO, MARIO_PAL, REVEAL, MARIO_W, MARIO_H, Stage, Eyebrow, Line, Caption, Header, Halo, type SceneProps } from '../../_mario-kit';

const DUR = 566; // = Assemble's durationInFrames in src/mario.tsx

function Assemble({ dur }: SceneProps) {
  const frame = useCurrentFrame();
  const cell = 40;
  const gx = 660;
  const gy = 250;
  const mcx = gx + MARIO_W * cell / 2;
  const labels = [
    { row: 1.5, side: 'l' as const, text: 'CAP · hides the hair', color: C.red },
    { row: 8.5, side: 'r' as const, text: 'MUSTACHE · no mouth to draw', color: '#c98a4a' },
    { row: 14, side: 'l' as const, text: 'OVERALLS · arms show', color: C.blue },
    { row: 7, side: 'r' as const, text: 'NOSE · a human hero', color: '#c98a4a' },
  ];
  const glow = appearAt(frame, 40, 26);
  return (
    <Stage dur={dur}>
      <Header top={112}><Eyebrow delay={4} color={C.gold}>Every pixel, a solution</Eyebrow><Line delay={12} size={38} font={SANS} weight={700} style={{ marginTop: 4 }}>Put the fixes together — and there he is.</Line></Header>
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        <Halo cx={mcx} cy={gy + MARIO_H * cell / 2} r={430} color={C.gold} strength={glow} />
        <PixelArt art={MARIO} pal={MARIO_PAL} cell={cell} x={gx} y={gy} only={REVEAL.full} />
        {labels.map((l, i) => {
          const a = appearAt(frame, 70 + i * 18, 14);
          const y = gy + l.row * cell;
          const x0 = l.side === 'l' ? gx - 20 : gx + MARIO_W * cell + 20;
          const x1 = l.side === 'l' ? gx - 220 : gx + MARIO_W * cell + 220;
          return (
            <g key={i} opacity={a}>
              <line x1={x0} y1={y} x2={x1} y2={y} stroke={l.color} strokeWidth={2} />
              <circle cx={x0} cy={y} r={5} fill={l.color} />
              <text x={l.side === 'l' ? x1 - 6 : x1 + 6} y={y + 6} textAnchor={l.side === 'l' ? 'end' : 'start'} fontFamily={MONO} fontSize={19} fill={l.color} fontWeight={700}>{l.text}</text>
            </g>
          );
        })}
      </svg>
      <Caption top={928}><Line delay={168} size={28} color={C.ink} font={SANS} weight={600}>Nothing here is decoration. This is <span style={{ color: C.gold }}>design driven by constraint</span>.</Line></Caption>
    </Stage>
  );
}

export function AssembleScene() {
  return (
    <>
      <Audio src={staticFile('mario/vo/s12.wav')} />
      <Assemble dur={DUR} />
    </>
  );
}
