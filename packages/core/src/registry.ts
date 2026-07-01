import type { ComponentType } from 'react';

/** The resolvable subset of a composition's metadata (what calculateMetadata may override). */
export interface ResolvedMetadata {
  durationInFrames: number;
  fps: number;
  width: number;
  height: number;
  props: Record<string, unknown>;
}

export interface CalculateMetadataArgs {
  props: Record<string, unknown>;
  /** The statically-declared config (fps/width/height/durationInFrames/defaultProps). */
  defaultMeta: Omit<CompositionConfig, 'component' | 'calculateMetadata'>;
}

export interface CompositionConfig {
  id: string;
  component: ComponentType<any>;
  durationInFrames: number;
  fps: number;
  width: number;
  height: number;
  defaultProps?: Record<string, unknown>;
  /**
   * Optional async pass that runs ONCE before render (and in Studio on load) to
   * resolve dynamic duration/dimensions/props — e.g. set durationInFrames from the
   * voiceover length. Runs in the browser context (SPEC-EDITORIAL §3.1 / O6), so it
   * may fetch/measure assets but must not use Node-only APIs.
   */
  calculateMetadata?: (
    args: CalculateMetadataArgs,
  ) => Promise<Partial<ResolvedMetadata>> | Partial<ResolvedMetadata>;
}

export type CompositionMeta = Omit<CompositionConfig, 'component' | 'calculateMetadata'> & {
  /** True if the composition declares a calculateMetadata pass (duration may change before render). */
  hasCalculateMetadata: boolean;
};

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
  return [...reg().values()].map(({ component: _component, calculateMetadata, ...meta }) => ({
    ...meta,
    hasCalculateMetadata: typeof calculateMetadata === 'function',
  }));
}

/**
 * Run a composition's calculateMetadata (if any) against merged props and return the
 * fully-resolved metadata. Called by the renderer (pre-render) and Studio (on load).
 * Any subset the pass omits falls back to the statically-declared value.
 */
export async function resolveMetadata(
  id: string,
  inputProps: Record<string, unknown> = {},
): Promise<ResolvedMetadata> {
  const cfg = reg().get(id);
  if (!cfg) throw new Error(`resolveMetadata(): composition "${id}" is not registered.`);
  const props = { ...(cfg.defaultProps ?? {}), ...inputProps };
  const base: ResolvedMetadata = {
    durationInFrames: cfg.durationInFrames,
    fps: cfg.fps,
    width: cfg.width,
    height: cfg.height,
    props,
  };
  if (typeof cfg.calculateMetadata !== 'function') return base;

  const patch = await cfg.calculateMetadata({
    props,
    defaultMeta: {
      id: cfg.id,
      durationInFrames: cfg.durationInFrames,
      fps: cfg.fps,
      width: cfg.width,
      height: cfg.height,
      defaultProps: cfg.defaultProps,
    },
  });

  return {
    durationInFrames: patch?.durationInFrames ?? base.durationInFrames,
    fps: patch?.fps ?? base.fps,
    width: patch?.width ?? base.width,
    height: patch?.height ?? base.height,
    props: patch?.props ?? base.props,
  };
}
