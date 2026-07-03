# Motioncore — The Complete Guide

A practical, example-driven manual: from your first frame to a color-correct, parallel, deterministic render. Every API here is real and current — cross-checked against the source in [`packages/`](./packages). For the *why* behind the architecture, see [SPEC.md](./SPEC.md); for what's coming, [IMPROVEMENTS.md](./IMPROVEMENTS.md).

## Contents

1. [The mental model](#1-the-mental-model)
2. [Setup](#2-setup)
3. [Your first composition](#3-your-first-composition)
4. [Core concepts](#4-core-concepts)
5. [The motion kernel](#5-the-motion-kernel)
6. [Custom animation: `useSeekedTimeline`](#6-custom-animation-useseekedtimeline)
7. [Math, maps & media packages](#7-math-maps--media-packages)
8. [Fonts](#8-fonts)
9. [Determinism & reproducibility](#9-determinism--reproducibility)
10. [Rendering](#10-rendering)
11. [Studio](#11-studio)
12. [Recipes](#12-recipes)
13. [Troubleshooting](#13-troubleshooting)
14. [FAQ](#14-faq)

---

## 1. The mental model

A motioncore video is a **pure function of the frame number**. There is no playhead, no timeline you drag — there is `useCurrentFrame()`, and your component returns what the screen should look like at that frame.

```tsx
import { useCurrentFrame, interpolate } from '@motioncore/core';

function Title() {
  const frame = useCurrentFrame();                       // 0, 1, 2, … (one per rendered frame)
  const opacity = interpolate(frame, [0, 30], [0, 1], { extrapolateRight: 'clamp' });
  return <h1 style={{ opacity }}>Hello</h1>;             // frame 0 → opacity 0, frame 30 → opacity 1
}
```

To produce a 1-second 30fps clip, the renderer calls your component 30 times with `frame = 0…29`, screenshots each, and ffmpeg stitches them. Because the output depends **only** on `frame`, the render is reproducible, parallelizable, and diffable. That single constraint — the [determinism contract](#9-determinism--reproducibility) — is what everything else protects.

The payoff over raw Remotion-style `interpolate()`: the **[motion kernel](#5-the-motion-kernel)** gives you components whose *defaults* already look produced, so most of the time you write far less frame math (often none).

---

## 2. Setup

### Run the bundled examples

```bash
git clone https://github.com/OWNER/motioncore && cd motioncore
pnpm install        # installs deps; downloads esbuild + ffmpeg-static binaries
pnpm build          # builds all packages in topological order (pnpm -r)
pnpm install        # run once more so the `motioncore` bin links
pnpm render:promo   # → examples/basic-promo/out.mp4
pnpm studio:promo   # → live preview at http://127.0.0.1:5273
```

### Requirements

- **Node ≥ 20**, **pnpm 10**, **React 18+** (peer dependency).
- A **Chromium**. The first render downloads `chrome-headless-shell` (~150 MB) into `~/.motioncore/browsers`. To reuse an existing browser and skip the download:
  ```bash
  export MOTIONCORE_CHROME="/path/to/chrome"   # or PUPPETEER_EXECUTABLE_PATH
  # PowerShell: $env:MOTIONCORE_CHROME = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
  ```
- **For byte-exact output: Linux** (see [§9](#9-determinism--reproducibility)). Windows/macOS are fine for authoring and Studio.

### Project layout

A motioncore project is any folder with a composition entry point and a `public/` for assets:

```
my-video/
├── src/
│   └── index.tsx      # registers compositions (the entry point)
└── public/            # staticFile() resolves against here
    ├── city.jpg
    └── track.wav
```

The CLI auto-detects `src/index.tsx`, `src/index.ts`, `src/Root.tsx`, or `src/Root.ts`; override with `--entry <file>`.

---

## 3. Your first composition

```tsx
// src/index.tsx
import { registerComposition, Sequence, staticFile } from '@motioncore/core';
import { KenBurnsImage, FadeIn, PostProcessLayer, tokens } from '@motioncore/motion-kernel';

function HelloVideo() {
  return (
    <PostProcessLayer grain vignette>
      <div style={{ position: 'absolute', inset: 0, background: tokens.palette.ink }}>
        <Sequence from={0} durationInFrames={90}>
          <KenBurnsImage src={staticFile('city.jpg')} durationInFrames={90} focalPoint={{ x: 0.5, y: 0.4 }} />
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <FadeIn delayInFrames={10}>
              <h1 style={{ color: tokens.palette.paper, fontSize: tokens.typeScale.hero, fontFamily: 'Segoe UI, sans-serif' }}>
                Made with code.
              </h1>
            </FadeIn>
          </div>
        </Sequence>
      </div>
    </PostProcessLayer>
  );
}

registerComposition({
  id: 'hello',
  component: HelloVideo,
  durationInFrames: 90,   // 3s at 30fps
  fps: 30,
  width: 1280,
  height: 720,
});
```

```bash
motioncore list                  # • hello  1280×720  90f @ 30fps
motioncore render hello out.mp4  # bundle → render 90 frames → encode
motioncore studio                # scrub it live
```

> **Layout tip:** components fill their parent. Use a full-bleed `position:absolute; inset:0` container and normal fl/flex CSS to place overlays — exactly as the [example compositions](./examples/basic-promo/src) do.

---

## 4. Core concepts

All of these are exported from `@motioncore/core` (no browser, no GSAP, no ffmpeg — importable anywhere, even server components).

### `registerComposition(config)`

Registers a renderable composition into the global registry. Validated at registration.

| Field | Type | Required | Notes |
|---|---|:---:|---|
| `id` | `string` | ✅ | the id you pass to `motioncore render <id>` |
| `component` | `React.ComponentType` | ✅ | your root component |
| `durationInFrames` | `number` | ✅ | total length in frames |
| `fps` | `number` | ✅ | frames per second |
| `width` / `height` | `number` | ✅ | pixels |
| `defaultProps` | `Record<string, unknown>` | — | props passed to the component (overridable with `--props`) |

Registration is side-effect-only and must **not** mount the component, so `motioncore list` and Studio stay cheap.

### `useCurrentFrame()` & `useVideoConfig()`

```tsx
const frame = useCurrentFrame();                                   // current frame, relative to nearest <Sequence>
const { fps, width, height, durationInFrames } = useVideoConfig(); // composition metadata
```

`useCurrentFrame()` reads a React context value only — never a clock. Inside a `<Sequence from={90}>`, it returns `0` at composition-frame 90 (it subtracts the offset for you).

### `<Sequence>` & `<Series>`

```tsx
<Sequence from={0}   durationInFrames={150}>{/* scene 1 — children see frame 0 at comp-frame 0   */}</Sequence>
<Sequence from={150} durationInFrames={150}>{/* scene 2 — children see frame 0 at comp-frame 150 */}</Sequence>
```

`<Sequence>` time-shifts its children and **unmounts** them outside their window — so off-screen scenes cost nothing and can't leak frame state. `<Series>` lays children back-to-back automatically (each child carries its own `durationInFrames`), so you don't compute offsets by hand.

### `<Loop>`

Repeats its children every `durationInFrames` frames — inside the loop, `useCurrentFrame()` **restarts at 0** at the top of each iteration. The iteration index is derived from the frame in closed form (no state, no clocks), so chunk continuity holds. `<Loop>` lives in `@motioncore/core` because it needs internal frame-context access no userland component can reach.

```tsx
<Loop durationInFrames={30} times={4}>{/* four 30-frame passes; frame runs 0…29 each time */}</Loop>
```

| Prop | Type | Default |
|---|---|---|
| `durationInFrames` *(req)* | `number` (integer ≥ 1) | — |
| `times` | `number` (integer ≥ 1) | `Infinity` |

With a finite `times`, after `times × durationInFrames` frames the loop **holds the last frame of the final iteration** (children stay mounted, frozen); wrap it in a `<Sequence durationInFrames={times * dur}>` to unmount instead. Avoid `<Audio>`/`<Sfx>` inside a `times={Infinity}` loop — each iteration registers its own manifest entry (it warns); use a finite `times`, hoist the sound out, or use `<Audio loop>`.

### `interpolate(input, inputRange, outputRange, options?)`

Linear mapping with easing and extrapolation control. You'll reach for this far less than in other frameworks (the kernel handles most motion), but it's there for custom work.

```tsx
const x = interpolate(frame, [0, 60], [0, 500], {
  extrapolateLeft: 'clamp',   // 'extend' (default) | 'clamp' | 'identity'
  extrapolateRight: 'clamp',
  easing: (t) => t * t,       // optional easing on the [0,1] segment progress
});
```

### `random(seed)`

**`Math.random()` is forbidden** (it desyncs parallel chunks). Use the deterministic PRNG:

```tsx
import { random } from '@motioncore/core';
const jitter = random('confetti-7') * 10;   // string or number seed → float in [0,1), stable everywhere
```

### `staticFile(path)`

Resolves a path in `public/` to a URL the page can fetch: `staticFile('lanari/01-olympus.webp')`. Always wrap asset paths with it.

### Async assets: `delayRender` / `continueRender` / `cancelRender`

The renderer captures a frame **only when no delay handles are outstanding**. Any component doing async work (loading data, fonts, images) must hold the barrier:

```tsx
import { delayRender, continueRender, cancelRender } from '@motioncore/core';

function Data() {
  const [data, setData] = useState(null);
  const [handle] = useState(() => delayRender('fetch stats'));   // hold the barrier
  useEffect(() => {
    fetch(staticFile('stats.json')).then(r => r.json())
      .then(d => { setData(d); continueRender(handle); })        // release it
      .catch(err => cancelRender(err));                          // or abort the whole render
  }, [handle]);
  return data ? <Chart data={data} /> : null;
}
```

- `delayRender(label?, { timeoutInMilliseconds?, retries? })` returns a handle; the `label` is named in timeout errors.
- Default barrier timeout is **28,000 ms** (override per-call, or globally via `--timeout`).
- On timeout with `retries`, the renderer **recycles the page and re-renders the frame** — safe, because frame purity makes the retry produce identical pixels.
- It's a **no-op in Studio/preview** — only active when rendering.

`KenBurnsImage`, `AudioReactive`, and `loadFont` already use the barrier internally, so their assets are guaranteed present before capture.

### `<Audio>`

```tsx
<Audio src={staticFile('track.wav')} startFrom={0} volume={0.8} />
```

Declares an audio track (with optional `endAt` and a `volume` number or `(frame) => number` envelope). For *visuals that react to* audio, use [`<AudioReactive>`](#audioreactive).

### Environment: `isRendering()` / `isStudio()`

Branch behavior between the headless render and the live Studio when you must (rarely needed): `if (isRendering()) { … }`.

---

## 5. The motion kernel

Import from `@motioncore/motion-kernel`. **The contract:** every component produces acceptable output with only its required props. The examples below show the *minimum*; props exist to brand, not to finish.

### Design tokens

```tsx
import { tokens } from '@motioncore/motion-kernel';
```

| Group | Values |
|---|---|
| `tokens.palette` | `ink #05070d`, `paper #f5f6fb`, `accent #6f4cff`, `accentSoft #5b8cff`, `mint #23d5ab`, `gradients.{night,teal,ember}` |
| `tokens.typeScale` | `hero 76`, `headline 44`, `body 22`, `caption 15` |
| `tokens.easing` | `entrance 'power3.out'`, `settle 'power2.inOut'`, `exit 'power2.in'` |
| `tokens.durations` | `quick 0.4`, `standard 0.6`, `slow 1.0` (seconds) |
| `tokens.fontWeights` | `regular 400`, `medium 500`, `bold 700` |
| `tokens.radius` | `sm 8`, `md 16`, `lg 24` |

Reading from tokens keeps a piece coherent and makes a rebrand a one-file edit.

### `<KenBurnsImage>`

Cinematic slow zoom/pan. Holds the render barrier until the image loads, so the first frame is never blank.

| Prop | Type | Default |
|---|---|---|
| `src` *(req)* | `string` | — |
| `durationInFrames` *(req)* | `number` | — |
| `focalPoint` | `{ x: number; y: number }` (0–1) | `{ x: 0.5, y: 0.5 }` |
| `startScale` / `endScale` | `number` | `1.05` / `1.2` |
| `style` | `CSSProperties` | — |

```tsx
<KenBurnsImage src={staticFile('city.jpg')} durationInFrames={150} focalPoint={{ x: 0.42, y: 0.45 }} />
```
> Quality rule: provide a source image at least as large as its on-screen size at peak zoom (`endScale`).

### `<FadeIn>`

Fade **+** rise entrance on a deterministic beat.

| Prop | Type | Default |
|---|---|---|
| `children` *(req)* | `ReactNode` | — |
| `delayInFrames` | `number` | `0` |
| `y` | `number` (px rise) | `24` |
| `durationInFrames` | `number` | `tokens.durations.standard` × fps |
| `ease` | `string` (GSAP) | `'power3.out'` |

```tsx
<FadeIn delayInFrames={6}>
  <h1>Cinematic video, straight from code.</h1>
</FadeIn>
```

### `<AnimatedCounter>`

Number tween with a decelerating ease.

| Prop | Type | Default |
|---|---|---|
| `from` / `to` *(req)* | `number` | — |
| `durationInFrames` *(req)* | `number` | — |
| `format` | `(value: number) => string` | identity |
| `ease` | `string` | `'power1.out'` |

```tsx
<AnimatedCounter from={0} to={40000} durationInFrames={100} format={(v) => Math.round(v).toLocaleString('en-US')} />
```

### `<PostProcessLayer>`

Film-grain **+** vignette over its children — the single highest-ROI "finished" cue. Grain is deterministic (the seed advances per frame; it doesn't morph). Wrap your whole composition in it.

| Prop | Type | Default |
|---|---|---|
| `grain` | `boolean` | `true` |
| `grainOpacity` | `number` | `0.09` |
| `vignette` | `boolean` | `true` |
| `vignetteStrength` | `number` | `0.55` |

```tsx
<PostProcessLayer grain vignette vignetteStrength={0.6}>{/* …whole video… */}</PostProcessLayer>
```

### `<GlowCard>`

Glass feature-callout: surface, border, layered shadow, an entrance, and an ambient breathing glow — production-ready empty.

| Prop | Type | Default |
|---|---|---|
| `children` *(req)* | `ReactNode` | — |
| `glow` | `string` | `tokens.palette.accent` |
| `surface` | `string` | `'rgba(255,255,255,0.06)'` |
| `pulse` | `boolean` | `true` |
| `delayInFrames` | `number` | `0` |

```tsx
<GlowCard delayInFrames={10} glow={tokens.palette.accent}>
  <h2>Sound, made visible</h2>
</GlowCard>
```

### `<NoiseGradientBackground>`

Drifting canvas mesh-gradient. Deterministic from `seed` (CPU-rasterized so pixels match across parallel chunks) — a premium background with zero assets.

| Prop | Type | Default |
|---|---|---|
| `seed` | `number \| string` | `'motioncore'` |
| `colors` | `readonly string[]` | `tokens.palette.gradients.night` |
| `blobCount` | `number` | `5` |
| `speed` | `number` | `1` |

```tsx
<NoiseGradientBackground seed="launch" colors={[tokens.palette.accent, tokens.palette.mint, '#0b1437']} blobCount={5} />
```

### `<AudioReactive>`

Drives visuals from audio via **offline, in-browser** decode (deterministic PCM — *not* live Web Audio). Exposes a render function with per-frame `amplitude` (RMS, 0–1) and `bands` (log-spaced magnitudes, 0–1). Held behind the render barrier; a decode failure degrades to silence rather than hanging.

| Prop | Type | Default |
|---|---|---|
| `src` *(req)* | `string` | — |
| `bands` | `number` | `8` |
| `startFrom` | `number` | `0` |
| `children` / `render` | `(f: AudioFrame) => ReactNode` | — |

```tsx
<AudioReactive src={staticFile('tone.wav')} bands={14}>
  {({ amplitude, bands }) => (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 7, height: 150 }}>
      {bands.map((b, i) => <div key={i} style={{ width: 16, height: 8 + b * 142, background: tokens.palette.accent }} />)}
    </div>
  )}
</AudioReactive>
```

See the full audio demo in [`examples/basic-promo/src/showcase.tsx`](./examples/basic-promo/src/showcase.tsx).

---

The components below shipped in Tiers 4–5 — the genre-coverage vocabulary (characters, path-following, outlined type, whiteboard, particles, impact, structure, visualizers). Same contract: acceptable output from required props alone.

### Characters & rig — `<Bean>`, `<Stick>`, `<Rig>`

Two ready 2D characters (`Bean`, a Kurzgesagt-ish bird; `Stick`, a CGP-Grey-ish stick figure) drawn as pure inline-SVG bone hierarchies. Each springs pose-to-pose on cues and carries a seeded idle layer (breathe / blink / eye-dart) so it looks alive with zero props. Bones apply **translate + rotate only, never scale**, so socket content stays chunk-safe.

```tsx
import { Bean, Stick, Rig, Bone, Socket, definePoses } from '@motioncore/motion-kernel';

const poses = definePoses({ rest: {}, wave: { wingR: { rotate: -130 } } });
<Bean poses={poses} pose="rest" cues={[{ pose: 'wave', at: 45 }]} />
```

`<Bean>` / `<Stick>` (share `CharacterBaseProps`):

| Prop | Type | Default |
|---|---|---|
| `poses` | `Record<string, Pose>` (from `definePoses`) | — |
| `cues` | `PoseCue[]` (`{ pose, at, durationInFrames? }`) | — |
| `pose` | pose name | bind pose (as drawn) |
| `transition` | `SpringConfig` | `{ mass: 1, stiffness: 170, damping: 26 }` (~0.4s, no overshoot) |
| `idle` | `boolean \| IdleTuning` | `true` |
| `palette` | `Partial<BeanPalette \| StickPalette>` | character defaults |
| `sockets` | socket-name → `ReactNode` (`null` hides a default) | — |
| `size` | `number` (px height) | `320` |
| `seed` | `string \| number` | the character name |

- Build custom rigs directly from `<Rig>` + `<Bone name pivot rotate dx dy breathe>` + `<Socket name x y>`; `useRigIdle()` exposes the idle channels for custom faces. Pose math is also available headless: `definePoses`, `resolvePoseAt`, `idleAt` / `breatheAt` / `blinkAt` / `dartAt`.
- Mouth sockets are a 100×60 box matching `<LipSync>` — `sockets={{ mouth: <LipSync track={t} width={100} /> }}` drops in aligned.
- `<Rig>` scales its drawing via the SVG viewBox — safe for the vector characters, but if you mount live SVG `<text>` in a socket, render at the natural viewBox size (no fractional viewBox scale on text).

### Flipbook — `<Flipbook>`

Numbered-still image-sequence player: the pragmatic character path (draw the frames in Procreate/Clip Studio, composite here). All stills load **and decode** behind one `delayRender` barrier, so a chunk cold-mounting mid-play captures the identical bitmap.

```tsx
import { Flipbook, flipbookFrames } from '@motioncore/motion-kernel';

<Flipbook frames={flipbookFrames('chars/walk/walk_%04d.png', 8)} holdFrames={3} />
```

| Prop | Type | Default |
|---|---|---|
| `frames` *(req)* | `string[]` (usually from `flipbookFrames`) | — |
| `holdFrames` | `number` (comp frames per still — 2 = on twos, 3 = on threes) | `2` |
| `mode` | `'once' \| 'loop' \| 'pingpong'` | `'loop'` |
| `at` | `number` | `0` |
| `fit` | `'contain' \| 'cover'` | `'contain'` |
| `width` / `height` | `number` (px) | fills parent |

`flipbookFrames(pattern, count, start?)` expands a `%04d` / `%d` / `{n}` pattern through `staticFile()` (`start` default `1`). Bitmaps may be moved/scaled freely — the no-scale rule only protects live text.

### Path-following — `<FollowPath>`, `<MotionTrail>`

Carries children along an SVG path `d` at **uniform (arc-length) speed**, optionally rotating to face the tangent — the map-marker / paper-plane / whiteboard-hand primitive. All closed-form math on the `d` string (no `getTotalLength()`). **Must render inside an `<svg>`** (it emits a `<g>`).

```tsx
<svg viewBox="0 0 800 450">
  <FollowPath d="M40,400 C200,80 600,80 760,400" durationInFrames={90} showPath>
    <path d={planeD} fill={tokens.palette.paper} />
  </FollowPath>
</svg>
```

| Prop | Type | Default |
|---|---|---|
| `d` *(req)* | `string` (SVG path) | — |
| `progress` | `number` (0–1, overrides frame timing) | — |
| `at` | `number` | `0` |
| `durationInFrames` | `number` | `60` |
| `ease` | `'linear' \| 'inOut' \| 'out'` | `'inOut'` |
| `orient` | `boolean` (face the tangent) | `true` |
| `offsetDeg` | `number` | `0` |
| `showPath` | `boolean` | `false` |

- `<MotionTrail>` shares the exact `d`/`progress` semantics and stamps ghost afterimages behind the leader: `copies` (default `5`), `trailLength` (fraction of path length, default `0.12`), `opacityDecay` (default `0.55`). Also `<svg>`-only.
- Headless helpers: `createPathSampler(d)` (build once, reuse — `sampler.length`, `sampler.pointAt(t) → {x, y, angle}`) and `pointOnPath(d, t)` for a one-off sample.

### Outlined text — `<TextOutline>`, `<ScalePop>`, `<ChromeText>`, `<OutlineWriteOn>`

These convert text to **SVG path geometry** via opentype.js against your self-hosted `loadFont` file. The point: outlined glyphs are geometry, not live text, so they are **exempt from the no-text-scale rule** — they can sit under scaling cameras, parallax rigs, and spring pops where live text would break chunk continuity. Font source must be a `staticFile()` path or data URI in **TTF/OTF/WOFF** (not WOFF2; remote http(s) URLs throw). A `delayRender` barrier holds until the font is parsed.

```tsx
<TextOutline text="ZOOM SAFE" fontSource={staticFile('fonts/inter-bold.ttf')} fontSize={96} />
<ScalePop text="boing!" fontSource={staticFile('fonts/inter-black.ttf')} fontSize={120} at={12} />
```

`<TextOutline>` (base):

| Prop | Type | Default |
|---|---|---|
| `text` / `fontSource` *(req)* | `string` / `string` | — |
| `fontSize` | `number` (px em) | `tokens.typeScale.headline` (44) |
| `letterSpacing` | `number` (px) | `0` |
| `fill` | `string` | `tokens.palette.ink` |
| `stroke` / `strokeWidth` | `string` / `number` | `'none'` / `0` |
| `at` | `number` | `0` |

- **`<ScalePop>`** — the Bill Wurtz spring-overshoot "boing" (`fill` default `tokens.palette.accent`; `from` start scale `0`; optional `rotateDeg`, `config`, `sfx`). Scale is applied to an SVG `<g>` — allowed, because these are outlines, not live text.
- **`<ChromeText>`** — premium extruded/beveled type treatment (`fontSize` default `tokens.typeScale.hero` (76); `colors` face ramp, `outline`, `depth`).
- **`<OutlineWriteOn>`** — per-glyph handwriting stroke-on (`strokeWidth` default `2`, `drawInFrames` `12`, `fillInFrames` `8`, `framesPerEm` `6`).
- Reach for the `useTextOutline({ text, fontSource, fontSize, letterSpacing })` hook to lay glyph geometry out yourself.

> **Determinism call-out:** `<TextOutline>` / `<ScalePop>` / `<ChromeText>` may scale — the glyph/vector **geometry** is chunk-safe. The rule that stays hard is *fractional `transform:scale()` on **live** text* (HTML text or SVG `<text>`); that's exactly what these components exist to sidestep.

### Whiteboard — `<SketchReveal>`, `<DrawingHand>`, `<WipeAway>`

The RSA-Animate / VideoScribe draw-on. `<SketchReveal>` distributes one eased master progress across N ordered strokes (proportional to arc length → constant pen speed); `<DrawingHand>` glues a hand-with-marker sprite to the live drawing head; `<WipeAway>` erases a finished panel with a clip-rect sweep. `<DrawingHand>` and `<WipeAway>` are `<svg>`-only (they emit `<g>`s); `<SketchReveal>` renders its own `<svg>` unless `asGroup`.

```tsx
<svg viewBox="0 0 800 450">
  <SketchReveal asGroup paths={strokes} at={10} durationInFrames={120} />
  <DrawingHand paths={strokes} at={10} durationInFrames={120} />
</svg>
```

`<SketchReveal>`:

| Prop | Type | Default |
|---|---|---|
| `paths` *(req)* | `Array<string \| { d, stroke?, strokeWidth?, fill? }>` | — |
| `at` | `number` | `0` |
| `durationInFrames` | `number` | `90` |
| `ease` | `'linear' \| 'inOut' \| 'out'` | `'inOut'` |
| `stroke` / `strokeWidth` | `string` / `number` | `tokens.palette.ink` / `3` |
| `fillAfter` / `fillInFrames` | `boolean` / `number` | `false` / `10` |
| `staggerOverlap` | `number` (0–1) | `0` |
| `hopFrames` | `number` (pen-travel gap) | `6` |
| `asGroup` | `boolean` | `false` |
| `viewBox` | `string` | `'0 0 800 450'` |

Pair `<DrawingHand>` with the **same** `paths` and timing props (`at`/`durationInFrames`/`ease`/`staggerOverlap`/`hopFrames`); its own props: `size` (default `120`), `angleDeg` (`0`), `entryInFrames` / `exitInFrames` (`12`), optional `href` raster hand + `hrefTip`. `<WipeAway at durationInFrames direction hand>` sweeps `'right'` by default over `18` frames; `hand` shows a felt-eraser sprite.

### Particles — `<ParticleField>`, `<Emitter>`, `<Swarm>`

Ambient/continuous particles, all closed-form (no simulation state to desync). `<ParticleField>` is a full-frame drift of motes; `<Emitter>` is a point-source cone (smoke, sparks) on an analytic drag trajectory; `<Swarm>` is a seeded boids flock precomputed into a frame-indexed lookup table.

```tsx
<ParticleField direction="up" shape="spark" color={['#ffb454', '#ff7a3d']} />
<Emitter origin={[520, 340]} rate={8} speed={90} gravity={-30} grow={2.2} color="#9aa3b2" />
```

| Component | Key props (defaults) |
|---|---|
| **`<ParticleField>`** | `count` `24`, `direction` `'drift'` (`'up'`/`'down'`), `speed` `60`, `gravity` `0`, `sway` `14`, `lifeRange` `[90,180]`, `sizeRange` `[2,5]`, `shape` `'dot'` (`'spark'` or render prop), `color` `tokens.palette.accentSoft`, `prewarm` `true` |
| **`<Emitter>`** | `angleDeg` `-90`, `spreadDeg` `30`, `rate` `12`/s, `speed` `180`, `gravity` `0`, `drag` `1.2` (1/s), `grow` `1.6`, `lifeRange` `[45,90]`, `prewarm` `false` |
| **`<Swarm>`** | `durationInFrames` *(req — sizes the table)*, `count` `18` (keep ≲ 60), `speed` `150`, `perception` `140`, `bounds`, `weights`, `render` |

### Impact kit — `shake()`, `<SpeedLines>`, `<MotionTrail>`

The anime hit vocabulary. `shake(frame, opts)` returns a per-frame `{ dx, dy, rotateDeg }` decaying judder — feed it into an **SVG `<g transform>` or a bitmap container** (never a decorated HTML box, which drifts ±1 AA pixel). `<SpeedLines>` is the manga stroke burst. (`<MotionTrail>` is documented under path-following above.)

```tsx
const { dx, dy, rotateDeg } = shake(frame, { at: 30, amplitude: 16 });
<g transform={`translate(${dx} ${dy}) rotate(${rotateDeg})`}>…</g>
```

- `shake` options: `at` `0`, `durationInFrames` `20`, `amplitude` `12` px, `frequency` `0.3` cyc/frame, `decay` `4`.
- `<SpeedLines>`: `count` `14`, `innerRadius` `90`, `outerRadius` `300`, `thickness` `10`, `holdFrames` `2`, `angleDeg` (unset = radial; set = directional), `color` `tokens.palette.ink`, optional `sfx`.

### Structure kit — `<CutList>`, `<MorphGroup>`, `<ZoomPortal>`, `<ArchivalStack>`, `<LineBoil>`

- **`<CutList cuts before?>`** — frame-indexed hard-cut switcher for 400-cut densities; renders only the active cut (binary search, `cuts` strictly increasing on `at`). `cutsFromTranscript(words, { fps, groupBy?, minCutFrames?, maxCutFrames? })` (defaults `'clause'` / `8` / `150`) turns transcript word timings into cut points; `poseTrack(events, fps)` maps the same shape onto `<Rig>` cues.
- **`<MorphGroup paths>`** — multi-subpath icon/glyph morph (fixes MorphPath's "mushy for disjoint glyphs"): `stepFrames` `20`, `holdFrames` `12`, `viewBox` `'0 0 24 24'`, `fill` `tokens.palette.accent`, `fillRule` `'evenodd'`, `samples` `128`.
- **`<ArchivalStack items>`** — the Vox / Johnny Harris paper collage; photos deal in with a spring settle, torn-edged and taped (SVG-internal `feDropShadow`, not a moving HTML box). `staggerFrames` `8`, `itemWidth`/`itemHeight` `420`/`300`, `scatter` `44`, `tape` `true`; `<TapeStrip>` is the standalone accent.
- **`<LineBoil>`** — hand-drawn "line boil" wobble via `feTurbulence` displacement, boiled on threes: `amount` `2.5`, `holdFrames` `3`, `frequency` `0.02`. `<svg>`-only.
- **`<ZoomPortal stages>`** — staged-LOD continuous dive (`durationInFrames` `150`, `handoff` `0.5`, `center`, `viewBox` `'0 0 1280 720'`); each stage declares the master-zoom `scale` at which it reads 1:1.

> **Determinism call-out:** `<LineBoil>` and `<ZoomPortal>` take **SVG children only — no live text.** Every layer of a `<ZoomPortal>` rides a fractional scale every frame; filtering/scaling glyph rasters breaks chunk continuity. For labels that must survive the zoom or the boil, convert them to geometry first with `<TextOutline>` and pass the resulting paths. (`<MorphGroup>` and `<ArchivalStack>` scale vector/bitmap geometry, which is safe.)

### Visualizers — `<SpectrumBars>`, `<WaveformLine>`, `<PulseRing>`

Zero-config premium skins over the same offline audio analysis as `<AudioReactive>` (one shared decode + feature pass per `src`, behind the render barrier; a decode failure degrades to silence). All pure SVG.

```tsx
<SpectrumBars src={staticFile('track.wav')} />
<PulseRing src={staticFile('track.wav')} />
```

| Component | Key props (defaults) |
|---|---|
| **`<SpectrumBars>`** | `bars` `16`, `width` `640`, `height` `180`, `gap` `4`, `fill`/`fillEnd` `accent`/`accentSoft`, `mirror` `true` |
| **`<WaveformLine>`** | `windowInFrames` `48` (centered on the current frame), `width` `640`, `height` `120`, `strokeWidth` `3`, `mirror` `true` |
| **`<PulseRing>`** | `rings` `3`, `size` `240`, `decayFrames` `12`, `gain` `0.45`, `color` `accent` |

The `useAudioFeatures(src, { startFrom?, bands? })` hook returns the **whole** per-frame feature table (for windows/scrubbing), the substrate all three share.

---

## 6. Custom animation: `useSeekedTimeline`

When you need motion the kernel doesn't ship, build it on the same primitive every kernel component uses: a paused GSAP timeline **seeked** to the current frame. Seeking is path-independent, so frame _N_ always looks identical.

```tsx
import { useRef } from 'react';
import { useSeekedTimeline } from '@motioncore/motion-kernel';

function Swoosh() {
  const ref = useRef<HTMLDivElement>(null);
  useSeekedTimeline((tl) => {
    tl.set(ref.current, { x: -200, opacity: 0 })
      .to(ref.current, { x: 0, opacity: 1, duration: 0.6, ease: 'power3.out' });
  }, []);
  return <div ref={ref}>I slide in deterministically.</div>;
}
```

**Authoring rules** (so renders stay byte-identical):

- Use `set()` + `to()` — **avoid `from()`** (its implicit start-state can race the seek).
- **No** `repeatRefresh`, GSAP `random()`, or `yoyoEase` — they introduce time- or call-order-dependence.
- Drive everything from timeline position; never read `Date.now()`/`performance.now()`.

---

## 7. Math, maps & media packages

Beyond the motion kernel, three optional packages cover the explainer-video genres: **`@motioncore/math`** (the 3Blue1Brown layer), the **`@motioncore/maps`** additions (rotating globe + flow maps), and the **`@motioncore/media`** `<OffthreadVideo>` additions (chroma-key, alpha, speed ramps). Everything here is frame-pure like the rest of the framework.

### `@motioncore/math` — the 3Blue1Brown layer

Typesets TeX as **inline SVG path geometry** (MathJax tex-svg, synchronous), so equations paint byte-identically and — being geometry, not live text — may translate and scale freely under cameras. Plus Manim-style matched-glyph morphs, warpable coordinate planes, and RK4 streamline fields.

```tsx
import { Tex, TexTransform, Axes, NumberPlane, usePlane, VectorField } from '@motioncore/math';

<Tex tex="e^{i\\pi} + 1 = 0" />
<TexTransform from="a^2 + b^2" to="c^2" durationInFrames={30} />
```

| Component | What it does | Key props (defaults) |
|---|---|---|
| `<Tex>` | Typeset one formula | `tex` *(req)*, `fontSize` `48`, `color` `'#e8ebff'`, `fadeInFrames` `8`, `display` `true` |
| `<TexTransform>` | Manim `TransformMatchingTex` morph — shared glyphs slide, the rest crossfade | `from` / `to` *(req)*, `durationInFrames` `30`, `fontSize` `48` |
| `<Axes>` | Draw-on coordinate axes with ticks/labels/arrows | `xRange` `[-5,5,1]`, `yRange` `[-3,3,1]`, `padding` `48`, `drawInFrames` `20` |
| `<NumberPlane>` | Full-bleed grid with a per-frame linear warp (the linear-transformation scene) | `xRange` `[-8,8,1]`, `yRange` `[-4.5,4.5,1]`, `matrix` (const or keyframed `[[a,b],[c,d]]`), `samples` `64` |
| `<VectorField>` | Seeded RK4 streamlines with a flowing dash | `f` *(req)*, `xRange` `[-5,5]`, `yRange` `[-3,3]`, `streamlines` `24`, `steps` `60`, `stepSize` `0.05` |

- `usePlane()` inside `<Axes>` / `<NumberPlane>` maps math coordinates to px (`toPx(x, y)`), warp applied — for drawing your own SVG in plane space.
- **Bundle cost:** the MathJax font data adds ~2.6 MB to the browser bundle; import `@motioncore/math` only in compositions that use it.
- **Font coverage:** glyphs outside the TeX font (CJK, emoji) fall back to unstyled text. Tick labels are real SVG `<text>` that is positioned but **never scaled** (the warp moves label anchors, not glyphs).
- Invalid TeX renders a visible error box and warns — it never throws mid-render.

### `@motioncore/maps` additions — rotating globe & flow maps

The `<GeoMap>` family gained a native globe and overlay toolkit:

- **`projection="orthographic"`** — the rotating globe (`geoOrthographic().clipAngle(90)`). Spin it with `<MapCamera>` `rotate` keyframes.
- **`<MapCamera>` `rotate` keyframes** — `rotate: [λ, φ]` or `[λ, φ, γ]` in degrees per keyframe, lerped between them; author a continuous spin monotonically (e.g. λ `0 → 360`). No effect on the composite `'albersUsa'`.
- **`projectionMorph={{ from, to, at, durationInFrames }}`** — unrolls the globe into a flat map (or back), interpolating the raw projection. Morphable: `mercator` / `naturalEarth` / `equalEarth` / `orthographic`; **`albersUsa` is unsupported** (composite, no raw form — throws).
- **`<FlowArrows flows>`** — tapered "X exports to Y" ribbons (`maxWidth` `16`, `color` `'#ffb454'`, `opacity` `0.85`, `arc` `true`, optional `drawOn`/`stagger`).
- **`<GeoImage bounds href>`** — a georeferenced raster glued to lng/lat bounds (`opacity` `1`, `at` `0`, `durationInFrames` `12`); an affine approximation under curved projections, so keep it to small extents / high zoom.
- **`<MapLegend colors domain>`** — a screen-space color-ramp legend (`position` `'bl'`, `title?`), entering by fade + rise only.
- **`useMap()`** — now exported. Returns `{ project, pathOf, width, height, features }`; `project(lnglat) → [x, y] | null` (`null` off-projection, e.g. the back hemisphere on the globe). This is the hook for building custom overlays — previously impossible from userland.

```tsx
import { GeoMap, MapCamera, FlowArrows, useMap } from '@motioncore/maps';

<GeoMap projection="orthographic" features={world}>
  <MapCamera keyframes={[{ at: 0, rotate: [0, -20] }, { at: 300, rotate: [360, -20] }]} />
  <FlowArrows flows={trade} drawOn={{ from: 60, frames: 40 }} />
</GeoMap>
```

### `@motioncore/media` — `<OffthreadVideo>` additions

`<OffthreadVideo>` gained three capabilities, all applied **inside the render-time ffmpeg extraction** — so they are **render-only: the Studio preview shows the clip unkeyed / unramped** (a plain `<video>`).

- **`chromaKey={{ color, similarity?, blend?, despill? }}`** — green/blue-screen removal, compositing the clip transparently over the layers below. `color` is `'#rrggbb'`; `similarity` `0.1`, `blend` `0.05`, `despill` `true`.
- **`transparent`** — preserve the source's own alpha (VP9/VP8-alpha `.webm`, ProRes 4444 `.mov`) without keying. Default: auto-true when `src` ends in `.webm`/`.mov`.
- **`timeRemap={(frame) => sourceFrame}`** — map the composition frame to an absolute source frame for speed ramps / freezes / ping-pong (overrides `startFrom`/`playbackRate`). It **must be a pure function of `frame`** — no `Date`/`random`/mutable state — because it re-executes independently in every render chunk; any impurity shows up as chunk-boundary flicker.

```tsx
<OffthreadVideo src={staticFile('presenter.mp4')} chromaKey={{ color: '#00ff00' }} />
<OffthreadVideo src={staticFile('broll/city.mp4')} timeRemap={(f) => (f < 30 ? f * 2 : 60 + (f - 30) * 0.5)} />
```

### `@motioncore/code` additions

`<CodeDiff>` gained `granularity` (`'token'`, the default magic-move where matched tokens slide, or `'line'` whole-line crossfade) and `focus` (1-based after-side line range(s) kept bright while others dim to `dimOpacity`, default `0.3`). `<Code>` gained `revealBy="char"` — a typewriter with a block cursor (`charsPerFrame` default `1.5`).

---

## 8. Fonts

Text rendering is the most common source of "looks different in the MP4." Use `loadFont` with **self-hosted** files and let it hold the render barrier:

```tsx
import { loadFont } from '@motioncore/motion-kernel';

await loadFont({
  family: 'Inter',
  source: `url(${staticFile('fonts/inter.woff2')})`,  // data: URI or public/ file — NOT a Google Fonts URL
  weight: 700,
});
```

| Option | Type | Default |
|---|---|---|
| `family` *(req)* | `string` | — |
| `source` *(req)* | `string` (CSS `src`) | — |
| `weight` | `string \| number` | `'400'` |
| `style` | `string` | `'normal'` |

In render mode `loadFont` takes a `delayRender` handle so capture waits until the font is ready (preventing preview-vs-render text drift); in Studio it loads without blocking. **Do not fetch Google Fonts at render time** — embed the file. Load only the weights you actually use.

---

## 9. Determinism & reproducibility

The whole framework rests on one invariant: **every frame is a pure function of the frame number, with zero reliance on elapsed wall-clock time.** Protect it and your render is reproducible and parallelizable; break it and parallel chunks diverge at their boundaries.

### Forbidden in compositions (lint-enforced)

Add `@motioncore/eslint-config` to your project and these become errors:

| Forbidden | Use instead |
|---|---|
| `Math.random()` | `random(seed)` |
| `Date.now()`, `new Date()`, `performance.now()` (in the render path) | the frame number |
| `setTimeout` / `setInterval` / `requestAnimationFrame` to drive animation | the frame number / `useSeekedTimeline` |
| raw CSS `@keyframes` / `animation:` for frame-exact motion | `useSeekedTimeline` |

The renderer additionally injects a **clock shim** (freezes `Date.now`/`performance.now` to a frame-derived value and neutralizes stray timers) and freezes WAAPI/CSS animations — defense in depth for third-party code.

### Parallelism is free and safe

```bash
motioncore render promo --concurrency 8
```

renders across 8 independent browser contexts and is **frame-identical** to `--concurrency 1`. The repo proves it on every change:

```bash
pnpm continuity   # asserts concurrency=1 and concurrency=8 produce identical frames
```

### The cross-OS caveat

The one variable you can't lint away is **host OS text antialiasing** (Windows ClearType vs Linux FreeType vs macOS CoreText). **Pin Linux** for byte-exact baselines and CI. Windows/macOS renders are correct and look great — they just won't be *pixel*-identical to a Linux render. (A Docker/WSL2 render path for byte-exact output on any host is on the [roadmap](./IMPROVEMENTS.md).)

---

## 10. Rendering

```bash
motioncore render <compositionId> [outputPath]
```

| Flag | Default | Purpose |
|---|---|---|
| `--entry <file>` | auto-detect | composition entry point |
| `--props <json\|file>` | `{}` | input props (JSON string or path to `.json`) |
| `--concurrency <n>` | CPU count | parallel render contexts |
| `--scale <n>` | `1` | device scale factor (`2` = retina) |
| `--image-format <fmt>` | `png` | `png` or `jpeg` |
| `--crf <n>` | `18` | h264 quality (lower = better; 18 ≈ visually lossless, delivery 18–28) |
| `--timeout <ms>` | `28000` | `delayRender` barrier per frame |
| `--capture-retries <n>` | `2` | transient-failure retries (recycles context) |
| `--public-dir <dir>` | `../public` | static assets directory |
| `--log <level>` / `--verbose` | — | structured diagnostics to stderr |

The output is a **color-correct, constant-frame-rate** MP4: `h264 (High) / yuv420p(tv, bt709)`, encoded with the exact ffmpeg color conversion + tagging that keeps an sRGB composition from coming out washed-out or green (see [SPEC Appendix A](./SPEC.md)). Verify CFR with `ffprobe -show_entries stream=r_frame_rate,avg_frame_rate,nb_frames out.mp4`.

**Data-driven renders** pass props in:

```bash
motioncore render listing out.mp4 --props ./data/123-main-st.json
```

```tsx
function Listing({ price, beds, photos }: ListingProps) { /* … */ }
registerComposition({ id: 'listing', component: Listing, defaultProps: { price: 0, beds: 0, photos: [] }, /* … */ });
```

---

## 11. Studio

```bash
motioncore studio            # http://127.0.0.1:5273
motioncore studio --port 4000 --entry src/index.tsx --open
```

Studio is a Vite dev server with a real-time React `<Player>`: scrubber, transport, in/out markers, a composition picker, and HMR. Editing a composition's source hot-reloads the preview (a scoped full reload that restores the current frame from `sessionStorage`, so the view snaps right back).

Studio runs in a **normal browser with real-time `rAF` time** — the one correct place for live playback. The deterministic clock shim is *not* active here, which is exactly why preview is smooth; the render path is where determinism is enforced.

---

## 12. Recipes

### Multi-scene film (the `lanari` pattern)

A reusable `Scene` = `KenBurnsImage` + scrim + a staggered lower-third, sequenced back-to-back. See [`examples/basic-promo/src/lanari.tsx`](./examples/basic-promo/src/lanari.tsx) — a 36-second cinematic film built from six scenes with only `KenBurnsImage`, `FadeIn`, and `PostProcessLayer` (plus two `interpolate()` fade-to-black bookends).

```tsx
function Scene({ src, focal, children }) {
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <KenBurnsImage src={src} durationInFrames={180} focalPoint={focal} />
      <div style={scrim} />
      <div style={lowerThird}>{children}</div>
    </div>
  );
}
// then: <Sequence from={0} durationInFrames={180}><Scene …>…</Scene></Sequence>, repeated.
```

### Rebrand by overriding tokens

The kernel's default accent is tech-purple. For a stone mountain guesthouse, `lanari.tsx` defines an earthy `brand` palette and serif stack and passes them as `style`/`color` — overriding defaults, not rewriting components. Same pattern for any brand.

### Data-driven / personalized at scale

Render once per row of data by varying `--props`:

```bash
for f in data/*.json; do
  motioncore render listing "out/$(basename "$f" .json).mp4" --props "$f"
done
```

### Localization

Pass `{ "lang": "el" }` (or a currency/timezone) in props and branch your copy. The composition is identical; only the data changes.

### Audio-reactive visualizer

`<AudioReactive>` + `bands.map(...)` for an EQ; gate the bars' height/glow on `b`. Full version in [`showcase.tsx`](./examples/basic-promo/src/showcase.tsx).

### Harris-style map flyover (pre-rendered plates)

The pragmatic path to the Johnny Harris / Vox 3D-globe flyover — no 3D engine in the composition, so determinism is free:

1. **Render the plate.** In [Google Earth Studio](https://earth.google.com/studio/) (free, browser-based), animate the camera move — orbit, dolly-in, reveal — at your composition's exact fps and resolution, and export the image sequence. Encode it to an mp4 (`ffmpeg -framerate 30 -i frame_%03d.jpeg -c:v libx264 -pix_fmt yuv420p plate.mp4`) and drop it under `public/plates/`.
2. **Track the features.** For each landmark you want to label, note its on-screen position at a handful of frames (Earth Studio's *Track Point* feature overlays exact coordinates; eyeballing 4–6 keyframes in the preview also works — the sampler smoothstep-eases between them).
3. **Composite deterministically.** `<Flyover>` plays the plate via `<OffthreadVideo>` (exact ffmpeg-extracted frames, byte-identical across chunks) and `<FlyoverLabel>` pins 2.5D labels to the tracked points with translate/opacity only — text never scales, so the chunk-continuity rule holds.

```tsx
import { Flyover, FlyoverLabel } from '@motioncore/media';

const acropolis = [
  { at: 0, x: 640, y: 520 },
  { at: 60, x: 588, y: 402 },
  { at: 120, x: 512, y: 300, opacity: 0 },  // fades as it drifts off-frame
];

<Flyover src={staticFile('plates/athens-orbit.mp4')}>
  <FlyoverLabel label="ACROPOLIS" track={acropolis} at={20} />
</Flyover>
```

The ambitious follow-up — a deterministic three.js globe rendered in-composition — is tracked in the roadmap (SPEC §2.4 v2 / P4.4); plates cover the editorial use case today.

---

## 13. Troubleshooting

> These cover the host-environment issues most likely to bite on first setup — **none are framework bugs**; on a clean Linux/CI box install→build→render works without them.

### Corporate TLS-inspecting proxy breaks binary downloads

`ffmpeg-static` / `chrome-headless-shell` downloads fail with `UNABLE_TO_VERIFY_LEAF_SIGNATURE` because Node's bundled CA store doesn't trust the proxy's interception cert (Windows itself does).

- **Chrome:** set `MOTIONCORE_CHROME` to an installed Chrome/Chromium to skip the download entirely.
- **ffmpeg:** fetch the binary manually with a tool that uses the OS trust store (e.g. PowerShell `Invoke-WebRequest`) and drop it at `node_modules/.pnpm/ffmpeg-static@*/node_modules/ffmpeg-static/ffmpeg.exe`.
- **Clean fix:** `export NODE_EXTRA_CA_CERTS=/path/to/corp-root-store.pem`.

### Chrome aborts on launch in CI or Docker (`Received signal 6` / SIGABRT)

Containers and CI runners (e.g. GitHub Actions) often restrict the user namespaces Chrome's sandbox needs, so it aborts the moment it launches. In a trusted environment, disable the sandbox via the extra-args hook:

```bash
export MOTIONCORE_CHROME_ARGS="--no-sandbox --disable-setuid-sandbox"
```

`MOTIONCORE_CHROME_ARGS` (space-separated) is appended to the Chromium launch flags. These are process-isolation flags — they don't change rendered pixels, so determinism is unaffected.

### `turbo` fails to launch (`exit 0xC0000135`)

A missing-DLL error (often a missing VC++ redistributable) on some Windows boxes. The root `build`/`typecheck` scripts already use `pnpm -r run …` instead of turbo; `pnpm build:turbo` remains for when turbo is healthy.

### Font `delayRender` timeout

If a render fails with `delayRender("Loading font …") was not cleared after 28000ms`: you're likely loading too many weights/subsets, or fetching from the network. Embed the exact weights you use as `public/` files or data URIs, and raise `--timeout` only as a last resort.

### Text looks different in the MP4 than in Studio

Expected across OSes (antialiasing) and a sign of an unloaded font. Self-host fonts via `loadFont` (so the barrier waits), and generate baselines on Linux.

### Text that must zoom or scale

Fractional `transform:scale()` on **live** text (HTML text or SVG `<text>`) re-rasterizes glyphs non-deterministically per browser context, so scaled text drifts between render chunks — the hard no-text-scale rule ([§9](#9-determinism--reproducibility)). Don't fight it: render the text as geometry with [`<TextOutline>`](#outlined-text--textoutline-scalepop-chrometext-outlinewriteon) (or `useTextOutline`). Outlined glyphs are SVG paths — exempt from the rule and crisp at any zoom — so they sit safely inside scaling cameras, `<ZoomPortal>`, parallax rigs, and spring pops.

### Blank / torn first frame

The kernel's asset components already hold the barrier; if you load images yourself, gate them with `delayRender`/`continueRender` so capture waits for first paint.

---

## 14. FAQ

**Is it really MIT?** Yes — the framework is MIT. GSAP (the kernel's animation engine) is bundled under its own license, which has been free for commercial use since April 2025; a code-driven renderer is squarely a permitted use.

**Do I need to know GSAP?** No. The kernel wraps it. You only touch GSAP easings/timelines if you write custom motion with `useSeekedTimeline`.

**Can I import video clips?** Yes — `<OffthreadVideo>` (in [`@motioncore/media`](#7-math-maps--media-packages)) extracts the exact source frame out-of-process via ffmpeg, so it's byte-identical across chunks, and it can chroma-key, preserve source alpha, and `timeRemap` speed-ramps. Alongside `<Audio>`, that covers frame-accurate video import.

**Windows or macOS for production renders?** Author anywhere; generate byte-exact baselines on **Linux**. A Docker/WSL2 render path is planned.

**How is this different from Remotion?** Same React model; different defaults and license. motioncore is MIT and ships a *premium-by-default* motion kernel, where Remotion gives you `interpolate()` and a blank canvas. See the [README comparison](./README.md#the-gap-no-one-fills).

---

*Found a gap or an error in this guide? It's a defect — open a PR. Next: the [roadmap](./IMPROVEMENTS.md).*
