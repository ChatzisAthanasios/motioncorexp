# Motioncore — Full Build Specification (v1.0)

> A production-grade, React-based programmatic video framework. Frame-pure components, headless-browser frame capture, ffmpeg encode — with a built-in **motion kernel** that makes premium animation, typography, and post-processing the *default* output rather than something assembled per project.
>
> This document supersedes the original handoff brief (`motioncore-build-spec.md`). It folds in web research on Remotion's internals, deterministic headless capture, ffmpeg color/CFR correctness, GSAP seek-determinism and licensing, and 2025/2026 monorepo tooling. Sections marked **[DECISION]** record where this spec deviates from or hardens the original brief, with rationale. Sections marked **[OPEN]** require a human call before or during the relevant phase.
>
> Working name: `motioncore`. Package scope: `@motioncore/*`.

---

## 0. How to read this spec

- **§1–§2** — vision, scope, roadmap.
- **§3** — the **architectural decisions log**: the load-bearing choices, several of which change the original brief. Read this first; everything else follows from it.
- **§4** — the **determinism contract**. This is the spec's spine. Every other package is downstream of it.
- **§5** — repository + tooling.
- **§6–§12** — per-package specifications.
- **§13** — cross-cutting concerns (color, fonts, assets, audio).
- **§14** — data contracts / schemas.
- **§15** — build phases (the actual work plan).
- **§16** — testing.
- **§17** — risks & open questions.
- **§18** — GSAP licensing (legal, must-read before committing to GSAP).
- **Appendix A/B/C** — exact ffmpeg commands, Chromium flags, dependency manifest.

---

## 1. Vision & positioning

Remotion proved the model: video as a deterministic function of frame number, authored in React, captured from a headless browser, encoded by ffmpeg. Motioncore takes the same substrate but inverts the default: **where Remotion gives you `interpolate()` and a blank canvas, Motioncore ships a motion kernel so that naive usage already looks produced.**

The differentiator is **not** the rendering pipeline (that is table stakes and the highest-risk engineering). It is the `motion-kernel` package — choreographed easing, design tokens, and post-processing baked into primitive components. The pipeline must be *correct and boring*; the kernel must be *opinionated and beautiful*.

**Design thesis (verbatim, to be pinned at the top of `motion-kernel`):**

> Every component in this package must produce acceptable output with zero configuration. Props exist to override, not to complete, the default. If a component looks unfinished when used with only its required props, that is a defect in the component, not a documentation gap.

---

## 2. Goals, non-goals, and roadmap

### 2.1 Primary goal
A framework where a developer writes minimal code and gets professionally animated output by default, because choreography, tokens, and post-processing live inside the primitive components.

### 2.2 In scope for v1
- Frame-pure React composition model (own implementation; **no Remotion dependency**).
- Determinism contract: frame purity, async-asset barrier (`delayRender`/`continueRender`), seeded randomness, forbidden-API lint.
- Motion kernel: GSAP-backed `useSeekedTimeline`, design tokens, and the v1 premium component set.
- esbuild-based **bundler** (the original brief under-specified this; it is on the critical path — see §7).
- Headless-Chromium frame capture (see **[DECISION] §3.1** on Puppeteer vs Playwright).
- ffmpeg encode pipeline (h264/mp4, correct color + CFR, optional audio mux).
- CLI: `motioncore render | studio | list`.
- Dev Studio: live-reloading preview with a scrubbable timeline.

### 2.3 Explicitly out of scope for v1
- Cloud / distributed rendering (single-machine parallelism only). Design the job boundary so it is addable.
- 3D / Three.js / WebGL compositions (design the plugin boundary; implement v2).
- Collaborative / multi-user Studio.
- Codecs beyond h264 (vp9/webm, ProRes/alpha are v2 — but the encoder interface is designed for them now, §11).
- Visual / no-code animation editor. **⚠ This is also a GSAP licensing constraint, not merely a scoping choice — see §18.**

### 2.4 Roadmap (so v1 interfaces don't paint us into a corner)
| Version | Theme | Headline features |
|---|---|---|
| **v1** | Correct pipeline + premium defaults | Everything in §2.2 |
| **v2** | Format + media breadth | vp9/webm, ProRes+alpha, frame-accurate **video import** (`OffthreadVideo`-style ffmpeg extraction), GPU/WebGL plugin boundary |
| **v3** | Scale | Distributed/cloud render (the render job is already a serializable unit), render farm, caching |
| **vNext** | Authoring | Possible visual editor — **gated on GSAP license review (§18)** |

---

## 3. Architectural decisions log

These are the load-bearing choices. Where one changes the original brief, the brief's position is quoted.

### 3.1 [DECISION] Capture engine: Puppeteer-core (or raw CDP), not Playwright
> Original brief: "Headless-browser frame capture (Playwright + Chromium)."

**Decision:** Use **`puppeteer-core` driving `chrome-headless-shell`**, with a thin internal CDP session for capture. Keep the capture surface behind an interface (`BrowserDriver`) so Playwright remains a swappable backend.

**Rationale (from research):**
- Both expose the Chrome DevTools Protocol, but Puppeteer is a thinner wrapper and is what Remotion uses internally. Playwright's headline value (auto-waiting, cross-browser, a11y snapshots) is aimed at *testing* and is irrelevant when we drive frames explicitly — auto-waiting buys nothing for a frame-pure renderer.
- The deterministic frame-control path (`HeadlessExperimental.beginFrame`, the `--deterministic-mode` meta-flag) is reliable with **`chrome-headless-shell`**, *not* with `--headless=new`, and behaves poorly on macOS. Puppeteer makes pinning the headless-shell binary and opening a raw `CDPSession` trivial.
- We will capture via **`Page.captureScreenshot` over CDP** rather than the wrapper's `page.screenshot()` (faster, lower memory, exact `clip`/format control).

**Consequence:** Studio still uses Vite + a React `<Player>` in a normal browser (real-time preview is the one correct place for rAF-driven time, §10). Only the *renderer* uses Puppeteer.

### 3.2 [DECISION] Determinism is architectural, not clock-patched — but we still neutralize stray time sources
Because every animation is a pure function of `useCurrentFrame()` (a React context value), we do **not** need CDP virtual time (`Emulation.setVirtualTimePolicy`) for our own components — the app already computes the exact state for frame *N*. This is the Remotion model and it is simpler and more robust than the clock-virtualization approach (e.g. Replit/WebVideoCreator monkey-patching `Date`/`setTimeout`/`rAF`, a ~1,200-line fragile shim).

**However**, third-party code, CSS `@keyframes`/WAAPI animations, GIFs, and stray timers do *not* read our frame context. So the renderer will, defensively:
- Inject a **deterministic clock shim** before user code runs (freeze `Date.now`/`performance.now` to a frame-derived value; route `requestAnimationFrame`/`setTimeout`/`setInterval` so they cannot advance wall-clock animation between captures). This is opt-out, not opt-in.
- Call `Animation.setPlaybackRate(0)` as a belt-and-suspenders freeze for any WAAPI/CSS animation.
- Escalate to `HeadlessExperimental.beginFrame` + `--deterministic-mode` **only** for heavy canvas/WebGL compositions (v2) where a plain screenshot can race the compositor.

### 3.3 [DECISION] Render OS is Linux for reproducible output; document the cross-OS caveat loudly
**The single biggest determinism variable is the host OS**, because text antialiasing differs across platforms (Windows DirectWrite/ClearType subpixel, Linux FreeType grayscale, macOS CoreText). Pixel-identical output across machines requires pinning the OS.

- **Canonical render target: Linux** (CI, Docker, and the reference for checked-in pixel baselines).
- Motioncore **runs** on Windows/macOS (the developer here is on **Windows 10** — local dev and `motioncore studio` work fine), but **frame-exact baselines and the determinism test (§16) are generated and asserted on Linux only.**
- This is a documentation and CI matter, not a code one — but it must be stated in the README and the determinism test must skip exact-pixel assertions off-Linux (fall back to perceptual diff with a wide tolerance).

### 3.4 [DECISION] Color management is a first-class encoder concern (was absent from the brief)
The #1 "looks wrong in the MP4" bug is sRGB full-range RGB squeezed into BT.709 limited-range `yuv420p` without correct conversion + tagging. The original brief never mentions color. The encoder **must** both *convert* (via the scale/format filter) and *tag* (container + x264 VUI). See §11.3 and Appendix A.

### 3.5 [DECISION] Seeded `random(seed)` is a core primitive (was absent from the brief)
`Math.random()` is **forbidden** in compositions: parallel chunks render on independent page instances, so `Math.random()` produces different values per chunk and breaks frame-identity at chunk boundaries. `core` ships a deterministic `random(seed)` (mulberry32 PRNG; string seeds hashed djb2-style to a 32-bit int), and an ESLint rule flags `Math.random()`. See §6.4.

### 3.6 [DECISION] Frame storage: numbered files on disk for v1 parallelism; streaming pipe is a v2 optimization
> Original brief: each chunk writes "frames to a temp directory" — correct for v1.

A pipe to ffmpeg is a single ordered stream, which fights N-worker parallelism. So v1 writes zero-padded numbered frames (`%06d`) to a temp dir per the brief; one ffmpeg pass encodes them. **v2** adds Remotion-style overlap (encode while rendering via a pre-stitcher) as an opt-in speed optimization — the encoder interface is designed to accept either a directory or a frame stream.

### 3.7 [DECISION] GSAP is the kernel's animation engine, and it is license-safe for this product — with caveats
GSAP (incl. all former Club plugins) became free for commercial use on 2025-04-30 under Webflow's stewardship. A **code-driven renderer is squarely within "Permitted Uses."** Two caveats bind future direction; see §18. The kernel's `useSeekedTimeline` must `sleep()` the ticker and disable `lagSmoothing` (the brief's sample code omits both — see §8.1 for the corrected version).

### 3.8 Package boundary rules (unchanged from brief, restated as invariants)
- `core` depends on nothing but React. No browser, no GSAP, no ffmpeg. Importable in server components.
- `motion-kernel` depends on `core` + `gsap`. Never on `renderer`/`cli`.
- `renderer` depends on `core` (types) + `bundler` + a `BrowserDriver`. Never on `motion-kernel`.
- `encoder` depends on nothing in the monorepo except shared types. It is a pure frames→video function.
- `cli` orchestrates; it is the only package allowed to depend on `renderer` + `encoder` together.
- Enforced by an `eslint-plugin-boundaries` (or `dependency-cruiser`) rule in CI.

### 3.9 [DECISION] Studio uses Vite, full-reload HMR, and a shim-free `core/preview` context entry (Phase 3)
The render `bundler` (esbuild, byte-stable) and Studio (Vite, DX) are deliberately separate (§7.2/§10). Two choices made building Studio:
- **`@motioncore/core/preview`**: the `<Player>` must provide the *same* `FrameContext`/`VideoConfigContext` the renderer's bootstrap sets, but importing the bootstrap (`core/internal`) transitively installs the **clock shim**, which would freeze the real-time preview. So `core` exposes a tiny shim-free `/preview` entry that re-exports only the contexts. tsup code-splits `contexts.ts` into a shared chunk, so the `.`/`/internal`/`/preview` entries reference **one** context instance — a Provider from `/preview` feeds a `useCurrentFrame()` from `.`.
- **Full-reload HMR (not Fast Refresh)**: compositions are pulled from the global registry, not imported into the React tree, so React Fast Refresh's in-place swap can't update the registry's stored component reference. Studio instead does a scoped full page reload on composition-source edits (the `<Player>` persists the frame in `sessionStorage`, so the view is restored instantly). Correct and predictable beats partial.

### 3.10 [DECISION] `AudioReactive` analyses audio **in-browser, offline** — not via a Node `audio-decode`/`fft.js` pass (Phase 3)
> Original brief (§8.3): decode with `audio-decode` → `fft.js` in an offline Node pass.

The brief's Node pass would require threading an audio-feature manifest through bundler→renderer→page and adding two npm deps. Instead `AudioReactive` decodes the file **in the page** with `OfflineAudioContext.decodeAudioData` (deterministic PCM decode — *not* live Web Audio / `AnalyserNode`, which the brief rightly forbids) and computes per-frame RMS + log-spaced bands with a compact, dependency-free radix-2 FFT (`audio-analysis.ts`). It is gated behind `delayRender` so capture waits for the analysis; a decode failure degrades to a flat signal rather than hanging. Result: self-contained in `motion-kernel`, zero new deps, and `(bytes, fps, startFrom)`-deterministic — verified frame-identical across parallel chunks. The Node offline pass remains a valid v2 optimization if analysis cost ever dominates.

### 3.11 [DECISION] Structured logging + capture-retry hardening (Phase 4)
A tiny `@motioncore/logger` (leveled, stderr, pretty or `MOTIONCORE_LOG_JSON`) is shared by renderer/encoder/cli rather than ad-hoc `console.*`, so production renders emit structured diagnostics without a logging framework. The renderer's per-frame retry now distinguishes **barrier timeouts** (per-handle retry budget, §4.4) from **transient infrastructure failures** (a matched set of CDP/puppeteer errors → `captureRetries`, default 2), recycling the context between attempts; deterministic errors are never retried, so real bugs still surface. Frame purity makes a retry yield identical pixels, so recovery never affects determinism.

---

## 4. The determinism contract (the spine)

**Invariant: every frame is a pure function of the frame number, with zero reliance on real elapsed time.** All correctness rests here. Concretely:

### 4.1 Frame value provenance
- `useCurrentFrame()` reads a React context value only. It never touches `Date.now()`, `performance.now()`, or `requestAnimationFrame` deltas in the render path.
- The value flows: renderer sets a global → a `<FrameProvider>` at composition root reads it → context propagates → `useCurrentFrame()` subtracts any `<Sequence>` offset (see §6.3).

### 4.2 Frame injection protocol (renderer ↔ page) — concrete contract
This is the mechanism the brief hand-waved. Define it precisely:

1. The bundle exposes, on `window`, a setter installed by `core`'s render-mode bootstrap:
   ```ts
   // installed only when env === 'rendering'
   window.__motioncore_setFrame = (frame: number) => void;   // updates an external store; triggers a synchronous React re-render
   window.__motioncore_getDelayHandles = () => number[];      // outstanding delayRender handles (see §4.4)
   window.__motioncore_ready = Promise<void>;                 // resolves after first paint + fonts (see §13.2)
   ```
2. Per frame the renderer does, over CDP / `page.evaluate`:
   - `window.__motioncore_setFrame(n)`
   - poll until `window.__motioncore_getDelayHandles().length === 0` (with the §4.4 timeout)
   - capture via `Page.captureScreenshot`.
3. The React store update must be **synchronous and flush before the screenshot.** Use an external store (`useSyncExternalStore`) rather than `useState`, so the renderer can `flushSync`-equivalent and know the DOM reflects frame *n* before capture. (`useState` + effect scheduling risks capturing frame *n-1*.)

### 4.3 The "blank/torn first frame" problem
A delay between page load and first capture lets Chrome's compositor buffers go stale, producing blank or half-painted frames. Mitigations (from Remotion's approach):
- A **compositor warmup loop** issuing throwaway frames at ~30fps until `window.__motioncore_ready` resolves.
- Capture only after the delay-handle barrier is clear *and* (for canvas/WebGL, v2) after a `beginFrame` confirms the frame "landed."

### 4.4 Async-asset barrier: `delayRender` / `continueRender`
Any component that loads data/fonts/images asynchronously **must** `delayRender()` on mount and `continueRender(handle)` when ready. Contract (modeled on Remotion, hardened):
- `delayRender(label?, opts?)` pushes a handle onto a global array; returns the handle id.
- `continueRender(handle)` removes it.
- The renderer captures a frame only when the array is empty.
- **Default timeout: 28,000 ms** of effective wait (30s nominal minus a 2s safety buffer), overridable per-call, per-component, and globally via CLI `--timeout`.
- On timeout: fail the render with a message naming the outstanding `label`(s). Optional `retries`: on timeout, **recycle the page/tab and re-render the frame from scratch**.
- `cancelRender(error)` aborts immediately and clears all handles.
- **No-op in Studio/preview** (only active when `env === 'rendering'`).

### 4.5 Forbidden APIs in compositions (lint-enforced)
- `Math.random()` → use `random(seed)` from `@motioncore/core`.
- `Date.now()`, `new Date()` (without arg), `performance.now()` in the render path.
- `setTimeout`/`setInterval`/`requestAnimationFrame` to drive animation (use the frame).
- Raw CSS `@keyframes` / `animation:` for anything that must be frame-exact (use `useSeekedTimeline`).
Ship these as `@motioncore/eslint-config` (a flat-config preset) so user projects inherit them.

### 4.6 Two-phase compositions (registration vs. metadata)
Registration must enumerate compositions **without mounting their components** (so `motioncore list` and Studio are cheap and side-effect-free). A second optional phase, `calculateMetadata(inputProps)`, computes `durationInFrames`/dimensions/resolved props before render. See §6.2.

---

## 5. Repository & tooling

### 5.1 Structure (pnpm monorepo + Turborepo)
```
motioncore/
├── packages/
│   ├── core/             # frame model, registry, Sequence/Series/Audio, delayRender, random
│   ├── bundler/          # esbuild bundling of the user composition for the browser
│   ├── motion-kernel/    # useSeekedTimeline, tokens, premium components
│   ├── renderer/         # BrowserDriver (Puppeteer/CDP) capture engine
│   ├── encoder/          # ffmpeg frames→video (color, CFR, audio mux)
│   ├── studio/           # Vite dev server + <Player> + scrubber
│   ├── cli/              # `motioncore` (commander)
│   └── eslint-config/    # determinism lint rules, shared
├── tooling/
│   ├── tsconfig/         # @motioncore/tsconfig base + react-library presets
│   └── eslint/           # shared lint (boundaries + determinism)
├── examples/
│   └── basic-promo/      # 15s fake-SaaS promo; living regression test
├── pnpm-workspace.yaml
├── turbo.json
├── .changeset/
└── package.json
```
**Why monorepo from day one (brief, restated):** it forces the clean boundaries (§3.8) that keep `core` + `motion-kernel` embeddable in someone's Next.js app without dragging in the renderer.

### 5.2 [DECISION] Tooling choices (2025/2026 best practice from research)
- **Package manager / workspace:** pnpm workspaces; internal deps via `workspace:*` (Changesets rewrites to semver on publish).
- **Task orchestration:** Turborepo 2.x. `build` task `dependsOn: ["^build"]`, `outputs: ["dist/**"]`. **Do not use TypeScript project references** — Turbo's own guidance is they add a redundant config + caching layer; use Turbo for orchestration + a shared tsconfig package for editor cross-nav.
- **Library build:** **tsup** (esbuild-based; dual ESM+CJS+`.d.ts` in one command). `external: ["react","react-dom","gsap"]` for peers. (tsdown is the faster forward-looking alternative; tsup is the lower-risk default.)
- **Package exports:** modern conditional `exports` map with `types` listed **first** in each branch and a separate `index.d.cts` for CJS. Validate every publish with **`publint` + `@arethetypeswrong/cli`**.
- **TypeScript:** shared `@motioncore/tsconfig` (base: `module`/`moduleResolution` = `NodeNext`, `strict`, `isolatedModules`, `noUncheckedIndexedAccess`). `tsc --noEmit` is the typechecker (esbuild skips type checking).
- **Tests:** **Vitest** with the `projects` key (note: `workspace` key is deprecated since 3.2) — one `unit` project (node) + one `browser` project (Playwright provider, for component render tests). **Playwright test runner** separately for integration + visual.
- **Visual diff:** Playwright `toHaveScreenshot()` (pixelmatch-backed) with `maxDiffPixelRatio`; consider the **odiff** engine (~8× faster) for the render-heavy suite. Baselines generated on the Ubuntu CI image only (§3.3).
- **CLI build:** tsup with `banner: { js: '#!/usr/bin/env node' }`; `program.parseAsync()`; logic in exported handlers (testable), not inline `.action` callbacks.
- **Versioning/release:** **Changesets** + `changesets/action` (opens a "Version Packages" PR; merge publishes). Per-package `publishConfig.access: "public"`.
- **CI:** GitHub Actions; cache `~/.cache/ms-playwright` keyed on lockfile; `npx playwright install chromium` (chromium only); pinned ffmpeg; Turbo remote cache; matrix sharding for the visual suite.

---

## 6. Package: `core`

Composition model only. No browser, no GSAP, no ffmpeg. Importable in any React environment incl. RSC.

### 6.1 Hooks & config
```ts
export function useCurrentFrame(): number;                 // context-driven; subtracts Sequence offsets
export function useVideoConfig(): {
  fps: number; durationInFrames: number; width: number; height: number;
};
export function useRemotionEnvironment(): {                // name TBD; the concept is required
  isStudio: boolean; isRendering: boolean;
};
```
`useCurrentFrame()` outside a registered composition throws with a clear message.

### 6.2 Composition registry (two-phase)
```ts
export function registerComposition(config: {
  id: string;
  component: React.ComponentType<any>;
  durationInFrames: number;
  fps: number;
  width: number;
  height: number;
  defaultProps?: Record<string, unknown>;
  calculateMetadata?: (args: { props: Record<string, unknown> }) =>
    Promise<Partial<{ durationInFrames: number; width: number; height: number; props: Record<string, unknown> }>>
    | Partial<{ /* …same… */ }>;
}): void;

export const Root: React.FC<{ children: React.ReactNode }>; // registry host; compositions register at module load, NOT conditionally
```
- Compositions register **without mounting** their `component`. `listCompositions()` returns metadata only.
- `calculateMetadata` runs before render to resolve dynamic duration/dimensions/props from input props.

### 6.3 Sequencing primitives
```ts
export const Sequence: React.FC<{ from: number; durationInFrames: number; children: React.ReactNode }>;
export const Series:   React.FC<{ children: React.ReactNode }>; // auto-lays children back-to-back by their durationInFrames
export const Audio:    React.FC<{ src: string; startFrom?: number; endAt?: number; volume?: number | ((f:number)=>number) }>;
```
- `<Sequence from={X}>` provides a `SequenceContext { relativeFrom, cumulatedFrom }`; `useCurrentFrame()` subtracts the cumulative offset so children see frame 0 at composition frame X. Nesting accumulates.
- Children outside `[from, from+durationInFrames)` are **unmounted** (not hidden), so off-screen sequences cost nothing and cannot leak time-based state.
- `<Audio>` does not render pixels; it registers an audio asset + timing into a render-collected manifest (see §13.4) that the encoder muxes. `volume` may be a per-frame function (still deterministic).

### 6.4 Determinism utilities
```ts
export function delayRender(label?: string, opts?: { timeoutInMilliseconds?: number; retries?: number }): number;
export function continueRender(handle: number): void;
export function cancelRender(error: Error): never;

export function random(seed: number | string): number;     // mulberry32; string→djb2 32-bit hash; ⇒ [0,1)
export function staticFile(path: string): string;           // resolves an asset under the project's public/ dir (see §13.3)
```
> Phase 0 note (from brief): `delayRender`/`continueRender` may be **stubbed** initially (return/accept a handle, no real waiting). The real barrier (§4.4) lands in Phase 2. `random` and `staticFile` should be real from the start — they are tiny and other packages assume them.

### 6.5 Render-mode bootstrap
A `core/internal` entry installs the §4.2 `window.__motioncore_*` globals and the deterministic clock shim (§3.2) **only when `isRendering`**. Studio/preview never installs them.

---

## 7. Package: `bundler` (on the critical path — fully specified, was thin in the brief)

Compiles the user's composition project into a self-contained, byte-stable bundle that headless Chromium loads. Conceptually mirrors Remotion's `@remotion/bundler`, but esbuild-based.

### 7.1 Responsibilities
- Build the user entry (their `Root` module) with **esbuild**: `bundle: true`, `format: "esm"`, `platform: "browser"`, `loader: { ".ts":"ts", ".tsx":"tsx" }`, `jsx: "automatic"`.
- **Inline React** into the bundle (do *not* externalize) so there is exactly one React instance in the page — avoids the multiple-React-copies class of bug. Force a single copy via dedupe/alias if the user app and kernel both bring React.
- Emit a **deterministic entry HTML** shell that mounts the app to a known root node. The HTML must be **byte-stable** (no timestamps, no content hashes inlined) so identical input ⇒ identical bundle ⇒ reproducible render.
- Resolve `staticFile()` asset references against a served `public/` directory (§13.3).
- Expose the bundle as a local **serve URL** (a tiny static file server) that the renderer's Chromium loads.

### 7.2 API
```ts
export async function bundle(opts: {
  entryPoint: string;
  publicDir?: string;          // default: <project>/public
  outDir?: string;             // default: temp
  define?: Record<string,string>;
  onProgress?: (percent: number) => void;
}): Promise<{ serveUrl: string; close: () => Promise<void> }>;
```

### 7.3 Notes
- Pin the Chromium build (Chrome for Testing / chrome-headless-shell) so the JS features the bundle relies on match the capture browser exactly.
- esbuild auto-escapes `</script>`/`</style>` when inlining into HTML — safe.
- Watch mode (for Studio HMR) is a separate concern owned by `studio` (Vite), not this package; this package is the *render* bundler.

---

## 8. Package: `motion-kernel` (the product differentiator — most design effort here)

Depends on `core` + `gsap`. Pin the design thesis (§1) as a top-of-package comment.

### 8.1 `useSeekedTimeline` — the foundational primitive (CORRECTED from the brief)
Every animated component is built on this, never on raw interpolation math — this keeps the codebase (and Claude, when later extending user projects) reaching for the right pattern.

The brief's sample omitted two determinism-critical steps: **sleeping the GSAP ticker** and **disabling lag smoothing**. Without them, GSAP advances on wall-clock time between effect runs and lag-smoothing can auto-jump the playhead — both break frame purity. Corrected:

```ts
import gsap from 'gsap';
import { useCurrentFrame, useVideoConfig } from '@motioncore/core';
import { useLayoutEffect, useRef } from 'react';

// Run ONCE at module init (render mode): make GSAP fully frame-driven.
gsap.ticker.lagSmoothing(0);   // never auto-correct timing after a stall
gsap.ticker.sleep();           // stop GSAP's internal rAF loop; nothing moves unless WE seek

export function useSeekedTimeline(
  build: (tl: gsap.core.Timeline) => void,
  deps: React.DependencyList = []
) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const tlRef = useRef<gsap.core.Timeline>();

  useLayoutEffect(() => {
    const tl = gsap.timeline({ paused: true });
    build(tl);
    tlRef.current = tl;
    // seek immediately so first paint reflects the current frame, not the from-state
    tl.seek(frame / fps, true /* suppressEvents */);
    return () => { tl.kill(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useLayoutEffect(() => {
    tlRef.current?.seek(frame / fps, true);
  }, [frame, fps]);

  return tlRef;
}
```
**Determinism rules baked into this primitive (and documented for component authors):**
- `seek()` is **path-independent** (seeking to t=2.0 yields the same state from t=1.9 or t=5.0) and `suppressEvents` defaults true (callbacks don't fire on seek — good for offline render).
- **Avoid `from()`** (its `immediateRender:true` pre-paints, and reversed-timeline edge cases flip start/end). Use `fromTo({..., immediateRender:false})` or `gsap.set()` + `.to()`.
- **Avoid `repeatRefresh`, `yoyoEase`, and GSAP's `"random()"` string values** — non-deterministic. Use `random(seed)` from core if you need variation.
- Build inside the hook body (so React 18 StrictMode's double-invoke is cleaned up by `tl.kill()`).

### 8.2 Design tokens (`tokens.ts`) — one-file brand control
```ts
export const tokens = {
  easing:   { entrance: 'power3.out', settle: 'power2.inOut', exit: 'power2.in' },
  durations:{ quick: 0.4, standard: 0.6, slow: 1.0 },        // seconds
  typeScale:{ hero: 64, headline: 40, body: 20, caption: 14 },
  fontWeights: { regular: 400, medium: 500, bold: 700 },
  radius:   { sm: 8, md: 16, lg: 24 },
  palette:  { /* a small curated set of gradient pairs + accents — make naive usage look intentional, not a full design system */ },
};
```
Every premium component reads from `tokens`; changing brand defaults is a single-file edit.

### 8.3 Premium component set (v1)
Each must look produced with only required props. Build all on `useSeekedTimeline` (or, where pure math is cleaner, a documented exception).

- **`<KenBurnsImage src durationInFrames focalPoint? />`** — slow `scale3d` + `translate3d` pan toward `focalPoint` (via `transform-origin`), `overflow:hidden` container, drop-shadow + perspective-tilt defaults. **Quality rule:** never upscale past native — require/assume the source asset is ≥ frame size at peak zoom; document this. Drive the transform via the seeked timeline, never CSS `@keyframes`.
- **`<AnimatedCounter from to durationInFrames format? />`** — GSAP-tweened numeric with `power1.out` easing (not linear count-up); `format` for currency/locale/percent.
- **`<GlowCard>`** — entrance scale+fade + subtle ambient glow; for feature/testimonial callouts.
- **`<NoiseGradientBackground seed colors />`** — **canvas-based** (not WebGL, to avoid the 3D dep in v1) animated noise gradient. Use `simplex-noise` seeded with a PRNG (`alea(seed)`) and frame index as the time axis. Cheap "mesh-gradient" approach: sample noise to drive 3–5 overlapping `createRadialGradient` blobs; optionally a downsampled per-pixel field upscaled with smoothing. Fully deterministic by `(seed, frame)`.
- **`<PostProcessLayer grain vignette>`** — wraps `children`; applies an SVG `feTurbulence` grain overlay (alpha-only via `feColorMatrix`, low `numOctaves`) + a radial-gradient vignette. **Animated grain = set `seed={frameIndex}` per frame** (each integer seed → distinct, reproducible field; better than morphing `baseFrequency`). **This should wrap the top-level composition automatically unless explicitly disabled** — highest-ROI/lowest-cost upgrade. **Perf:** `feTurbulence` is CPU-expensive per frame; mitigate by pre-baking ~24 grain seeds to raster and cycling, and/or generating grain on canvas. Make the implementation swappable.
- **`<AudioReactive src param render />`** — exposes amplitude/frequency-at-current-frame to drive any visual. Computed via an **offline analysis pass** (decode with `audio-decode` → `getChannelData` → per-frame window of `sampleRate/fps` samples → RMS amplitude + optional `fft.js` magnitude bands), producing a `features[frame]` array consumed at render. Never live Web Audio. The analysis fps + start offset must match the timeline exactly (§13.4).

### 8.4 Authoring guidance (ship as package docs)
- A new component is "done" only when its zero-config output is presentable.
- Prefer composing existing kernel primitives over new GSAP timelines.
- Any non-determinism (random, time) goes through `core` utilities.

---

## 9. Package: `renderer`

### 9.1 Responsibilities
- Take a `serveUrl` (from `bundler`), a `compositionId`, resolved props, and produce a directory of numbered frames + a collected asset manifest (audio timing for the encoder).
- Launch headless Chromium via the `BrowserDriver` (Puppeteer/`chrome-headless-shell`), open a blank page, load the serve URL.
- Per frame: set frame (§4.2) → await delay-handle barrier (§4.4) → `Page.captureScreenshot` (jpeg q≈80 default; png for alpha) with fixed `clip` + `deviceScaleFactor`.
- **Parallelize:** partition `[0, durationInFrames)` into N chunks (N default = `os.cpus().length`, configurable), one **BrowserContext** per chunk (incognito-isolated, shares the process), run concurrently, write each chunk's frames to the temp dir.

### 9.2 API
```ts
export interface BrowserDriver { /* launch, newContext, setFrame, getDelayHandles, captureScreenshot, recycle, close */ }

export async function renderComposition(opts: {
  serveUrl: string;
  compositionId: string;
  inputProps?: Record<string, unknown>;
  outputDir: string;
  concurrency?: number;                 // default os.cpus().length
  imageFormat?: 'jpeg' | 'png';         // default 'jpeg'
  jpegQuality?: number;                  // default 80
  scale?: number;                        // deviceScaleFactor; default 1
  driver?: BrowserDriver;                // default Puppeteer/CDP
  onProgress?: (rendered: number, total: number) => void;
}): Promise<{ frameDir: string; durationInFrames: number; fps: number; width: number; height: number; assets: AssetManifest }>;
```

### 9.3 Known hard problems — implement explicit tests
- **Font-loading race (§13.2):** fonts must be confirmed loaded (`document.fonts.load(...)` for every face/weight + `await document.fonts.ready`) **before the first frame in every context independently**. #1 cause of preview-vs-render text drift.
- **Chunk-boundary continuity:** GSAP timelines built fresh per context must seek identically at the same frame regardless of chunk. **Test:** render the same frame number via two different chunk partitions and diff the output (must be identical on Linux).
- **Memory growth on long renders:** **recycle the BrowserContext every ~200 frames** (page close alone does not reclaim Chrome's internal caches). Launch flags `--disable-dev-shm-usage`, `--disk-cache-size=67108864`, `--media-cache-size=0`. Close pages/contexts in `try/finally`.
- **Concurrency is non-monotonic:** more contexts ≠ faster; provide a `benchmark` path and consider multiple browser *processes* over many contexts in one process. Budget ~600–700 MB RAM per active page; for GPU/WebGL scenes (v2) default `concurrency=1` to avoid GPU-contention nondeterminism.

### 9.4 Determinism launch flags
Full set in **Appendix B**. Mandatory baseline: `--force-color-profile=srgb`, `--font-render-hinting=none`, `--hide-scrollbars`, `--disable-skia-runtime-opts`, plus the memory flags above. CPU raster (`--disable-gpu`) is the cross-machine-reproducible default; software GL (`--use-gl=angle --use-angle=swiftshader`) for WebGL determinism in v2.

---

## 10. Package: `studio`

Vite dev server serving the user's composition with:
- A `<Player>` that drives `useCurrentFrame` off `requestAnimationFrame` in **real time** — the one and only place real-time-driven frame updates are correct (preview, not capture). The Player sets the same frame context the renderer sets, so preview ≈ render.
- Scrubber timeline, play/pause, frame-step (←/→), in/out markers, fps + resolution readout.
- HMR on composition source changes (Vite). Note: this is *separate* from the render `bundler` (§7.1) — Studio uses Vite for DX; the renderer uses esbuild for byte-stable bundles.
- Composition picker reading `listCompositions()` (cheap, no mounting).

**Sequencing:** build this **after** the renderer/encoder/CLI path produces real output. Per the brief, the output pipeline is the high-risk core; preview polish is downstream.

---

## 11. Package: `encoder`

Pure frames→video. No monorepo deps beyond shared types. Use `child_process.spawn` with explicit args (not a wrapper lib) and **log the full ffmpeg invocation at verbose level** so the exact command is inspectable.

### 11.1 API (designed now for codecs that land later)
```ts
type Quality =
  | { kind: 'crf'; value: number }                  // h264/h265/vp8/vp9/av1
  | { kind: 'profile'; value: string }              // prores (e.g. '4444')
  | { kind: 'bitrate'; value: string };             // explicit budget / two-pass

export async function encode(opts: {
  frameDir: string;                                  // OR (v2) frameStream
  fps: number;
  outputPath: string;
  codec?: 'h264';                                    // v1; union extends to vp9 | prores | …
  quality?: Quality;                                 // default per-codec (h264 → crf 18)
  audioTrack?: string;                               // optional muxed audio
  audioOffsetSeconds?: number;                       // startFrom support
  color?: { convert: boolean; tag: boolean };        // default both true (§11.3)
  onProgress?: (encodedFrames: number, total: number) => void;
}): Promise<{ outputPath: string }>;
```

### 11.2 Codec capability table (drives validation; prevents invalid combos)
Model each codec as `{ videoEncoder, container, defaultPixFmt, alphaPixFmt|null, defaultAudioCodec, quality: Quality['kind'], faststart }`. Coupling is a hard constraint:
| Codec | Container | Video enc | Audio | Default quality | Alpha pix_fmt |
|---|---|---|---|---|---|
| **h264** (v1) | mp4 | libx264 | aac | crf 18 | — |
| h265 (v2) | mp4 | libx265 | aac | crf 23 | — |
| vp9 (v2) | webm | libvpx-vp9 (`-b:v 0` for true CRF) | libopus | crf 28 | yuva420p |
| prores (v2) | mov | prores_ks | pcm_s16le | profile `4444` | yuva444p10le (profile 4/5 only) |
| av1 (v2) | mp4/webm | libsvtav1 | aac/opus | crf 30 | — |
`+faststart` is mp4-only. The encoder rejects invalid codec/container/audio combinations.

### 11.3 Color correctness (§3.4 in detail)
Browser frames are sRGB / full-range RGB; players assume limited-range BT.709 `yuv420p`. **Tagging ≠ converting** — output color flags only label the stream; the scale/format filter does the actual pixel transform. The encoder, by default, **both converts and tags** (full→limited BT.709, output `yuv420p`). Exact command in Appendix A. Expose a full-range/4:4:4 archival mode (less compatible) as an option.

### 11.4 CFR & sync
Always emit **constant frame rate**: `-fps_mode cfr` (modern; replaces deprecated `-vsync 1`) with explicit `-r <fps>`. Since input is a correctly-timed image sequence, no frames are dropped/duplicated. **Verify in tests** via `ffprobe -show_entries stream=r_frame_rate,avg_frame_rate,nb_frames` — `r_frame_rate == avg_frame_rate` and `nb_frames == rendered frame count`.

### 11.5 ffmpeg binary
Depend on **pinned `ffmpeg-static`** (exact version, lockfile — its SemVer tracks the JS wrapper, *not* the bundled ffmpeg version, so a minor bump can swap ffmpeg majors). Add `ffmpeg-ffprobe-static` if ffprobe is needed for audio-duration logic. Allow an `FFMPEG_BIN` env override. **`node_modules` is not portable across OS/arch** for these — reinstall per platform (matters for the CI matrix and any packaging).

---

## 12. Package: `cli`

```
motioncore render <compositionId> [outputPath] [--concurrency=8] [--codec=h264] [--props=props.json] [--scale=2] [--timeout=30000] [--verbose]
motioncore studio                 # starts Vite dev server + Player
motioncore list                   # lists registered compositions (metadata only, no mounting)
motioncore benchmark <id>         # finds optimal concurrency
```
Thin orchestrator (commander): parse args → `bundle()` → `renderComposition()` → `encode()` → report progress to stdout. Reads version from `package.json` at runtime. Logic in exported, unit-testable handlers.

---

## 13. Cross-cutting concerns

### 13.1 Environment detection
`core` exposes `isStudio` / `isRendering`. The clock shim, `delayRender` barrier, and `window.__motioncore_*` globals activate **only** in rendering mode.

### 13.2 Fonts
- Self-host / embed fonts (base64 data-URI or local files in `public/`). **Do not fetch Google Fonts at render time** — headless Chrome's UA can be served a degraded/subset font.
- Per context, before frame 0: explicitly `document.fonts.load("<weight> <size> '<family>'")` for **every** face/weight the composition uses across its full timeline (`document.fonts.ready` only waits for fonts the browser *decided* to load for currently-rendered text), then `await document.fonts.ready`. Gate this behind a `delayRender` handle.
- Provide a `loadFont()` helper in `motion-kernel` that wraps this pattern.

### 13.3 Assets & `staticFile()`
- Convention: a project `public/` directory. `staticFile('img/hero.jpg')` resolves to a URL under the served bundle (`serveUrl + '/img/hero.jpg'`). In Studio, Vite serves `public/`; in render, the bundler's static server serves it.
- Asset URLs must be deterministic (no cache-busting query hashes that change per run).

### 13.4 Audio
- `<Audio>` and `<AudioReactive>` register assets + per-frame timing/volume into an **AssetManifest** collected during the frame render (volume can be a per-frame function, still deterministic).
- The renderer returns the manifest; the encoder muxes the audio track(s) with correct offset (`startFrom` → input-side `-ss`), volume, and `-shortest` semantics (Appendix A).
- `AudioReactive` analysis fps + start offset **must** equal the composition fps + audio start, or visuals drift from sound.

### 13.5 Video import (v2, but note now)
HTML `<video>` is not frame-accurate (seek imprecision → flicker). v2 adds an `OffthreadVideo`-style component that extracts the exact frame out-of-process via ffmpeg during render and shows it as a still image; preview still uses `<video>` for performance. v1 has no video import — only `<Audio>`.

---

## 14. Data contracts / schemas

### 14.1 Composition manifest (output of `list` / `getCompositions`)
```ts
type CompositionManifest = Array<{
  id: string; fps: number; durationInFrames: number; width: number; height: number;
  defaultProps: Record<string, unknown>;
}>;
```

### 14.2 Asset manifest (renderer → encoder)
```ts
type AssetManifest = {
  audio: Array<{ src: string; startInVideoFrame: number; startFromSeconds: number; durationInFrames: number; volume: number[] /* per-frame */ }>;
};
```

### 14.3 Render job (serializable — the v3 distributed-render boundary)
```ts
type RenderJob = {
  serveUrl: string; compositionId: string; inputProps: Record<string, unknown>;
  frameRange: [number, number]; concurrency: number;
  imageFormat: 'jpeg'|'png'; jpegQuality: number; scale: number;
  codec: string; quality: Quality; outputPath: string;
};
```
Keep the renderer/encoder pure functions of this job so v3 can ship jobs to workers without redesign.

---

## 15. Build phases (do not skip ahead; each phase independently runnable + tested)

**Phase 0 — core loop, ugly output is fine.**
`core` with `useCurrentFrame`/registration (+ real `random`, `staticFile`; **stub** `delayRender`/`continueRender`), a minimal `bundler` (esbuild + entry HTML + static serve), a **single-context** `renderer` (no chunking), `encoder` with correct h264 args (incl. color + CFR from day one — these are not "polish"), `cli render` end-to-end on one hardcoded composition (a div changing color over 60 frames using raw `interpolate` — kernel doesn't exist yet).
**Acceptance:** `motioncore render demo out.mp4` produces a playable MP4 with correct colors. This is the highest-risk part (capture + encode actually working) — de-risk it before any design-layer work.

**Phase 1 — motion kernel v1.**
`useSeekedTimeline` (with ticker.sleep + lagSmoothing(0)), tokens, and the first three components (`KenBurnsImage`, `AnimatedCounter`, `PostProcessLayer`).
**Acceptance:** `examples/basic-promo` (a 15s fake-SaaS promo) renders using **only** motion-kernel components — zero raw `interpolate()` calls in the example.

**Phase 2 — determinism & parallelism hardening.**
Real `delayRender`/`continueRender` barrier, font-loading wait (per context), the clock shim, seeded-random enforcement (lint), multi-context parallel rendering, the chunk-boundary continuity test (§9.3).
**Acceptance:** rendering the same composition at `concurrency=1` and `concurrency=8` produces frame-identical output (on Linux); perceptually identical (diff under tolerance) elsewhere.

**Phase 3 — Studio & remaining components.**
`<Player>` + scrubber, HMR, and `GlowCard`, `NoiseGradientBackground`, `AudioReactive`.
**Acceptance:** a developer goes `motioncore studio` → `motioncore render` without touching renderer internals.

**Phase 4 — production hardening (only after 0–3 solid).**
Retry on flaky captures (tab recycle), structured logging, context recycling + memory soak test (multi-hour render), Changesets release flow, CI rendering `examples/basic-promo` as a smoke test on every commit, `publint`/`attw` gates.

---

## 16. Testing strategy

- **Unit (`core`, `motion-kernel`):** pure logic, no browser. Frame→value math, Sequence offset arithmetic, `random(seed)` stability, timeline seek correctness, token resolution, encoder arg-builder + codec capability-table validation.
- **Component (Vitest browser mode / Playwright provider):** render a kernel component at a fixed frame; assert DOM/visual.
- **Integration (`renderer`, `encoder`):** render a short known composition; assert output file properties (duration, resolution, **`nb_frames` == expected**, CFR) and spot-check pixels at specific frames against checked-in references.
- **Determinism test (critical, §9.3):** same composition at different concurrency must match; chunk-boundary frame rendered two ways must match. **Exact-pixel only on Linux**; perceptual diff with tolerance elsewhere.
- **Color regression:** encode a known sRGB test card; assert decoded YUV/range tags + sampled pixel values are within tolerance (guards the §11.3 conversion).
- **Example as living test:** `examples/basic-promo` re-rendered in CI on every change to `core`/`motion-kernel`/`renderer` — documentation + regression guard.
- **Visual baselines** generated on the Ubuntu CI image (or Playwright Docker image) to avoid cross-OS AA drift (§3.3).

---

## 17. Risks & open questions

| # | Risk / question | Disposition |
|---|---|---|
| R1 | **GSAP license caveats** (§18) constrain a future no-code editor and any GSAP redistribution. | Acceptable for v1 (code-driven). **[OPEN]** before any visual-editor work, get written Webflow consent or pick an alternative engine. |
| R2 | **Cross-OS pixel determinism** is unachievable in general (font AA). | Mitigated by pinning Linux for baselines/CI (§3.3); documented limitation, not a bug. |
| R3 | **macOS deterministic begin-frame path is unreliable.** | v1 capture uses `captureScreenshot` (not begin-frame) so this only matters for v2 WebGL; render farm is Linux anyway. |
| R4 | **`feTurbulence` per-frame grain is CPU-expensive**, could dominate render time. | Pre-bake grain seeds to raster / canvas-generate; keep `PostProcessLayer` grain impl swappable; benchmark in Phase 1. |
| R5 | **`ffmpeg-static` version drift** can silently change encode behavior. | Pin exact version; golden-output color/CFR tests catch regressions. |
| R6 | **Frame-injection store choice** (`useState` vs `useSyncExternalStore`) affects whether capture sees frame n or n-1. | Spec mandates external store + synchronous flush (§4.2); cover with a test that asserts captured frame == requested frame. |
| R7 | **[OPEN] Final package name / npm scope** (`@motioncore/*`?). | Decide before first publish (Phase 4). |
| R8 | **[OPEN] Render OS for this developer (Windows 10).** | Local dev/Studio on Windows is fine; provide a Docker-based `motioncore render` path (or WSL2) for byte-exact output. Decide whether to ship a render Docker image in v1. |

---

## 18. GSAP licensing (read before committing the kernel to GSAP)

**Status (verified):** Webflow acquired GreenSock (Oct 2024) and made the **entire** GSAP toolset — including all former Club plugins (SplitText, MorphSVG, DrawSVG, ScrollTrigger, MotionPath, etc.) — **free for commercial use as of 2025-04-30.** Official wording: *"we're expanding the standard license to cover commercial use, so you're fully empowered to use GSAP anywhere, at no cost to you."* The license is a proprietary **"Standard 'No Charge' GSAP License 2025"** (SPDX `LicenseRef-scancode-gsap-standard-no-charge-2025`), *not* an OSI/permissive license.

**Two caveats that bind Motioncore's direction:**
1. **Anti-competition clause.** Prohibited Uses include implementing GSAP in *"tools that allow users to build visual animations without code that … competes with Webflow's visual animation building capabilities."* → A **code-driven renderer is fine.** A future **no-code visual animation builder** UI on top of GSAP would risk tripping this and require written Webflow consent. (This is an additional reason the visual editor is out of scope, §2.3.)
2. **No redistribution as a resellable toolkit.** Bundling GSAP inside Motioncore and rendered output for normal use is permitted. Sub-licensing/repackaging GSAP so *downstream customers* extract and resell GSAP itself is not — those parties need their own arrangement.

**Obligations:** keep GSAP's copyright/proprietary notices intact; don't reverse-engineer it to build a competing animation engine.

**Contingency:** if R1 ever bites, the kernel's dependency on GSAP is isolated behind `useSeekedTimeline`; a pure-math fallback (Remotion-style `interpolate`/`spring`, which is strictly *more* deterministic but lacks orchestration/plugins) could replace it with bounded blast radius.

---

## Appendix A — Canonical ffmpeg commands

**v1 delivery MP4 (frames + optional audio), color-correct + CFR:**
```bash
ffmpeg \
  -framerate 30 -i frame_%06d.png \           # -framerate is an INPUT option (before -i); default would be 25 → wrong speed
  -i audio.wav \                              # optional
  -c:v libx264 -preset slow -crf 18 -tune animation \
  -vf "scale=in_range=full:out_range=tv:in_color_matrix=bt709:out_color_matrix=bt709,format=yuv420p" \
  -x264-params "colorprim=bt709:transfer=bt709:colormatrix=bt709:range=tv" \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv \
  -fps_mode cfr -r 30 \                       # force constant frame rate
  -c:a aac -b:a 192k -ar 48000 -ac 2 \        # audio (omit block if no audio)
  -movflags +faststart \                      # mp4 streaming; relocates moov atom
  -shortest \                                 # end at shortest stream (drop if you want full audio)
  out.mp4
```
- `yuv420p` is **mandatory** for QuickTime/Safari/hardware compatibility (yuv444p/rgb H.264 plays as green/black).
- Even dimensions required for 4:2:0; pad if a source can be odd: `pad=ceil(iw/2)*2:ceil(ih/2)*2`.
- CRF 18 ≈ visually lossless (Remotion's h264 default); each +6 ≈ halves file size. Delivery range 18–28.
- Verify CFR: `ffprobe -show_entries stream=r_frame_rate,avg_frame_rate,nb_frames out.mp4`.

**Audio offset (`startFrom` seconds into the track):** put `-ss <sec>` as an **input option before** the audio `-i`. Pad short audio with `-af apad -shortest`.

**v2 extension sketches:** vp9 (`-c:v libvpx-vp9 -crf 28 -b:v 0 -c:a libopus`, webm, `yuva420p` for alpha); ProRes 4444 (`-c:v prores_ks -profile:v 4444 -pix_fmt yuva444p10le -alpha_bits 16 -c:a pcm_s16le`, .mov).

---

## Appendix B — Chromium launch flags (Linux render target)

```
# Determinism / color / fonts
--force-color-profile=srgb
--font-render-hinting=none
--hide-scrollbars
--disable-skia-runtime-opts
--disable-partial-raster
--disable-background-timer-throttling
--disable-renderer-backgrounding
--disable-backgrounding-occluded-windows

# Rasterization — pick ONE strategy
--disable-gpu                       # CPU raster (SwiftShader): most reproducible across machines (v1 default)
# --use-gl=angle --use-angle=swiftshader   # software GL for deterministic WebGL (v2)

# Memory / container stability
--disable-dev-shm-usage             # /dev/shm is 64MB in Docker → crashes under render load
--disk-cache-size=67108864
--media-cache-size=0
--no-sandbox                        # ONLY in trusted/containerized envs

# Frame-control path — ONLY if using HeadlessExperimental.beginFrame (v2 WebGL)
# --deterministic-mode  (meta-flag → run-all-compositor-stages-before-draw, disable-new-content-rendering-timeout,
#                        enable-begin-frame-control, disable-threaded-animation, disable-threaded-scrolling,
#                        disable-checker-imaging, disable-image-animation-resync)
```
Runtime per context: `Emulation.setDeviceMetricsOverride` (fixed width/height/`deviceScaleFactor`), `Emulation.setEmulatedMedia` (pin `prefers-reduced-motion`, `prefers-color-scheme`), pinned timezone/locale. Use **`chrome-headless-shell`**, not `--headless=new`, for the deterministic path.

---

## Appendix C — Dependency manifest (scaffold time)

```bash
# workspace root
pnpm add -Dw typescript turbo tsup vitest @changesets/cli publint @arethetypeswrong/cli
pnpm add -Dw @playwright/test eslint

# per package
pnpm --filter @motioncore/core           add react           # peer
pnpm --filter @motioncore/motion-kernel  add gsap             # + react, core (peer/workspace)
pnpm --filter @motioncore/bundler        add esbuild
pnpm --filter @motioncore/renderer       add puppeteer-core   # + chrome-headless-shell pin
pnpm --filter @motioncore/encoder        add ffmpeg-static    # (+ ffmpeg-ffprobe-static if probe needed)
pnpm --filter @motioncore/studio         add vite @vitejs/plugin-react
pnpm --filter @motioncore/cli            add commander
# motion-kernel runtime extras
pnpm --filter @motioncore/motion-kernel  add simplex-noise alea fft.js audio-decode
```
> Note vs. original brief: `renderer` uses **`puppeteer-core` + `chrome-headless-shell`** (not `playwright`) per §3.1; `motion-kernel` gains `simplex-noise`/`alea`/`fft.js`/`audio-decode` for the canvas-gradient and audio-analysis components.

---

## Appendix D — First task for Claude Code (Phase 0 only)

1. Scaffold the pnpm monorepo (§5.1) with Turbo, shared tsconfig, and the empty package skeletons.
2. Implement `core` per §6 — real `useCurrentFrame`/registration/`random`/`staticFile`; **stub** `delayRender`/`continueRender`.
3. Implement a minimal `bundler` (§7) — esbuild build + deterministic entry HTML + static serve URL.
4. Implement a **single-context** `renderer` (§9, no chunking) using `puppeteer-core` + `chrome-headless-shell`, capturing via `Page.captureScreenshot`.
5. Implement `encoder` (§11) with the Appendix-A h264 command — **including color conversion/tagging and CFR from the start** (they are correctness, not polish).
6. One trivial composition: a colored div animating across 60 frames via raw `interpolate()` (motion-kernel does not exist yet).

**Do not** start `motion-kernel`, parallelism, or Studio until Phase 0's acceptance — a playable, color-correct rendered MP4 from the full pipeline — is met and demonstrated. Browser capture + ffmpeg encode working end-to-end is the highest-risk part of the project and must be de-risked before any design-layer work.
