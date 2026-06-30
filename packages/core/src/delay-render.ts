/**
 * The async-asset barrier (SPEC §4.4). Any component that loads data/fonts/images
 * asynchronously calls delayRender() on mount and continueRender(handle) when
 * ready; the renderer captures a frame only when no handles are outstanding.
 *
 * Division of labour with the renderer (SPEC §4.4): handles, labels, and the
 * per-call timeout/retries config live here in the page; the renderer (Node side)
 * OWNS the timeout *measurement*. It must, because the deterministic clock shim
 * (SPEC §3.2) freezes Date.now/performance.now in the page — page-side code can
 * no longer measure elapsed wall-clock time. So this module reports the pending
 * handles + their config; the renderer times them against its own real clock.
 */
interface PendingHandle {
  handle: number;
  label: string;
  timeoutInMilliseconds?: number;
  retries?: number;
}

interface DelayStore {
  handles: Map<number, PendingHandle>;
  counter: number;
  cancelled: { message: string } | null;
}

const KEY = '__motioncore_delay__';

function store(): DelayStore {
  const g = globalThis as Record<string, unknown>;
  if (!g[KEY]) {
    g[KEY] = { handles: new Map<number, PendingHandle>(), counter: 0, cancelled: null } satisfies DelayStore;
  }
  return g[KEY] as DelayStore;
}

export interface DelayRenderOptions {
  /** Effective wait before this handle times out. Default: renderer's --timeout (28s). */
  timeoutInMilliseconds?: number;
  /** On timeout, recycle the page and re-render this frame up to `retries` times. */
  retries?: number;
}

/** Block frame capture until continueRender(handle) is called. Returns the handle id. */
export function delayRender(label?: string, options?: DelayRenderOptions): number {
  const s = store();
  const handle = ++s.counter;
  s.handles.set(handle, {
    handle,
    label: label ?? `delayRender() #${handle}`,
    timeoutInMilliseconds: options?.timeoutInMilliseconds,
    retries: options?.retries,
  });
  return handle;
}

/** Release a handle previously returned by delayRender(). */
export function continueRender(handle: number): void {
  store().handles.delete(handle);
}

/** Abort the render immediately. The renderer surfaces `error.message` and fails the job. */
export function cancelRender(error: Error): never {
  const s = store();
  s.cancelled = { message: error?.message ?? String(error) };
  s.handles.clear();
  throw error;
}

/** Back-compat (Phase 0): the bare list of outstanding handle ids. */
export function getDelayRenderHandles(): number[] {
  return [...store().handles.keys()];
}

export interface BarrierState {
  pending: PendingHandle[];
  cancelled: { message: string } | null;
}

/**
 * The renderer polls this each frame: it reports outstanding handles (with their
 * labels + per-call timeout/retries so it can name them on failure) and whether
 * the composition called cancelRender(). See SPEC §4.4.
 */
export function getBarrierState(): BarrierState {
  const s = store();
  return { pending: [...s.handles.values()], cancelled: s.cancelled };
}

/** Reset the barrier (the renderer calls this after recycling a page/context). */
export function resetBarrier(): void {
  const s = store();
  s.handles.clear();
  s.cancelled = null;
}
