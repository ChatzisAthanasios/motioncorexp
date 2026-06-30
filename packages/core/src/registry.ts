import type { ComponentType } from 'react';

export interface CompositionConfig {
  id: string;
  component: ComponentType<any>;
  durationInFrames: number;
  fps: number;
  width: number;
  height: number;
  defaultProps?: Record<string, unknown>;
}

export type CompositionMeta = Omit<CompositionConfig, 'component'>;

/**
 * The registry is stored on globalThis so that it is a true singleton even if
 * the module graph ends up with more than one copy of this file (which can
 * happen when `@motioncore/core` and `@motioncore/core/internal` are both
 * pulled into the same browser bundle). registerComposition() and the renderer
 * bootstrap must read/write the SAME map, or compositions register into one map
 * and are enumerated from an empty one.
 */
const KEY = '__motioncore_registry__';

function reg(): Map<string, CompositionConfig> {
  const g = globalThis as Record<string, unknown>;
  if (!g[KEY]) g[KEY] = new Map<string, CompositionConfig>();
  return g[KEY] as Map<string, CompositionConfig>;
}

export function registerComposition(config: CompositionConfig): void {
  if (!config || typeof config.id !== 'string' || config.id.length === 0) {
    throw new Error('registerComposition(): a non-empty string `id` is required.');
  }
  for (const k of ['durationInFrames', 'fps', 'width', 'height'] as const) {
    if (typeof config[k] !== 'number' || !Number.isFinite(config[k])) {
      throw new Error(`registerComposition("${config.id}"): \`${k}\` must be a finite number.`);
    }
  }
  reg().set(config.id, config);
}

export function getComposition(id: string): CompositionConfig | undefined {
  return reg().get(id);
}

export function listCompositions(): CompositionMeta[] {
  return [...reg().values()].map(({ component: _component, ...meta }) => meta);
}
