# Motioncore Editor — user guide

`@motioncore/editor` is the localhost visual editor for motioncore projects: a
drag-and-drop timeline, direct canvas manipulation, per-scene AI editing via text
prompts, and one-click export through the real render pipeline. The full design
rationale lives in [SPEC-EDITOR.md](./SPEC-EDITOR.md); this guide is how to use it.

**The one idea:** TSX is the only source of truth. Every drag, trim, and prompt lands
as an ordinary, reviewable code edit — git is your document history, and `motioncore
render` of the same commit always matches what the editor shows.

## 1. Launch

```bash
# inside a motioncore project (or use --entry):
pnpm --filter @motioncore/example-editor-demo edit
# or directly:
motioncore-editor --entry src/index.tsx --open        # default port 5280
```

Open the **exact URL printed in the terminal** — it carries a per-session token;
requests without it are refused (the editor serves your project source).

Environment notes (Windows/proxy setups): set `MOTIONCORE_CHROME` to your Chrome for
thumbnails, true-frame checks, and export. AI prompts need `ANTHROPIC_API_KEY`, or a
logged-in Claude Code CLI that the Agent SDK can spawn.

## 2. Make a composition editable: the scene convention

The timeline and per-scene AI need scenes declared as a **literal array** the editor
can parse and rewrite mechanically:

```tsx
import { registerComposition } from '@motioncore/core';
import { defineScenes, SceneStack, totalDuration } from '@motioncore/editor/scenes';
import { Hook } from './scenes/hook';        // one file per scene = the AI edit boundary

export const scenes = defineScenes([
  { id: 'hook', title: 'Cold open', component: Hook, durationInFrames: 90,
    transition: { type: 'fade', durationInFrames: 12 } },   // transition INTO the next scene
  // …
]);

registerComposition({
  id: 'demo',
  component: () => <SceneStack scenes={scenes} />,
  durationInFrames: totalDuration(scenes),   // Σ scenes − Σ transition overlaps
  fps: 30, width: 1280, height: 720,
});
```

Rules (violations demote the timeline to view-only, with the reason shown): array and
object literals only; literal `id`/`durationInFrames`; `component` an imported
identifier; transition types from `fade · slide · wipe · clockWipe · whipPan · morph ·
filmBurn · lightLeak`. `examples/editor-demo` is the reference project. Compositions
without the convention still open — scrub, canvas-edit, true-frame — just without
timeline arrangement.

> New project gotcha: the project needs its own `tsconfig.json` (with the standard
> `jsx: "react-jsx"` base) or the preview renders blank.

## 3. Timeline

Drag clips to reorder (ripple by construction — order IS the array), drag a clip's
right edge to trim, click the diamond between clips to cycle transitions, click a clip
to select + seek, `Ctrl+B`-style ops via keys below. Every op is a **span-anchored
codemod**: a reorder is one clean diff hunk, a trim changes one integer, and
`Ctrl+Z` replays the server-computed inverse — byte-identical.

Clip thumbnails are rendered through the real pipeline (so they're pixel-honest) and
appear lazily; without Chrome the clips are label-only.

## 4. Canvas

Click any element in the preview to select it (selection resolves to *your* JSX via
build-time source tags — clicking inside a kernel component selects its usage site).

- **Drag** to move · **handles** to resize · **double-click** to edit text inline ·
  arrows nudge (Shift = 10px) · snap guides on center alignment (Alt disables).
- Text resize changes **fontSize**, never `scale()` — that's a determinism rule, not
  a style choice.
- Edits apply in 0 ms as **staged overrides** (composing with kernel animation, not
  overwriting it) and are listed in the Inspector until you **Bake** — which merges
  them into the TSX as a minimal style edit. Complex style expressions are refused by
  the mechanical bake and belong to an AI prompt instead.
- Un-baked overrides **block export** by design: export renders code, and staged
  overrides aren't code yet.

## 5. AI (per scene)

Select a scene on the timeline, open the **AI ✦** tab, describe the change:

> "make the counter land on 50,000 and add a drum-hit shake when it arrives"

The agent runs scoped hard to that scene's file (it cannot touch anything else),
streams its steps, verifies its own work (parse gate + a pipeline-true still), and
finishes with a **diff card** showing exactly what changed, the cost, and a
**Revert to before this prompt** button (every run is checkpointed first). Follow-up
prompts on the same scene keep conversational context. With no scene selected, the
prompt scopes to the whole video (manifest + all scene files) — use sparingly;
scene-scoped prompts are cheaper and easier to review.

## 6. Fidelity & export

Three tiers, clearly separated:

1. **Live preview** (the canvas) — instant, ~99% faithful.
2. **True frame** (button, bottom-right of the canvas) — renders the current frame
   through headless Chrome + the real capture path and overlays it with a comparison
   slider. Use after bakes/AI runs, or when Windows font rendering makes you doubt.
3. **Export** (left rail) — spawns the real `motioncore render`; progress, failures
   with stack traces, retry, and reveal-in-explorer. Byte-identical to running the
   CLI yourself on the same commit.

## 7. Keyboard

| Keys | Action |
|---|---|
| Space · J/K/L | play-pause · shuttle (repeat J/L = 2×/4×) |
| ← → (+Shift) | step frames · nudge selected element |
| Home/End · I/O | ends · in/out markers |
| Ctrl+Z / Ctrl+Shift+Z | undo / redo (timeline ops) |
| Ctrl+D / Delete | duplicate / delete selected scene |
| Ctrl+wheel · 0 | zoom canvas or timeline · back to fit |
| Esc | deselect / finish text edit |
| Ctrl+Enter | send AI prompt |

## 8. What's on disk

`.motioncore/editor/` in your project: `overrides.json` (staged canvas edits —
intended state: empty), `sessions.json` (per-scene AI conversation ids),
`checkpoints/` (pre-run file snapshots), `cache/` (thumbs/stills — safe to delete).
Nothing in there is your video; the video is your code.
