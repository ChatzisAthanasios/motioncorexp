#!/usr/bin/env node
// create-motioncore — scaffold a Motioncore video project (SPEC-EDITORIAL §D.2).
//   npx create-motioncore my-video --template faceless-explainer
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const VERSION = '^0.1.0';

interface Template {
  deps: string[];
  composition: string;
  note: string;
}

const CORE_DEPS = ['@motioncore/core', '@motioncore/motion-kernel'];

const TEMPLATES: Record<string, Template> = {
  blank: {
    deps: [],
    note: 'A minimal composition.',
    composition: `import { registerComposition, useCurrentFrame, interpolate } from '@motioncore/core';
import { PostProcessLayer, tokens } from '@motioncore/motion-kernel';

function Main() {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, 20], [0, 1], { extrapolateRight: 'clamp' });
  return (
    <PostProcessLayer grain vignette>
      <div style={{ position: 'absolute', inset: 0, background: tokens.palette.ink, color: tokens.palette.paper, display: 'grid', placeItems: 'center', fontFamily: 'Inter, sans-serif' }}>
        <h1 style={{ opacity: o, fontSize: tokens.typeScale.hero, fontWeight: 800 }}>Hello, Motioncore</h1>
      </div>
    </PostProcessLayer>
  );
}

registerComposition({ id: 'main', component: Main, fps: 30, width: 1920, height: 1080, durationInFrames: 150 });
`,
  },
  'faceless-explainer': {
    deps: ['@motioncore/media', '@motioncore/captions'],
    note: 'VO-driven explainer: transcribe public/vo.wav, add b-roll, then render.',
    composition: `import { registerComposition, staticFile, getAudioDurationInSeconds, Audio, SafeArea } from '@motioncore/core';
import { OffthreadVideo } from '@motioncore/media';
import { TikTokCaptions } from '@motioncore/captions';
import { PostProcessLayer, tokens } from '@motioncore/motion-kernel';

const FPS = 30;
function Explainer() {
  return (
    <PostProcessLayer grain vignette>
      {/* Drop a clip at public/broll/clip-01.mp4 (see @motioncore/media/node connectors) */}
      {/* <OffthreadVideo src={staticFile('broll/clip-01.mp4')} /> */}
      <div style={{ position: 'absolute', inset: 0, background: tokens.palette.ink }} />
      <Audio src={staticFile('vo.wav')} />
      <SafeArea />
      <TikTokCaptions src={staticFile('vo.captions.json')} combineWithinMs={400} accent={tokens.palette.mint} />
    </PostProcessLayer>
  );
}

registerComposition({
  id: 'explainer', component: Explainer, fps: FPS, width: 1920, height: 1080, durationInFrames: 1,
  calculateMetadata: async () => ({ durationInFrames: Math.ceil((await getAudioDurationInSeconds(staticFile('vo.wav'))) * FPS) }),
});
`,
  },
  'data-recap': {
    deps: ['@motioncore/charts'],
    note: 'Charts synced to cues; render --matrix data.csv for personalized-at-scale.',
    composition: `import { registerComposition } from '@motioncore/core';
import { BigNumber, BarChart } from '@motioncore/charts';

function Recap() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#080b16', display: 'grid', placeItems: 'center' }}>
      <BigNumber from={0} to={40000} durationInFrames={60} format={(v) => '$' + Math.round(v).toLocaleString()} label="rendered" />
    </div>
  );
}

registerComposition({ id: 'recap', component: Recap, fps: 30, width: 1920, height: 1080, durationInFrames: 120 });
`,
  },
  'map-explainer': {
    deps: ['@motioncore/maps'],
    note: 'Commit a world GeoJSON/TopoJSON to public/ and reference it.',
    composition: `import { registerComposition, staticFile } from '@motioncore/core';
import { GeoMap, Choropleth, Route, Pin } from '@motioncore/maps';

function MapStory() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#05070d' }}>
      <GeoMap projection="mercator" src={staticFile('world.geo.json')} width={1920} height={1080}>
        <Choropleth data={{}} at={0} />
        <Route from={[2.35, 48.85]} to={[-74, 40.7]} arc drawOn={{ from: 20, frames: 45 }} />
        <Pin lnglat={[2.35, 48.85]} label="Paris" at={10} />
      </GeoMap>
    </div>
  );
}

registerComposition({ id: 'map', component: MapStory, fps: 30, width: 1920, height: 1080, durationInFrames: 180 });
`,
  },
  'product-launch': {
    deps: ['@motioncore/transitions'],
    note: 'Cinematic promo: transitions + kinetic type + grade, cut to music.',
    composition: `import { registerComposition, staticFile, Audio } from '@motioncore/core';
import { TransitionSeries, springTiming, slide } from '@motioncore/transitions';
import { KineticText, Highlighter, LowerThird, PostProcessLayer } from '@motioncore/motion-kernel';

function Launch() {
  return (
    <PostProcessLayer grain vignette>
      {/* <Audio src={staticFile('music.mp3')} /> */}
      <TransitionSeries>
        <TransitionSeries.Scene durationInFrames={120}>
          <div style={{ position: 'absolute', inset: 0, background: '#241155', display: 'grid', placeItems: 'center' }}>
            <div style={{ fontSize: 64, fontWeight: 800, color: '#fff' }}><KineticText words={['Ship', 'faster.']} stagger={4} /></div>
          </div>
        </TransitionSeries.Scene>
        <TransitionSeries.Transition timing={springTiming()} presentation={slide('from-right')} />
        <TransitionSeries.Scene durationInFrames={150}>
          <div style={{ position: 'absolute', inset: 0, background: '#0a4a41' }}>
            <LowerThird name="Motioncore" subtitle="v2" at={12} />
          </div>
        </TransitionSeries.Scene>
      </TransitionSeries>
    </PostProcessLayer>
  );
}

registerComposition({ id: 'launch', component: Launch, fps: 30, width: 1920, height: 1080, durationInFrames: 256 });
`,
  },
  audiogram: {
    deps: ['@motioncore/captions'],
    note: 'Waveform + captions over an audio clip. Transcribe public/clip.wav first.',
    composition: `import { registerComposition, staticFile, getAudioDurationInSeconds, Audio } from '@motioncore/core';
import { AudioReactive } from '@motioncore/motion-kernel';
import { TikTokCaptions } from '@motioncore/captions';

const FPS = 30;
function Audiogram() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#0b1020' }}>
      <Audio src={staticFile('clip.wav')} />
      <AudioReactive src={staticFile('clip.wav')} bands={48}>
        {({ bands }) => (
          <div style={{ position: 'absolute', bottom: '32%', left: 0, right: 0, display: 'flex', gap: 4, justifyContent: 'center', alignItems: 'flex-end', height: 200 }}>
            {bands.map((b, i) => <div key={i} style={{ width: 6, height: 10 + b * 190, background: '#6f4cff', borderRadius: 3 }} />)}
          </div>
        )}
      </AudioReactive>
      <TikTokCaptions src={staticFile('clip.captions.json')} />
    </div>
  );
}

registerComposition({ id: 'audiogram', component: Audiogram, fps: FPS, width: 1080, height: 1080, durationInFrames: 1,
  calculateMetadata: async () => ({ durationInFrames: Math.ceil((await getAudioDurationInSeconds(staticFile('clip.wav'))) * FPS) }) });
`,
  },
  'code-report': {
    deps: ['@motioncore/code'],
    note: 'Animated code + before/after diffs for changelogs.',
    composition: `import { registerComposition } from '@motioncore/core';
import { CodeDiff } from '@motioncore/code';

const before = "function greet(name) {\\n  return 'hi ' + name;\\n}";
const after = "function greet(name: string): string {\\n  return \\\`hi \\\${name}\\\`;\\n}";

function Report() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#0b0f17', display: 'grid', placeItems: 'center' }}>
      <CodeDiff lang="tsx" before={before} after={after} at={20} />
    </div>
  );
}

registerComposition({ id: 'report', component: Report, fps: 30, width: 1920, height: 1080, durationInFrames: 120 });
`,
  },
};

function parseArgs(): { name: string; template: string } {
  const args = process.argv.slice(2);
  const ti = args.indexOf('--template');
  const template = ti >= 0 ? args[ti + 1]! : 'blank';
  const name = args.find((a) => !a.startsWith('--') && a !== template) ?? 'my-video';
  return { name, template };
}

async function main(): Promise<void> {
  const { name, template } = parseArgs();
  const tpl = TEMPLATES[template];
  if (!tpl) {
    console.error(`Unknown template "${template}". Available: ${Object.keys(TEMPLATES).join(', ')}`);
    process.exit(1);
  }
  const dir = path.resolve(process.cwd(), name);
  if (existsSync(dir)) {
    console.error(`Directory already exists: ${dir}`);
    process.exit(1);
  }

  const deps = [...CORE_DEPS, ...tpl.deps].sort();
  const depMap = Object.fromEntries(deps.map((d) => [d, VERSION]));

  const pkg = {
    name,
    private: true,
    type: 'module',
    scripts: {
      studio: 'motioncore studio',
      render: `motioncore render ${firstId(tpl.composition)} out.mp4`,
      lint: 'motioncore lint',
      validate: `motioncore validate`,
    },
    dependencies: { ...depMap, react: '18.3.1', 'react-dom': '18.3.1' },
    devDependencies: { '@motioncore/cli': VERSION, '@motioncore/eslint-config': VERSION, '@types/react': '^18.3.12', '@types/react-dom': '^18.3.1', eslint: '^9', typescript: '^5.6.3' },
  };

  await mkdir(path.join(dir, 'src'), { recursive: true });
  await mkdir(path.join(dir, 'public'), { recursive: true });
  await writeFile(path.join(dir, 'package.json'), JSON.stringify(pkg, null, 2));
  await writeFile(path.join(dir, 'src', 'index.tsx'), tpl.composition);
  await writeFile(path.join(dir, 'public', '.gitkeep'), '');
  await writeFile(path.join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { target: 'ES2022', lib: ['ES2022', 'DOM'], module: 'ESNext', moduleResolution: 'Bundler', jsx: 'react-jsx', strict: true, noEmit: true }, include: ['src'] }, null, 2));
  await writeFile(path.join(dir, 'eslint.config.js'), `import motioncore from '@motioncore/eslint-config';\nexport default [{ files: ['src/**/*.{ts,tsx}'], ...motioncore[0] }];\n`);
  await writeFile(path.join(dir, '.gitignore'), 'node_modules\nout*.mp4\ndist\n');
  await writeFile(
    path.join(dir, 'README.md'),
    `# ${name}\n\n${tpl.note}\n\n\`\`\`bash\npnpm install\npnpm studio     # preview\npnpm render     # → out.mp4\n\`\`\`\n\nDeterminism: every frame is a pure function of the frame. Animate images (not live text) with scale/zoom; use translate/opacity/color for text. See the /motioncore skills.\n`,
  );

  console.log(`✔ Scaffolded ${name} (template: ${template})`);
  console.log(`\n  cd ${name}\n  pnpm install\n  pnpm studio\n`);
}

function firstId(composition: string): string {
  return /registerComposition\(\{\s*id:\s*'([^']+)'/.exec(composition)?.[1] ?? 'main';
}

main().catch((err: unknown) => {
  console.error(`✖ ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
