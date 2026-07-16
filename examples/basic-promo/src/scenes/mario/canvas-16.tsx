import { useCurrentFrame, staticFile, Audio } from '@motioncore/core';
import { WIDTH, HEIGHT, C, SANS, MONO, appearAt, PixelArt, MARIO, MARIO_PAL, REVEAL, MARIO_W, Stage, Line, Caption, Header, ActTag, PixelGrid, type SceneProps } from '../../_mario-kit';

const DUR = 580; // = Canvas16's durationInFrames in src/mario.tsx

function Canvas16({ dur }: SceneProps) {
  const frame = useCurrentFrame();
  const cell = 30;
  const cols = 16; const rows = 19;
  const gx = (WIDTH - cols * cell) / 2;
  const gy = 300;
  const ghost = appearAt(frame, 120, 30) * 0.42;
  const mx = gx + ((cols - MARIO_W) / 2) * cell;
  return (
    <Stage dur={dur}>
      <Header top={112}><ActTag n={2} label="Act 2 · The engineering" color={C.blue} delay={4} /><Line delay={12} size={38} font={SANS} weight={700} style={{ marginTop: 4 }}>His entire canvas: <span style={{ color: C.blue }}>16 pixels wide</span>.</Line></Header>
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        <rect x={gx - 3} y={gy - 3} width={cols * cell + 6} height={rows * cell + 6} fill="none" stroke={C.blue} strokeWidth={2} opacity={appearAt(frame, 24, 16)} />
        <PixelGrid x={gx} y={gy} cols={cols} rows={rows} cell={cell} appear={appearAt(frame, 30, 20)} />
        {/* faint ghost of the finished sprite, sitting inside the 16-wide grid */}
        <PixelArt art={MARIO} pal={MARIO_PAL} cell={cell} x={mx} y={gy} only={REVEAL.full} opacity={ghost} />
        {/* width ruler, sitting clear above the grid */}
        <g opacity={appearAt(frame, 70, 16)}>
          <line x1={gx} y1={gy - 32} x2={gx + cols * cell} y2={gy - 32} stroke={C.gold} strokeWidth={2} />
          <line x1={gx} y1={gy - 40} x2={gx} y2={gy - 24} stroke={C.gold} strokeWidth={2} />
          <line x1={gx + cols * cell} y1={gy - 40} x2={gx + cols * cell} y2={gy - 24} stroke={C.gold} strokeWidth={2} />
          <rect x={WIDTH / 2 - 54} y={gy - 68} width={108} height={26} rx={5} fill={C.bg0} />
          <text x={WIDTH / 2} y={gy - 49} textAnchor="middle" fontFamily={MONO} fontSize={20} fill={C.gold} fontWeight={700}>16 DOTS</text>
        </g>
      </svg>
      <Caption top={906}><Line delay={150} size={27} color={C.dim} font={SANS}>Make a whole <span style={{ color: C.ink }}>human being</span> readable in that. From here on, every choice is a compromise.</Line></Caption>
    </Stage>
  );
}

export function Canvas16Scene() {
  return (
    <>
      <Audio src={staticFile('mario/vo/s07.wav')} />
      <Canvas16 dur={DUR} />
    </>
  );
}
