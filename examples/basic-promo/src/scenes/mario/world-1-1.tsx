import { useCurrentFrame, interpolate, staticFile, Audio } from '@motioncore/core';
import { WIDTH, HEIGHT, C, SANS, MONO, appearAt, PixelArt, MARIO, MARIO_PAL, REVEAL, MARIO_H, GOOMBA, GOOMBA_PAL, QBLOCK, QBLOCK_PAL, COIN, COIN_PAL, BRICK, BRICK_PAL, SkyBg, Pipe, Stage, Eyebrow, Line, Header, type SceneProps } from '../../_mario-kit';

const DUR = 620; // = World11's durationInFrames in src/mario.tsx

function World11({ dur }: SceneProps) {
  const frame = useCurrentFrame();
  const groundY = 900;
  const marioX = interpolate(frame, [20, 260], [260, 980], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const hop = Math.round(Math.abs(Math.sin(frame * 0.14)) * 40);
  const goombaX = interpolate(frame, [20, 260], [1400, 1120], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const teach = [
    { x: 520, y: 458, t: 'a block to bump', d: 40 },
    { x: 612, y: 372, t: 'a coin to grab', d: 90 },
    { x: 1200, y: 640, t: 'a Goomba to dodge', d: 140 },
    { x: 1500, y: 520, t: 'a pipe to leap', d: 190 },
  ];
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <SkyBg />
      <Stage dur={dur}>
        <Header top={108}><Eyebrow delay={4} color="#fff8">The level is the lesson</Eyebrow><Line delay={12} size={38} font={SANS} weight={800} color="#fff" style={{ textShadow: '3px 3px 0 rgba(0,0,0,0.35)', marginTop: 4 }}>World <span style={{ color: C.gold }}>1-1</span> teaches with no words.</Line></Header>
        <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
          {/* question block + brick */}
          <PixelArt art={QBLOCK} pal={QBLOCK_PAL} cell={9} x={500} y={470} />
          <PixelArt art={BRICK} pal={BRICK_PAL} cell={9} x={572} y={470} />
          <PixelArt art={QBLOCK} pal={QBLOCK_PAL} cell={9} x={644} y={470} />
          {/* coin, sitting just above the middle block */}
          <PixelArt art={COIN} pal={COIN_PAL} cell={8} x={612} y={372} />
          {/* pipe */}
          <Pipe x={1440} groundY={groundY} h={150} w={130} />
          {/* goomba walking */}
          <PixelArt art={GOOMBA} pal={GOOMBA_PAL} cell={9} x={goombaX} y={groundY - 82} />
          {/* mario hopping across */}
          <PixelArt art={MARIO} pal={MARIO_PAL} cell={10} x={marioX} y={groundY - MARIO_H * 10 - hop} only={REVEAL.full} />
          {/* teaching call-outs */}
          {teach.map((tc, i) => {
            const a = appearAt(frame, tc.d, 16);
            return <g key={i} opacity={a}><rect x={tc.x - 6} y={tc.y - 34} width={tc.t.length * 11 + 24} height={30} rx={6} fill="rgba(10,12,26,0.82)" /><text x={tc.x + 6} y={tc.y - 13} fontFamily={MONO} fontSize={17} fill={C.gold}>{tc.t}</text></g>;
          })}
        </svg>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 214, textAlign: 'center' }}>
          <span style={{ display: 'inline-block', background: 'rgba(8,10,22,0.74)', padding: '10px 28px', borderRadius: 10, opacity: appearAt(frame, 200, 18), fontFamily: SANS, fontSize: 27, fontWeight: 600, color: '#fff' }}>
            Jump, danger, reward — all taught by playing. <span style={{ color: C.gold }}>Great teaching, hidden in a game.</span>
          </span>
        </div>
      </Stage>
    </div>
  );
}

export function World11Scene() {
  return (
    <>
      <Audio src={staticFile('mario/vo/s16.wav')} />
      <World11 dur={DUR} />
    </>
  );
}
