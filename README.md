# Motioncore

A production-grade, React-based programmatic video framework. Frame-pure components, headless-browser frame capture, ffmpeg encode — with a built-in **motion kernel** that makes premium animation the default output.

See [SPEC.md](./SPEC.md) for the full specification.

## Status: Phase 4 (Studio, full motion kernel, production hardening)

All five build phases (0–4) are in. The end-to-end pipeline (bundle → capture → encode) is **deterministic and parallel** — a real `delayRender`/`continueRender` barrier, a frame-derived clock shim, per-context font loading, and multi-context chunked capture, with rendering at `concurrency=1` and `concurrency=8` producing **frame-identical** output (`pnpm continuity`). The **motion kernel** is complete: `KenBurnsImage`, `AnimatedCounter`, `FadeIn`, `PostProcessLayer`, `GlowCard`, `NoiseGradientBackground` (deterministic canvas mesh-gradient), and `AudioReactive` (offline, in-browser audio analysis). **Studio** (`motioncore studio`) gives a real-time `<Player>` preview with a scrubber and HMR. Production hardening adds structured logging, capture-retry with context recycling, a memory soak test, Changesets, `publint`/`attw` gates, and a CI workflow. `examples/basic-promo` ships two compositions — `promo` (15s SaaS promo) and `showcase` (the new components) — both built with **only** motion-kernel components and core sequencing, no raw `interpolate()`.

## Quick start

```bash
pnpm install          # installs deps; downloads esbuild + ffmpeg-static binaries
pnpm build            # builds all packages (pnpm -r, topological order)
pnpm install          # run once more after the first build so the `motioncore` bin links
pnpm render:promo     # bundles → renders 450 frames → encodes examples/basic-promo/out.mp4
pnpm studio:promo     # opens Studio: a real-time <Player> preview at http://127.0.0.1:5273
pnpm continuity       # determinism gate: concurrency=1 vs 8 must be frame-identical
```

`motioncore render` takes `--concurrency <n>` (default: CPU count), `--timeout <ms>` (the per-frame `delayRender` barrier, default 28000), `--capture-retries <n>` (transient-failure retries, default 2), and `--log <level>` / `--verbose` (structured diagnostics to stderr). `motioncore studio` takes `--port`, `--entry`, and `--public-dir`.

Other checks: `pnpm typecheck`, `pnpm lint`, `pnpm audio` (audio-analysis unit test), `pnpm soak` (memory soak), `pnpm showcase` (new-component determinism), `pnpm publint` + `pnpm attw` (publishability gates).

The promo emits a 1280×720, 15-second `out.mp4`: `h264 (High) / yuv420p(tv, bt709)`, 450 frames @ 30fps CFR.

> First render downloads `chrome-headless-shell` (~150 MB) into `~/.motioncore/browsers`. Set `MOTIONCORE_CHROME` (or `PUPPETEER_EXECUTABLE_PATH`) to reuse an existing Chrome/Chromium and skip the download.

## Local environment notes (this machine)

Three workarounds were needed to bring Phase 0 up on this Windows 10 box; future sessions will hit them again:

1. **Corporate HTTPS-inspecting proxy breaks Node binary downloads.** `ffmpeg-static`'s installer fails with `UNABLE_TO_VERIFY_LEAF_SIGNATURE` because Node's bundled CA store doesn't trust the proxy's interception cert (Windows itself does). The ffmpeg binary was fetched manually with PowerShell `Invoke-WebRequest` (which uses the Windows trust store) and placed at `node_modules/.pnpm/ffmpeg-static@5.2.0/node_modules/ffmpeg-static/ffmpeg.exe`. `ffmpeg-static` is therefore excluded from `pnpm.onlyBuiltDependencies`. The same proxy will block the `chrome-headless-shell` auto-download — hence the `MOTIONCORE_CHROME` env var below. The clean long-term fix is `NODE_EXTRA_CA_CERTS` pointing at a PEM export of the Windows root store.
2. **`turbo`'s native binary fails to launch here** (`exit 0xC0000135`, a missing-DLL error — often a missing VC++ redistributable). The root `build`/`typecheck` scripts use `pnpm -r run …` instead. `pnpm build:turbo` remains for when turbo is fixed.
3. **Use the installed Chrome** to avoid the headless-shell download:
   ```powershell
   $env:MOTIONCORE_CHROME = 'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe'
   ```

None of these are framework bugs — they're proxy/host-environment issues. On a clean Linux/CI box (the canonical render target, SPEC §3.3) `pnpm install && pnpm build && pnpm render:demo` works without them.

## Packages

| Package | Role |
|---|---|
| `@motioncore/core` | Frame model: `useCurrentFrame`, registry, `Sequence`, `interpolate`, `random`, real `delayRender`/`continueRender` barrier, deterministic clock shim (`/shim`), preview contexts (`/preview`) |
| `@motioncore/motion-kernel` | `useSeekedTimeline` (GSAP-seeked), design tokens, `loadFont`, and the components: `KenBurnsImage`, `AnimatedCounter`, `FadeIn`, `PostProcessLayer`, `GlowCard`, `NoiseGradientBackground`, `AudioReactive` |
| `@motioncore/bundler` | esbuild bundling of a composition for headless Chromium + static serve URL |
| `@motioncore/renderer` | Puppeteer/CDP multi-context **parallel** frame capture: barrier wait, per-context font loading, WAAPI freeze, context recycling, capture-retry |
| `@motioncore/encoder` | ffmpeg frames → h264/mp4, color-correct + CFR |
| `@motioncore/studio` | Vite dev server + real-time `<Player>` (scrubber, transport, in/out markers, composition picker, HMR) |
| `@motioncore/logger` | Tiny leveled structured logger shared by the Node-side packages |
| `@motioncore/cli` | `motioncore render \| list \| studio` |
| `@motioncore/eslint-config` | Determinism lint preset (forbids `Math.random`, `Date.now`, timers/rAF in compositions) |
| `@motioncore/tests` | Continuity, recycle, showcase-determinism, audio-analysis, and memory-soak tests |
| `examples/basic-promo` | `promo` (15s SaaS promo) + `showcase` (new components); uses only motion-kernel components |

## Determinism note

Byte-exact output requires pinning the render OS to **Linux** (font antialiasing differs across platforms — see SPEC §3.3). Local dev on Windows/macOS works fine; reproducible baselines come from Linux/CI.
