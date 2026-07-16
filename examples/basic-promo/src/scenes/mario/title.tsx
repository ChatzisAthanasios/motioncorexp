import { useCurrentFrame, staticFile, Audio } from '@motioncore/core';
import { WIDTH, HEIGHT, C, SANS, appearAt, GLYPH_H, pixelTextWidth, PixelHeading, PixelArt, MARIO, MARIO_PAL, REVEAL, MARIO_W, Stage, Eyebrow, Line, type SceneProps } from '../../_mario-kit';

const DUR = 353; // = TitleScene's durationInFrames in src/mario.tsx

function TitleScene({ dur }: SceneProps) {
  const frame = useCurrentFrame();
  const cell = 22;
  const w = pixelTextWidth('MARIO', cell);
  const titleA = appearAt(frame, 20, 20);
  const spriteA = appearAt(frame, 46, 20);
  const bob = Math.round(Math.sin(frame * 0.08) * 6);
  const mcell = 15;
  const mx = (WIDTH - MARIO_W * mcell) / 2;
  return (
    <Stage dur={dur}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 258, textAlign: 'center' }}>
        <Eyebrow delay={8} color={C.gold}>How Nintendo engineered</Eyebrow>
      </div>
      <PixelHeading text="MARIO" cell={cell} y={318} color={C.red} opacity={titleA} />
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        {/* underline blocks */}
        <g opacity={titleA}>
          <rect x={(WIDTH - w) / 2} y={318 + GLYPH_H * cell + 20} width={w} height={8} fill={C.gold} />
        </g>
        <g transform={`translate(0 ${bob})`}>
          <PixelArt art={MARIO} pal={MARIO_PAL} cell={mcell} x={mx} y={560} only={REVEAL.full} opacity={spriteA} />
        </g>
      </svg>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 830, textAlign: 'center' }}>
        <Line delay={70} size={30} color={C.dim} font={SANS}>The engineering story behind the most famous character in games.</Line>
      </div>
    </Stage>
  );
}

export function Title() {
  return (
    <>
      <Audio src={staticFile('mario/vo/s01.wav')} />
      <TitleScene dur={DUR} />
    </>
  );
}
