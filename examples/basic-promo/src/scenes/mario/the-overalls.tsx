import { useCurrentFrame, staticFile, Audio } from '@motioncore/core';
import { WIDTH, HEIGHT, C, SANS, MONO, appearAt, PixelArt, MARIO, MARIO_PAL, REVEAL, MARIO_W, MARIO_H, Stage, Eyebrow, Line, Caption, Header, type SceneProps } from '../../_mario-kit';

const DUR = 642; // = TheOveralls's durationInFrames in src/mario.tsx

function TheOveralls({ dur }: SceneProps) {
  const frame = useCurrentFrame();
  const cell = 30;
  const y = 300;
  const swing = Math.round(Math.sin(frame * 0.18) * cell * 0.5);
  // left: all-red torso (arms vanish). right: blue overalls (arms pop).
  const leftPal: Record<string, string> = { ...MARIO_PAL, o: C.red, u: C.red };
  const lx = 360; const rx = 1180;
  return (
    <Stage dur={dur}>
      <Header top={112}><Eyebrow delay={4} color={C.blue}>Fix #3 · the movement problem</Eyebrow><Line delay={12} size={38} font={SANS} weight={700} style={{ marginTop: 4 }}>Overalls make his <span style={{ color: C.blue }}>arms</span> visible.</Line></Header>
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        {/* LEFT — no colour contrast */}
        <g opacity={appearAt(frame, 30, 16)}>
          <PixelArt art={MARIO} pal={leftPal} cell={cell} x={lx} y={y} only={REVEAL.shirt} />
          {/* swinging hands (red — lost against red body) */}
          <rect x={lx + 1 * cell} y={y + 13 * cell + swing} width={cell * 2 - 0.5} height={cell - 0.5} fill={C.red} />
          <rect x={lx + 12 * cell} y={y + 13 * cell - swing} width={cell * 2 - 0.5} height={cell - 0.5} fill={C.red} />
          <text x={lx + MARIO_W * cell / 2} y={y + MARIO_H * cell + 54} textAnchor="middle" fontFamily={MONO} fontSize={22} fill={C.red}>ARMS DISAPPEAR</text>
        </g>
        <text x={WIDTH / 2} y={560} textAnchor="middle" fontFamily={SANS} fontSize={54} fill={C.faint} opacity={appearAt(frame, 70, 16)}>vs</text>
        {/* RIGHT — blue overalls, contrasting sleeves */}
        <g opacity={appearAt(frame, 90, 16)}>
          <PixelArt art={MARIO} pal={MARIO_PAL} cell={cell} x={rx} y={y} only={REVEAL.overalls} />
          <rect x={rx + 1 * cell} y={y + 13 * cell + swing} width={cell * 2 - 0.5} height={cell - 0.5} fill={C.skin} />
          <rect x={rx + 12 * cell} y={y + 13 * cell - swing} width={cell * 2 - 0.5} height={cell - 0.5} fill={C.skin} />
          <text x={rx + MARIO_W * cell / 2} y={y + MARIO_H * cell + 54} textAnchor="middle" fontFamily={MONO} fontSize={22} fill={C.blue}>EVERY SWING READS</text>
        </g>
      </svg>
      <Caption top={904}><Line delay={150} size={27} color={C.dim} font={SANS}>Different colours for sleeves and body mean you can <span style={{ color: C.ink }}>see him move</span>.</Line></Caption>
    </Stage>
  );
}

export function TheOverallsScene() {
  return (
    <>
      <Audio src={staticFile('mario/vo/s10.wav')} />
      <TheOveralls dur={DUR} />
    </>
  );
}
