/**
 * Environment detection. The render-mode globals (clock shim, frame setter) are
 * installed only when isRendering() is true — see SPEC §4.2 / §13.1.
 */
export function isRendering(): boolean {
  const g = globalThis as { __motioncore?: { isRendering?: boolean } };
  return Boolean(g.__motioncore?.isRendering);
}

export function isStudio(): boolean {
  return !isRendering() && typeof window !== 'undefined';
}
