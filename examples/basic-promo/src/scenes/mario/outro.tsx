import { useCurrentFrame, staticFile, Audio } from '@motioncore/core';
import { WIDTH, HEIGHT, C, SANS, MONO, clamp01, easeOutBack, appearAt, PixelHeading, PixelArt, MARIO, MARIO_PAL, REVEAL, MARIO_W, Stage, Line, type SceneProps } from '../../_mario-kit';

const DUR = 485; // = Outro's durationInFrames in src/mario.tsx

function Outro({ dur }: SceneProps) {
  const frame = useCurrentFrame();
  const cell = 20;
  const pop = easeOutBack(clamp01((frame - 16) / 34));
  const bob = Math.round(Math.sin(frame * 0.08) * 5);
  const mcell = 13;
  const mx = (WIDTH - MARIO_W * mcell) / 2;
  return (
    <Stage dur={dur}>
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        <g transform={`translate(0 ${bob})`} opacity={appearAt(frame, 30, 18)}>
          <PixelArt art={MARIO} pal={MARIO_PAL} cell={mcell} x={mx} y={250} only={REVEAL.full} />
        </g>
      </svg>
      <PixelHeading text="MARIO" cell={cell} y={540} color={C.red} opacity={clamp01((frame - 16) / 20)} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 690, textAlign: 'center', transform: `translateY(${(1 - pop) * 20}px)` }}>
        <Line delay={40} size={40} font={SANS} weight={700} style={{ maxWidth: 1300, margin: '0 auto' }}>
          He wasn't drawn. He was <span style={{ color: C.gold }}>engineered</span> — one limitation at a time.
        </Line>
        <Line delay={78} size={28} color={C.dim} font={SANS} style={{ marginTop: 22, maxWidth: 1100, margin: '22px auto 0' }}>
          Great design is often just a clever answer to a hard limit.
        </Line>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 70, textAlign: 'center', opacity: appearAt(frame, 100, 16), fontFamily: MONO, fontSize: 17, letterSpacing: 2, color: C.faint }}>
        an educational short · narrated + animated with motioncore
      </div>
    </Stage>
  );
}

export function OutroScene() {
  return (
    <>
      <Audio src={staticFile('mario/vo/s19.wav')} />
      <Outro dur={DUR} />
    </>
  );
}
