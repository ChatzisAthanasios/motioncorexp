import { useCurrentFrame, staticFile, Audio } from '@motioncore/core';
import { WIDTH, HEIGHT, C, SANS, MONO, appearAt, PixelArt, MARIO, MARIO_PAL, REVEAL, MARIO_W, MARIO_H, LUIGI_PAL, COIN, COIN_PAL, Pipe, Stage, Eyebrow, Line, Caption, Header, type SceneProps } from '../../_mario-kit';

const DUR = 643; // = Plumber's durationInFrames in src/mario.tsx

function Plumber({ dur }: SceneProps) {
  const frame = useCurrentFrame();
  const groundY = 760;
  return (
    <Stage dur={dur}>
      <Header top={112}><Eyebrow delay={4} color={C.green}>1983 · Mario Bros.</Eyebrow><Line delay={12} size={38} font={SANS} weight={700} style={{ marginTop: 4 }}>Underground pipes → a new <span style={{ color: C.green }}>job</span>.</Line></Header>
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        {/* dark sewer bg strip */}
        <rect x={0} y={groundY} width={WIDTH} height={HEIGHT - groundY} fill="#0a1a0a" opacity={0.6} />
        <rect x={0} y={groundY} width={WIDTH} height={6} fill={C.greenDk} />
        {/* pipes */}
        <g opacity={appearAt(frame, 40, 18)}><Pipe x={430} groundY={groundY} h={180} /></g>
        <g opacity={appearAt(frame, 56, 18)}><Pipe x={1320} groundY={groundY} h={230} /></g>
        {/* Mario (red) + Luigi (green) */}
        <g opacity={appearAt(frame, 70, 16)}><PixelArt art={MARIO} pal={MARIO_PAL} cell={12} x={720} y={groundY - MARIO_H * 12} only={REVEAL.full} /><text x={720 + MARIO_W * 6} y={groundY + 44} textAnchor="middle" fontFamily={MONO} fontSize={20} fill={C.red}>MARIO</text></g>
        <g opacity={appearAt(frame, 92, 16)}><PixelArt art={MARIO} pal={LUIGI_PAL} cell={12} x={960} y={groundY - MARIO_H * 12} only={REVEAL.full} /><text x={960 + MARIO_W * 6} y={groundY + 44} textAnchor="middle" fontFamily={MONO} fontSize={20} fill={C.green}>LUIGI</text></g>
        {/* coins */}
        {[600, 880, 1160].map((x, i) => <g key={i} opacity={appearAt(frame, 110 + i * 8, 14)}><PixelArt art={COIN} pal={COIN_PAL} cell={7} x={x} y={groundY - 340 - (i % 2) * 30} /></g>)}
      </svg>
      <Caption top={806}>
        <Line delay={70} size={36}>The carpenter became a <span style={{ color: C.green }}>plumber</span> — and got a brother.</Line>
        <Line delay={150} size={27} color={C.dim} font={SANS}>That's where the green pipes, and two-player Luigi, come from.</Line>
      </Caption>
    </Stage>
  );
}

export function PlumberScene() {
  return (
    <>
      <Audio src={staticFile('mario/vo/s14.wav')} />
      <Plumber dur={DUR} />
    </>
  );
}
