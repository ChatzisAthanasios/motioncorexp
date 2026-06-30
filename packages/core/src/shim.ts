/**
 * Deterministic clock shim (SPEC §3.2). Installed into the headless-Chromium
 * render bundle ONLY (never in Studio/preview) — the render bundler imports this
 * module first, so it patches the global clock before any user/third-party code
 * evaluates.
 *
 * Why: our own components are already pure functions of useCurrentFrame(), so we
 * do NOT need CDP virtual time for them. But third-party code, stray timers, and
 * libraries that read the wall clock do not see our frame context. Freezing the
 * clock to a frame-derived value neutralises that whole class of nondeterminism
 * without the ~1,200-line fragile monkey-patch other tools resort to.
 *
 * Scope (deliberately minimal — SPEC §3.2 lists exactly these): Date.now,
 * performance.now, and the timestamp passed to requestAnimationFrame callbacks.
 * We keep the rAF *scheduling* native so real paints still happen between
 * captures; we only freeze the timestamp the callback receives, so delta-based
 * animation cannot advance. setTimeout/setInterval scheduling is left intact (React's
 * scheduler relies on it); timer-driven animation in compositions is instead
 * forbidden by the determinism lint (SPEC §4.5), and CSS/WAAPI animations are
 * frozen belt-and-suspenders by the renderer via Animation.setPlaybackRate(0).
 *
 * The clock is frame-derived: time advances by exactly 1/fps each frame and is
 * constant within a frame, so it is monotonic across frames (keeps React's
 * scheduler happy) yet fully reproducible.
 */

// Fixed, arbitrary epoch so Date.now() is reproducible across runs/machines.
const EPOCH_MS = 1_700_000_000_000; // 2023-11-14T22:13:20Z

interface ClockState {
  frame: number;
  fps: number;
}

function clock(): ClockState {
  const g = globalThis as Record<string, unknown>;
  if (!g.__motioncore_clock) g.__motioncore_clock = { frame: 0, fps: 30 } satisfies ClockState;
  return g.__motioncore_clock as ClockState;
}

/** Renderer bootstrap calls this on every frame so the frozen clock tracks the frame. */
export function setClock(frame: number, fps?: number): void {
  const c = clock();
  c.frame = frame;
  if (typeof fps === 'number' && Number.isFinite(fps) && fps > 0) c.fps = fps;
}

/** Milliseconds since the timeline start, derived purely from the current frame. */
function frozenElapsedMs(): number {
  const c = clock();
  return (c.frame / (c.fps || 30)) * 1000;
}

function frozenDateNow(): number {
  return Math.round(EPOCH_MS + frozenElapsedMs());
}

// Guard on the global, not a module-local, so the standalone `shim` entry and the
// copy tsup inlines into `internal` share one flag and rAF is wrapped exactly once.
const INSTALLED_KEY = '__motioncore_shim_installed__';

/** Patch the global clock. Idempotent. No-op outside a browser-like global. */
export function installClockShim(): void {
  const g = globalThis as Record<string, unknown> & {
    Date?: DateConstructor;
    performance?: Performance;
    requestAnimationFrame?: (cb: FrameRequestCallback) => number;
  };
  if (g[INSTALLED_KEY]) return;
  if (!g.Date) return;
  g[INSTALLED_KEY] = true;

  // Date.now() — static method only; we leave the Date constructor alone so
  // `instanceof Date` and `new Date(arg)` are untouched (no-arg `new Date()` is
  // forbidden in compositions by the determinism lint, SPEC §4.5).
  try {
    g.Date.now = frozenDateNow;
  } catch {
    /* non-writable in some envs */
  }

  // performance.now()
  if (g.performance) {
    try {
      (g.performance as { now: () => number }).now = frozenElapsedMs;
    } catch {
      try {
        Object.defineProperty(g.performance, 'now', { value: frozenElapsedMs, configurable: true });
      } catch {
        /* give up; Date.now is the more important one */
      }
    }
  }

  // requestAnimationFrame — keep native scheduling (paint still happens) but
  // hand the callback the frozen timestamp so delta-based animation cannot move.
  if (typeof g.requestAnimationFrame === 'function') {
    const native = g.requestAnimationFrame.bind(g);
    g.requestAnimationFrame = (cb: FrameRequestCallback): number =>
      native(() => cb(frozenElapsedMs()));
  }
}

// Auto-install on import. This module is only ever imported by the render
// bundler's wrapper (Studio uses Vite and never pulls it in), and it is imported
// before the user entry, so the shim is in place before any composition code runs.
installClockShim();
