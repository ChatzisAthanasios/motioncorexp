# Motioncore — The Complete Guide

A practical, example-driven manual: from your first frame to a color-correct, parallel, deterministic render. Every API here is real and current — cross-checked against the source in [`packages/`](./packages). For the *why* behind the architecture, see [SPEC.md](./SPEC.md); for what's coming, [IMPROVEMENTS.md](./IMPROVEMENTS.md).

## Contents

1. [The mental model](#1-the-mental-model)
2. [Setup](#2-setup)
3. [Your first composition](#3-your-first-composition)
4. [Core concepts](#4-core-concepts)
5. [The motion kernel](#5-the-motion-kernel)
6. [Custom animation: `useSeekedTimeline`](#6-custom-animation-useseekedtimeline)
7. [Fonts](#7-fonts)
8. [Determinism & reproducibility](#8-determinism--reproducibility)
9. [Rendering](#9-rendering)
10. [Studio](#10-studio)
11. [Recipes](#11-recipes)
12. [Troubleshooting](#12-troubleshooting)
13. [FAQ](#13-faq)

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

To produce a 1-second 30fps clip, the renderer calls your component 30 times with `frame = 0…29`, screenshots each, and ffmpeg stitches them. Because the output depends **only** on `frame`, the render is reproducible, parallelizable, and diffable. That single constraint — the [determinism contract](#8-determinism--reproducibility) — is what everything else protects.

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
- **For byte-exact output: Linux** (see [§8](#8-determinism--reproducibility)). Windows/macOS are fine for authoring and Studio.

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

## 7. Fonts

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

## 8. Determinism & reproducibility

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

## 9. Rendering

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

## 10. Studio

```bash
motioncore studio            # http://127.0.0.1:5273
motioncore studio --port 4000 --entry src/index.tsx --open
```

Studio is a Vite dev server with a real-time React `<Player>`: scrubber, transport, in/out markers, a composition picker, and HMR. Editing a composition's source hot-reloads the preview (a scoped full reload that restores the current frame from `sessionStorage`, so the view snaps right back).

Studio runs in a **normal browser with real-time `rAF` time** — the one correct place for live playback. The deterministic clock shim is *not* active here, which is exactly why preview is smooth; the render path is where determinism is enforced.

---

## 11. Recipes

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

## 12. Troubleshooting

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

### Blank / torn first frame

The kernel's asset components already hold the barrier; if you load images yourself, gate them with `delayRender`/`continueRender` so capture waits for first paint.

---

## 13. FAQ

**Is it really MIT?** Yes — the framework is MIT. GSAP (the kernel's animation engine) is bundled under its own license, which has been free for commercial use since April 2025; a code-driven renderer is squarely a permitted use.

**Do I need to know GSAP?** No. The kernel wraps it. You only touch GSAP easings/timelines if you write custom motion with `useSeekedTimeline`.

**Can I import video clips?** v1 ships `<Audio>` but not frame-accurate video import; an `OffthreadVideo`-style component (extract the exact frame out-of-process via ffmpeg) is on the [roadmap](./IMPROVEMENTS.md).

**Windows or macOS for production renders?** Author anywhere; generate byte-exact baselines on **Linux**. A Docker/WSL2 render path is planned.

**How is this different from Remotion?** Same React model; different defaults and license. motioncore is MIT and ships a *premium-by-default* motion kernel, where Remotion gives you `interpolate()` and a blank canvas. See the [README comparison](./README.md#the-gap-no-one-fills).

---

*Found a gap or an error in this guide? It's a defect — open a PR. Next: the [roadmap](./IMPROVEMENTS.md).*
