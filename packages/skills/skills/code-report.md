---
name: code-report
description: Build a changelog / code-walkthrough / release-trailer video with Motioncore — animated syntax-highlighted code and before→after diffs. Use for dev-marketing, feature demos, and Fireship-style code videos.
---

# Code report

`@motioncore/code` renders Shiki-highlighted code with frame-driven reveal and before→after diff morphing.

```tsx
import { registerComposition, defineCues } from '@motioncore/core';
import { Code, CodeDiff } from '@motioncore/code';

const step1 = `function greet(name) {\n  return 'hi ' + name;\n}`;
const step2 = `function greet(name: string): string {\n  return \`hi \${name}\`;\n}`;

defineCues({ intro: 1, change: 4 });
function Report() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#0b0f17', display: 'grid', placeItems: 'center' }}>
      <CodeDiff lang="tsx" before={step1} after={step2} at={cue('change')} />
    </div>
  );
}
```

## Rules

- `<Code>` reveals line-by-line (opacity + translateY — never `scale()` on the text). `<CodeDiff>` fades removed lines out, slides common lines to new positions, fades added lines in — a deterministic, frame-driven magic-move.
- Shiki tokenization is pure; the highlighter load is gated behind `delayRender`. Uses the JS regex engine (no wasm fetch) and degrades to plain monospace if highlighting fails.
- Pair with a VO or captions and render `--aspect 16:9,9:16`.
