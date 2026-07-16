import { useCurrentFrame, staticFile, Audio } from '@motioncore/core';
import { C, REVEAL, BuildStage, type SceneProps } from '../../_mario-kit';

const DUR = 592; // = TheHat's durationInFrames in src/mario.tsx

function TheHat({ dur }: SceneProps) {
  const frame = useCurrentFrame();
  return (
    <BuildStage dur={dur} act="Fix #1 · the hair problem"
      title={<>Hair is impossible. So — a <span style={{ color: C.red }}>cap</span>.</>}
      only={frame < 90 ? REVEAL.hair : REVEAL.hat}
      highlight={{ rows: [0, 4], label: frame < 90 ? '← hair?' : '← the cap', color: C.red }}
      notes={{ head: 'WHY A HAT', color: C.red, body: <>At 16 pixels you <span style={{ color: C.red, fontWeight: 600 }}>can't</span> animate hair, or even draw a clean hairline.<br /><br />A cap hides all of it — and never needs to move when he jumps.</> }}
    />
  );
}

export function TheHatScene() {
  return (
    <>
      <Audio src={staticFile('mario/vo/s08.wav')} />
      <TheHat dur={DUR} />
    </>
  );
}
