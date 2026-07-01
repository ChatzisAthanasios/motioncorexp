<!--
  ════════════════════════════════════════════════════════════════════════
  README structured with the AIDA method:
    • ATTENTION  — banner, one-line value prop, badges, output gallery
    • INTEREST   — "Why motioncore", the 30-second example, the motion kernel
    • DESIRE     — positioning vs the field, comparison table, use cases, proof
    • ACTION     — quickstart, CLI, docs/community CTAs
  Stage markers are HTML comments so the rendered page stays clean.
  ════════════════════════════════════════════════════════════════════════
-->

<!-- ───────────────────────── AIDA: ATTENTION ───────────────────────── -->
<div align="center">

<img src="./.github/assets/banner.svg" alt="motioncore — programmatic video in React, premium by default" width="100%" />

<h3>Create real MP4 videos with React — and have them look <em>produced</em> on the first render.</h3>

<p>
Motioncore is a programmatic video framework: frame-pure React components, headless-Chromium frame capture, ffmpeg encode — wrapped around a <b>motion kernel</b> that makes premium animation, typography, and grain the <b>default output</b>, not something you assemble per project.
</p>

<p>
<img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-3ddc97?style=for-the-badge" />
<img alt="Made with React" src="https://img.shields.io/badge/React-18%2B-61DAFB?style=for-the-badge&logo=react&logoColor=black" />
<img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white" />
<img alt="Deterministic" src="https://img.shields.io/badge/render-byte--identical-6f4cff?style=for-the-badge" />
<img alt="PRs welcome" src="https://img.shields.io/badge/PRs-welcome-5b8cff?style=for-the-badge" />
</p>

<!-- These activate once the repo is public / published to npm — replace OWNER:
<img src="https://img.shields.io/npm/v/motioncore?style=for-the-badge&logo=npm&color=CB3837" />
<img src="https://img.shields.io/npm/dm/motioncore?style=for-the-badge&logo=npm&color=CB3837" />
<img src="https://img.shields.io/github/actions/workflow/status/OWNER/motioncore/ci.yml?branch=main&style=for-the-badge&logo=githubactions&logoColor=white" />
<img src="https://img.shields.io/github/stars/OWNER/motioncore?style=for-the-badge&logo=github" />
<img src="https://img.shields.io/discord/SERVER_ID?style=for-the-badge&logo=discord&logoColor=white&label=discord&color=5865F2" />
-->

<p>
<a href="#-quickstart"><b>Quickstart</b></a> ·
<a href="#-the-motion-kernel"><b>Motion kernel</b></a> ·
<a href="#-how-it-works"><b>How it works</b></a> ·
<a href="./GUIDE.md"><b>Guide</b></a> ·
<a href="./IMPROVEMENTS.md"><b>Roadmap</b></a> ·
<a href="./SPEC.md"><b>Spec</b></a>
</p>

</div>

---

## See it (these are real frames, rendered by the examples in this repo)

> Every still below was produced by `motioncore render` from a `.tsx` composition in [`examples/basic-promo`](./examples/basic-promo) — **no After Effects, no manual editing, no hand-written easing.** Just components.

<table>
  <tr>
    <td width="50%"><img src="./.github/assets/gallery/lanari-1-olympus.png" alt="Cinematic Ken Burns scene with cinematic lower-third typography" /></td>
    <td width="50%"><img src="./.github/assets/gallery/lanari-4-house.png" alt="Ken Burns scene with grain, vignette and serif title" /></td>
  </tr>
  <tr>
    <td><img src="./.github/assets/gallery/lanari-6-signoff.png" alt="Cinematic sign-off frame" /></td>
    <td><img src="./.github/assets/gallery/promo-2-counter.png" alt="Animated counter reaching 40,000 over a focal-zoomed photo" /></td>
  </tr>
</table>

<p align="center"><sub>Top + bottom-left: the 36-second <code>lanari</code> film. Bottom-right: the <code>promo</code> composition's <code>AnimatedCounter</code>. Both are built with <b>only</b> motion-kernel components.</sub></p>

<!-- ───────────────────────── AIDA: INTEREST ───────────────────────── -->
## Why motioncore?

Three claims, each falsifiable — check them yourself:

- **If you know React, you already know motioncore.** A video is a component; a frame is `useCurrentFrame()`; a scene is `<Sequence>`. Components in, frames out. No new mental model, no timeline DSL, no `.aep` binary.
- **The same composition renders byte-identical every time.** Frame purity, a seeded `random(seed)`, a `delayRender`/`continueRender` async barrier, and a lint preset that *forbids* `Math.random()`/`Date.now()`/timers mean `concurrency=1` and `concurrency=8` produce frame-identical output. Determinism is verified in CI (`pnpm continuity`), not promised.
- **Naive code already looks produced.** Every motion-kernel component obeys one rule: *acceptable output with zero configuration.* `<KenBurnsImage src=… />` is a cinematic slow-zoom. `<PostProcessLayer>` is film grain + vignette. You override defaults to brand, not to finish.

> **The design thesis, pinned at the top of the kernel:** *"If a component looks unfinished when used with only its required props, that is a defect in the component, not a documentation gap."*

<!-- ───────────────────────── AIDA: ACTION (placed early on purpose) ───────────────────────── -->
## ⚡ Quickstart

```bash
# 1 — clone & build the monorepo
git clone https://github.com/OWNER/motioncore && cd motioncore
pnpm install
pnpm build
pnpm install            # run once more so the `motioncore` bin links

# 2 — render a 15-second promo → examples/basic-promo/out.mp4
pnpm render:promo

# 3 — or open Studio: a real-time <Player> preview with a scrubber + HMR
pnpm studio:promo       # → http://127.0.0.1:5273
```

> **First render** downloads `chrome-headless-shell` (~150 MB). Already have Chrome? Skip the download:
> ```bash
> export MOTIONCORE_CHROME="/path/to/chrome"   # or PUPPETEER_EXECUTABLE_PATH
> ```

Using it **in your own project**:

```tsx
// src/index.tsx
import { registerComposition, Sequence, staticFile } from '@motioncore/core';
import { KenBurnsImage, FadeIn, PostProcessLayer, AnimatedCounter, tokens } from '@motioncore/motion-kernel';

function Promo() {
  return (
    <PostProcessLayer grain vignette>{/* grain + vignette, on by default */}
      <Sequence from={0} durationInFrames={120}>
        <KenBurnsImage src={staticFile('city.jpg')} durationInFrames={120} />
        <FadeIn delayInFrames={8}>
          <h1 style={{ fontSize: tokens.typeScale.hero, color: tokens.palette.paper }}>
            Shipped <AnimatedCounter from={0} to={40000} durationInFrames={90} format={(v) => Math.round(v).toLocaleString()} /> videos.
          </h1>
        </FadeIn>
      </Sequence>
    </PostProcessLayer>
  );
}

registerComposition({ id: 'promo', component: Promo, durationInFrames: 120, fps: 30, width: 1280, height: 720 });
```

```bash
motioncore render promo out.mp4          # bundle → capture → encode
motioncore render promo --concurrency 8  # parallel, still byte-identical
motioncore studio                        # live preview while you edit
```

→ Full walkthrough, every component, every prop: **[GUIDE.md](./GUIDE.md)**.

<!-- ───────────────────────── AIDA: DESIRE ───────────────────────── -->
## 🧩 The motion kernel

The pipeline (bundle → capture → encode) is **table stakes** — it must be *correct and boring*. The kernel is the product: choreographed easing, design tokens, and post-processing baked into primitive components so that **the floor of your output is "looks produced."**

| Component | Zero-config behavior | Key props |
|---|---|---|
| **`<KenBurnsImage>`** | Cinematic slow zoom/pan toward a focal point; waits on image load so the first frame is never blank | `src`, `durationInFrames`, `focalPoint`, `startScale`, `endScale` |
| **`<FadeIn>`** | Fade **+** rise entrance on a deterministic beat | `delayInFrames`, `y`, `durationInFrames`, `ease` |
| **`<AnimatedCounter>`** | Number tween with a decelerating ease; `format()` for currency/locale | `from`, `to`, `durationInFrames`, `format` |
| **`<PostProcessLayer>`** | Film-grain **+** vignette over everything (the single highest-ROI "finished" cue) | `grain`, `grainOpacity`, `vignette`, `vignetteStrength` |
| **`<GlowCard>`** | Glass surface, layered shadow, entrance **+** ambient breathing glow | `glow`, `surface`, `pulse`, `delayInFrames` |
| **`<NoiseGradientBackground>`** | Drifting canvas mesh-gradient; deterministic from a `seed`, identical across parallel chunks | `seed`, `colors`, `blobCount`, `speed` |
| **`<AudioReactive>`** | Per-frame RMS + frequency bands from **offline, in-browser** decode — render-function API | `src`, `bands`, `startFrom` |

All of it sits on `useSeekedTimeline` — a paused GSAP timeline *seeked* to the current frame, so animation is path-independent: **frame _N_ always looks the same, however you got there.** And [GSAP is free for commercial use since April 2025](https://gsap.com/blog/3-13/), so the kernel ships it with no license tax.

```tsx
import { tokens } from '@motioncore/motion-kernel';
// Curated, override-to-brand design tokens — one file changes the whole look:
tokens.palette.accent   // '#6f4cff'      tokens.typeScale.hero   // 76
tokens.easing.entrance  // 'power3.out'   tokens.durations.standard // 0.6s
```

## The gap no one fills

<div align="center">
<img src="./.github/assets/positioning.svg" alt="Venn diagram: motioncore is the only framework that is simultaneously MIT-licensed, React-native, and premium by default" width="640" />
</div>

The category has one dominant incumbent (**Remotion**) and a field of alternatives — yet **no tool is simultaneously MIT-licensed, React-native, and premium-by-default**. That intersection is motioncore.

| | motioncore | Remotion | Revideo / Motion Canvas | Video-API SaaS | After Effects + scripts |
|---|:---:|:---:|:---:|:---:|:---:|
| **License** | ✅ MIT | ⚠️ paid at 4+ seats¹ | ✅ MIT² | ❌ per-minute rent | ❌ Adobe seats |
| **Author in React/JSX** | ✅ | ✅ | ❌ generators / canvas | ❌ JSON DSL | ❌ GUI / ExtendScript |
| **Premium by default** | ✅ motion kernel | ❌ blank canvas | ❌ blank canvas | ⚠️ their templates | ✅ (designer-made) |
| **Deterministic, CI-renderable** | ✅ verified | ✅ | ⚠️ | ⚠️ vendor farm | ❌ desktop render nodes |
| **Lives in git, diffable** | ✅ | ✅ | ✅ | ❌ | ❌ `.aep` binary |
| **Cost at scale** | compute only | $0.01/render + seats | compute only | $0.11–0.25/min forever | seats + render farm |

<sub>¹ Remotion is source-available, not OSI-OSS: free for individuals and companies ≤3 people, then $25/seat/mo or $0.01/render ($100/mo min). ² Both Motion Canvas and Revideo are MIT — but as of mid-2026 both are effectively unmaintained (Motion Canvas' site is down with no commits since Feb 2025; Revideo's team redirected to a closed product). An <b>actively-maintained</b>, MIT, React-native, premium-by-default framework is genuinely unoccupied space.</sub>

## What people build with it

Deterministic, data-driven, brand-exact video — the exact zone where generative AI video (great for B-roll) structurally *can't* go, because it can't render *this* number, *this* logo, *this* layout, *identically*, ten-thousand times:

- **🎯 Personalized at scale** — year-in-review (Spotify-Wrapped-style), sales/onboarding clips, real-estate listing tours, e-commerce product videos from catalog data.
- **📊 Data-driven** — sports recaps from match stats, finance/crypto dashboards, leaderboards, weather, analytics reports — "10, or 10,000 versions."
- **🚀 Dev & product marketing** — changelog/release trailers, feature demos, code walkthroughs, social cards, OG images — generated in CI on every release.
- **🎬 Faceless / short-form at volume** — Reels/Shorts/TikTok pipelines (n8n/Zapier → render → publish).
- **🌍 Localization** — the same composition in N languages, currencies, and timezones by swapping `inputProps`.
- **🤖 The deterministic layer of an AI stack** — composite AI-generated clips (Runway/Veo/HeyGen) as B-roll under code-controlled, brand-exact captions, lower-thirds, charts, and disclaimers.

<!-- ───────────────────────── AIDA: INTEREST (mechanics) ───────────────────────── -->
## 🔧 How it works

```mermaid
flowchart LR
    A["React composition<br/>(.tsx)"] --> B["@motioncore/bundler<br/>esbuild"]
    B --> C{{"@motioncore/renderer<br/>headless Chromium · CDP"}}
    C -->|"set frame N → await<br/>delayRender barrier"| D[("numbered<br/>PNG/JPEG frames")]
    D --> E["@motioncore/encoder<br/>ffmpeg → h264/mp4"]
    E --> G(["color-correct,<br/>CFR out.mp4"])
    subgraph kernel ["@motioncore/motion-kernel"]
        direction LR
        H["useSeekedTimeline<br/>GSAP, seeked"] --> A
        I["design tokens<br/>+ premium components"] --> A
    end
    subgraph det ["determinism contract"]
        direction LR
        J["frame-derived clock shim"] --> C
        K["seeded random()"] --> A
        L["forbidden-API lint"] --> A
    end
```

Every frame is a **pure function of the frame number** — never of elapsed wall-clock time. The renderer sets a global frame value, a `useSyncExternalStore`-backed provider flushes a synchronous React re-render, the async-asset barrier (`delayRender`/`continueRender`) clears, and only then is the frame captured over CDP. Because off-screen `<Sequence>`s unmount and randomness is seeded, **parallel chunks rendered on independent browser contexts reassemble frame-identically.**

<details>
<summary><b>Package map</b> (pnpm monorepo, strict dependency boundaries)</summary>

```mermaid
flowchart TD
    core["@motioncore/core<br/>frame model · registry · Sequence · interpolate · random · delayRender"]
    kernel["@motioncore/motion-kernel<br/>useSeekedTimeline · tokens · components"]
    bundler["@motioncore/bundler<br/>esbuild"]
    renderer["@motioncore/renderer<br/>puppeteer-core · CDP · parallel capture"]
    encoder["@motioncore/encoder<br/>ffmpeg"]
    studio["@motioncore/studio<br/>Vite · &lt;Player&gt;"]
    logger["@motioncore/logger"]
    cli["@motioncore/cli<br/>render · list · studio"]

    core --> kernel
    core --> renderer
    core --> studio
    bundler --> renderer
    renderer --> cli
    encoder --> cli
    studio --> cli
    logger --> renderer
    logger --> encoder
```

| Package | Role |
|---|---|
| `@motioncore/core` | Frame model: `useCurrentFrame`, registry, `Sequence`/`Series`/`Audio`, `interpolate`, seeded `random`, real `delayRender`/`continueRender` barrier, clock shim |
| `@motioncore/motion-kernel` | `useSeekedTimeline` (GSAP-seeked), design tokens, `loadFont`, and the premium component set |
| `@motioncore/bundler` | esbuild bundling of a composition for headless Chromium |
| `@motioncore/renderer` | Puppeteer/CDP multi-context **parallel** capture: barrier wait, per-context fonts, WAAPI freeze, context recycling, capture-retry |
| `@motioncore/encoder` | ffmpeg frames → h264/mp4, correct color + CFR |
| `@motioncore/studio` | Vite dev server + real-time `<Player>` (scrubber, transport, in/out markers, composition picker, HMR) |
| `@motioncore/cli` | `motioncore render \| list \| studio` |
| `@motioncore/eslint-config` | Determinism preset (forbids `Math.random`, `Date.now`, timers/rAF in compositions) |

</details>

<details>
<summary><b>The render request, end to end</b></summary>

```mermaid
sequenceDiagram
    actor Dev
    participant CLI as motioncore CLI
    participant Bundler as esbuild
    participant Renderer as Chromium (CDP)
    participant FFmpeg as ffmpeg
    Dev->>CLI: motioncore render promo out.mp4
    CLI->>Bundler: bundle(entry) → serveUrl
    CLI->>Renderer: renderComposition(serveUrl, id, concurrency)
    loop every frame N (across parallel contexts)
        Renderer->>Renderer: __motioncore_setFrame(N)
        Renderer->>Renderer: await delayRender barrier (fonts, images)
        Renderer-->>Renderer: Page.captureScreenshot → frame_%06d.png
    end
    CLI->>FFmpeg: encode(frameDir, fps, crf)
    FFmpeg-->>Dev: color-correct, CFR out.mp4
```

</details>

## 🎛️ CLI

```bash
motioncore render <id> [out.mp4]   # bundle → capture → encode
  --concurrency <n>   # parallel contexts (default: CPU count) — output stays byte-identical
  --props <json|file> # input props for calculateMetadata / your component
  --scale <n>         # 2 = retina            --crf <n>   # h264 quality (default 18)
  --timeout <ms>      # delayRender barrier (default 28000)
  --capture-retries <n>  # transient-failure retries with context recycling (default 2)

motioncore list                    # registered compositions
motioncore studio                  # real-time Player preview + HMR (--port, --entry)
```

## Requirements & notes

- **Node ≥ 20**, **pnpm 10**. React 18+ peer.
- **Reproducible (byte-exact) output requires Linux** — text antialiasing differs across OSes (Windows ClearType vs Linux FreeType vs macOS CoreText). Local dev and Studio work fine on Windows/macOS; pixel baselines are generated and asserted on Linux/CI. See [GUIDE → Determinism](./GUIDE.md#determinism--reproducibility).
- On a corporate TLS-inspecting proxy, Node binary downloads (ffmpeg-static, chrome-headless-shell) can fail; set `MOTIONCORE_CHROME` and see [GUIDE → Troubleshooting](./GUIDE.md#troubleshooting).

<!-- ───────────────────────── AIDA: ACTION (close) ───────────────────────── -->
## 🗺️ Roadmap & contributing

v1 (correct pipeline + premium defaults) is in. Next: a render **HTTP API** + batch templating, a scaffold CLI (`create-motioncore`), `OffthreadVideo`-style frame-accurate video import, a faster canvas/GPU capture path, hardened fonts/audio, an **MCP server** so coding agents can author and render compositions, and a cheap self-hostable distributed render. The full, prioritized, research-backed plan is in **[IMPROVEMENTS.md](./IMPROVEMENTS.md)**.

Contributions welcome — start with [GUIDE.md](./GUIDE.md), pick anything in [IMPROVEMENTS.md](./IMPROVEMENTS.md), and open a PR. The determinism lint and `pnpm continuity` gate keep the core honest.

<div align="center">

<br/>

<!-- Star history activates once public — replace OWNER:
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=OWNER/motioncore&type=Date&theme=dark" />
  <img alt="Star History" src="https://api.star-history.com/svg?repos=OWNER/motioncore&type=Date" />
</picture>
-->

<sub>Built on the shoulders of <a href="https://www.remotion.dev/">Remotion</a> (which proved the model), <a href="https://gsap.com/">GSAP</a>, Puppeteer, esbuild, and ffmpeg.</sub>

<br/>

**[Guide](./GUIDE.md) · [Roadmap](./IMPROVEMENTS.md) · [Spec](./SPEC.md)** — © 2026 motioncore · MIT

</div>
