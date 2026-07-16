import { registerComposition, useCurrentFrame, useVideoConfig, interpolate } from '@motioncore/core';
import { PostProcessLayer } from '@motioncore/motion-kernel';
import { defineScenes, SceneStack, totalDuration, sceneLayout } from '@motioncore/editor/scenes';
import { C, ArcadeBg, GridBg, clamp01 } from './_mario-kit';
import { Title } from './scenes/mario/title';
import { Roadmap } from './scenes/mario/roadmap';
import { Nintendo1981Scene } from './scenes/mario/nintendo-1981';
import { MiyamotoScene } from './scenes/mario/miyamoto';
import { NoLicenseScene } from './scenes/mario/no-license';
import { JumpmanScene } from './scenes/mario/jumpman';
import { Canvas16Scene } from './scenes/mario/canvas-16';
import { TheHatScene } from './scenes/mario/the-hat';
import { TheMustacheScene } from './scenes/mario/the-mustache';
import { TheOverallsScene } from './scenes/mario/the-overalls';
import { TheNoseScene } from './scenes/mario/the-nose';
import { AssembleScene } from './scenes/mario/assemble';
import { TheNameScene } from './scenes/mario/the-name';
import { PlumberScene } from './scenes/mario/plumber';
import { SuperMarioScene } from './scenes/mario/super-mario';
import { World11Scene } from './scenes/mario/world-1-1';
import { RecapScene } from './scenes/mario/recap';
import { WhyMattersScene } from './scenes/mario/why-matters';
import { OutroScene } from './scenes/mario/outro';

/**
 * `mario` — a ~6-minute NARRATED, educational explainer:
 *   "How Nintendo engineered Mario."
 *
 * ── built for teaching ────────────────────────────────────────────────────────
 *   • it OPENS by telling you exactly what you'll learn (a 5-point roadmap),
 *   • the whole lesson hangs on one idea — *Mario wasn't drawn, he was
 *     engineered: every iconic feature is a fix for a 1981 hardware limit* —
 *   • the central act BUILDS the sprite up one constrained decision at a time
 *     (hat → mustache → overalls → nose) on an actual 16-wide pixel grid,
 *   • each scene has room to breathe: Microsoft-"David" voiceover is the master
 *     clock (one WAV per scene) and every scene holds ~1.6 s of silence after
 *     the line so you can read the screen,
 *   • a recap consolidates the constraint→feature chain before the payoff.
 *
 * Everything on screen is drawn in code — retro pixel-art sprites (an original
 * plumber, a Goomba, a Super Mushroom, pipes, coins, blocks) plus scenic
 * backgrounds (arcade CRT, the pixel grid, a Super-Mario-Bros. sky).
 *
 * Determinism: every value is a pure function of the frame — no Math.random /
 * Date.now / timers (seeded LCG only); text never uses transform:scale (pixel
 * art is <rect>, body text uses opacity/translate); moving decorated shapes are
 * inline SVG. Grain is disabled at render (memory: the biggest hog on this box).
 *
 * Historical note: the Mario-Segale landlord anecdote is presented as the
 * widely-told story ("the story goes"), which is how it is actually attested.
 *
 * Editor-scene-convention migration (SPEC-EDITOR §C2): each scene now lives in
 * its own file under `scenes/mario/`, sharing the constants/helpers/sprites/
 * chrome in `_mario-kit.tsx`. This file is just the manifest + the global
 * backdrop/progress-rail/fade-bookend chrome that used to live at the bottom
 * of the old monolithic component. Per-scene VO durations, frame math, and
 * all visuals are unchanged — this is a structural migration only.
 */

export const scenes = defineScenes([
  { id: 'title', title: 'Title', component: Title, durationInFrames: 353 },
  { id: 'roadmap', title: 'Roadmap', component: Roadmap, durationInFrames: 629 },
  { id: 'nintendo-1981', title: 'Act 1 · Nintendo 1981', component: Nintendo1981Scene, durationInFrames: 674 },
  { id: 'miyamoto', title: 'Enter Miyamoto', component: MiyamotoScene, durationInFrames: 500 },
  { id: 'no-license', title: 'No License → Invent Characters', component: NoLicenseScene, durationInFrames: 588 },
  { id: 'jumpman', title: 'Jumpman', component: JumpmanScene, durationInFrames: 520 },
  { id: 'canvas-16', title: 'Act 2 · The 16-Pixel Canvas', component: Canvas16Scene, durationInFrames: 580 },
  { id: 'the-hat', title: 'Fix #1 · The Hat', component: TheHatScene, durationInFrames: 592 },
  { id: 'the-mustache', title: 'Fix #2 · The Mustache', component: TheMustacheScene, durationInFrames: 608 },
  { id: 'the-overalls', title: 'Fix #3 · The Overalls', component: TheOverallsScene, durationInFrames: 642 },
  { id: 'the-nose', title: 'Choice #4 · The Nose', component: TheNoseScene, durationInFrames: 620 },
  { id: 'assemble', title: 'Assemble Mario', component: AssembleScene, durationInFrames: 566 },
  { id: 'the-name', title: 'Act 3 · The Name', component: TheNameScene, durationInFrames: 632 },
  { id: 'plumber', title: 'Carpenter → Plumber', component: PlumberScene, durationInFrames: 643 },
  { id: 'super-mario', title: 'Super Mario Bros.', component: SuperMarioScene, durationInFrames: 646 },
  { id: 'world-1-1', title: 'World 1-1', component: World11Scene, durationInFrames: 620 },
  { id: 'recap', title: 'Act 4 · Recap', component: RecapScene, durationInFrames: 590 },
  { id: 'why-matters', title: 'Why It Matters', component: WhyMattersScene, durationInFrames: 469 },
  { id: 'outro', title: 'Outro', component: OutroScene, durationInFrames: 485 },
]);

// scenes that paint their own full-bleed background (SMB sky) — skip the global backdrop under them.
const OWN_BG_IDS = new Set(['super-mario', 'world-1-1']);
// scenes that belong to the engineering act — paint the pixel-grid canvas instead of the arcade CRT.
const GRID_BG_IDS = new Set(['canvas-16', 'the-hat', 'the-mustache', 'the-overalls', 'the-nose', 'assemble']);

// which scene is on screen now → decide whether/what global backdrop to paint under it.
function GlobalBackdrop() {
  const frame = useCurrentFrame();
  const layout = sceneLayout(scenes);
  let active = 0;
  for (let i = 0; i < layout.length; i++) if (frame >= layout[i]!.start) active = i;
  const id = scenes[active]!.id;
  if (OWN_BG_IDS.has(id)) return null;
  return GRID_BG_IDS.has(id) ? <GridBg /> : <ArcadeBg />;
}

function FadeBookends() {
  const frame = useCurrentFrame();
  const { durationInFrames: total } = useVideoConfig();
  const opacity = interpolate(frame, [0, 18, total - 20, total - 1], [1, 0, 0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', inset: 0, background: '#04050a', opacity, pointerEvents: 'none' }} />;
}

// Progress rail with a tick at each of the 4 teaching acts.
const ACT_START_IDS = ['nintendo-1981', 'canvas-16', 'the-name', 'recap'];

function ProgressRail() {
  const frame = useCurrentFrame();
  const { durationInFrames: total } = useVideoConfig();
  const p = clamp01(frame / total);
  const layout = sceneLayout(scenes);
  const actStarts = ACT_START_IDS.map((id) => layout[scenes.findIndex((s) => s.id === id)]!.start);
  return (
    <div style={{ position: 'absolute', left: 0, bottom: 0, height: 4, width: '100%', background: 'rgba(255,255,255,0.06)' }}>
      <div style={{ height: '100%', width: `${p * 100}%`, background: `linear-gradient(90deg, ${C.red}, ${C.gold}, ${C.green})` }} />
      {actStarts.map((s) => (
        <div key={s} style={{ position: 'absolute', left: `${(s / total) * 100}%`, bottom: 0, width: 2, height: 10, background: 'rgba(255,255,255,0.3)' }} />
      ))}
    </div>
  );
}

function MarioExplainer() {
  return (
    <PostProcessLayer grain={false} vignette vignetteStrength={0.45}>
      <div style={{ position: 'absolute', inset: 0, background: C.bg0 }}>
        <GlobalBackdrop />
        <SceneStack scenes={scenes} />
        <ProgressRail />
        <FadeBookends />
      </div>
    </PostProcessLayer>
  );
}

registerComposition({ id: 'mario', component: MarioExplainer, durationInFrames: totalDuration(scenes), fps: 30, width: 1920, height: 1080 });
