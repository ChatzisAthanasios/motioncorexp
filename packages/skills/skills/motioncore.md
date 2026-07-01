---
name: motioncore
description: Router for building video with Motioncore (React → deterministic MP4). Use when the user wants to create, edit, or render a video/explainer/promo/short with motioncore, or asks which motioncore skill to use.
---

# Motioncore — build video from React

Motioncore renders **frame-pure React** to MP4 via headless Chrome + ffmpeg. The voiceover is the master clock: composition length, scene timing, captions, and callouts are addressed **by seconds, named cue, or transcribed word — never by hand-counted frame numbers**.

## Pick the outcome skill

| You want… | Use |
|---|---|
| A narrated explainer with captions + b-roll | `/faceless-explainer` |
| A data recap (charts, big numbers, bar-chart race) | `/data-recap` |
| A Vox-style geography/map explainer | `/map-explainer` |
| A product / feature launch promo | `/product-launch` |
| An audiogram (waveform + captions over audio) | `/audiogram` |
| A changelog / code-walkthrough video | `/code-report` |

## The loop every skill follows

1. **Plan** — scenes, the VO script, cues, assets. The VO length sets the video length.
2. **Author** — compose with typed `@motioncore/*` components. No raw `interpolate()` if a kernel component fits.
3. **Lint** — `motioncore lint` (determinism) + `motioncore validate <id>`.
4. **Preview** — `motioncore studio` (real-time scrubber).
5. **Render** — `motioncore render <id> out.mp4` (add `--aspect 16:9,9:16,1:1` / `--matrix data.csv` for scale).

## Determinism rules (every frame is a pure function of `frame`)

- Randomness → `random(seed)` from `@motioncore/core`. Never `Math.random()`.
- Timing → `useCurrentFrame()`, `useAudioTime()`, `cue('name')`. Never `Date.now()` / timers / CSS `@keyframes`.
- Animate **images/video** with scale/zoom; **never `transform: scale()` (or `will-change`, or `filter: blur()`) on live text** — it re-rasters glyphs non-deterministically across parallel render chunks. For animated text use translate / opacity / color / weight. To scale text cinematically, pre-rasterize it to an image.
- Async assets (fonts, captions, audio, video frames) must hold a `delayRender` handle until ready.

## Core API cheatsheet

```tsx
registerComposition({ id, component, fps, width, height, durationInFrames,
  calculateMetadata: async () => ({ durationInFrames: Math.ceil((await getAudioDurationInSeconds(staticFile('vo.mp3'))) * fps) }) });
defineCues({ 'cut-to-map': 18.0 });        // seconds
<Audio src={staticFile('vo.mp3')} />       // narration = the clock
<Audio src={staticFile('music.mp3')} volume={(f) => duck(f)} />
<RevealAt cue="cut-to-map"> … </RevealAt>
<TikTokCaptions src={staticFile('captions.json')} />   // motioncore transcribe first
<OffthreadVideo src={staticFile('broll.mp4')} />       // frame-accurate b-roll
```
