import { useCurrentFrame, staticFile, Audio } from '@motioncore/core';
import { WIDTH, HEIGHT, C, SANS, MONO, appearAt, Stage, Line, Caption, Header, ActTag, type SceneProps } from '../../_mario-kit';

const DUR = 674; // = Nintendo1981's durationInFrames in src/mario.tsx

function Cabinet({ x, y, s, dim = false, screen }: { x: number; y: number; s: number; dim?: boolean; screen?: string }) {
  const bodyCol = dim ? '#2a2f4a' : '#3a4166';
  return (
    <g opacity={dim ? 0.6 : 1}>
      <rect x={x} y={y} width={22 * s} height={46 * s} rx={4} fill={bodyCol} stroke="#10131f" strokeWidth={2} />
      <rect x={x + 3 * s} y={y + 4 * s} width={16 * s} height={13 * s} rx={2} fill={screen ?? '#0a0d1a'} />
      <rect x={x + 3 * s} y={y + 20 * s} width={16 * s} height={5 * s} fill="#20263f" />
      <rect x={x + 6 * s} y={y + 27 * s} width={10 * s} height={16 * s} fill={dim ? '#20253c' : C.red} opacity={0.85} />
    </g>
  );
}

function Nintendo1981({ dur }: SceneProps) {
  const frame = useCurrentFrame();
  const rows = 2; const cols = 6;
  return (
    <Stage dur={dur}>
      <Header><ActTag n={1} label="Act 1 · The setup" color={C.red} delay={4} /><Line delay={12} size={40} font={SANS} weight={700} style={{ marginTop: 6 }}>Japan, <span style={{ color: C.red }}>1981</span>. A company in trouble.</Line></Header>
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        {/* warehouse of unsold cabinets */}
        <text x={WIDTH / 2} y={318} textAnchor="middle" fontFamily={MONO} fontSize={22} fill={C.dim} letterSpacing={2} opacity={appearAt(frame, 30, 14)}>UNSOLD · RADAR SCOPE CABINETS</text>
        {Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => {
          const idx = r * cols + c;
          const x = 470 + c * 165;
          const y = 348 + r * 150;
          const a = appearAt(frame, 40 + idx * 8, 12);
          return <g key={idx} opacity={a}><Cabinet x={x} y={y} s={3} dim screen="#12172b" /></g>;
        }))}
        <g opacity={appearAt(frame, 150, 16)}>
          <rect x={470} y={690} width={cols * 165 - 45} height={3} fill={C.faint} />
          <text x={WIDTH / 2} y={738} textAnchor="middle" fontFamily={SANS} fontSize={24} fill={C.dim}>Thousands of them, gathering dust in an American warehouse.</text>
        </g>
      </svg>
      <Caption top={820}>
        <Line delay={70} size={38}>Nintendo made toys and arcade games — and had just <span style={{ color: C.red }}>flopped</span>.</Line>
        <Line delay={150} size={27} color={C.dim} font={SANS}>They needed one new game to fill those empty machines. Fast.</Line>
      </Caption>
    </Stage>
  );
}

export function Nintendo1981Scene() {
  return (
    <>
      <Audio src={staticFile('mario/vo/s03.wav')} />
      <Nintendo1981 dur={DUR} />
    </>
  );
}
