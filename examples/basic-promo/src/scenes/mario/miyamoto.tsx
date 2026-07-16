import { useCurrentFrame, staticFile, Audio } from '@motioncore/core';
import { WIDTH, HEIGHT, C, SANS, MONO, SERIF, appearAt, Stage, Eyebrow, Line, Caption, Header, Sailor, type SceneProps } from '../../_mario-kit';

const DUR = 500; // = Miyamoto's durationInFrames in src/mario.tsx

function Miyamoto({ dur }: SceneProps) {
  const frame = useCurrentFrame();
  const cx = 560;
  return (
    <Stage dur={dur}>
      <Header><Eyebrow delay={4} color={C.gold}>The unlikely designer</Eyebrow><Line delay={12} size={40} font={SANS} weight={700} style={{ marginTop: 4 }}>An artist, not an engineer.</Line></Header>
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        {/* desk + designer */}
        <g opacity={appearAt(frame, 34, 16)}>
          <circle cx={cx} cy={430} r={64} fill={C.bg2} stroke={C.gold} strokeWidth={2.5} />
          <text x={cx} y={452} textAnchor="middle" fontFamily={SERIF} fontSize={58} fill={C.gold}>✎</text>
          <text x={cx} y={548} textAnchor="middle" fontFamily={MONO} fontSize={22} fill={C.ink} letterSpacing={1}>SHIGERU MIYAMOTO</text>
          <text x={cx} y={582} textAnchor="middle" fontFamily={SANS} fontSize={20} fill={C.dim}>young · loved toys &amp; comics</text>
        </g>
        {/* thought → make a Popeye game */}
        <g opacity={appearAt(frame, 120, 18)}>
          <path d={`M ${cx + 70} 400 Q ${cx + 220} 300 ${1180} 360`} fill="none" stroke={C.faint} strokeWidth={2} strokeDasharray="4 7" />
          <circle cx={cx + 96} cy={382} r={10} fill="none" stroke={C.faint} strokeWidth={2} />
          <circle cx={cx + 128} cy={356} r={7} fill="none" stroke={C.faint} strokeWidth={2} />
          <rect x={1180} y={300} width={360} height={200} rx={16} fill={C.bg1} stroke={C.gold} strokeWidth={2} />
          <text x={1360} y={352} textAnchor="middle" fontFamily={MONO} fontSize={20} fill={C.gold} letterSpacing={2}>FIRST IDEA</text>
          <text x={1360} y={410} textAnchor="middle" fontFamily={SANS} fontSize={30} fill={C.ink} fontWeight={600}>Make a game</text>
          <text x={1360} y={452} textAnchor="middle" fontFamily={SANS} fontSize={30} fill={C.ink} fontWeight={600}>about a cartoon sailor.</text>
        </g>
        <g opacity={appearAt(frame, 150, 16)}><Sailor x={1310} y={540} s={11} /></g>
      </svg>
      <Caption top={846}><Line delay={180} size={27} color={C.dim} font={SANS}>He didn't think like a programmer. He thought like a <span style={{ color: C.ink }}>toy-maker</span>.</Line></Caption>
    </Stage>
  );
}

export function MiyamotoScene() {
  return (
    <>
      <Audio src={staticFile('mario/vo/s04.wav')} />
      <Miyamoto dur={DUR} />
    </>
  );
}
