import { useCurrentFrame, staticFile, Audio } from '@motioncore/core';
import { C, SANS, MONO, appearAt, Stage, Line, Caption, Header, ActTag, type SceneProps } from '../../_mario-kit';

const DUR = 590; // = Recap's durationInFrames in src/mario.tsx

function Recap({ dur }: SceneProps) {
  const frame = useCurrentFrame();
  const rows = [
    { limit: 'A warehouse of unsold cabinets', arrow: 'needed', feat: 'a brand-new game', c: C.red },
    { limit: 'No rights to a cartoon sailor', arrow: 'forced', feat: 'original characters — Donkey Kong', c: C.gold },
    { limit: "Hair you can't animate", arrow: 'became', feat: 'the cap', c: C.red },
    { limit: 'No room for a mouth', arrow: 'became', feat: 'the mustache', c: '#c98a4a' },
    { limit: 'Arms lost against the body', arrow: 'became', feat: 'the overalls', c: C.blue },
    { limit: 'An angry landlord', arrow: 'gave', feat: 'the name "Mario"', c: C.green },
  ];
  return (
    <Stage dur={dur}>
      <Header top={104}><ActTag n={4} label="Act 4 · The payoff" color="#c07ce0" delay={4} /><Line delay={12} size={40} font={SANS} weight={700} style={{ marginTop: 4 }}>Every limit became a feature.</Line></Header>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 288, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
        {rows.map((r, i) => {
          const a = appearAt(frame, 40 + i * 20, 16);
          return (
            <div key={i} style={{ opacity: a, transform: `translateY(${(1 - a) * 12}px)`, display: 'grid', gridTemplateColumns: '560px 120px 560px', alignItems: 'center', gap: 12, width: 1240 }}>
              <div style={{ fontFamily: SANS, fontSize: 27, color: C.dim, textAlign: 'right' }}>{r.limit}</div>
              <div style={{ fontFamily: MONO, fontSize: 18, color: r.c, textAlign: 'center', letterSpacing: 1 }}>─ {r.arrow} →</div>
              <div style={{ fontFamily: SANS, fontSize: 28, color: C.ink, fontWeight: 600, textAlign: 'left' }}><span style={{ color: r.c }}>{r.feat}</span></div>
            </div>
          );
        })}
      </div>
      <Caption top={868}><Line delay={168} size={27} color={C.dim} font={SANS}>Follow the arrows: the whole character is a list of clever answers.</Line></Caption>
    </Stage>
  );
}

export function RecapScene() {
  return (
    <>
      <Audio src={staticFile('mario/vo/s17.wav')} />
      <Recap dur={DUR} />
    </>
  );
}
