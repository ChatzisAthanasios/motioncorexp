import { useCurrentFrame, staticFile, Audio } from '@motioncore/core';
import { WIDTH, HEIGHT, C, SANS, MONO, appearAt, MARIO, Stage, Line, Header, ActTag, type SceneProps } from '../../_mario-kit';

const DUR = 632; // = TheName's durationInFrames in src/mario.tsx

function TheName({ dur }: SceneProps) {
  const frame = useCurrentFrame();
  const shake = frame > 70 && frame < 150 ? Math.round(Math.sin(frame * 0.9) * 4) : 0;
  const nameSwap = appearAt(frame, 175, 20);
  return (
    <Stage dur={dur}>
      <Header top={112}><ActTag n={3} label="Act 3 · The name & the rise" color={C.gold} delay={4} /><Line delay={12} size={38} font={SANS} weight={700} style={{ marginTop: 4 }}>He still needed a <span style={{ color: C.gold }}>name</span>.</Line></Header>
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        {/* office door + angry landlord */}
        <g opacity={appearAt(frame, 34, 16)} transform={`translate(${shake} 0)`}>
          <rect x={760} y={300} width={400} height={330} rx={8} fill={C.bg2} stroke={C.faint} strokeWidth={3} />
          <rect x={780} y={320} width={360} height={290} fill={C.bg1} />
          <text x={960} y={296} textAnchor="middle" fontFamily={MONO} fontSize={18} fill={C.dim} letterSpacing={2}>NINTENDO OF AMERICA</text>
          {/* landlord figure */}
          {['..hhh..', '.hkkkh.', '.keekk.', '.kMMMk.', 'BBBBBBB', 'B.BBB.B', '.B.B.B.'].map((row, r) => row.split('').map((ch, c) => ch !== '.'
            ? <rect key={`${r}-${c}`} x={890 + c * 16} y={370 + r * 16} width={15} height={15} fill={ch === 'h' ? '#3a3a3a' : ch === 'k' ? C.skin : ch === 'e' ? '#26263a' : ch === 'M' ? '#7a3f10' : '#5a3a20'} /> : null))}
          {/* angry speech bubble */}
          <g opacity={appearAt(frame, 80, 14)}>
            <rect x={1180} y={330} width={230} height={92} rx={12} fill={C.red} />
            <path d="M 1180 396 L 1156 412 L 1188 400 Z" fill={C.red} />
            <text x={1295} y={372} textAnchor="middle" fontFamily={MONO} fontSize={26} fill="#fff" fontWeight={700}>PAY THE</text>
            <text x={1295} y={404} textAnchor="middle" fontFamily={MONO} fontSize={26} fill="#fff" fontWeight={700}>RENT!</text>
          </g>
        </g>
        <text x={WIDTH / 2} y={690} textAnchor="middle" fontFamily={SANS} fontSize={26} fill={C.dim} opacity={appearAt(frame, 120, 16)}>Their landlord — <tspan fill={C.ink} fontWeight={700}>Mario Segale</tspan> — burst in demanding overdue rent.</text>
      </svg>
      {/* JUMPMAN -> MARIO */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 740, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 40 }}>
        <div style={{ opacity: 1 - nameSwap * 0.7, fontFamily: MONO, fontSize: 40, fontWeight: 700, letterSpacing: 3, color: C.faint, textDecoration: nameSwap > 0.4 ? 'line-through' : 'none' }}>JUMPMAN</div>
        <div style={{ opacity: nameSwap, fontFamily: MONO, fontSize: 30, color: C.dim }}>→</div>
        <div style={{ opacity: nameSwap, fontFamily: MONO, fontSize: 54, fontWeight: 700, letterSpacing: 4, color: C.red, textShadow: `0 0 30px ${C.red}66` }}>MARIO</div>
      </div>
    </Stage>
  );
}

export function TheNameScene() {
  return (
    <>
      <Audio src={staticFile('mario/vo/s13.wav')} />
      <TheName dur={DUR} />
    </>
  );
}
