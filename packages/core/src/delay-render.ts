/**
 * Phase 0 STUB of the async-asset barrier (SPEC §4.4). It tracks outstanding
 * handles on a global so the renderer can poll `getDelayRenderHandles()`, but it
 * does NOT yet implement the 28s timeout, retries, or labels — those land in
 * Phase 2. For the Phase 0 demo (no async assets) no handles are ever created,
 * so the renderer's "handles empty" check passes immediately.
 */
interface DelayStore {
  handles: Set<number>;
  counter: number;
}

const KEY = '__motioncore_delay__';

function store(): DelayStore {
  const g = globalThis as Record<string, unknown>;
  if (!g[KEY]) g[KEY] = { handles: new Set<number>(), counter: 0 } satisfies DelayStore;
  return g[KEY] as DelayStore;
}

export interface DelayRenderOptions {
  timeoutInMilliseconds?: number;
  retries?: number;
}

export function delayRender(_label?: string, _options?: DelayRenderOptions): number {
  const s = store();
  const handle = ++s.counter;
  s.handles.add(handle);
  return handle;
}

export function continueRender(handle: number): void {
  store().handles.delete(handle);
}

export function cancelRender(error: Error): never {
  store().handles.clear();
  throw error;
}

export function getDelayRenderHandles(): number[] {
  return [...store().handles];
}
