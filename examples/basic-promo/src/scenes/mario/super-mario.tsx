import { useCurrentFrame, interpolate, staticFile, Audio } from '@motioncore/core';
import { WIDTH, HEIGHT, C, SANS, MONO, clamp01, appearAt, lerp, PixelArt, MARIO, MARIO_PAL, REVEAL, MARIO_W, MARIO_H, MUSHROOM, MUSH_PAL, QBLOCK, QBLOCK_PAL, SkyBg, Stage, Line, Header, type SceneProps } from '../../_mario-kit';

const DUR = 646; // = SuperMario's durationInFrames in src/mario.tsx

function SuperMario({ dur }: SceneProps) {
  const frame = useCurrentFrame();
  const groundY = 900;
  const grow = clamp01((frame - 150) / 40);
  const small = 14; const big = 22;
  const mcell = Math.round(lerp(small, big, grow));
  const mx = WIDTH / 2 - MARIO_W * mcell / 2;
  const my = groundY - MARIO_H * mcell;
  // mushroom slides in from a block
  const mushX = interpolate(frame, [60, 120], [WIDTH / 2 + 260, WIDTH / 2 + 40], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const eaten = frame > 145;
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <SkyBg />
      <Stage dur={dur}>
        <Header top={110}><Line delay={8} size={40} font={SANS} weight={800} color="#fff" style={{ textShadow: '3px 3px 0 rgba(0,0,0,0.35)' }}>1985 · <span style={{ color: C.gold }}>Super</span> Mario Bros.</Line></Header>
        <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
          {/* a question block */}
          <g opacity={appearAt(frame, 30, 14)}><PixelArt art={QBLOCK} pal={QBLOCK_PAL} cell={11} x={WIDTH / 2 + 210} y={groundY - 330} /></g>
          {/* mushroom */}
          {!eaten && <g opacity={appearAt(frame, 60, 14)}><PixelArt art={MUSHROOM} pal={MUSH_PAL} cell={9} x={mushX} y={groundY - 88} /></g>}
          {/* mario grows */}
          <PixelArt art={MARIO} pal={MARIO_PAL} cell={mcell} x={mx} y={my} only={REVEAL.full} />
          {/* +SUPER burst */}
          {grow > 0.2 && <g opacity={grow}><text x={WIDTH / 2 + 200} y={my + 40} fontFamily={MONO} fontSize={40} fill={C.gold} fontWeight={700} style={{ textShadow: '2px 2px 0 #000' }}>SUPER!</text></g>}
        </svg>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 236, textAlign: 'center' }}>
          <span style={{ display: 'inline-block', background: 'rgba(8,10,22,0.74)', padding: '10px 28px', borderRadius: 10, opacity: appearAt(frame, 170, 18), fontFamily: SANS, fontSize: 29, fontWeight: 600, color: '#fff' }}>
            Eat a mushroom → double in size. That's why he's <span style={{ color: C.gold }}>Super</span>.
          </span>
        </div>
      </Stage>
    </div>
  );
}

export function SuperMarioScene() {
  return (
    <>
      <Audio src={staticFile('mario/vo/s15.wav')} />
      <SuperMario dur={DUR} />
    </>
  );
}
