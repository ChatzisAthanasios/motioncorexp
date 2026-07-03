# Motioncore — Editorial & Multi-Layer Video Specification (v2)

> A phased build spec that extends [SPEC.md](./SPEC.md) (the v1 pipeline + motion kernel) into a **voiceover-driven, multi-layer editorial video engine** — the toolset for "all sorts of video," including Vox-style explainers, faceless short-form, personalized-at-scale, and AI-composited stacks.
>
> This document folds in web research (July 2026) on: the Vox/editorial house style and its VO-locked workflow; how people actually build with Remotion and HeyGen's HyperFrames; the caption/TTS/maps/data-viz/b-roll tooling stack; and the determinism constraints each imposes. Sections marked **[DECISION]** are load-bearing; **[OPEN]** needs a human call. Phase acceptance criteria mirror SPEC.md §15.
>
> Package scope: `@motioncore/*`. Prereq: v1 (Phases 0–4 in SPEC.md) is shipped.

---

## 1. Vision & the load-bearing principle

v1 proved motioncore can produce **premium promo video** from React. v2 makes it produce **editorial, multi-layer, script-driven video at scale** — the Vox/Johnny-Harris/Bloomberg register (maps, data viz, kinetic type, archival treatment, annotations, all cut to narration), the faceless/short-form register (VO + captions + b-roll, at volume), and the data-driven register (one composition → thousands of personalized variants).

**The single load-bearing finding from research:** editorial video is **edited to a locked voiceover**. The pro workflow is *script → record VO → animate on top, timed to the audio waveform* ([Vox essayist interview](https://www.filmindependent.org/blog/explainer-an-interview-with-vox-pop-video-essayist-estelle-caswell/); Kurzgesagt, Bloomberg graphics all identical). Therefore:

> **v2 design thesis (pin at the top of the audio layer):** the voiceover is the master clock. Composition length, scene timing, caption reveals, and on-screen callouts are all addressed **relative to the audio** — by seconds, by named cue, or by transcribed word — never by hand-counted magic frame numbers. Everything downstream is a pure function of `frame`, and `frame` is anchored to the VO.

motioncore is uniquely positioned: the v1 **determinism contract** (frame-purity, the `delayRender`/`continueRender` barrier, seeded `random`) is exactly what maps, charts, captions, and out-of-process video extraction need to render reproducibly — the thing that is *hard* in every other tool is already the foundation here.

### 1.1 The competitive wedge this locks in

- **Remotion** — same headless-Chrome model, but a *blank canvas*, **paid at 4+ employees**, and its editorial building blocks (captions, transitions, maps, charts, b-roll) are **fragmented across docs, paid templates, and community skills**.
- **HyperFrames** (HeyGen, Apache-2.0, "Write HTML. Render video. Built for agents.") — same determinism model, but rejects React for plain HTML. Documented weaknesses: **fiddly audio-sync** (reviewers route lip-sync/karaoke *away* to Remotion), **no component reuse / no type-safety** ("lints clean, renders wrong"), and no premium motion opinion.

**v2's bet:** ship the VO-first editorial kit **plus the b-roll + scale layer** as **one coherent, MIT, typed, premium-by-default core** with an agent-skills surface. That intersection is unoccupied.

---

## 2. Scope & phase overview

| Phase | Theme | Headline deliverables |
|---|---|---|
| **A** | **The VO & media spine** | Multi-track `<Audio>` + mux · `calculateMetadata` (VO drives duration) · cue markers + audio time · word-level captions (`<Captions>`, Whisper `/transcribe`) · **frame-accurate video import (`<OffthreadVideo>`) for stock/AI b-roll** |
| **B** | **The editorial kit** | `<TransitionSeries>` · kinetic typography (`KineticText`, `Highlighter`, `Callout`) · annotations (`DrawOn`, `Spotlight`, `PunchIn`) · lower-thirds/citations · **animated code (`<Code>`/`<CodeDiff>`)** |
| **C** | **Data & maps** | `@motioncore/maps` (d3-geo SVG + optional Mapbox) · `@motioncore/charts` (`BarChartRace`, `BigNumber`, animated bar/line/area) |
| **D** | **Agent-native & authoring** | `@motioncore/skills` (Claude Code/Cursor) · `create-motioncore` scaffold · template gallery · non-interactive CLI (`lint`/`validate`/`doctor`) |
| **E** | **Scale & automation** | Parameterized **batch/matrix render** (per-row · per-locale · per-aspect-ratio) · data-source adapters (CSV/Sheets/Airtable/feed) · **multi-aspect layout** · **still/OG-image export** · self-hosted **render HTTP API + webhooks** |

### 2.1 Use-case → phase coverage (what unlocks each target use case)

Explicit traceability from the target use cases to the phases that make them buildable:

| Target use case | Unlocked by |
|---|---|
| 🎯 Personalized / data-driven **at scale** | C (charts/maps) + **E (batch render · data adapters · API)** + A (`calculateMetadata`) |
| 🎯 Cinematic brand / promo films | A (multi-track audio) + B (transitions · type · grade · lower-thirds) |
| 🎯 Faceless / short-form **at volume** | A (captions · **video import**) + B + D (TTS · templates · skills) + **E (multi-aspect · batch)** |
| Automated dev / product marketing | **B (animated code)** + D (CI-safe CLI) + **E (still/OG export · render API)** |
| Localized video at scale | A (TTS · captions · number formatting) + **E (per-locale matrix render)** |
| Deterministic layer under an AI stack | **A (video import → composite AI b-roll)** + A (captions) + C (data/brand overlays) |

**In scope for v2:** everything above, self-hostable, MIT — including a self-hosted render HTTP API (Phase E). **Out of scope (separate tracks):** a *managed* cloud render farm (v3, SPEC.md §2.4); a visual timeline editor (GSAP-license-gated, SPEC.md §18); native TTS hosting (ship *adapters*, not a service).

---

## 3. Architectural decisions

### 3.1 [DECISION] The voiceover is the master clock; `calculateMetadata` sets duration from it
`registerComposition` gains an optional async `calculateMetadata(inputProps) => Partial<CompositionMeta>` that runs **once before render** (and in Studio on load), can fetch/measure assets, and returns resolved `durationInFrames`/dimensions/props. The canonical VO pattern:

```ts
registerComposition({
  id: 'explainer',
  component: Explainer,
  fps: 30, width: 1920, height: 1080,
  durationInFrames: 1,                         // placeholder; overridden below
  calculateMetadata: async ({ props }) => {
    const seconds = await getAudioDurationInSeconds(staticFile(props.voiceover));
    return { durationInFrames: Math.ceil(seconds * 30) };  // video length == VO length
  },
});
```

- Ships a browser-safe `getAudioDurationInSeconds(src)` in `core` (decode via `OfflineAudioContext`, reusing the deterministic decode path built for `AudioReactive`, SPEC.md §3.10). It must run in the `calculateMetadata` context, so it cannot depend on Node-only media parsing.
- The renderer calls `calculateMetadata` after bundling, before frame capture; the resolved meta flows into the render job (SPEC.md §14.3) so it stays a serializable unit — which is also what makes Phase E's batch render possible.

### 3.2 [DECISION] Cue markers + word-timing are the addressing layer
Hand-counting frames is the #1 authoring pain. v2 adds three ways to place things on the VO:
1. **Seconds** — `secondsToFrames(s)` / `useAudioTime()` (current time in seconds, `frame/fps`).
2. **Named cues** — a cue registry: `defineCues({ 'us-doubled': 12.4 })` → `cue('us-doubled')` resolves to a frame; `<RevealAt cue="us-doubled">` mounts there.
3. **Transcribed words** — a `Caption[]` track exposes per-word `fromMs/toMs` so kinetic text and callouts auto-sync to speech.

### 3.3 [DECISION] Captions: local Whisper.cpp `--dtw` as a pre-render step; a `Caption` interchange type
- `core` (browser-safe) owns the interchange type and pure helpers:
  ```ts
  interface Caption { text: string; startMs: number; endMs: number; timestampMs: number | null; confidence: number | null; }
  createTikTokStyleCaptions({ captions, combineTokensWithinMilliseconds }): TikTokPage[];
  parseSrt(s): Caption[];  serializeSrt(c): string;
  ```
- `@motioncore/captions` (new; **Node-only `/transcribe` subpath**) wraps Whisper.cpp: install/compile, run on a 16 kHz 16-bit WAV, pass `--dtw` for **word-level** tokens, emit `Caption[]` JSON into `public/<id>/captions.json`. An OpenAI-Whisper-API adapter is provided but documented with its 25 MB / ~13 min ceiling. Non-blocking: a transcription failure degrades to no captions.
- Animated components (`<Captions>`, `<TikTokCaptions>`) are frame-pure and read the JSON via `delayRender` on load.

### 3.4 [DECISION] Determinism guardrails extend to maps and charts
- **Maps (WebGL, Mapbox/MapLibre):** construct with `interactive:false` and `fadeDuration:0`; create in `useEffect`, hold a `delayRender` handle, `continueRender` only after `map.once('idle')` (tiles painted); drive the camera from `useCurrentFrame()`; render with CPU-GL flags (SPEC.md App. B) at `concurrency=1`.
- **Maps (SVG, d3-geo):** trivially deterministic — pure props → SVG. **This is the default backend.**
- **Charts:** `d3-scale`/`d3-shape` **for geometry math only**; render with React/SVG; animate strictly from `frame`. `d3.transition()`, `d3.select()`-driven animation, and CSS `@keyframes` are **forbidden** (wall clock → flicker) — extend the `@motioncore/eslint-config` rule (SPEC.md §4.5) to flag them.

### 3.5 [DECISION] Multi-track audio is mixed at encode, frame-accurately
`<Audio>` (a v1 stub) is finished as a *declaration* collected during a metadata pass; the renderer emits an audio manifest (src, startFrame, endFrame, volume envelope, playbackRate) into the render job; the encoder muxes with ffmpeg. Order is fixed: **trim → offset (`<Sequence>`/`startFrom`) → stretch (`playbackRate`)**; long VO (> 5 min) is re-encoded to **48 kHz CBR** to avoid drift. `volume` accepts `number | (frame) => number` for ducking music under narration.

> **Gotcha to encode in the API (from the field):** transitions overlap adjacent scenes, so audio nested inside transitioning scenes *stacks*. `<TransitionSeries>` scenes must expose an explicit `audioDelay`/offset so narration stays sequential. Covered by a test (§11).

### 3.6 [DECISION] Agent Skills are a first-class surface
Every hands-on review of HyperFrames and the Remotion 2026 relaunch credit an **agent-skills layer**, not the authoring format, for output quality. `@motioncore/skills` ships outcome-oriented skills (`/faceless-explainer`, `/product-launch`, `/data-recap`, `/map-explainer`) teaching the *plan → author → lint → preview → render* loop, installable into Claude Code / Cursor / Codex. **We do not chase the HTML-as-source model** — we close the LLM training-data gap with scaffolding (typed API + skills + worked examples + tight lint), keeping React's correctness and the premium kernel.

### 3.7 [DECISION] Package boundaries (extends SPEC.md §3.8)
New heavy dependencies (d3-geo, mapbox-gl, whisper, shiki) are isolated in **opt-in packages** so `core`/`motion-kernel` stay lean. Boundary invariants unchanged: `core` → React only; `motion-kernel` → `core` + gsap; new editorial packages → `core` (+ their own libs); nothing depends on `renderer`/`cli` except `cli`/`server`.

### 3.8 [DECISION] Video import is frame-accurate and out-of-process — the seam for AI b-roll
HTML `<video>` is **not** frame-accurate (seek imprecision → flicker), so it cannot be screenshotted deterministically. `<OffthreadVideo>` (SPEC.md §13.5) instead extracts the **exact** source frame out-of-process via ffmpeg during render and presents it as a still; Studio uses a normal `<video>` for smooth preview. This is the mechanism that lets a composition **composite AI-generated clips (Runway/Veo/HeyGen) and stock footage as deterministic layers** under code-controlled captions/data/brand — i.e. "own the parts AI gets wrong." Required by the faceless/short-form and AI-stack use cases; without it, those are unbuildable, which is why it is promoted into the Phase A spine rather than deferred.

### 3.9 [DECISION] A render is a parameterized batch unit — one composition, many outputs
The render job is already a serializable unit (SPEC.md §14.3). v2 makes "render at scale" first-class: a **batch/matrix runner** renders one composition once per **data row** (personalization), per **locale**, and/or per **aspect ratio** (`16:9`/`9:16`/`1:1`), reusing the v1 multi-context parallel renderer. Compositions adapt to aspect via `useVideoConfig()`. Data-source adapters resolve rows → `inputProps`. Because you own the compute, marginal cost ≈ zero and there is **no per-render fee** — the wedge vs Remotion/SaaS. This turns the three 🎯 "at scale" use cases from *possible* into *one command*.

---

## 4. Package plan

| Package | New/extended | Adds | Depends on | Notes |
|---|---|---|---|---|
| `@motioncore/core` | extended | `calculateMetadata`, `getAudioDurationInSeconds`, cue registry, `useAudioTime`, finished `<Audio>`, `Caption` type + `createTikTokStyleCaptions`/`parseSrt` | react | all browser-safe |
| `@motioncore/motion-kernel` | extended | kinetic type, `Highlighter`, annotations, lower-thirds, `PostProcessLayer` v2 (letterbox/LUT/CA) | core, gsap | premium-by-default |
| `@motioncore/media` | **new** | `<OffthreadVideo>`/`<AIClip>`, stock/AI connectors (Pexels/Pixabay/Runway → local) | core | b-roll compositing (renderer does extraction) |
| `@motioncore/transitions` | **new** | `<TransitionSeries>`, presentations, timings | core | opt-in |
| `@motioncore/captions` | **new** | `<Captions>`/`<TikTokCaptions>`; Node-only `/transcribe` (Whisper.cpp) | core, react | render browser-safe; transcribe Node |
| `@motioncore/code` | **new** | `<Code>`, `<CodeDiff>` (Shiki token morph, frame-driven) | core, shiki | dev-marketing / code-video |
| `@motioncore/maps` | **new** | `<GeoMap>` (d3-geo default, Mapbox backend), `<Route>`, `<Pin>`, `<Choropleth>`, `<MapCamera>` | core, d3-geo, topojson-client, (mapbox-gl opt) | SVG default |
| `@motioncore/charts` | **new** | `<BarChart>`, `<LineChart>`, `<AreaChart>`, `<BarChartRace>`, `<BigNumber>`, `<ComparisonBars>`, `<Timeline>` | core, d3-scale, d3-shape | d3-for-math only |
| `@motioncore/tts` | **new** | Node adapters: ElevenLabs, OpenAI, PlayHT → WAV + `Caption[]` | node | build-time; keys via `.env` |
| `@motioncore/data` | **new** | CSV/JSON/Sheets/Airtable → rows → `inputProps` | node | powers batch render |
| `@motioncore/server` | **new** | render HTTP API (`POST /render`) + webhooks; batch/matrix runner | core, renderer, encoder | self-hosted; MIT (the SaaS wedge) |
| `@motioncore/skills` | **new** | agent skill files + `install` | — | Claude Code/Cursor/Codex |
| `create-motioncore` | **new** | `npx` scaffold | — | templates from the gallery |
| `@motioncore/cli` | extended | `transcribe`, `tts`, `lint`, `validate`, `doctor`, `--dry-run`, **`still`, `render --matrix/--aspect/--data`** | + captions, tts, media, data | non-interactive/agent-safe |
| `@motioncore/renderer` | extended | out-of-process ffmpeg frame extraction for `<OffthreadVideo>`; matrix/aspect/still support | — | frame-accurate video import |
| `@motioncore/encoder` | extended | multi-track audio mux, 48 kHz path | — | frame-accurate |

---

## 5. Phase A — The VO & media spine

*Goal: the voiceover becomes the timeline, and real/AI footage can be composited deterministically. Nothing else in v2 is authorable without this.*

### A.1 Multi-track `<Audio>` + encode mux (`core` + `encoder`)
```tsx
<Audio src={staticFile('vo.mp3')} />                                  {/* narration; sets the clock */}
<Audio src={staticFile('music.mp3')} volume={(f) => duckUnderVO(f)} /> {/* bed, ducked */}
<Sequence from={cue('whoosh')}><Audio src={staticFile('sfx/whoosh.wav')} /></Sequence>
```
Props: `src` (req), `startFrom`, `endAt`, `volume: number | (frame)=>number`, `playbackRate`, `loop`, `muted`. Collected → audio manifest → ffmpeg mux (§3.5).

### A.2 `calculateMetadata` (`core` + `renderer`)
API and flow per §3.1. `getAudioDurationInSeconds(src)` decodes via `OfflineAudioContext`. Studio calls it on load; renderer calls it post-bundle. Test: `durationInFrames === ceil(voSeconds*fps)`.

### A.3 Cue markers + audio time (`core`)
```ts
defineCues({ 'us-doubled': 12.4, 'cut-to-map': 18.0 });   // seconds
const t = useAudioTime();          // current time in seconds
cue('us-doubled');                 // → frame number
<RevealAt cue="cut-to-map"> … </RevealAt>   // sugar over <Sequence from={cue(...)}>
```

### A.4 Captions (`captions` + `core`)
- Node: `motioncore transcribe public/vo.mp3 --model base.en --words` → `public/<id>/captions.json` (Whisper.cpp `--dtw`, §3.3).
- Render:
  ```tsx
  <TikTokCaptions src={staticFile('explainer/captions.json')} combineWithinMs={400}
    activeStyle={{ color: tokens.palette.accent }} />
  ```
- `combineWithinMs` low (200–500) = word-by-word; high (1200–2000) = phrases. Tokens carry prefixed whitespace rendered `white-space: pre` (research gotcha). Premium-by-default styling (weight pop + subtle spring on the active word).

### A.5 Frame-accurate video import (`media` + `renderer`)
```tsx
<OffthreadVideo src={staticFile('broll/city.mp4')} startFrom={30} />
<AIClip src={staticFile('broll/runway-01.mp4')} />   {/* semantic alias for AI-generated b-roll */}
```
Per §3.8: the renderer extracts the exact source frame out-of-process via ffmpeg and holds a `delayRender` handle until it is ready; Studio previews with `<video>`. Deterministic (exact frame, not a live seek). Stock/AI connectors (`@motioncore/media`, Node) fetch Pexels/Pixabay/Runway assets to `public/` so they resolve via `staticFile()` (Pixabay forbids hotlinking → always download-to-local).

**Phase A acceptance:** an `explainer` composition with (a) a VO whose length sets `durationInFrames`, (b) a ducked music bed, (c) auto-generated word-level TikTok captions synced to the VO, (d) one element revealed on a named cue, and **(e) a stock/AI b-roll clip composited under the captions** — renders to a color-correct MP4 and is frame-identical at `concurrency` 1 vs 8 (`pnpm continuity`).

---

## 6. Phase B — The editorial kit

### B.1 `@motioncore/transitions`
```tsx
<TransitionSeries>
  <TransitionSeries.Scene durationInFrames={120} audioDelay={0}> … </TransitionSeries.Scene>
  <TransitionSeries.Transition timing={springTiming({ damping: 200 })} present={whipPan('left')} />
  <TransitionSeries.Scene durationInFrames={150} audioDelay={90}> … </TransitionSeries.Scene>
</TransitionSeries>
```
- Presentations: `fade`, `slide(dir)`, `wipe(shape,dir)`, `clockWipe`, `whipPan(dir)` (directional motion-blur + slide, matched in/out), `morph`. Timings: `linearTiming`, `springTiming`.
- **Encodes the overlap→duration-shrink and audio-stacking gotcha (§3.5):** `audioDelay` per scene keeps VO sequential; total duration accounts for overlap (`a + b − overlap`).
- Also `<CameraTrack>` (a persistent virtual-camera transform continuing across cuts — the Vox continuous-move signature).

### B.2 Kinetic typography (`motion-kernel`)
```tsx
<KineticText words={caption.tokens} stagger={2} y={18} />   {/* word-by-word from word-timing */}
<Highlighter color={tokens.palette.mint}>key phrase</Highlighter>   {/* the Vox marker-swipe */}
<Emphasis at={cue('doubled')}>doubled</Emphasis>
<Callout>…</Callout>  <QuoteCard cite="NYT, 2025">…</QuoteCard>
```
- `Highlighter`: an animated brush/rounded-rect mask, width 0→100% swipe-on — the literal Vox signature. Optional `stepFps={12}` modifier quantizes `frame` for the Vox hand-made stutter (fully deterministic).

### B.3 Annotations (`motion-kernel`)
`<DrawOn shape="circle|arrow|underline|bracket">` (SVG `stroke-dashoffset` draw-on, deterministic hand-drawn jitter) · `<Spotlight>` (dim frame + animated cut-out) · `<PunchIn>` (scale+focal zoom-to-detail) · `<BlurToFocus>`. All accept `at={cue|frame}`.

### B.4 Lower-thirds & citations (`motion-kernel`)
`<LowerThird name subtitle>` · `<SourceCard>` ("Source: …", corner-anchored, fades in with its graphic) · `<Chyron>`. Share house-style tokens with the type system.

### B.5 Animated code (`@motioncore/code`)
```tsx
<Code lang="tsx" at={cue('step-1')} revealBy="char" cursor>{step1}</Code>   {/* 'line' | 'char' typewriter + block cursor | 'none' */}
<CodeDiff lang="tsx" before={step1} after={step2} at={cue('change')} />  {/* Shiki magic-move token morph (granularity="token" default) */}
<Code focus={[2, 4]} focusAt={cue('zoom')}>{step2}</Code>                {/* dim all but lines 2–4 to 0.3 (opacity-only) */}
```
Frame-driven line/char/token reveal and before→after token-morph diffs (Shiki): matched tokens slide from their old (row, column) to the new one — pure column×`ch` arithmetic on the monospace grid, no DOM measurement — while removed/added tokens crossfade in place (`granularity="line"` keeps the whole-line crossfade). Both components take `focus` line-range dimming. Premium theme by default. Serves changelog/release trailers, feature demos, and code walkthroughs (the dev-marketing use case, and the Fireship-style genre).

**Phase B acceptance:** a scene that whip-pans between two shots, reveals a word-by-word title with a Highlighter on a key phrase, draws a hand-drawn circle + punches in on a detail on cue, animates a code diff, and shows a source card — deterministic, no raw `interpolate()` required for any of it.

---

## 7. Phase C — Data & maps

### C.1 `@motioncore/maps`
```tsx
<GeoMap projection="mercator" backend="svg">     {/* d3-geo SVG default; backend="mapbox" for fly-overs */}
  <Choropleth data={byCountry} scale="sequential" />
  <GeoHighlight geo="FR" at={cue('france')} />
  <Route from={[2.35,48.85]} to={[-74,40.7]} arc drawOn={{ from: cue('route'), frames: 45 }} />
  <Pin at={cue('paris')} lnglat={[2.35,48.85]} label="Paris" />
  <MapCamera keyframes={[{ at: 0, center:[10,50], zoom:3 }, { at: cue('zoom'), center:[2.35,48.85], zoom:6 }]} />
</GeoMap>
```
- **SVG/d3-geo is the default** (deterministic, cheap, covers most editorial map moments). `backend="mapbox"` uses MapLibre/Mapbox GL with §3.4 determinism gating for photoreal fly-overs. `Route` draws via `stroke-dashoffset` (SVG) or Turf great-circle (GL).

### C.2 `@motioncore/charts`
```tsx
<BarChartRace data={rows} dateKey="year" valueKey="value" topN={10} />
<BigNumber from={0} to={40_000} format={usd} label="rendered last month" />
<BarChart data={…} animateIn="grow" />   <LineChart data={…} drawOn />   <AreaChart … />
<ComparisonBars a={…} b={…} />   <Timeline events={…} />
```
- All geometry from `d3-scale`/`d3-shape`; all motion from `frame` (§3.4). `BigNumber` extends v1 `AnimatedCounter` with formatting/label (locale-aware — the localization hook). `BarChartRace` interpolates rank + value between date-keyed snapshots with rank-position tweening.

**Phase C acceptance:** a data-recap composition renders a bar-chart-race, a big-number takeaway, and an animated choropleth map with a drawn-on route, all synced to VO cues, frame-identical across concurrency.

---

## 8. Phase D — Agent-native & authoring

### D.1 `@motioncore/skills`
Outcome skills (`/faceless-explainer`, `/product-launch`, `/data-recap`, `/map-explainer`, `/motion-graphics`, `/audiogram`) + a router `/motioncore`. Each teaches the gated loop and the determinism rules. `npx @motioncore/skills add --all`. Eval the component API + skills across models (incl. a cheap/fast one) and tighten where they fail (the HyperFrames lesson).

### D.2 `create-motioncore`
`npx create-motioncore@latest my-video --template faceless-explainer`. Scaffolds entry, `public/`, the determinism eslint preset, and a `voiceover-config.ts` scene manifest (single source of truth for text + durations + audio refs, §3.5).

### D.3 Template gallery
Ship (and open-source as clonable docs — the HyperFrames credibility move): **faceless-explainer** (VO + captions + b-roll), **product-launch**, **data-recap** (charts), **map-explainer** (Vox-style), **audiogram**, **code-report** (animated code), plus existing `promo`/`showcase`/`lanari`. Each is a `create-motioncore` template and a gallery entry proving "premium by default."

### D.4 Non-interactive CLI hardening
`motioncore lint` (determinism + forbidden-API + transition-audio-stacking checks), `validate` (schema/props), `doctor` (Node/Chrome/ffmpeg/proxy CA), `--dry-run`, `--log json`. Plain-text, spinner-free, machine-parseable — agents choke on TUIs.

**Phase D acceptance:** `npx create-motioncore my-vid --template faceless-explainer` → `motioncore transcribe` → `motioncore render` produces a captioned explainer with zero hand-written frame math; and a Claude Code agent, given only the installed skills + a prompt, authors a valid composition that lints clean and renders.

---

## 9. Phase E — Scale & automation

*Goal: turn "render one video" into "render 10,000 correct, personalized, multi-aspect variants — on your own compute, at no per-render cost." This is what makes the three 🎯 "at scale" use cases one command instead of a bespoke pipeline.*

### E.1 Parameterized batch / matrix render (`cli` + `server`)
```bash
motioncore render explainer --matrix data/rows.json                      # one output per row (props per row)
motioncore render explainer --aspect 16:9,9:16,1:1                        # one output per aspect ratio
motioncore render listing  --matrix listings.csv --aspect 16:9,9:16      # full matrix
```
Reuses the serializable render job (§3.9) and the v1 multi-context parallel renderer; rows render concurrently. No per-render fee.

### E.2 Data-source adapters (`@motioncore/data` + `cli`)
CSV / JSON / Google Sheets / Airtable → rows → `inputProps`: `motioncore render listing --data sheet:<id>`. Each row is one video (real-estate listings, e-commerce catalog, sports fixtures, Wrapped-per-user, per-locale strings).

### E.3 Multi-aspect layout
A composition reads `useVideoConfig()` (w/h) and adapts; a `<SafeArea>` helper marks the 9:16 title-safe region vs 16:9. Declare `variants: ['16:9','9:16','1:1']` on the composition or pass `--aspect`. One source, every placement (the faceless/short-form requirement).

### E.4 Still / OG-image export (`cli`)
`motioncore still explainer --frame 90 out.png` — social cards, Open-Graph images, thumbnails, and per-scene stills in CI (the dev-marketing card use case). Single-frame, fast, deterministic.

### E.5 Render HTTP API + webhooks (`@motioncore/server`)
`POST /render { id, inputProps, aspect }` → queued job → mp4 URL + webhook on completion. Self-hostable, MIT — the same primitive Remotion/SaaS charge per render for. Non-JS callers (n8n/Zapier/any HTTP) drive it without touching React.

**Phase E acceptance:** `motioncore render listing --data listings.csv --aspect 16:9,9:16` renders one 16:9 and one 9:16 MP4 per CSV row plus an OG still per row, all byte-deterministic, on local compute, with zero per-render fee; and the same render is reproducible via `POST /render`.

---

## 10. Determinism guardrails (consolidated)

Every animated value is a pure function of `frame`, and `frame` is anchored to the VO. Forbidden in compositions (lint-enforced, extends SPEC.md §4.5): wall-clock `d3.transition()`/`d3.select()` animation; live `AnalyserNode`/Web Audio at render time (pre-analyze, SPEC.md §3.10); CSS `@keyframes`/`animation:` for frame-exact motion; un-gated async (maps/captions/fonts/audio-data/**video frames** must hold a `delayRender` handle). WebGL map layers additionally: `interactive:false`, `fadeDuration:0`, capture gated on `map.once('idle')`, CPU-GL flags, `concurrency=1`. Video import must use out-of-process ffmpeg extraction (§3.8), never a live `<video>` seek.

## 11. Testing & acceptance (extends SPEC.md §16)

- **Continuity** (concurrency 1 vs 8 frame-identical) gates every phase.
- **VO-length test:** `durationInFrames === ceil(voSeconds*fps)` from `calculateMetadata`.
- **Caption-sync test:** rendered active word at frame N matches the `Caption[]` token whose `[fromMs,toMs]` contains `N/fps*1000`.
- **Audio-stacking test:** VO across a `<TransitionSeries>` overlap does not double; `audioDelay` keeps it sequential.
- **Video-import determinism test:** the same `<OffthreadVideo>` frame extracted twice is byte-identical; extraction is exact (not a live seek).
- **Map/chart determinism tests:** a GL map composition and a bar-chart-race are pixel-identical across chunks (Linux).
- **Batch/matrix test:** `--matrix` over N rows × M aspects yields N×M outputs, each deterministic and matching a single-render of the same props/aspect.
- **Skill eval:** N prompts × M models → composition lints+renders; track pass rate.

## 12. Open decisions

| Ref | Question | Lean |
|---|---|---|
| O1 | Mapbox vs MapLibre as the GL backend | **MapLibre** (open, no token) default; Mapbox opt-in via token |
| O2 | Bundle Whisper.cpp model vs require user fetch | Lazy-download on first `transcribe`, cache in `~/.motioncore`; document the ~1.5 GB base-model surprise |
| O3 | Ship TTS adapters vs leave to userland | Ship thin Node adapters (ElevenLabs first); never host TTS |
| O4 | `Highlighter`/`DrawOn` rough-edge engine (rough.js dep vs hand-rolled) | Hand-rolled deterministic jitter (no dep + seed-control) |
| O5 | Captions/transitions/maps/charts in `motion-kernel` vs separate packages | **Separate** (opt-in heavy deps; keep kernel lean) |
| O6 | May `calculateMetadata` run Node code | No — keep it browser-context so Studio + render behave identically |
| O7 | AI-clip generation (Runway/Veo) in-framework vs connector-only | **Connector-only** — fetch pre-generated clips to `public/`; never call paid gen APIs implicitly |
| O8 | Batch render concurrency model | Rows are independent render jobs → reuse the v1 renderer per row; a job queue in `server` for the API path |

## 13. Dependencies to add (pinned, isolated per package)

`d3-geo`, `d3-scale`, `d3-shape`, `topojson-client` (charts/maps); `maplibre-gl` (opt `mapbox-gl`); `shiki` (code); Whisper.cpp (fetched, not npm) in `captions`; TTS SDKs (`@elevenlabs/*`, `openai`) as optional peers in `tts`; a minimal HTTP server dep in `server`. **None enter `core`/`motion-kernel`.** Golden-output tests pin ffmpeg behavior (SPEC.md R5).

## 14. Sources (research backing)

- **Vox/editorial anatomy & VO-locked workflow:** [Film Independent — Vox essayist interview](https://www.filmindependent.org/blog/explainer-an-interview-with-vox-pop-video-essayist-estelle-caswell/) · [PremiumBeat — replicating the Vox look](https://www.premiumbeat.com/blog/replicating-vox-motion-graphic/) · [PremiumBeat — maps for Johnny Harris](https://www.premiumbeat.com/blog/making-maps-for-johnny-harris/) · [Observable — Bar Chart Race](https://observablehq.com/@d3/bar-chart-race-explained) · [Digiday — Bloomberg graphics](https://digiday.com/media/bloomberg-graphics-team/)
- **VO/captions/maps/data/b-roll tooling:** [Remotion calculateMetadata](https://www.remotion.dev/docs/calculate-metadata) · [getAudioDurationInSeconds](https://www.remotion.dev/docs/get-audio-duration-in-seconds) · [captions API](https://www.remotion.dev/docs/captions/api) · [Whisper.cpp transcribe](https://www.remotion.dev/docs/install-whisper-cpp/transcribe) · [OffthreadVideo](https://www.remotion.dev/docs/offthreadvideo) · [maps guide](https://www.remotion.dev/docs/maps) · [TransitionSeries](https://www.remotion.dev/docs/transitions/transitionseries) · [charts skill](https://github.com/remotion-dev/skills/blob/main/skills/remotion/rules/charts.md) · [react-simple-maps](https://www.react-simple-maps.io/) · [Pexels API](https://www.pexels.com/api/documentation/) · [Adeel Imran — Claude+Remotion+ElevenLabs case study](https://adeelhere.com/blog/2026-03-30-ai-landing-page-video-claude-remotion-elevenlabs)
- **Competitors:** [HyperFrames repo](https://github.com/heygen-com/hyperframes) · [HyperFrames vs Remotion](https://hyperframes.heygen.com/guides/hyperframes-vs-remotion) · [HeyGen research: HTML-to-Video](https://www.heygen.com/research/html-to-video) · [Remotion Agent Skills](https://www.remotion.dev/docs/ai/claude-code) · [Remotion licensing](https://www.remotion.dev/docs/licensing) · [GitHub Unwrapped (personalized-at-scale)](https://github.com/remotion-dev/github-unwrapped)

---

*This spec is the v2 companion to [SPEC.md](./SPEC.md) and the detailed expansion of the editorial track in [IMPROVEMENTS.md](./IMPROVEMENTS.md). Build order is A → B → C → D → E; each phase is independently shippable and gated by `pnpm continuity`. The v2.1 revision added frame-accurate video import (§3.8, A.5), the batch/scale layer (§3.9, Phase E), animated code (B.5), and the use-case→phase traceability matrix (§2.1) after auditing the spec against the six target use cases.*
