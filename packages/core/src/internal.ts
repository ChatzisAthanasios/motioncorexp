// Browser-side render bootstrap. Loaded ONLY into the headless-Chromium bundle
// (never in Studio/preview). Installs the window.__motioncore.* contract the
// renderer drives, per SPEC §4.2. Uses createElement (not JSX) so this file has
// no JSX transform dependency.
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { getComposition, listCompositions, resolveMetadata, type ResolvedMetadata } from './registry';
import { FrameContext, VideoConfigContext } from './contexts';
import { getDelayRenderHandles, getBarrierState, type BarrierState } from './delay-render';
import { getAudioManifest, resetAudioManifest, type AudioAssetDeclaration } from './audio-manifest';
import { setActiveFps } from './cues';
import { installClockShim, setClock } from './shim';

interface BootstrapState {
  root: Root | null;
  el: HTMLElement | null;
  id: string | null;
  props: Record<string, unknown>;
  frame: number;
  /** Resolved metadata (calculateMetadata output merged over the static config). */
  meta: ResolvedMetadata | null;
}

const state: BootstrapState = { root: null, el: null, id: null, props: {}, frame: 0, meta: null };

function renderFrame(): void {
  if (!state.root || !state.id) return;
  const cfg = getComposition(state.id);
  if (!cfg) throw new Error(`Composition "${state.id}" is not registered.`);

  const meta: ResolvedMetadata = state.meta ?? {
    durationInFrames: cfg.durationInFrames,
    fps: cfg.fps,
    width: cfg.width,
    height: cfg.height,
    props: { ...(cfg.defaultProps ?? {}), ...state.props },
  };

  // Keep the frozen clock (SPEC §3.2) and cue fps (SPEC-EDITORIAL §A.3) in step
  // with the frame/composition being rendered.
  setClock(state.frame, meta.fps);
  setActiveFps(meta.fps);

  if (state.el) {
    state.el.style.width = `${meta.width}px`;
    state.el.style.height = `${meta.height}px`;
    state.el.style.overflow = 'hidden';
    state.el.style.position = 'relative';
  }

  const tree = createElement(
    VideoConfigContext.Provider,
    { value: { fps: meta.fps, width: meta.width, height: meta.height, durationInFrames: meta.durationInFrames } },
    createElement(FrameContext.Provider, { value: state.frame }, createElement(cfg.component, { ...meta.props })),
  );

  // flushSync guarantees React commits this frame's DOM synchronously, so the
  // renderer's subsequent screenshot can never capture frame n-1. See SPEC §4.2.
  flushSync(() => state.root!.render(tree));
}

export interface BootstrapApi {
  isRendering: true;
  publicBase: string;
  getCompositions: () => ReturnType<typeof listCompositions>;
  resolveMetadata: (id: string, props?: Record<string, unknown>) => Promise<ResolvedMetadata>;
  mount: (id: string, props?: Record<string, unknown>, meta?: ResolvedMetadata) => void;
  setFrame: (n: number) => void;
  getFrame: () => number;
  getDelayHandles: () => number[];
  getBarrierState: () => BarrierState;
  getAudioManifest: () => AudioAssetDeclaration[];
  resetAudioManifest: () => void;
}

export function bootstrap(opts: { publicBase?: string } = {}): BootstrapApi | undefined {
  if (typeof document === 'undefined') return undefined;

  // Defensive: the render bundler also imports the shim module first (which
  // auto-installs), but installing here too is idempotent and keeps the bootstrap
  // self-contained if it is ever loaded on its own.
  installClockShim();

  let el = document.getElementById('root');
  if (!el) {
    el = document.createElement('div');
    el.id = 'root';
    document.body.appendChild(el);
  }
  document.body.style.margin = '0';
  state.el = el;
  state.root = createRoot(el);

  const api: BootstrapApi = {
    isRendering: true,
    publicBase: opts.publicBase ?? '/',
    getCompositions: () => listCompositions(),
    resolveMetadata: (id, props) => resolveMetadata(id, props ?? {}),
    mount: (id, props, meta) => {
      state.id = id;
      state.props = props ?? {};
      state.meta = meta ?? null;
      resetAudioManifest();
      renderFrame();
    },
    setFrame: (n) => {
      state.frame = n;
      renderFrame();
    },
    getFrame: () => state.frame,
    getDelayHandles: () => getDelayRenderHandles(),
    getBarrierState: () => getBarrierState(),
    getAudioManifest: () => getAudioManifest(),
    resetAudioManifest: () => resetAudioManifest(),
  };

  (globalThis as Record<string, unknown>).__motioncore = api;
  (globalThis as Record<string, unknown>).__motioncore_ready = true;
  return api;
}
