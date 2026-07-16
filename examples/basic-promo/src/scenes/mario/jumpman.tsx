import { useCurrentFrame, staticFile, Audio } from '@motioncore/core';
import { WIDTH, HEIGHT, C, SANS, appearAt, PixelArt, MARIO, REVEAL, JUMP_PAL, BARREL, BARREL_PAL, Stage, Eyebrow, Line, Caption, Header, Ape, type SceneProps } from '../../_mario-kit';

const DUR = 520; // = Jumpman's durationInFrames in src/mario.tsx

function Jumpman({ dur }: SceneProps) {
  const frame = useCurrentFrame();
  // rolling barrels down girders
  const girderY = [430, 560, 690];
  const jumpArc = Math.abs(Math.sin(frame * 0.12)) ;
  const jy = 560 - Math.round(jumpArc * 60);
  return (
    <Stage dur={dur}>
      <Header><Eyebrow delay={4} color={C.gold}>The hero with no name</Eyebrow><Line delay={12} size={40} font={SANS} weight={700} style={{ marginTop: 4 }}>They just called him <span style={{ color: C.red }}>"Jumpman."</span></Line></Header>
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        {/* girders */}
        {girderY.map((gy, i) => (
          <g key={i} opacity={appearAt(frame, 30 + i * 8, 14)}>
            <rect x={360} y={gy} width={1200} height={16} fill={C.red} opacity={0.85} />
            {Array.from({ length: 30 }, (_, k) => <rect key={k} x={366 + k * 40} y={gy + 2} width={2} height={12} fill={C.redDk} />)}
          </g>
        ))}
        {/* barrels rolling */}
        {girderY.map((gy, i) => {
          const bx = 360 + ((frame * (3 + i) + i * 300) % 1200);
          return <g key={i} opacity={appearAt(frame, 60, 16)}><PixelArt art={BARREL} pal={BARREL_PAL} cell={7} x={bx} y={gy - 52} /></g>;
        })}
        {/* jumpman */}
        <g opacity={appearAt(frame, 46, 16)}><PixelArt art={MARIO} pal={JUMP_PAL} cell={9} x={470} y={jy - 120} only={REVEAL.full} /></g>
        {/* the ape up top */}
        <g opacity={appearAt(frame, 40, 16)}><Ape x={1360} y={300} s={9} /></g>
      </svg>
      <Caption top={848}>
        <Line delay={70} size={36}>A carpenter whose one move was to <span style={{ color: C.gold }}>jump</span> over barrels.</Line>
        <Line delay={150} size={27} color={C.dim} font={SANS}>That single action — jumping — would shape everything about how he looks.</Line>
      </Caption>
    </Stage>
  );
}

export function JumpmanScene() {
  return (
    <>
      <Audio src={staticFile('mario/vo/s06.wav')} />
      <Jumpman dur={DUR} />
    </>
  );
}
