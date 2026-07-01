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
