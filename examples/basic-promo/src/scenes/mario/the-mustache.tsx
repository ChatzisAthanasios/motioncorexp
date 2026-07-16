import { staticFile, Audio } from '@motioncore/core';
import { REVEAL, BuildStage, type SceneProps } from '../../_mario-kit';

const DUR = 608; // = TheMustache's durationInFrames in src/mario.tsx

function TheMustache({ dur }: SceneProps) {
  return (
    <BuildStage dur={dur} act="Fix #2 · the face problem"
      title={<>No room for a mouth. So — a <span style={{ color: '#c98a4a' }}>mustache</span>.</>}
      only={REVEAL.face}
      highlight={{ rows: [7, 10], label: '← nose + mustache', color: '#c98a4a' }}
      notes={{ head: 'WHY A MUSTACHE', color: '#c98a4a', body: <>A mouth is too small to draw, and the nose blends into the face.<br /><br />One brown mark under the nose does the work of a whole mouth — and makes the <span style={{ color: '#c98a4a', fontWeight: 600 }}>nose pop</span>.</> }}
    />
  );
}

export function TheMustacheScene() {
  return (
    <>
      <Audio src={staticFile('mario/vo/s09.wav')} />
      <TheMustache dur={DUR} />
    </>
  );
}
