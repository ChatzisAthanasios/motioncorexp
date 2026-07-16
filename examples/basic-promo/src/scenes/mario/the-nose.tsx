import { useCurrentFrame, staticFile, Audio } from '@motioncore/core';
import { WIDTH, HEIGHT, C, SANS, MONO, appearAt, PixelArt, MARIO, MARIO_PAL, REVEAL, MARIO_W, MARIO_H, Stage, Eyebrow, Line, Caption, Header, PixelGrid, type SceneProps } from '../../_mario-kit';

const DUR = 620; // = TheNose's durationInFrames in src/mario.tsx

function TheNose({ dur }: SceneProps) {
  const frame = useCurrentFrame();
  const cell = 34;
  const gx = 300; const gy = 250;
  const pulse = 0.5 + 0.5 * Math.sin(frame * 0.14);
  return (
    <Stage dur={dur}>
      <Header top={112}><Eyebrow delay={4} color="#c98a4a">Choice #4 · on purpose</Eyebrow><Line delay={12} size={38} font={SANS} weight={700} style={{ marginTop: 4 }}>A big nose makes him <span style={{ color: '#c98a4a' }}>human</span>.</Line></Header>
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        <PixelGrid x={gx} y={gy} cols={MARIO_W} rows={MARIO_H} cell={cell} appear={0.5} />
        <PixelArt art={MARIO} pal={MARIO_PAL} cell={cell} x={gx} y={gy} only={REVEAL.face} />
        {/* nose spotlight */}
        <circle cx={gx + 7.5 * cell} cy={gy + 8 * cell} r={70 + pulse * 12} fill="none" stroke="#c98a4a" strokeWidth={2.5} opacity={0.4 + pulse * 0.3} />
        <line x1={gx + 9 * cell} y1={gy + 7.5 * cell} x2={gx + 12.6 * cell} y2={gy + 6 * cell} stroke="#c98a4a" strokeWidth={2} />
        <text x={gx + 12.8 * cell} y={gy + 6 * cell} fontFamily={MONO} fontSize={22} fill="#c98a4a" fontWeight={700}>the nose</text>
        {/* contrast: other heroes of the era */}
        <g opacity={appearAt(frame, 90, 18)}>
          <text x={1360} y={330} textAnchor="middle" fontFamily={MONO} fontSize={20} fill={C.dim} letterSpacing={2}>OTHER 1981 HEROES</text>
          {/* a ship */}
          <g fill={C.faint}><path d="M 1250 430 L 1290 470 L 1250 510 L 1240 470 Z" /></g>
          {/* a blob/block */}
          <rect x={1330} y={432} width={70} height={70} fill={C.faint} />
          {/* an abstract dot cluster */}
          <g fill={C.faint}>{[[1450, 440], [1490, 470], [1450, 500], [1500, 440]].map(([x, y], i) => <rect key={i} x={x} y={y} width={18} height={18} />)}</g>
          <text x={1360} y={560} textAnchor="middle" fontFamily={SANS} fontSize={22} fill={C.dim}>ships · blocks · abstractions</text>
          <text x={1360} y={636} textAnchor="middle" fontFamily={SANS} fontSize={30} fill={C.ink} fontWeight={600}>Miyamoto wanted a</text>
          <text x={1360} y={676} textAnchor="middle" fontFamily={SANS} fontSize={30} fill="#c98a4a" fontWeight={700}>clumsy, likeable everyman.</text>
        </g>
      </svg>
      <Caption top={906}><Line delay={150} size={27} color={C.dim} font={SANS}>Most heroes were spaceships. The big round nose made Mario <span style={{ color: C.ink }}>one of us</span>.</Line></Caption>
    </Stage>
  );
}

export function TheNoseScene() {
  return (
    <>
      <Audio src={staticFile('mario/vo/s11.wav')} />
      <TheNose dur={DUR} />
    </>
  );
}
