---
name: faceless-explainer
description: Build a faceless narrated explainer/short with Motioncore — voiceover-driven, word-level captions, and stock/AI b-roll composited under code-controlled layers. Use for TikTok/Shorts/Reels-style explainers at volume.
---

# Faceless explainer

The register: VO + captions + b-roll, at volume, multi-aspect. The VO is the clock.

## Steps

1. **Script → VO.** Write the narration; generate a WAV with a TTS adapter (`@motioncore/tts`) or record it. Put it at `public/vo.wav`.
2. **Transcribe.** `motioncore transcribe public/vo.wav --words` → `public/vo.captions.json` (word-level, Whisper.cpp `--dtw`).
3. **B-roll.** Fetch stock/AI clips to `public/broll/` (`@motioncore/media/node` → Pexels/Pixabay/Runway). Never hotlink — download to local.
4. **Author** the composition. Length comes from the VO via `calculateMetadata`.
5. **Render every aspect:** `motioncore render explainer --aspect 16:9,9:16,1:1`.

## Skeleton

```tsx
import { registerComposition, staticFile, getAudioDurationInSeconds, Audio, SafeArea } from '@motioncore/core';
import { OffthreadVideo } from '@motioncore/media';
import { TikTokCaptions } from '@motioncore/captions';
import { PostProcessLayer, tokens } from '@motioncore/motion-kernel';

const FPS = 30;
function Explainer() {
  return (
    <PostProcessLayer grain vignette>
      <OffthreadVideo src={staticFile('broll/clip-01.mp4')} />         {/* bottom layer */}
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg,#0000,#000a)' }} />
      <Audio src={staticFile('vo.wav')} />                             {/* the clock */}
      <Audio src={staticFile('music.mp3')} volume={(f) => 0.18} />     {/* ducked bed */}
      <SafeArea>{/* title-safe for 9:16 */}</SafeArea>
      <TikTokCaptions src={staticFile('vo.captions.json')} combineWithinMs={400} accent={tokens.palette.mint} />
    </PostProcessLayer>
  );
}

registerComposition({
  id: 'explainer', component: Explainer, fps: FPS, width: 1920, height: 1080, durationInFrames: 1,
  calculateMetadata: async () => ({ durationInFrames: Math.ceil((await getAudioDurationInSeconds(staticFile('vo.wav'))) * FPS) }),
});
```

## Rules

- Captions carry leading whitespace; render `white-space: pre` (the components already do). Low `combineWithinMs` (200–500) = word-by-word; high (1200–2000) = phrases.
- Composite AI/stock clips with `<OffthreadVideo>` (frame-accurate) — never a raw `<video>`.
- Use `<SafeArea>` so 9:16/1:1 keep titles clear of platform UI.
- Verify: `motioncore lint && motioncore validate explainer`, then render.
