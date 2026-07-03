# Motioncore — Improvements to Make

A prioritized, evidence-backed build plan. Every item is tagged with **why it matters** (grounded in competitor + user research, July 2026), an **effort** estimate (S ≤ days · M ≤ weeks · L ≤ a month · XL ≥ a quarter), and an **impact** score (1–5). Sources are linked where a claim leans on external evidence.

> **How this was prioritized.** Three inputs: (1) the [SPEC](./SPEC.md) roadmap/risks, (2) what the source code actually ships today, (3) web research into Remotion, Revideo/Motion Canvas, the video-API SaaS layer, AI video, the After-Effects automation stack, and real user complaints on HN/GitHub. Items rank by *evidence-weighted impact ÷ effort*, with adoption-unblockers first.

---

## The strategic thesis (what every item should serve)

Motioncore occupies a genuinely empty intersection: **MIT-licensed · React-native · premium-by-default**. No competitor holds all three.

- **Remotion** owns the category but is source-available and *paid at 4+ employees* ($25/seat or $0.01/render, $100/mo min) — its [licensing is the single most-repeated complaint](https://news.ycombinator.com/item?id=41112297) — and it hands you a *blank canvas* (`interpolate()`/`spring()`), so naive output looks naive.
- **Revideo** and **Motion Canvas** are MIT but **both effectively unmaintained** (Motion Canvas' site is down, no commits since Feb 2025; Revideo's team moved to a closed product and stopped upstreaming) — and both use generators, not React.
- **Video-API SaaS** (Creatomate, Shotstack, Plainly, JSON2Video) rent you renders at $0.11–0.25/min forever, behind a JSON DSL.
- **AI video** (Runway, Veo, Sora, HeyGen) is a *complement*, not a substitute: it [structurally can't render exact text, brand logos, data, or reproducible frames](https://pexo.ai/blog/programmatic-vs-ai-generated-video-with-claude-code-remotion-hyperframes-and-pexo-compared-6108).

**So the mandate is:** keep the core MIT and correct, make "premium by default" undeniable, and ship the *distribution + automation + agent* layer that turns a framework into a platform — the thing Remotion charges for and the stalled MIT rivals never built.

---

## P0 — Adoption unblockers (do these first)

These convert a finished engine into something a stranger can adopt in one sitting. Highest ROI on the board.

| # | Improvement | Why it matters | Effort | Impact |
|---|---|---|:--:|:--:|
| 0.1 | **`create-motioncore` scaffold CLI** (`npx create-motioncore@latest my-video`) | Remotion's entire onboarding is `npx create-video`; a `<60s` quickstart is the [top conversion lever for a dev tool](https://www.markepear.dev/blog/value-proposition-developer-tools). Today setup is clone-the-monorepo. | M | 5 |
| 0.2 | **Decide the npm name/scope & publish** (`@motioncore/*`) — SPEC **R7 [OPEN]** | Nothing is installable until this ships. Blocks every "add to your project" path and all npm badges. | S | 5 |
| 0.3 | **`LICENSE` (MIT) + a loud "actually MIT, no seat tax" message** | This is *the wedge*. Make it un-missable in README, docs, and `package.json`. Frustrated Remotion evaluators convert on this line alone. | S | 5 |
| 0.4 | **Docs site + live playground** (in-browser `<Player>`, edit-and-see) | "Demo to Wow in <10 min" is the [developer-marketing conversion engine](https://catchyagency.com/blog/catchy-developer-marketing-framework-value-proposition); a hosted playground removes install friction entirely. | L | 5 |
| 0.5 | **A template/showcase gallery** (10–15 ready compositions: promo, data-recap, quote card, audiogram, listing, changelog, lower-thirds reel) | "Premium by default" must be *seen*. Remotion devotes a whole README section to "Created with Remotion." Templates are also the SEO/discovery surface. | M | 4 |
| 0.6 | **`calculateMetadata(inputProps)`** — dynamic duration/dimensions before render | SPEC §6.2 promised it; data-driven video needs duration derived from data (e.g. N photos → N×scene frames). Common Remotion pattern. | M | 4 |
| 0.7 | **CI determinism badge + public continuity report** | "Byte-identical" is a headline claim — prove it with a live CI badge and a published frame-hash report, not prose. | S | 3 |

---

## P1 — The distribution & automation layer (turn a framework into a platform)

This is where Remotion makes its money and the stalled MIT rivals never went. Owning it — openly — is the platform play.

| # | Improvement | Why it matters | Effort | Impact |
|---|---|---|:--:|:--:|
| 1.1 | **Render HTTP/REST API + batch templating** (`POST /render { id, inputProps }` → job → mp4 URL) | Revideo's headline advantage over Remotion is a built-in render endpoint; non-JS teams [refuse to "spin up React just for video"](https://json2video.com/how-to/remotion-alternative/) and want HTTP. The render job is [already designed as a serializable unit](./SPEC.md) (§14.3). | L | 5 |
| 1.2 | **MCP server + agent-native authoring** ("describe a video → get a composition → render") | The 2026 race is *"built for agents"* — [HeyGen's HyperFrames](https://dev.to/hugh1st/heygen-hyperframes-how-code-is-killing-traditional-video-editing-3f2h) ("Write HTML. Render video. Built for agents"), Editframe's repositioning, the [Claude-Code-+-Remotion stack](https://medium.com/aimonks/claude-code-remotion-the-2026-developer-stack-that-turned-video-production-into-a-git-commit-5ab44422b2d7). An MCP server + clean codegen-friendly API makes motioncore the agent's default renderer. Premium-by-default matters *more* for agents — they can't art-direct. | M | 5 |
| 1.3 | **Standalone `@motioncore/player` npm package** | Remotion's `<Player>` is what SaaS products embed (and what triggers their paid license). Shipping an MIT embeddable player is a direct, free substitute and an adoption vector. Studio already contains a `<Player>` — extract it. | M | 4 |
| 1.4 | **Workflow connectors: n8n / Zapier / Make + webhooks** | The faceless/automation crowd chains [scrape → TTS → render → publish](https://n8n.io/workflows/6014-create-faceless-videos-with-gemini-elevenlabs-leonardo-ai-and-shotstack/); connectors put motioncore inside those pipelines. | M | 3 |
| 1.5 | **Data-source adapters** (Airtable, Google Sheets, CSV/JSON feed → `inputProps`) | Data-driven video is the [core programmatic use case](https://json2video.com/video-automation/programmatic-video/) (sports/finance/e-commerce). AE's data-merge is [CSV/TSV-only](https://helpx.adobe.com/premiere-pro/using/data-driven-motion-graphics-templates.html); arbitrary typed props are a clean advantage. | S | 3 |

---

## P2 — Performance & cost (the #1 *technical* pain in the category)

Render speed and cost are the loudest engineering complaints about the incumbent. Headless-Chrome DOM-screenshotting tops out around **[1–2 full-HD frames/sec per instance](https://news.ycombinator.com/item?id=40646741)**, and [Remotion's own docs concede Lambda "is more expensive than other options."](https://www.remotion.dev/docs/lambda/optimizing-cost) Every win here is a migration argument.

| # | Improvement | Why it matters | Effort | Impact |
|---|---|---|:--:|:--:|
| 2.1 | **Ship a Docker render image + WSL2 path** — SPEC **R8 [OPEN]** | The route to byte-exact output on any host, and to cloud render. Removes the "self-hosting headless Chrome is [hard to crack](https://medium.com/musixmatch-blog/gpu-accelerated-headless-chromium-on-kubernetes-a-practical-guide-b4171c72e87e)" objection. | M | 5 |
| 2.2 | **Faster capture path** — `HeadlessExperimental.beginFrame` + `--deterministic-mode` for canvas/WebGL; evaluate a canvas-capture fast path | Competitors pitch [canvas-capture as faster than screenshotting](https://news.ycombinator.com/item?id=41112297). Speed is the direct lever on cost. | L | 5 |
| 2.3 | **Distributed/cloud render** (fan a composition into chunks across workers/functions; merge) | The Remotion-Lambda equivalent — but cheap and self-hostable. The [render job is already serializable](./SPEC.md) (§14.3) so the boundary exists; build the scheduler. Counter Lambda's cost/complexity directly. | XL | 5 |
| 2.4 | **Render caching** (skip unchanged frames/segments by input hash) | Re-rendering near-identical variants (personalization at scale) wastes the most compute; content-hash caching is a large cost win for the exact high-volume use case motioncore targets. | M | 4 |
| 2.5 | **Streaming encode overlap** (encode while rendering via a pre-stitcher) | SPEC §3.6 designed the encoder to accept a frame stream; overlapping capture+encode cuts wall-clock on long videos (which [degrade badly today on the incumbent](https://github.com/orgs/remotion-dev/discussions/3070)). | M | 3 |
| 2.6 | **`benchmark` command + concurrency auto-tune** | Concurrency is [non-monotonic](./SPEC.md) (§9) — more contexts ≠ faster, and over-provisioning is the [#1 cost mistake](https://www.remotion.dev/docs/lambda/optimizing-cost). Measure per-machine and pick the sweet spot. | S | 3 |

---

## P3 — Media breadth & correctness (close the gaps users actually hit)

The specific bug-classes and missing features that send people looking for alternatives.

| # | Improvement | Why it matters | Effort | Impact |
|---|---|---|:--:|:--:|
| 3.1 | **Frame-accurate video import** (`<OffthreadVideo>`: extract the exact frame out-of-process via ffmpeg) | SPEC §13.5 — HTML `<video>` isn't frame-accurate (seek flicker). Needed to composite **AI-generated B-roll** (Runway/Veo/Sora) under code-controlled overlays — the [winning AI-hybrid pattern](https://www.remotion.dev/docs/recorder/editing/b-roll). v1 has audio but no video. | L | 5 |
| 3.2 | **Font pipeline hardening** — configurable per-font timeout, auto-subsetting, load-only-used-weights, a `<GoogleFont>` that *embeds* not fetches | Fonts are the [densest bug cluster](https://github.com/remotion-dev/remotion/issues/5843) on the incumbent: `delayRender` [28s/58s timeouts](https://github.com/remotion-dev/remotion/issues/5037), [flicker from `font-display:swap`](https://github.com/remotion-dev/remotion/issues/317). Users explicitly ask for a [configurable timeout](https://github.com/remotion-dev/remotion/issues/5037). Get this *right by default*. | M | 4 |
| 3.3 | **Audio hardening** — frame-accurate mux, `playbackRate` correctness on render, 48 kHz CBR for long videos, per-frame volume envelopes | Audio-sync is the [second-densest bug cluster](https://github.com/remotion-dev/remotion/issues/3610): `playbackRate` wrongly applies to the whole track on render; [drift in long videos](https://crepal.ai/blog/aivideo/blog-how-to-fix-remotion-audio-out-of-sync/). The `<Audio>` component is a Phase-0 stub — finish it. | M | 4 |
| 3.4 | **Codec breadth** — vp9/webm, ProRes 4444 + alpha, AV1 | SPEC §11 designed the encoder interface for these; transparency (alpha) is needed for overlays/compositing into other tools. Recipes already sketched in [SPEC Appendix A](./SPEC.md). | M | 3 |
| 3.5 | **`@motioncore/transitions`** (scene-to-scene wipes/fades/slides with timing presets) | Remotion ships `@remotion/transitions`; it's table-stakes for multi-scene video and a natural kernel extension. | M | 3 |
| 3.6 | **Lottie import** (`<Lottie>` rendering a `.json`/dotLottie) | Lets teams reuse existing brand micro-animations (the [LottieFiles ecosystem is huge](https://lottiefiles.com/)) inside rendered video — complement, not compete. | M | 2 |

---

## P4 — Premium-kernel expansion & ecosystem (widen the moat)

The kernel *is* the moat. The more "looks produced by default" surface area, the harder it is to catch.

| # | Improvement | Why it matters | Effort | Impact |
|---|---|---|:--:|:--:|
| 4.1 | **Data-viz components** (animated bar/line/donut, leaderboards, counters-grid, map) | Data-driven video is the bullseye use case (sports/finance/analytics). Reuse React's chart ecosystem (Recharts/D3) behind premium-by-default wrappers. | L | 4 |
| 4.2 | **Caption / subtitle component** (styled, animated, SRT/word-timed) — optional local Whisper alignment | Captions drive short-form engagement; Remotion ships `@remotion/captions` + local Whisper. The faceless/Shorts pipeline needs this. | M | 4 |
| 4.3 | **Lower-thirds, title cards, end-cards, quote cards, device mockups** | The repeatable "branded chrome" of most marketing/social video — premium defaults here cover 80% of real jobs. | M | 3 |
| 4.4 | **WebGL / Three.js plugin boundary** (deterministic via software GL) | SPEC §2.4 v2 — 3D scenes; design the boundary now (capture path 2.2 enables it). | L | 2 |
| 4.5 | **Studio upgrades** — props/JSON editor panel, optional timeline view, render-from-Studio, error overlay | Lowers the "no timeline / write-the-math-yourself" [learning-curve complaint](https://websites2know.com/remotion-review/) without abandoning code-first. | L | 3 |
| 4.6 | **Theme packs** (curated token sets beyond the default tech-purple) | One-prop rebrand. The `lanari` example already proves token-override theming; ship presets (editorial, finance, playful, mono). | S | 2 |

---

## P5 — Genre coverage: close the character & math gaps

*Source: a July 2026 multi-agent audit that scored motioncore (Tier 1–3 complete) against the eleven most-copied animated-YouTube genres, then adversarially re-checked every claim against the actual package exports. **Nothing scored "no"** — the determinism model never forbids a genre; every gap is a missing component, not an architectural wall.*

**The dividing line is sharp:** anything built from **maps, type, charts, code, and cuts works today**; anything built on **characters** or **math typesetting** does not. That's the whole backlog.

> **Status (July 2026): P5 is shipped.** **Tier 4** (commit `f939109`) landed 5.1–5.5 — the Rig2D character kit, `<Flipbook>`, the FollowPath arc-length engine, the TextOutline family, and the whiteboard pack. **Tier 5** (commit `2b0e33b`, hardened in `2941db3`) landed 5.6–5.11 — `@motioncore/math`, continuous particles, the code upgrades, the maps pack, the video seam, and the small kit — with the sole exception of **`LottieClip`** (within 5.11), which is **deferred** until lottie-web's `goToAndStop` determinism can be proven. Gates pass: `tier4-kit` 110/110 and `tier5-kit` 120/120 continuity fixtures, plus a media-seam node gate covering the VP9-alpha extraction fix. The tables below mark each shipped item.

| Genre family | Verdict today | The load-bearing gap |
|---|---|---|
| Vox / Johnny Harris / NYT | **mostly** | archival paper collage, keyed presenter |
| RealLifeLore / Wendover / PolyMatter | **mostly** | native rotating globe, flow ribbons |
| Fireship | **mostly** | token-level code-diff morph |
| CGP Grey | **mostly** | stick-figure pose kit, zoom-safe text labels |
| Jaiden / TheOdd1sOut (as compositor) | **mostly** | flipbook player, line boil, shake |
| Bill Wurtz / lo-fi visualizers | **mostly** | text-as-outline "boing" pop, `<Loop>` |
| Kurzgesagt | **partial** | rigged characters, continuous particles |
| TED-Ed | **partial** | character acting (rig or flipbook) |
| The Infographics Show / Bright Side | **partial** | rigged character vignettes (the core signature) |
| 3Blue1Brown / Manim | **partial** | LaTeX typesetting + equation transforms (the whole essence) |
| RSA Animate / whiteboard | **partial** | multi-path sketch reveal + the drawing hand |

Every proposal below is **frame-pure by construction** (respects the determinism rules in §8 of GUIDE.md: no `Math.random`, no fractional `transform:scale` on text, moving decorated shapes drawn as inline SVG not HTML). Effort: S ≤ days · M ≤ weeks · L ≤ month · XL ≥ quarter. Impact = genre families unblocked × essentialness.

### P5a — The verdict-movers (build these first)

| # | Improvement | Why it matters | Effort | Impact |
|---|---|---|:--:|:--:|
| 5.1 | ✅ **Rig2D character/pose kit** — `<Rig>/<Bone>` hierarchy over inline-SVG groups with declared pivots; `definePoses` + pose-to-pose spring interpolation keyed to cues; seeded blink/breathe/eye-dart idle; sockets for expression swaps + the existing `LipSync`; ship 2 reference characters. (shipped July 2026) | The single biggest verdict-mover — flips **Kurzgesagt, TED-Ed, Infographics Show, CGP Grey, and storytime** partial→mostly. Rotate/translate-only nested `<g>` (the sanctioned Pin/Route SVG pattern), so frame-pure by construction. | L | 5 |
| 5.2 | ✅ **`<Flipbook>` / ImageSequence player** — frame→numbered-still lookup with `holdFrames` (animate-on-twos/threes), loop/pingpong, all images preloaded behind one `delayRender` barrier. (shipped July 2026) | Best leverage-per-effort on the whole list. The pragmatic character path (draw in Procreate/CSP, composite in motioncore) while 5.1 is built. Reuses `OffthreadVideo`'s decode-then-release discipline. | S | 5 |

### P5b — The shared substrate (build in the order 5.3 → 5.4 → 5.5)

These three share one arc-length/outline foundation and unlock four genres between them.

| # | Improvement | Why it matters | Effort | Impact |
|---|---|---|:--:|:--:|
| 5.3 | ✅ **FollowPath + arc-length engine** — lift `Route`'s cumulative-length sampler + `MorphPath`'s path parser (both already in-repo) into `pointAt(d,t) → {x,y,angle}` and `<FollowPath>` translating/rotating children along any `d`. (shipped July 2026) | Fixes a **false "works today" claim** — `Route` throws outside `<GeoMap>` and only does two-point lines/arcs; nothing moves a marker along an arbitrary curve today. Unblocks CGP Grey, 3B1B (MoveAlongPath), RSA (DrawingHand base), Jaiden. | S | 4 |
| 5.4 | ✅ **TextOutline (text → SVG `<path>`)** — opentype.js against the self-hosted `loadFont` file behind `delayRender`; glyph runs become geometry, **exempt from the no-text-scale rule** and camera-zoom-safe. Ships `ScalePop` (the Wurtz boing), `ChromeText`, feeds `WriteOn`. (shipped July 2026) | Unblocks Bill Wurtz, CGP Grey (zoomable diagram labels), RSA (write-on base), Kurzgesagt/3B1B deep-zoom labels. Glyph metrics are byte-stable per font file → chunk-deterministic. | M | 4 |
| 5.5 | ✅ **Whiteboard pack: `SketchReveal` + `DrawingHand` (+ `WipeAway`)** — SketchReveal distributes one eased master progress across N ordered strokes (`pathLength={1}` + per-path dashoffset); DrawingHand glues a hand sprite to the stroke head via 5.3. (shipped July 2026) | **This is the RSA/VideoScribe genre's essence.** Generalizes `DrawOn`'s existing dashoffset math to a path list; hand = Pin-pattern SVG `<image>`. | M | 3 |

### P5c — Genre essences & broad polish

| # | Improvement | Why it matters | Effort | Impact |
|---|---|---|:--:|:--:|
| 5.6 | ✅ **`@motioncore/math`** — `<Tex>` via self-hosted MathJax tex-svg (output is `<path>` geometry, zoom-safe); `TexTransform` term-matching via translate+opacity; `NumberPlane`/`Axes` with per-frame 2×2/arbitrary grid warp; `VectorField` with seeded RK4 streamlines. (shipped July 2026) | Single-family but it is **100% of 3Blue1Brown**, which has zero math support today. Manim's value-tracker model *is* motioncore's frame-pure model — the fit is near-perfect once typesetting exists. | S+M | 4 |
| 5.7 | ✅ **Continuous particles: `ParticleField`/`Emitter` + `Swarm`** — generalize `Burst`'s seeded one-shot to per-particle birth schedules (trajectory = closed-form function of age); `Swarm` runs a seeded fixed-timestep boids sim once in `useMemo` into a frame-indexed table, renders by lookup. (shipped July 2026) | The Kurzgesagt ambience (dust, spores, immune-cell hordes) + Infographics accents + Wurtz confetti. | M | 3 |
| 5.8 | ✅ **Code upgrades** — token-level `CodeDiff` morph (monospace ⇒ x = column×ch, no DOM measurement; the shiki-magic-move look); `focus` line-range dimming to 0.3; `revealBy:'char'` typewriter + block cursor. (shipped July 2026) | Closes the last real Fireship dent (`CodeDiff` is line-granularity today, verified in `packages/code/src/index.tsx`). | M | 3 |
| 5.9 | ✅ **Maps pack** — add `geoOrthographic` (`clipAngle(90)`) to `PROJECTIONS` + `rotate:[λ,φ]` MapCamera keyframes (spin = pure frame fn) + `projectionMorph` for the globe-unroll; tapered `FlowArrows`; georeferenced `GeoImage`; `MapLegend`; **export `useMap`/`project`** (one line — users can't build custom overlays at all today). (shipped July 2026) | Native rotating globe + trade-flow ribbons for RealLifeLore/Wendover/PolyMatter; the `useMap` export is a blocking one-liner. | M | 3 |
| 5.10 | ✅ **Video seam: `chromaKey` + alpha + `timeRemap` on `OffthreadVideo`** — append ffmpeg `chromakey`+`despill` inside `extractVideoFrame` → RGBA PNG (deterministic; keying in the extraction seam); force `-c:v libvpx-vp9` for VP9-alpha (**fixes a confirmed alpha-drop bug**); `timeRemap:(frame)=>sourceFrame` speed ramps. (shipped July 2026) | Keyed presenter (Vox/Harris), character plates (TED-Ed), speed-ramped b-roll (Fireship). | M+S | 3 |
| 5.11 | ✅ **Small kit** — `ArchivalStack`/`PaperClip` collage (SVG-internal `feDropShadow`+torn-edge clip, dodges the moving-shadowed-HTML-box AA hazard); `LineBoil` (seeded feTurbulence displacement); impact pack `shake()`/`SpeedLines`/`MotionTrail`; `MorphGroup` (multi-subpath — fixes MorphPath's documented "mushy for disjoint glyphs"); `<Loop>` in core (needs internal frame-context access, impossible in userland); `PoseTrack`/`CutList` + `cutsFromTranscript` (400-cut densities); `LottieClip` (deterministic `goToAndStop`, the character bridge) — **deferred, lottie-web determinism unproven**; visualizer prefabs (`SpectrumBars`/`WaveformLine`/`PulseRing` over `AudioReactive`); staged-LOD `ZoomPortal`/`MapZoomStack`. (shipped July 2026 — `PaperClip` shipped as `TapeStrip`; `LottieClip` deferred and `MapZoomStack` not built) | The long tail of S/M cosmetic-to-modest gaps across every family — each small, most reusing an existing pattern. | S–M each | 2–3 |

> **Already buildable — do NOT build these** (audit refuted them against the exports): iris wipe, object-wipe, and any sprite-sweep transition are ~6–20-line userland `Presentation`s (the `overlay(p)` extension point ships); Starfield/Orbit/Shockwave/`ProgressGag` are `random(seed)`+`interpolate`+inline-SVG; custom whiteboard color grades pass through `PostProcessLayer`'s exported `GradeSpec`. Keep these as discoverability presets at most, not framework work.

---

## P6 — Cross-cutting & platform capabilities (no single genre owns these)

The completeness critic surfaced capabilities that span genres and feed the platform play (P1). None are implied by the P5 component list.

| # | Improvement | Why it matters | Effort | Impact |
|---|---|---|:--:|:--:|
| 6.1 | **Locale-elastic retiming** — scene durations auto-stretch to per-language VO length; overflow-safe auto-fit text (+30% German strings); RTL layout. | TTS + captions + `calculateMetadata` exist, but *elastic timing* doesn't — the missing half of localization-at-scale (P1.5 territory). | M | 4 |
| 6.2 | **Vertical auto-reframe** — 16:9 master → tracked 9:16 crop keyframes; hook/loop cut templating for the first-2-seconds Shorts grammar. | `9:16 + SafeArea` exist; content-aware reframe is the Shorts pipeline's real bottleneck. | M | 3 |
| 6.3 | **Thumbnail / end-card still automation** — poster-frame export, A/B thumbnail variant batching, end-card templates on YouTube's overlay safe geometry. | `renderStill` exists but nothing packages the distribution-surface stills. Small, high-frequency. | S | 3 |
| 6.4 | **Event-bound SFX auto-cueing** — components emit whoosh/pop foley events (`Burst`, `Pop`, transitions) auto-mixed deterministically. | Beat grid + `duckUnder` cover *music*; per-event foley is still hand-placed `<Sfx>`. | M | 3 |
| 6.5 | **Footage motion-tracking / telestration** — import tracking data, pin annotations to moving pixels (sports tactics, Vox call-outs on b-roll). | The one thing `OffthreadVideo` + overlays can't do: glue graphics to *motion in the footage*. | L | 2 |
| 6.6 | **Temporal GeoJSON border morphs** — date-scrubbed multi-polygon front-line/territory morphs (OverSimplified/history channels). Generic `MorphPath` doesn't handle territory split/merge. | History-map genre; extends the maps + MorphGroup work. | L | 2 |
| 6.7 | **Pre-rendered 3D frame-sequence + camera-data import** — Blender turntable/exploded-view frames played deterministically (`Flipbook`) with exported camera data driving synced DOM callouts (generalizes the Earth Studio flyover pattern). | Apple-style product renders / teardown motion graphics without an in-composition 3D engine. | M | 2 |
| 6.8 | **Niche importers** — karaoke word-fill lyric sync (LRC/forced-alignment, distinct from speech transcription); MIDI → note-event timeline (piano-roll/falling-notes); cursor/click-metadata → screen-capture auto zoom-pan (Screen Studio look). | Three adjacent genres (lyric videos, music-theory, dev screencasts), each a thin import layer over existing render primitives. | S each | 2 |

---

## Sustainability — monetize without repeating Remotion's mistake

The license is the wedge; don't blunt it. Keep the **framework MIT forever** (no seat/render/headcount gates). Monetize the *optional, hosted* layer — the parts people gladly pay to *not* operate:

1. **Hosted cloud render** (managed version of P2.3) — pay for convenience/scale, never for the right to render locally. This is Revideo's model (re.video) and the honest version of Remotion-Lambda.
2. **Managed Studio / collaboration** — hosted preview, review links, team workspaces.
3. **Premium template & component marketplace** — first-party + community, revenue-share. (Remotion's store proves willingness to pay for polish.)
4. **Support/SLA for teams** building on the open core.

The promise that must never break: *self-hosted motioncore is free and unrestricted.* That single guarantee is the entire competitive position — protect it.

---

## Open decisions / risks to resolve (from [SPEC §17](./SPEC.md))

| Ref | Decision needed | Recommendation |
|---|---|---|
| **R7** | Final npm name / scope | Resolve in P0.2 before any publish. Verify `motioncore` is free on npm; otherwise `@motioncore/*` scope. |
| **R8** | Render OS for non-Linux devs | Ship the Docker image (P2.1); document WSL2; assert pixel baselines on Linux CI only. |
| **R1** | GSAP license boundary | A code-driven renderer is fine. A future **no-code visual editor** on GSAP risks the [anti-competition clause](./SPEC.md) (§18) — get written Webflow consent first, or keep `useSeekedTimeline` swappable for a pure-math fallback (the isolation already exists). |
| **R4** | `feTurbulence` grain CPU cost | Benchmark `PostProcessLayer` grain under load (2.6); pre-bake grain to raster/canvas if it dominates render time. Keep the impl swappable. |
| **R5** | `ffmpeg-static` version drift | Pin the exact version; add golden-output color/CFR tests so an encoder change can't silently regress. |

---

## Quick wins / good first issues

Small, high-clarity tasks for new contributors:

- [ ] `motioncore render --dry-run` (bundle + list frames, skip encode) for fast iteration.
- [ ] `--quiet` / progress-as-JSON for CI log parsing.
- [ ] `tokens` JSDoc + a generated token reference page.
- [ ] A `motioncore doctor` command (checks Node version, Chrome path, ffmpeg, proxy CA).
- [ ] Example: data-driven sports recap from a `--props` JSON (showcases the bullseye use case).
- [ ] Example: changelog-to-video run in this repo's own CI on release.
- [ ] Wire the README's npm/CI/stars/Discord badges once P0.2/P0.3 land.

---

*This plan is a living document — re-rank as evidence changes. The north star: keep the core MIT and correct, make premium-by-default undeniable, and own the open automation+agent layer no one else is building.*
