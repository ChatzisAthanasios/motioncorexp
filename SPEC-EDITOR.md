# SPEC-EDITOR — `@motioncore/editor`

**A localhost visual video editor for motioncore: drag-and-drop timeline, full canvas
manipulation, and per-scene AI editing via text prompts — built as a NEW package that
consumes the existing packages and modifies none of them.**

Status: **specification — approved decisions locked, ready to build.**
Companions: [SPEC.md](./SPEC.md) (core pipeline), [SPEC-EDITORIAL.md](./SPEC-EDITORIAL.md),
[GUIDE.md](./GUIDE.md).

---

## §0 Executive summary

Motioncore today is a code-first video framework: compositions are `.tsx`, rendered
deterministically by headless Chromium + ffmpeg, previewed live by `@motioncore/studio`'s
`<Player>`. This spec adds **Motioncore Editor** — `motioncore-editor` in a project
directory opens `http://127.0.0.1:5280`, a browser editor where you can:

1. **See the video as scenes on a timeline** — drag to reorder, drag edges to trim,
   split, duplicate, delete, pick transitions; audio tracks with waveforms underneath.
2. **Manipulate the canvas directly** — click any element in the live preview to select
   the JSX that produced it; drag/resize/rotate with Figma-style handles, snap lines,
   safe-area guides. Edits apply in **0 ms** via an override layer and are **baked into
   the real TSX** (deterministic codemod first, Claude agent for the hard cases).
3. **Edit any scene with a text prompt** — a per-scene AI panel runs a Claude Agent SDK
   session locked to that scene's file, streams its progress as a task list, verifies its
   own work (typecheck + determinism lint + a true-rendered still), and lands as a
   reviewable diff with one-click revert (git checkpoint per prompt).
4. **Export from the UI** — a Remotion-Studio-style render-job queue calling the real
   `renderComposition` + `encode` pipeline, so what you export is byte-exact motioncore
   output.

**The four decisions locked with the user:**

| Decision | Choice |
|---|---|
| Source of truth | **TSX code** — every edit ultimately becomes code; git is the document history |
| AI backend | **Claude Agent SDK** (`@anthropic-ai/claude-agent-sdk`) |
| Direct-manipulation scope | **Full canvas manipulation** (move/resize/rotate/text), not just timeline ops |
| Placement | **New `@motioncore/editor` package**; zero changes to existing packages |

**Three refinements from those decisions (locked in follow-up):**

| Refinement | Choice |
|---|---|
| Drag→code mechanism | **Override layer + bake**: instant sidecar overrides, then bake to TSX (tiered: deterministic codemod → agent) |
| Scene model | **Both**: a `defineScenes` convention for the full experience **and** best-effort static detection for arbitrary/legacy compositions |
| Preview fidelity | **Live `<Player>`-style preview + on-demand true-render still check**; export always via the real pipeline |

---

## §1 Constraints and invariants

- **INV-1 — No existing package changes.** `@motioncore/editor` only *imports*
  `core`, `bundler`, `renderer`, `encoder`, `transitions`, `logger`. Existing files,
  compositions, render logs, and byte-exactness are untouched. The one root-level
  addition permitted is this spec file and, later, the new `packages/editor/` directory
  (a pure addition to the pnpm workspace glob, which already matches `packages/*`).
- **INV-2 — Rendered output is never editor-contaminated.** All editor instrumentation
  (source-tag attributes, override runtime, frame bridge) lives only in the editor's
  Vite preview pipeline. `motioncore render` uses the untouched esbuild bundler; a
  project that renders byte-identical today renders byte-identical after every editor
  session, because the editor's only durable outputs are ordinary TSX edits.
- **INV-3 — Everything durable is code or git.** Overrides are transient staging;
  the manifest convention is plain TSX; AI edits are commits. Deleting `.motioncore/`
  loses caches and un-baked staging only, never the video.
- **INV-4 — Determinism rules are enforced on the editor's own writebacks.** The bake
  codemod and the agent system prompt both encode the project's determinism contract,
  including two rules learned in production here: **never emit fractional
  `transform: scale()` on text** (breaks chunk continuity) and **never animate
  position of rounded/shadowed HTML boxes** (±1 px chunk drift — use inline SVG for
  moving decorated shapes). Every bake runs the determinism ESLint preset on changed
  files before it lands.
- **ENV-1 — This machine.** Windows 10, corporate TLS-inspecting proxy: new
  dependencies must not download binaries at install time (all picks below are pure
  JS); Chrome comes from `MOTIONCORE_CHROME`; use `pnpm -r`, not turbo. Byte-exact
  render baselines remain a Linux/CI concern (SPEC §9); the editor's preview and
  true-render checks are still valid locally.

---

## §2 The question tree

The user asked for the design to be derived as a **merkle tree of questions**: leaves
are answered directly from evidence (this repo's code, product research, library
research, Claude Agent SDK docs); every parent's answer is the *digest of its
children's answers* — if a leaf answer changes, everything above it must be recomputed.
Evidence tags: **[repo]** = this codebase, **[prod]** = product research (Remotion
Studio/Editor Starter, Onlook, Descript, v0, Canva/CapCut, Runway, Flow, Diffusion
Studio, OpusClip), **[tech]** = library/AST/preview research, **[sdk]** = Claude Agent
SDK docs, **[mem]** = production lessons stored in project memory.

```
ROOT
├── A. Product — what exactly are we building?
├── B. Architecture — where does it run and how does it touch motioncore?
├── C. Document model — what is a "scene" when the truth is TSX?
├── D. Canvas — how does clicking pixels edit code?
├── E. Timeline — how do drag/trim/reorder become code?
├── F. AI — how does a text prompt safely edit a scene?
├── G. Fidelity — when do we trust the preview and when the renderer?
├── H. Persistence — undo, checkpoints, crashes, concurrent edits
├── I. Performance — budgets that keep it feeling like Figma
└── J. Delivery — milestones, acceptance, risks
```

### ROOT — Can motioncore be a localhost drag-and-drop, per-scene-AI video editor without altering any existing package?

**⊕ Yes — digest of A–J:** motioncore already exposes every seam the editor needs as
public exports (`startStudio`'s Vite pattern, `FrameContext`/`VideoConfigContext` via
`@motioncore/core/preview`, `getCompositions`, `renderStill`, `renderComposition`,
`encode`) **[repo]**. The industry has converged on exactly the architecture our
constraints force: instant DOM-level overrides written back to source (Onlook), scenes
as a rail + timeline dual view (Descript), AI edits as reviewable checkpointed jobs
(Descript Underlord, v0, Lovable), render-as-job-queue (Remotion Studio) **[prod]**.
Every required capability has a maintained MIT-compatible building block **[tech]**,
and the Agent SDK provides scoped, streamable, interruptible per-scene sessions
**[sdk]**. The one genuinely novel engineering problem — mapping a clicked DOM node to
the user's JSX and writing geometry back without wrecking the file — has a proven
solution (build-time source tags + span-anchored string edits) used in production by
Onlook and react-dev-inspector **[tech]**.

---

### A. Product

**A1. Who is this for, and what jobs must v1 do?**
The motioncore author/user producing explainers and promos (the `attention`, `mario`,
`openeconomy`, `overtone` videos in this repo **[repo]**). Jobs, in priority order:
(1) rearrange and retime scenes without hand-editing frame offsets; (2) fix layout
("move that title up, make the chart smaller") without a code round-trip; (3) delegate
scene-level changes to AI ("make this scene explain X with a bar chart race") and
review them; (4) export the real MP4. Not for v1: collaborative editing, cloud, mobile.

**A2. What must we match from modern editors?**
- From **Remotion Studio**: render queue as a job list (progress, stack-trace-on-fail,
  retry, reveal-in-explorer); zod-schema-driven props editing as the cheap path for
  anything that is a prop, not code **[prod]**.
- From the **Remotion Editor Starter** feature list (a de-facto spec, but a *paid,
  non-redistributable* product — we copy behaviors, never code **[tech]**): trim
  handles with max-extent indicators, split-at-playhead, snapping, marquee multi-select,
  filmstrip thumbnails on clips, waveforms with volume line, drop-file-at-playhead,
  context-switching inspector, Ctrl+S/Z/Shift+Z, IndexedDB asset cache **[prod]**.
- From **Descript**: the scene rail (filmstrip overview, drag to reorder) as the primary
  arrangement surface; AI actions rendered as a visible task checklist, never opaque;
  one undo unit per AI action **[prod]**.
- From **Onlook / v0 / Lovable**: click-element-then-prompt with selection as context;
  **two-tier editing** — deterministic instant path for style/geometry (no LLM, free,
  0 ms) and the LLM only for semantic/structural change; screenshot of the selection
  auto-attached to prompts; checkpoint + restore around every AI action **[prod]**.
- From **Runway/Flow**: per-scene prompt affordances attached to the scene itself;
  parameters editable on-canvas after an AI action **[prod]**.

**A3. What is the minimal lovable surface?**
Single-window, four regions (Onlook/Editor Starter layout **[prod]**):
center **Canvas** (preview iframe + manipulation overlay + transport), bottom
**Timeline** (scene rail + tracks, resizable), right **Inspector** (context-sensitive:
composition → scene → element) with an **AI tab** (per-scene chat), left **rail**
(composition picker, assets, render jobs). Command palette (Ctrl+K) from v1 — cheap and
disproportionately loved.

**A4. Table-stakes interaction conventions?** (digest of **[prod]** §6)
Space play/pause; ←/→ ±1 frame, Shift ±10; Home/End; I/O in/out (already in the studio
Player **[repo]**); J/K/L shuttle; Ctrl+B split at playhead; Ctrl+Z/Ctrl+Shift+Z;
Ctrl+C/V/D; Delete; Ctrl+wheel timeline zoom centered on cursor; S toggles snapping;
click ruler = seek; drag near view edge auto-scrolls; magnetic (ripple) scene track.
Full table in §3.4.

**A5. Explicit non-goals for v1?**
Multi-user/CRDT; arbitrary-website editing (only motioncore projects); editing inside
`node_modules`/kernel internals (selection stops at the usage site, §D2); a JSON
"items" overlay track (§C8 defers it); mobile; cloud rendering; keyframe curve editor
(the kernel's springs/`useSeekedTimeline` own animation; the editor edits *props and
layout*, not keyframes — this is the motioncore-native division of labor).

**⊕ A digest:** a four-panel, keyboard-complete, single-project editor whose
signature loop is *select → instant manipulation or scoped AI prompt → reviewable code
change*, with the render pipeline exposed as a job queue.

---

### B. Architecture

**B1. Package layout?**
One new workspace package:

```
packages/editor/
  package.json           @motioncore/editor — bin: "motioncore-editor"
  src/
    node/                server: CLI entry, Vite orchestration, WS hub, services
      index.ts           startEditor(opts) → { url, close }
      cli.ts             motioncore-editor [--entry --port --open]
      ws.ts              editor protocol hub (path /__mc/ws)
      scenes/            manifest parser + codemods (reorder/trim/insert)
      overrides/         sidecar store + span re-resolution + bake engine
      agent/             Agent SDK orchestration, sessions, checkpoints, MCP tools
      jobs/              render/still/thumbnail/waveform job queue
      tagging/           babel plugin: data-mc-src injection (editor pipeline only)
    client/              editor shell (React SPA served by the same Vite server)
      app/               layout, panels, command palette, shortcuts
      canvas/            stage, overlay (moveable+selecto), guides, selection
      timeline/          rail, tracks, clips, waveforms, playhead
      inspector/         composition / scene / element / AI tabs
      state/             zustand stores + immer patch history
    preview/             runtime injected ONLY into the preview iframe
      bridge.ts          postMessage frame/selection/override channel
      apply-overrides.ts DOM-side live override applier
      probe.ts           element hit-testing, rect reporting, fiber walk (bippy)
```

**B2. How does it reuse existing packages without modifying them?**
Only via public exports **[repo]**: `@motioncore/core/preview` (`FrameContext`,
`VideoConfigContext`) and the registry to render compositions in the iframe exactly as
`studio` does (packages/studio/src/client/Player.tsx:136-140); `@motioncore/bundler`
`bundle()` + `@motioncore/renderer` `renderStill`/`renderComposition`/`getCompositions`
for true stills, thumbnails, and export; `@motioncore/encoder` `encode()`;
`@motioncore/logger` for structured logs. The studio *package* is not imported at
runtime (its Player is ~190 lines **[repo]**); the editor implements its own player
component to add external-store frame state, audio preview, and the overlay — copying
the pattern, not the file, keeps INV-1 while avoiding a dependency on studio internals
that were never public API.

**B3. Server design?**
One Node process: an `http` server with **Vite in middleware mode** (`appType:
'custom'`, `server.middlewareMode`) serving two roots — the editor SPA at `/` and the
**preview iframe app** at `/preview/` (its own entry importing the user's composition
module via the same virtual-entry trick studio uses, packages/studio/src/index.ts:32-48
**[repo]**) — plus a **`ws` WebSocket at `/__mc/ws`** for the editor protocol (separate
from Vite's HMR socket; distinct paths coexist **[tech]**), plus REST for large/binary
(thumbnails, stills, waveform peaks). Long-running work (agent runs, renders,
thumbnail generation) is a job queue in the server; progress streams over WS. File
watching: Vite already HMRs the iframe on TSX change; a chokidar watcher additionally
tells the *editor* to re-resolve spans and mark stale overrides, with an
expected-content-hash set so the editor's own writes don't echo **[tech]**.

**B4. How is it launched without touching `@motioncore/cli`?**
New bin in the new package: `motioncore-editor` (flags: `--entry`, `--port` default
**5280**, `--host` default `127.0.0.1`, `--public-dir`, `--open`). Inside this repo:
`pnpm --filter @motioncore/editor exec motioncore-editor --entry examples/basic-promo/src/index.tsx`.
(Optional, flagged as the only root change if desired later: a `"editor:promo"` root
script — deferred; INV-1 default is no root edits.) Security: bind loopback only,
require a random session token in the URL (`?t=…`) checked by WS + REST to block
drive-by localhost CSRF; Vite host-check stays on against DNS rebinding.

**B5. Multiple projects/entries?**
One editor process = one entry file (matching `motioncore studio` semantics **[repo]**).
The composition picker (left rail) switches among compositions registered by that entry.
Parallel projects = parallel processes on different ports (`--port`), same as the
proven multi-render workflow in this repo **[mem]**.

**⊕ B digest:** one new package, one Node process, two Vite roots (shell + preview
iframe), one WS protocol, job queue for slow work; everything downstream of public
motioncore exports.

---

### C. Document model — scenes when the truth is TSX

**C1. What is a "scene" in code terms?**
The unit users drag, trim, and prompt against. In motioncore terms: an entry in a
top-level sequencing structure — a `<Sequence from durationInFrames>` child, a
`<Series>` child, or a `<TransitionSeries.Sequence>` **[repo]**. The editor formalizes
this with a convention (C2) and approximates it by static analysis for everything else
(C3).

**C2. How is the convention declared without changing `@motioncore/core`?**
`defineScenes` + `SceneStack`, exported from **`@motioncore/editor/scenes`** (new
package, so INV-1 holds). It is deliberately a *literal-array* API so the server can
parse and rewrite it mechanically:

```tsx
// src/myvideo.scenes.tsx  (the editor-owned convention, still plain motioncore code)
import { defineScenes, SceneStack } from '@motioncore/editor/scenes';
import { registerComposition } from '@motioncore/core';
import { Hook } from './scenes/hook';
import { Problem } from './scenes/problem';
import { Demo } from './scenes/demo';

export const scenes = defineScenes([
  { id: 'hook',    title: 'Cold open',  component: Hook,    durationInFrames: 90 },
  { id: 'problem', title: 'The problem', component: Problem, durationInFrames: 150,
    transition: { type: 'fade', durationInFrames: 12 } },
  { id: 'demo',    title: 'Demo',       component: Demo,    durationInFrames: 240 },
]);

registerComposition({
  id: 'myvideo',
  component: () => <SceneStack scenes={scenes} />,
  durationInFrames: totalDuration(scenes),   // helper, also from /scenes
  fps: 30, width: 1920, height: 1080,
});
```

`SceneStack` is a thin runtime that renders the array through
`@motioncore/transitions`' `TransitionSeries` (or plain `Series` when no transitions),
so playback and render semantics are exactly the existing, continuity-tested ones
**[repo]**. Each scene's component lives in its own file (`src/scenes/<id>.tsx`) —
that file is the AI edit boundary (F4). Rules the parser enforces: array literal,
object literals, literal `id`/`durationInFrames`, `component` an imported identifier.
Anything else demotes the composition to best-effort mode (C3).

**C3. How are arbitrary/legacy compositions handled?**
Static analysis (`@babel/parser` on the entry graph): find `registerComposition` calls;
inside the component, detect top-level `<Series>` / `<TransitionSeries>` children and
literal-`from`/`durationInFrames` `<Sequence>`s. Confidence tiers:
- **Literal structure found** → scenes appear on the timeline; reorder/trim supported
  via span-anchored codemods (E2); per-scene prompts supported (the "scene file" is the
  component's defining file).
- **Dynamic structure** (mapped arrays, computed offsets — e.g. the VO-clock pattern
  where durations derive from WAV lengths **[mem]**) → the composition opens
  **view-only** on the timeline (scrub, canvas select, element overrides, whole-video
  prompts still work; reorder/trim disabled with an explanatory tooltip).
- **One-click "Convert for editing"**: an agent task (F9) refactors the composition
  into the C2 convention — the Descript-style migration path. The conversion is a
  normal checkpointed AI edit the user reviews; acceptance requires the duration
  equation and a before/after still to match (G3).

**C4. What editor-owned files exist alongside the code?**
`.motioncore/editor/` in the project: `overrides.json` (staged canvas edits, D5),
`sessions.json` (scene-id → agent session id map, F2), `ui.json` (open panels, zoom,
playhead — cosmetics), `cache/` (thumbs, peaks, stills — regenerable, gitignored). A
generated `.motioncore/editor/README.md` explains each file. Committing
`overrides.json` is allowed but discouraged — the intended state is *baked, therefore
empty*.

**C5. How do durations/offsets recompute on reorder/trim?**
They don't exist as stored offsets — that's the point of C2: `SceneStack` derives
offsets from array order + `durationInFrames`, and `totalDuration(scenes)` feeds
`registerComposition`, so a reorder is *only* an array-element move and a trim is
*only* one integer literal change. In best-effort mode, the codemod rewrites the
affected `from={…}` literals of subsequent sequences and the composition's
`durationInFrames`; if any of those are non-literal, the operation is refused (that
composition is view-only for that op).

**C6. Transitions?**
Per-scene `transition` field (C2) maps to `TransitionSeries.Transition` presets already
shipped (`fade`/`slide`/`wipe`/`clockWipe`/`morph` **[repo]**). Timeline UI: a small
diamond between clips; click → transition picker in the inspector. `SceneStack` owns
the overlap math by delegating to `TransitionSeries` (which already handles audio
stacking during overlaps **[repo]**).

**C7. Audio?**
Two kinds. (a) **Scene-embedded audio** (`<Audio>` inside a scene component): shown as
a read-only waveform strip attached to the scene clip (declarations are discoverable
from the audio manifest the preview registers **[repo]**); edited via prompts or code.
(b) **Track audio** (music bed, VO): the C2 convention adds an optional
`defineAudioTracks([...])` literal in the same file — `{ id, src, atFrame|scene anchor,
volume, duckUnder? }` — rendered by `SceneStack` as ordinary `<Audio>` children, edited
by direct manipulation on the timeline (drag = `atFrame` change, trim = `startFrom`/
`endAt`), baked with the same codemod machinery. The VO-as-master-clock workflow
**[mem]** stays code-side and simply presents as scenes with per-scene VO audio.

**C8. Per-scene metadata the editor needs?**
Derived, never duplicated: title (manifest literal), duration (literal), thumbnail
(cache keyed by content hash, G4), prompt history (from `sessions.json` + git log of
checkpoints), health (typecheck/lint status from the last verification). A JSON
"overlay items" track (Editor Starter-style captions/stickers **[prod]**) is
**deferred** — it would introduce a second document model, contradicting TSX-as-truth;
revisit only if bake friction proves high in practice.

**⊕ C digest:** scenes are a literal-array TSX convention rendered by existing
sequencing primitives; legacy code gets detection + view-only + AI migration; the only
editor-owned state is transient staging and caches (INV-3).

---

### D. Canvas — clicking pixels edits code

**D1. DOM node → source JSX element?**
A ~100-line **babel plugin in the editor's Vite pipeline only** (INV-2) injects
`data-mc-src="relpath.tsx:line:col"` onto JSX elements in user code (skip
node_modules/workspace packages). Rationale **[tech]**: React's `_debugSource` is
removed in React 19 and was never usage-site-precise — dead end; LocatorJS and
react-dev-inspector prove attribute injection works; Onlook ships this in production
(`data-oid`). We choose raw `file:line:col` over Onlook's opaque-ID-plus-map for
debuggability; the span is a *hint*, re-resolved against a fresh parse at bake time
(re-anchor by element name + attribute fingerprint if the file moved underneath us) —
the single biggest reliability lever per **[tech]**.

**D2. Selection altitude — component instance vs internals?**
Walk up `parentElement` from the hit node to the nearest element whose `data-mc-src`
points into the *project's src* — this naturally selects `<KenBurnsImage …>`'s usage
site, not its internal div, because kernel files are never tagged **[tech]**. For
capitalized components the attribute only reaches the DOM if the component forwards
rest props; kernel components are not modified (INV-1), so where the attribute is
absent the preview probe falls back to a **fiber walk** (React 18.3 here; `bippy`
(MIT) traverses `_debugOwner`) to resolve the owning user-code JSX and its rect.
Double-click descends one level (into tagged host elements *inside the user's own
scene file*) — Figma's enter-group convention. Elements from `.map()` share a span;
disambiguate as `(span, nth-instance)` with the index captured at click time.

**D3. Manipulation library?**
**react-moveable + selecto** (MIT) — the only maintained-enough kit with drag/resize/
rotate handles, snap guidelines, bounds, and group transforms on arbitrary DOM inside
scaled containers (`rootContainer`/`zoom` support matters: our stage is
`transform: scale(fit)`, packages/studio/src/client/Player.tsx:133-135 **[repo]**).
Known risk: maintenance frozen since ~2023 — mitigated by using it purely as an
*input device* (read deltas from callbacks; suppress its DOM writes; all visual change
flows through the override layer), pinning the version, and accepting vendoring as the
exit **[tech]**. tldraw is license-excluded (proprietary since v2); konva is the wrong
substrate (canvas scene graph vs live DOM); interact.js would mean hand-rolling all
handle/guide UI **[tech]**.

**D4. Operations in v1?**
Move (translate), resize (width/height or scale for images/SVG), rotate, opacity,
inline text edit (double-click a text node → contenteditable → bake as string-literal
change), delete element, z-order (bring/send), duplicate, and **insert** from a
component palette (curated kernel components with sensible defaults — `FadeIn` title,
`GlowCard`, `BarChart`, `KenBurnsImage`… inserted via codemod as new JSX in the scene
file at the drop point). Alignment buttons (left/center/right/top/middle/bottom
relative to composition) in the inspector.

**D5. Override layer schema and application?**

```jsonc
// .motioncore/editor/overrides.json
{
  "version": 1,
  "overrides": [
    {
      "id": "ovr_9f2c",
      "target": {
        "file": "src/scenes/hook.tsx",
        "span": { "line": 41, "col": 8 },        // hint; re-resolved on parse
        "fingerprint": "h1|class:title|text:Shipped", // re-anchoring aid
        "nth": 0
      },
      "patch": {                                    // the ONLY allowed keys
        "translate": [24, -12], "width": 640, "height": null,
        "rotate": 0, "opacity": 0.9, "text": null, "zIndex": null
      },
      "createdAt": "2026-07-07T12:00:00Z",
      "baked": false
    }
  ]
}
```

Application is DOM-side in the preview iframe (`apply-overrides.ts`): after each
React commit (MutationObserver + rAF batch), match `data-mc-src`/nth → apply as
`element.style` patches. This is Onlook's "ephemeral like DevTools" phase **[prod]**
— 0 ms feedback, no React re-render, no interference with GSAP-owned inline styles
except as declared in D7. Overrides survive HMR (re-applied on the bridge's
post-reload handshake) and are broadcast over WS so the sidecar is always current.

**D6. Bake — how overrides become TSX, and when?**
**Tiered, per the v0 two-tier insight [prod][tech]:**
- **Tier 1 — deterministic codemod (default, instant, free).** Parse the file
  (`@babel/parser`, `ranges: true`), find the element at the re-resolved span, apply
  with **magic-string** span edits: merge `translate/rotate/opacity/width/height` into
  the element's `style` prop (create it if absent; merge into the object literal if
  simple), text edits replace the string/JSXText literal. Only touched bytes change;
  formatting and comments elsewhere are untouched; a range-limited Prettier pass
  tidies the edited lines **[tech]**. Then: determinism ESLint on the file + `tsc
  --noEmit` scoped check; failure = bake rejected, override stays staged, user sees why.
- **Tier 2 — agent bake (automatic escalation).** If the style prop is a complex
  expression (spread, conditional, computed), or the target is a component prop that
  doesn't accept style passthrough, or Tier 1's checks fail — escalate to a scoped
  agent task: "merge these overrides into <file> idiomatically" with the same
  verification loop as any prompt (F6). Structural object-literal merges below
  agent-level complexity use **recast** (mutate just the `ObjectExpression`, reprint
  only that node) **[tech]**.
- **When:** explicit **Bake button** per scene + bake-all; auto-bake prompt when
  starting an AI prompt on a scene with staged overrides (the agent must see real
  code, not code-plus-invisible-patches); warning badge when un-baked overrides exist
  at export time (export renders *code*, so un-baked overrides are excluded by
  design — the badge makes that impossible to miss).

**D7. Conflict with animated values (GSAP/`useSeekedTimeline` owns transform)?**
Policy: **compose, don't fight.** The override applier wraps the target in a
transform *addition* implemented as a CSS custom-property pattern: overrides set
`--mc-ovr-transform` and the applier prepends it (`transform: var(--mc-ovr-transform)
<existing>` recomputed per mutation). At bake time, Tier 1 refuses targets whose
transform is animated (detected: inline transform mutated across two sampled frames)
and instead writes a **wrapper `<div style={{transform}}>`** around the element —
static offset outside, animation inside, semantics preserved. Tier 2 (agent) may do
better (e.g., change the component's layout props like `focalPoint` instead). This is
the honest boundary: the editor adjusts *static placement*; *animation* remains the
kernel's job (A5).

**D8. Snapping/guides?**
Moveable's `snappable` with: composition edges/center, other tagged elements' edges/
centers, and **safe-area guides** from `useAspect` conventions (title-safe/action-safe
at 90/80%) **[repo]**. Magenta guide lines, few-px threshold, Alt disables — the
Canva/Figma convention **[prod]**.

**D9. Determinism guardrails on writeback?**
Encoded in both bake tiers and the agent prompt (INV-4): geometry as
`translate`/`width`/`opacity`, **never fractional `scale()` on text** **[mem]**;
if the user resizes text, bake emits a `fontSize` change, not a scale transform;
moving decorated boxes only get *static* position changes (safe), and the agent is
warned that *animating* them across chunks requires SVG **[mem]**.

**⊕ D digest:** build-time source tags + parent-walk selection give code-anchored
picking without kernel changes; a sidecar override layer gives 0 ms manipulation; a
two-tier bake (span codemod → scoped agent) turns staging into clean, lint-verified,
determinism-safe TSX.

---

### E. Timeline

**E1. Track model?**
Top: **scene track** (the rail — one row, magnetic/ripple, transitions as diamonds).
Below: **audio tracks** (from C7's track audio + read-only scene-embedded strips).
A video-overlay/items track is deferred (C8). Scene thumbnails double as the Descript
scene rail; there is no separate rail widget — one surface, two zoom idioms
(zoomed-out = rail, zoomed-in = NLE) **[prod]**.

**E2. Drag/trim semantics → code?**
Scene drag-reorder = move array element (C2) — ripple by definition. Trim = edit
`durationInFrames` literal; trim handles show max-extent hints where inferable (e.g.
flipbook frame count, audio length) **[prod]**. Split-at-playhead on a scene =
**scaffolded refactor**: Tier-1 codemod duplicates the manifest entry with durations
`[0,p)`/`[p,end)` and adds a `clipOffset` prop only if the scene component declares
support; otherwise it's offered as an agent task ("split this scene at frame N into
two components") — honest about what a code-native split means. Duplicate/delete =
array codemods (delete leaves the component file; a "prune unused scene files" tidy
action is offered, never automatic). Timeline ops on best-effort compositions follow
C5's literal-only rule. All ops are **optimistic**: the UI applies to an in-memory
manifest instantly, the codemod lands within ~100 ms, Vite HMRs the iframe;
if the codemod fails the UI rolls back with a toast.

**E3. Zoom/snap/playhead?**
Single `pxPerFrame` scalar; Ctrl+wheel zoom centered on cursor; snap targets = clip
edges, playhead, integer seconds, markers (toggle S, momentary Alt) **[prod]**. The
playhead is the same external frame store the canvas uses (I1) — one source of truth;
ruler click/drag seeks; follow-playhead auto-scroll during playback.

**E4. Clip thumbnails and waveforms?**
Thumbnails: **through the real renderer** — background jobs run `renderStill` at
160×90 every N frames per scene into `cache/thumbs/` keyed by (bundle hash, scene,
frame); lazily rendered as they scroll into view; invalidated by chokidar on scene-file
change **[tech]**. This is uniquely cheap for us (deterministic renderer already
exists) and pixel-honest. The live canvas covers the current frame instantly, so
thumb latency (~1–2 s) is ambient, not blocking. Waveforms: precomputed min/max peak
JSON via the existing ffmpeg dependency (small Node job, `cache/peaks/`), drawn to
per-clip `<canvas>` — no wavesurfer needed **[tech]**.

**E5. Libraries?**
Hand-rolled tracks (absolutely-positioned divs + pointer-event drags for move/trim) +
**dnd-kit** for cross-surface drags (palette→canvas, asset→timeline) +
`@tanstack/react-virtual` if track count ever demands it — the consensus endpoint;
`react-timeline-editor` is abandoned and Remotion's timeline products are paid and
non-redistributable **[tech]**.

**E6. Undo/redo across timeline+canvas+AI?**
One user-visible stack, two engines (H2): sidecar/UI ops as immer inverse patches
(coalesced per gesture — record on pointer-up); code-touching ops (codemod, bake,
agent) as **git checkpoints** where undo = `git restore --source=<ckpt> -- <files>`
plus the paired sidecar snapshot — a bake is one atomic unit (code diff + consumed
overrides) or overrides would double-apply **[tech]**.

**⊕ E digest:** the timeline is a thin, hand-rolled view whose every mutation is
either an array/literal codemod (instant, deterministic) or an explicitly-scoped agent
task — nothing on it exists outside code.

---

### F. AI — text prompts editing scenes

**F1. SDK, auth, spawn model?**
`@anthropic-ai/claude-agent-sdk`, `query()` per prompt, from the editor server
**[sdk]**. Auth: `ANTHROPIC_API_KEY` in the server env — the SDK does not permit
third-party products to piggyback claude.ai subscription login **[sdk]**; the editor
surfaces a first-run setup screen (key presence check, never stores the key itself —
env/`.env` only). Setting `pathToClaudeCodeExecutable` to the locally-installed
`claude` binary avoids install-time binary downloads (ENV-1) **[sdk]**.

**F2. Session model?**
**One persistent session per scene** (`resume: sessionId`, map in `sessions.json`) so
"make it more blue" follows "add a bar chart" with context **[sdk]**. "New thread"
button per scene resets; `forkSession: true` powers **variant exploration** ("try a
version with…" → forked session + git branch checkpoint; compare stills side-by-side;
keep one). Whole-video prompts (F8) get their own session.

**F3. What context does the agent get?**
System prompt: preset `claude_code` + append **[sdk]**: motioncore mental model (frame
purity, `useCurrentFrame`, no wall-clock), the determinism contract incl. the two
production rules (INV-4), the kernel vocabulary summary (component names + one-liners,
tiers 1–5 — from GUIDE **[repo]**), the scene contract (file path, duration, fps,
canvas size, props), and output discipline (edit only the scene file; keep it a pure
function of frame). `settingSources: ['project']` loads the repo's CLAUDE.md if
present. Attached per prompt: the scene source, the manifest entry, staged overrides
(if any, with the auto-bake rule from D6), and a **screenshot of the current frame /
selected element** (v0's pattern **[prod]**) captured from the preview.

**F4. Tool policy?**
`permissionMode: 'acceptEdits'` with a **`PreToolUse` hook allow-listing writes to the
scene's file (and files the user explicitly adds)**; reads are unrestricted within the
project; `Bash` restricted to the verification commands (`tsc`, `eslint`, the still
tool) **[sdk]**. In-process MCP tools (`createSdkMcpServer`) **[sdk]**:
- `render_still(frame)` → true-pipeline PNG of the scene at a frame (returns image);
- `get_scene_manifest()` / `get_video_config()`;
- `typecheck()` / `lint_determinism()` → scoped verification with parsed results;
- `read_overrides()` → staged canvas edits to honor during a bake;
- `capture_preview(frame)` → fast live-preview screenshot when pixel truth isn't needed.

**F5. Progress UX?**
Stream `assistant`/`tool_use`/`stream_event` messages over WS into the scene's AI tab
as a **task checklist + running commentary** (Descript Underlord pattern **[prod]**),
including `render_still` images inline. On `result`: cost + duration + a **diff card**
(before/after code, before/after still) with *Keep* / *Revert* (checkpoint, F7).
`query.interrupt()` wired to a Stop button **[sdk]**. `maxTurns` and `maxBudgetUsd`
per prompt (defaults 25 / $2, settings-editable); `error_max_*` results surface as
resumable, not silent failures **[sdk]**.

**F6. Verification loop?**
The agent's definition-of-done, enforced by prompt + the hook denying completion
claims cheaply: after editing it must (1) `typecheck()`, (2) `lint_determinism()`,
(3) `render_still` at 2–3 representative frames and self-review against the request.
The server independently repeats (1)–(2) before marking the run green (never trust
self-report alone). HMR shows the result live in the canvas *during* the run —
file-watch → iframe hot update works mid-agent **[tech]**.

**F7. Checkpoint/rollback?**
Before every run: `git add -A && git commit` on a **shadow ref**
(`refs/mc-checkpoints/<ts>`, keeping the user's branch history clean) plus sidecar
snapshot. Revert = restore files from the ref + snapshot. The AI tab lists checkpoints
per scene ("before: make the title punchier") — Lovable-style version rail **[prod]**.
Works even when the project repo is the motioncore monorepo (paths are scoped);
requires a git repo — the editor offers `git init` for bare folders on first run.

**F8. Whole-video prompts?**
A video-level AI tab with write access to the manifest file + all scene files (same
hook mechanism, wider allowlist): "tighten pacing by 15%", "restyle to the overtone
brand tokens", "add a recap scene before the outro". Same checkpoint/diff/verify loop;
the diff card groups per-file changes. Scene-level remains the default affordance —
scoped prompts are cheaper, faster, and easier to review.

**F9. Generate a new scene from a prompt?**
"+ New scene" → prompt + optional template picker (blank / title / chart / character /
whiteboard / map — thin TSX scaffolds shipped in `@motioncore/editor/templates`
exercising the kernel per GUIDE). Agent writes `src/scenes/<id>.tsx`, codemod inserts
the manifest entry at the drop position. Also powers C3's "Convert for editing"
migration.

**F10. Cost/latency/concurrency?**
Sonnet-tier default model, model picker per prompt (Opus/Fable for hard asks)
**[sdk]**. Parallel `query()` calls are supported **[sdk]**; the editor allows
concurrent runs on *different* scenes (file allowlists are disjoint) and queues runs
on the same scene. A subtle risk — concurrent agents editing the shared manifest — is
avoided because agents may only touch scene files; manifest changes are codemods
serialized by the server.

**F11. Agent breaks the build?**
Vite surfaces the compile error in the iframe; the server detects it (Vite error
hook), feeds it back into the same session ("your edit broke the build: <error> — fix
it") for up to 2 auto-repair turns, then offers revert-to-checkpoint. The verification
gate (F6) makes shipped-broken states rare; the checkpoint makes them free.

**⊕ F digest:** per-scene, file-scoped, checkpoint-wrapped, self-verifying agent
sessions with streamed task-list UX and hard cost/turn ceilings — AI as a reviewable
collaborator, never an opaque mutation.

---

### G. Fidelity — preview vs renderer

**G1. Canvas = live preview.**
The preview iframe renders the composition through `FrameContext`/`VideoConfigContext`
exactly like studio's Player (packages/studio/src/client/Player.tsx:136-140 **[repo]**)
— ~99% faithful, instant. Known deltas (Windows text AA vs Linux baselines, README
"Requirements" **[repo]**) are inherent to any live preview and are why G3 exists.

**G2. HMR without losing editor state?**
The iframe is its own Vite app/module graph **[tech]**: scene-file edits hot-update
*inside the iframe* (full-reload semantics, as studio established — registry
indirection defeats Fast Refresh, packages/studio/src/index.ts:57-66 **[repo]**) while
the editor shell (selection, undo stack, playhead, chat) never re-renders. The bridge
re-handshakes after reload: pushes current frame, re-applies overrides, re-queries
selection rects.

**G3. True-render check?**
"Check frame" button (and `render_still` MCP tool): server bundles via the *real*
esbuild bundler + `renderStill` at the current frame → the canvas shows a
**live/rendered comparison slider** with a pixel-diff heat toggle. Auto-suggested
after bakes and agent runs (their verification already produced the still). This is
the honest answer to "Windows preview ≠ CI pixels": don't pretend, make truth one
click away.

**G4. Export?**
Render panel = job queue (Remotion Studio pattern **[prod]**): each job =
`bundle` → `renderComposition` → `encode` with the standard flags (concurrency, crf,
scale — same defaults as the CLI **[repo]**), streamed progress (the renderer's
per-frame progress → WS), failed jobs keep stack traces + retry, done jobs get
reveal-in-explorer. Export always renders **committed code** (D6's un-baked-overrides
badge gates this). Renders run in-process but on the job queue, serialized by default
(Chrome instances are heavy; ENV-1 machine) with a setting for parallel jobs.

**G5. Audio in preview?**
Studio's Player is silent **[repo]**. The editor adds a best-effort audio engine in
the *shell* (not the iframe): it reads the audio manifest the preview registers
(declarations are exposed by core for the renderer already **[repo]**), instantiates
`<audio>` elements, and keeps them within ±1 frame of the playhead during playback
(seek-on-scrub, mute-on-pause). Envelope volumes are approximated per rAF tick.
Preview-only; the mux path in the encoder remains the truth.

**⊕ G digest:** live preview for feel, one-click true stills for truth, the real
pipeline for export — three fidelity tiers, each labeled, none conflated.

---

### H. Persistence, undo, safety

**H1. On disk:** code (git) + `.motioncore/editor/{overrides,sessions,ui}.json` +
regenerable `cache/`. In memory: undo stacks, live manifest model, WS session state.
**H2. Undo:** immer `produceWithPatches` inverse-patch stack for sidecar/UI ops;
git shadow-ref checkpoints for every code-touching op; one interleaved user-visible
stack; bake/agent = atomic pairs (E6) **[tech]**.
**H3. Crash recovery:** overrides/sessions are flushed on every change (atomic
write-rename); on restart the editor reloads staging and offers "you have un-baked
overrides from a previous session". Checkpoints survive by construction (git).
**H4. External edits while open (user edits scene in VS Code):** chokidar → re-parse,
re-resolve spans, re-anchor or mark-stale overrides (stale = shown greyed with a
"re-attach" affordance), refresh manifest model, HMR preview — the editor treats
*itself* as just another writer to the same truth (TSX), which is the deep benefit of
the code-as-truth decision.

**⊕ H digest:** nothing to lose but caches; every destructive path has an inverse;
external editors are first-class co-writers.

---

### I. Performance budgets

**I1. Scrub:** playhead in an external store (`useSyncExternalStore`), rAF-throttled
pointer updates, only frame-consumers re-render; `isScrubbing` flag lets heavy scenes
degrade (pause `<video>` seeks to rAF cadence) **[tech]**. Budget: 30 fps scrub on the
`kurzgesagt-style` example on this machine.
**I2. Override application:** ≤ 1 frame (16 ms) from pointer-move to painted override
(DOM style patch path, no React) **[prod]** (Onlook's bar).
**I3. Codemod ops:** ≤ 150 ms perceived (optimistic UI + async write, E2).
**I4. Thumbs/peaks:** fully off the interaction path (background jobs, lazy, cached)
**[tech]**. **I5. Agent runs:** streaming-first UX so perceived latency = time-to-first
-task, not time-to-done; budgets per F5.

---

### J. Delivery (digest — full plan in §13)

Five milestones, each independently shippable: **M0** shell + preview parity →
**M1** timeline on the convention + codemods + undo → **M2** canvas selection +
overrides + Tier-1 bake → **M3** per-scene AI with checkpoints + verification →
**M4** export queue, audio preview, true-render diff, best-effort mode, template
gallery. Risks and acceptance criteria in §13–§14.

---

## §3 Product spec (UX)

### 3.1 Layout

```
┌───────┬─────────────────────────────────────────────┬───────────────┐
│ Rail  │                Canvas                       │  Inspector    │
│       │  ┌───────────────────────────────────────┐  │  ┌─────────┐  │
│ Comps │  │        preview iframe (scaled)        │  │  │ Design  │  │
│ Assets│  │   + selection overlay + guides        │  │  │ Scene   │  │
│ Render│  └───────────────────────────────────────┘  │  │ AI ✦    │  │
│ jobs  │  transport: ⏮ ◀ ▶ ⏭ · frame/timecode · fit  │  └─────────┘  │
├───────┴─────────────────────────────────────────────┴───────────────┤
│ Timeline: ruler · scene track (thumbs, transitions) · audio tracks  │
└──────────────────────────────────────────────────────────────────────┘
```

- **Canvas**: checkerboard surround; composition frame at `scale(fit)` with manual
  zoom (Ctrl+wheel, 0 = fit, 1 = 100%); overlay renders selection box, handles,
  snap lines, safe-area guides (toggle), and the un-baked-override badge per element.
- **Inspector tabs**: *Design* (element selected: X/Y/W/H/rotation/opacity/text/font
  -size, alignment; scene selected: title, duration, transition; nothing: composition
  W/H/fps + props editor for `defaultProps`), *AI* (scene chat: prompt box, task
  stream, diff cards, checkpoint rail, model + budget picker).
- **Rail**: composition picker; asset browser (`public/`, drag to canvas/timeline =
  agent-assisted insert); render-job list.
- **Command palette** (Ctrl+K): every action, scene jump, "prompt this scene…".

### 3.2 The three edit paths (single mental model)

| Path | Latency | Mechanism | Lands as |
|---|---|---|---|
| Direct manipulation | 0 ms | override layer | staged → **bake** → codemod/agent TSX edit |
| Timeline ops | ~100 ms | optimistic UI + codemod | TSX edit (manifest array/literals) |
| AI prompt | seconds–minutes | scoped agent session | TSX edit behind checkpoint + diff review |

All three converge on git-visible TSX — one truth, three input devices.

### 3.3 Selection & manipulation behavior

Click = select nearest user-code element (D2); Shift+click = multi; marquee via
Selecto; Esc = deselect; double-click = descend / inline text edit; Tab cycles
siblings. Handles: 8-point resize, rotation knob above, Shift = constrain, Alt =
from-center. Arrow keys nudge 1 px (Shift 10). Right-click: duplicate, delete,
z-order, "Prompt about this…" (opens AI tab with element context pre-attached).

### 3.4 Keyboard map (v1)

| Keys | Action |
|---|---|
| Space / J / K / L | play-pause / reverse / stop / forward (repeat = 2×, 4×) |
| ← → (+Shift) | ±1 (±10) frames · nudge selection when element focused |
| Home / End / I / O | start / end / in / out |
| Ctrl+B | split scene at playhead |
| Ctrl+Z / Ctrl+Shift+Z | undo / redo (unified stack) |
| Ctrl+C/V/D, Delete | copy / paste / duplicate / delete (scene or element) |
| Ctrl+wheel, +, −, 0 | zoom (canvas or timeline under cursor) |
| S / Alt (held) | toggle / suspend snapping |
| Ctrl+K | command palette |
| Ctrl+S | flush staging + write ui.json (everything already autosaves) |
| Ctrl+Enter (AI tab) | send prompt |

---

## §4 Architecture

### 4.1 Process & data flow

```
motioncore-editor --entry src/index.tsx
└── Node server (127.0.0.1:5280, token-gated)
    ├── Vite middleware ── /            editor shell SPA
    │                  └── /preview/    iframe app: user entry (virtual module)
    │                                   + preview runtime (bridge/probe/overrides)
    ├── ws /__mc/ws     editor protocol (state, ops, agent events, job progress)
    ├── REST /__mc/*    stills, thumbs, peaks, diffs (binary/large)
    └── services
        ├── scenes      parse manifest / detect legacy / codemods
        ├── overrides   sidecar store · span re-resolution · bake tiers
        ├── agent       Agent SDK sessions · hooks · MCP tools · checkpoints
        └── jobs        thumbs · peaks · stills · renders (bundle→render→encode)
```

Frame state: editor shell owns the playhead store; `postMessage` bridge drives the
iframe's `FrameContext` provider (same contexts as render bootstrap **[repo]**), so a
paused editor frame is exactly the frame the renderer would capture.

### 4.2 New package dependencies (all pure-JS, MIT/BSD)

`vite`, `@vitejs/plugin-react` (babel pipeline hosts the tagging plugin), `ws`,
`chokidar`, `react-moveable`, `selecto`, `@dnd-kit/core`, `@tanstack/react-virtual`,
`zustand`, `immer`, `magic-string`, `@babel/parser`, `recast`, `prettier` (range
mode), `bippy`, `zod`, `@anthropic-ai/claude-agent-sdk`, `commander`. Workspace deps:
`core`, `bundler`, `renderer`, `encoder`, `transitions`, `logger`, `eslint-config`
(for the determinism lint run).

---

## §5–§12 Detailed contracts

### 5. WS protocol (client ⇄ server, JSON messages, `id`-correlated)

Client→server: `manifest.get` · `timeline.op {reorder|trim|split|duplicate|delete|
setTransition|audioMove|audioTrim}` · `override.set|clear` · `bake.run {sceneId|all}`
· `agent.prompt {scope, text, attachments}` · `agent.interrupt` · `agent.revert
{checkpointId}` · `still.check {frame}` · `job.start {render|thumbs}` · `job.cancel`.
Server→client: `manifest.state` (full model after every change — small, simple) ·
`override.state` · `bake.result {ok|rejected, reason, diff}` · `agent.event {init|
text|tool_use|tool_result|image}` · `agent.result {cost, usage, diff, checkpointId}`
· `fs.changed {files, staleOverrides}` · `job.progress|done|failed` · `vite.error`.

### 6. Scene manifest model (server-parsed, wire form)

```ts
interface SceneModel {
  compositionId: string;
  mode: 'convention' | 'detected' | 'view-only';
  file: string;                      // manifest or composition file
  scenes: Array<{
    id: string; title: string; file: string;      // component's defining file
    durationInFrames: number; span: Span;          // literal's span for codemods
    transition?: { type: string; durationInFrames: number; span: Span };
    editable: { reorder: boolean; trim: boolean; prompt: boolean };
    health: 'ok' | 'typecheck' | 'lint' | 'build';
  }>;
  audioTracks: Array<{ id: string; src: string; atFrame: number;
    durationInFrames: number; spans: Record<string, Span>; editable: boolean }>;
  fps: number; width: number; height: number; durationInFrames: number;
}
```

### 7. Agent session record (`.motioncore/editor/sessions.json`)

```ts
interface SceneSession {
  sceneId: string; sessionId: string; model: string;
  checkpoints: Array<{ id: string; ref: string; label: string; at: string;
    costUsd: number; kept: boolean }>;
}
```

### 8. Render job record

```ts
interface RenderJob {
  id: string; compositionId: string; out: string;
  opts: { concurrency: number; crf: number; scale: number; imageFormat: 'png'|'jpeg' };
  status: 'queued'|'bundling'|'rendering'|'encoding'|'done'|'failed'|'cancelled';
  progress: { frame: number; total: number }; error?: string; startedAt: string;
}
```

### 9. Tagging plugin contract

Input: user-project files only (path filter). For every `JSXOpeningElement`: inject
`data-mc-src` (host elements) / prop (components — reaches DOM only where components
spread rest props; fiber fallback otherwise, D2). Dev-only, editor-pipeline-only
(INV-2). Idempotent; skips elements that already carry the attribute (e.g. via manual
annotation).

### 10. Bake engine contract

`bake(file, overrides[]) → {ok, diff} | {rejected, reason}`. Steps: parse fresh →
re-anchor spans (name+fingerprint+nearest-position; ambiguity ⇒ rejected with
"re-select the element") → classify target (simple style literal | complex | animated
transform | component prop) → route Tier 1 (magic-string) / recast / Tier 2 (agent)
per D6/D7 → range-Prettier → determinism-lint + scoped typecheck → write via
expected-hash set (B3) → mark overrides `baked`, record checkpoint.

### 11. Verification commands (shared by bake + agent + health)

`tsc --noEmit -p <project>` scoped by file where possible; `eslint --config
@motioncore/eslint-config <changed files>`; `renderStill` smoke at scene frames
{first, mid, last} with `MOTIONCORE_CHROME` honored (ENV-1).

### 12. Performance budgets — normative

Override apply ≤ 16 ms; timeline op perceived ≤ 150 ms; scrub ≥ 30 fps on
`kurzgesagt-style`; editor cold start ≤ 5 s excluding first Chrome launch; agent
time-to-first-event ≤ 3 s (streaming).

---

## §13 Milestones & acceptance criteria

**M0 — Shell & preview parity (foundation).**
Package scaffold; server + two Vite roots + WS + token; iframe preview with frame
bridge; transport + keyboard parity with studio Player; composition picker.
*Accept:* `promo` and `kurzgesagt-style` open, scrub at budget, HMR preserves editor
state, `pnpm -r build && pnpm continuity` untouched-green (INV-1/2 proof).

**M1 — Timeline on the convention.**
`defineScenes`/`SceneStack`/templates; manifest parser + codemods (reorder/trim/
duplicate/delete/transition); optimistic ops; unified undo; thumbnails + peaks jobs;
one example migrated by hand as the reference project (a *new* example dir — existing
examples untouched).
*Accept:* drag-reorder lands as a clean one-hunk git diff in <150 ms perceived;
`motioncore render` of the reordered video matches the timeline; undo restores both
code and UI.

**M2 — Canvas manipulation.**
Tagging plugin; selection walk + fiber fallback; moveable/selecto overlay; override
layer + WS sync + persistence; Tier-1 bake + range-Prettier + verification; inline
text edit; snapping + safe-area guides; inspector Design tab.
*Accept:* drag a title in `hook.tsx`, see 0 ms feedback, bake produces a
lint-clean ≤3-line diff; text resize emits `fontSize` (never scale — INV-4 test);
un-baked badge blocks export.

**M3 — AI per scene.**
Agent service (sessions, hooks allowlist, MCP tools, checkpoints, budgets); AI tab
(stream, task list, diff cards, revert, variants via fork); Tier-2 bake escalation;
build-break auto-repair loop; whole-video scope; "Convert for editing" migration.
*Accept:* "make the counter count to 50,000 and add a drum-hit shake on arrival"
lands verified (typecheck+lint+still) with a reviewable diff and a working revert;
a dynamic legacy composition converts to the convention with matching before/after
stills.

**M4 — Fidelity & polish.**
Render-job queue + export; true-render comparison slider + pixel-diff; audio preview
engine; best-effort detected-mode ops; component palette inserts; command palette;
docs (`GUIDE-EDITOR.md`) + `motioncore-editor` README.
*Accept:* export from UI is byte-identical to the CLI render of the same commit;
render queue survives a failed job with retry; a never-migrated legacy composition
supports select + override + prompt (view-only timeline).

---

## §14 Risks & mitigations

| # | Risk | Sev | Mitigation |
|---|---|---|---|
| 1 | react-moveable frozen; breaks with future React | M | input-device-only usage (D3); pinned; vendor/fork exit (MIT); hand-rolled overlay fallback is ~500 lines **[tech]** |
| 2 | Span re-anchoring picks the wrong element after external edits | H | fingerprint + name + nearest-position; ambiguity ⇒ refuse & re-select (never guess); overrides are staging, so worst case is a lost drag, not lost code |
| 3 | Agent edits degrade code quality over many prompts | M | scoped files + verification gate + diffs the user actually reviews; periodic "tidy this scene" prompt is a user action, not automatic |
| 4 | Bake writes fight GSAP-owned transforms | M | animated-transform detection ⇒ wrapper strategy or agent escalation (D7); never merge into animated inline styles |
| 5 | API key friction / cost surprise | M | first-run setup screen; per-prompt budget ceiling + running cost in the AI tab **[sdk]** |
| 6 | Windows preview ≠ CI pixels erodes trust | L | three-tier fidelity story is explicit in UI (G3); true-still one click away |
| 7 | Concurrent writers corrupt state (agent + user + codemod) | M | server serializes all code writes through one queue + expected-hash echo filter (B3); manifest writes are codemod-only (F10) |
| 8 | Scope creep toward a JSON-document NLE | M | C8/A5 non-goals pinned; every feature must answer "what TSX does this land as?" |

---

## §15 Deferred questions (recorded, not blocking)

Overlay/items JSON track (C8) · keyframe curve editing vs kernel props (A5) ·
SWC port of the tagging plugin for speed · props editor driven by zod schemas on
`registerComposition` (needs a core-side optional field — revisit INV-1 with a
separate proposal) · multi-composition timelines (montage of compositions) ·
collaborative editing · packaging the preview probe as a reusable devtool.

---

## Appendix A — research base (key sources)

Remotion Studio visual editing & render queue — remotion.dev/docs/visual-editing,
remotion.dev/blog/4-0 · Remotion Editor Starter feature spec (paid; behaviors only) —
remotion.dev/docs/editor-starter/features · Building-a-timeline guide —
remotion.dev/docs/building-a-timeline · Onlook (Apache-2.0) architecture: build-time
`data-oid` tags, ephemeral-override-then-AST-writeback, git-backed AI versions —
github.com/onlook-dev/onlook, docs.onlook.com/developers/architecture · v0 Design
Mode two-tier editing — v0.app/docs/design-mode · Lovable select-and-prompt —
docs.lovable.dev/features/design · Descript scenes/rail/Underlord —
help.descript.com (scenes overview, scene rail), descript.com/underlord · Diffusion
Studio agent-drives-editor-API — github.com/diffusionstudio/core · Runway timeline &
Aleph — help.runwayml.com · Google Flow SceneBuilder — blog.google (Flow/Veo) ·
OpusClip ClipAnything — opus.pro · react-dev-inspector compiler plugins & user-code
walk — react-dev-inspector.zthxxx.me · LocatorJS data-attribute injection —
locatorjs.com · React 19 `_debugSource` removal — github.com/facebook/react
issue #31981, PR #28265 · react-moveable/selecto — github.com/daybrush/moveable ·
tldraw license exclusion — tldraw.dev/community/license · dnd-kit —
github.com/clauderic/dnd-kit · recast — github.com/benjamn/recast · magic-string —
github.com/rich-harris/magic-string · wavesurfer v7 peaks (BSD-3; optional) —
github.com/katspaugh/wavesurfer.js · Vite middleware mode & HMR API — vite.dev/guide/
api-javascript · Claude Agent SDK (TypeScript): query/resume/fork, permissionMode,
PreToolUse hooks, canUseTool, createSdkMcpServer, interrupt, maxBudgetUsd, streaming
message types, API-key auth requirement — code.claude.com/docs/en/agent-sdk/typescript
and siblings.
