---
name: product-launch
description: Build a cinematic product/feature launch promo with Motioncore — transitions, kinetic typography, lower-thirds, grade, and a music bed. Use for brand films, feature announcements, and marketing promos.
---

# Product launch

Premium-by-default motion + transitions, cut to music (and optional VO).

```tsx
import { registerComposition, staticFile, Audio } from '@motioncore/core';
import { TransitionSeries, springTiming, whipPan, fade } from '@motioncore/transitions';
import { KineticText, Highlighter, LowerThird, PostProcessLayer, KenBurnsImage } from '@motioncore/motion-kernel';

function Launch() {
  return (
    <PostProcessLayer grain vignette>
      <Audio src={staticFile('music.mp3')} />
      <TransitionSeries>
        <TransitionSeries.Scene durationInFrames={120}>
          <KenBurnsImage src={staticFile('hero.jpg')} durationInFrames={120} />
          <KineticText words={['Ship', 'faster.']} stagger={4} />
        </TransitionSeries.Scene>
        <TransitionSeries.Transition timing={springTiming()} presentation={whipPan('from-right')} />
        <TransitionSeries.Scene durationInFrames={150} audioDelay={0}>
          <Highlighter>now with maps</Highlighter>
          <LowerThird name="Motioncore" subtitle="v2" at={12} />
        </TransitionSeries.Scene>
      </TransitionSeries>
    </PostProcessLayer>
  );
}
```

## Rules

- Scale **images** (KenBurnsImage) for movement — never `scale()` on live text. Animated text uses `KineticText` (translate/opacity), `Highlighter` (width swipe), `Emphasis` (bounce).
- `<TransitionSeries>` overlaps scenes; set `audioDelay` per scene so any narration stays sequential across the overlap.
- `whipPan`/`morph` add motion-blur/scale — great over images; over live text they're the one non-byte-exact edge (use `slide`/`fade`/`wipe` if you need chunk-exact text through the cut).
- Ship every placement: `motioncore render launch --aspect 16:9,9:16,1:1`.
