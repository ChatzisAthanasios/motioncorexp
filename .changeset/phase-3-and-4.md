---
"@motioncore/core": minor
"@motioncore/motion-kernel": minor
"@motioncore/studio": minor
"@motioncore/logger": minor
"@motioncore/renderer": minor
"@motioncore/encoder": minor
"@motioncore/cli": minor
---

Phase 3 & 4.

- **Studio** (`@motioncore/studio`, `motioncore studio`): a Vite-powered real-time `<Player>` preview with a scrubber, transport controls, in/out markers, a composition picker, and full-reload HMR on composition edits.
- **Motion kernel**: three new premium components — `GlowCard`, `NoiseGradientBackground` (deterministic canvas mesh-gradient), and `AudioReactive` (offline, in-browser audio analysis driving any visual).
- **core**: new shim-free `@motioncore/core/preview` entry exposing the frame contexts for preview hosts.
- **Production hardening**: structured leveled logging (`@motioncore/logger`) across renderer/encoder/cli, capture-retry on transient failures with context recycling, and a memory soak test.
