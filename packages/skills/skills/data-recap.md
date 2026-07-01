---
name: data-recap
description: Build a data-recap / Wrapped-style video with Motioncore — animated bar-chart race, big-number takeaways, and charts synced to a voiceover. Use for annual reviews, metrics recaps, and per-user personalized-at-scale videos.
---

# Data recap

Charts where geometry comes from d3 and **all motion is a pure function of the frame** (`@motioncore/charts`). Sync reveals to VO cues.

```tsx
import { registerComposition, defineCues, Audio, staticFile, RevealAt } from '@motioncore/core';
import { BigNumber, BarChartRace, BarChart, LineChart } from '@motioncore/charts';

defineCues({ race: 4, total: 12 });
function Recap() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#080b16' }}>
      <Audio src={staticFile('vo.wav')} />
      <RevealAt cue="race"><BarChartRace data={rows} dateKey="year" nameKey="name" valueKey="value" topN={10} /></RevealAt>
      <RevealAt cue="total"><BigNumber from={0} to={40_000} format={(v) => '$' + Math.round(v).toLocaleString()} label="rendered" /></RevealAt>
    </div>
  );
}
```

## Personalized at scale

One composition → thousands of variants: `motioncore render recap --matrix users.csv --aspect 16:9,9:16`. Each CSV row becomes `inputProps`. Read row data from props; the batch runner renders them all on your own compute (no per-render fee).

## Rules

- `d3-scale`/`d3-shape` for **math only** — render with React/SVG, animate from `frame`. Never `d3.transition()` / `d3.select()` animation / CSS `@keyframes`.
- `BigNumber` is locale-aware via `format`. `BarChartRace` tweens both value AND rank between date snapshots.
