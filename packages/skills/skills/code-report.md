---
name: code-report
description: Build a changelog / code-walkthrough / release-trailer video with Motioncore — animated syntax-highlighted code and before→after diffs. Use for dev-marketing, feature demos, and Fireship-style code videos.
---

# Code report

`@motioncore/code` renders Shiki-highlighted code with frame-driven reveal (line-by-line or character typewriter), before→after token-morph diffs, and focus line-range dimming.

```tsx
import { registerComposition, defineCues } from '@motioncore/core';
import { Code, CodeDiff } from '@motioncore/code';

const step1 = `function greet(name) {\n  return 'hi ' + name;\n}`;
const step2 = `function greet(name: string): string {\n  return \`hi \${name}\`;\n}`;

defineCues({ intro: 1, change: 4, zoom: 7 });
function Report() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#0b0f17', display: 'grid', placeItems: 'center' }}>
      <Code lang="tsx" at={cue('intro')} revealBy="char" charsPerFrame={2}>{step1}</Code>
      <CodeDiff lang="tsx" before={step1} after={step2} at={cue('change')} focus={[2, 2]} focusAt={cue('zoom')} />
    </div>
  );
}
```

## Rules

- `<Code>` reveals with `revealBy`: `'line'` (default; opacity + translateY per line, paced by `stagger`/`revealInFrames`), `'char'` (typewriter — `charsPerFrame` default 1.5, block `cursor` solid while typing, blinks after the last character, vanishes ~30 frames later), or `'none'`. Never `scale()` on the text.
- `<CodeDiff>` at `granularity="token"` (the default) is a magic-move: tokens that survive the edit slide from their old (row, column) to the new one — x positions are pure column × `ch` arithmetic, no DOM measurement — while removed tokens fade out in place and added tokens fade in; unchanged lines slide as whole lines. `granularity="line"` is the classic whole-line crossfade.
- Both accept `focus={[2, 4]}` (or `[[1, 1], [5, 8]]`; 1-based inclusive): non-focused lines dim to `dimOpacity` (0.3) over `focusInFrames` (8) starting at `focusAt` (defaults to `at`). Opacity-only, so it composes with reveal and morph fades. `CodeDiff` focus indexes AFTER-side line numbers; deleted lines adopt the adjacent after-side line.
- Tabs are normalized to two spaces and ligatures are disabled — the monospace column math assumes 1 char = 1 cell (CJK/emoji double-width glyphs are unsupported).
- Shiki tokenization is pure; the highlighter load is gated behind `delayRender`. Uses the JS regex engine (no wasm fetch), disables the tokenizer's wall-clock cutoff, and degrades to plain monospace if highlighting fails.
- Pair with a VO or captions and render `--aspect 16:9,9:16`.
