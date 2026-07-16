import { registerComposition } from '@motioncore/core';
import { defineScenes, SceneStack, totalDuration } from '@motioncore/editor/scenes';
import { Hook } from './scenes/hook';
import { Feature } from './scenes/feature';
import { Outro } from './scenes/outro';

// The editor scene convention (SPEC-EDITOR §C2): a LITERAL array the editor can
// parse and rewrite — drag-reorder moves an element, trim edits one integer.
export const scenes = defineScenes([
  { id: 'hook', title: 'Cold open', component: Hook, durationInFrames: 90, transition: { type: 'fade', durationInFrames: 12 } },
  { id: 'feature', title: 'The number', component: Feature, durationInFrames: 120, transition: { type: 'wipe', durationInFrames: 12 } },
  { id: 'outro', title: 'Sign-off', component: Outro, durationInFrames: 90 },
]);

registerComposition({
  id: 'demo',
  component: () => <SceneStack scenes={scenes} />,
  durationInFrames: totalDuration(scenes),
  fps: 30,
  width: 1280,
  height: 720,
});
