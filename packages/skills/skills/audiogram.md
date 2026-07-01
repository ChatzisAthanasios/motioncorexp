---
name: audiogram
description: Build an audiogram with Motioncore — an animated waveform + word-level captions over an audio clip, for podcast/quote shares. Use when turning audio into a shareable social video.
---

# Audiogram

Waveform reacts to the audio (offline analysis, deterministic) + captions, over a static or subtle background.

```tsx
import { registerComposition, staticFile, getAudioDurationInSeconds, Audio } from '@motioncore/core';
import { AudioReactive } from '@motioncore/motion-kernel';
import { TikTokCaptions } from '@motioncore/captions';

const FPS = 30;
function Audiogram() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#0b1020' }}>
      <Audio src={staticFile('clip.wav')} />
      <AudioReactive src={staticFile('clip.wav')} bands={48}>
        {({ bands }) => (
          <div style={{ position: 'absolute', bottom: '30%', left: 0, right: 0, display: 'flex', gap: 4, justifyContent: 'center', alignItems: 'flex-end', height: 200 }}>
            {bands.map((b, i) => <div key={i} style={{ width: 6, height: 10 + b * 190, background: '#6f4cff', borderRadius: 3 }} />)}
          </div>
        )}
      </AudioReactive>
      <TikTokCaptions src={staticFile('clip.captions.json')} />
    </div>
  );
}

registerComposition({ id: 'audiogram', component: Audiogram, fps: FPS, width: 1080, height: 1080, durationInFrames: 1,
  calculateMetadata: async () => ({ durationInFrames: Math.ceil((await getAudioDurationInSeconds(staticFile('clip.wav'))) * FPS) }) });
```

## Rules

- `AudioReactive` analyses the file **offline** (OfflineAudioContext) into per-frame bands — never live Web Audio. The bar heights are a pure function of the frame.
- Bars are `<div>`s sized by height (deterministic). Transcribe first: `motioncore transcribe public/clip.wav --words`.
