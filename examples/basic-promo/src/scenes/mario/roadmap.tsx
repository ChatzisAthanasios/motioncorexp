import { useCurrentFrame, staticFile, Audio } from '@motioncore/core';
import { C, SANS, MONO, appearAt, Stage, Eyebrow, Line, Caption, Header, type SceneProps } from '../../_mario-kit';

const DUR = 629; // = RoadmapScene's durationInFrames in src/mario.tsx

function RoadmapScene({ dur }: SceneProps) {
  const frame = useCurrentFrame();
  const items = [
    { n: 1, t: 'Why Nintendo needed Mario', s: 'a warehouse full of failure', c: C.red },
    { n: 2, t: 'How a tiny screen designed him', s: 'the hat, the mustache, the overalls', c: C.blue },
    { n: 3, t: 'Where his name came from', s: 'a very angry landlord', c: C.gold },
    { n: 4, t: 'Carpenter → plumber → Super', s: 'how he evolved across games', c: C.green },
    { n: 5, t: 'Why he still matters', s: 'design born from limits', c: '#c07ce0' },
  ];
  return (
    <Stage dur={dur}>
      <Header top={112}>
        <Eyebrow delay={4} color={C.gold}>What you'll learn</Eyebrow>
        <Line delay={12} size={46} font={SANS} weight={700}>Five things, one big idea.</Line>
      </Header>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 288, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20 }}>
        {items.map((it, i) => {
          const a = appearAt(frame, 42 + i * 22, 16);
          return (
            <div key={it.n} style={{ opacity: a, transform: `translateX(${(1 - a) * -30}px)`, display: 'flex', alignItems: 'center', gap: 28, width: 1020 }}>
              <div style={{ flex: 'none', width: 62, height: 62, border: `3px solid ${it.c}`, color: it.c, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: MONO, fontSize: 30, fontWeight: 700, background: `${it.c}12` }}>{it.n}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <div style={{ fontFamily: SANS, fontSize: 35, fontWeight: 600, color: C.ink }}>{it.t}</div>
                <div style={{ fontFamily: MONO, fontSize: 20, color: it.c, letterSpacing: 1 }}>{it.s}</div>
              </div>
            </div>
          );
        })}
      </div>
      <Caption top={900}><Line delay={150} size={26} color={C.dim} font={SANS}>The big idea: Mario wasn't drawn. He was <span style={{ color: C.ink, fontWeight: 600 }}>engineered</span> — one limitation at a time.</Line></Caption>
    </Stage>
  );
}

export function Roadmap() {
  return (
    <>
      <Audio src={staticFile('mario/vo/s02.wav')} />
      <RoadmapScene dur={DUR} />
    </>
  );
}
