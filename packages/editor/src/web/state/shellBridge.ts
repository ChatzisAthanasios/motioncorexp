import type { CompMeta, ToPreview, ToShell } from '../shared/messages';
import type { OverrideEntry } from '../shared/overrides';
import { playback } from './playback';
import { commitOverride, initElementState, overridesStore, setSelected } from './element';

/**
 * Shell-side half of the iframe bridge (SPEC-EDITOR §4.1). The preview announces its
 * registry with mc:ready on every (re)load — including after a user-source reload —
 * and the shell re-handshakes: re-selects, re-sends the frame. That is the mechanism
 * by which HMR preserves editor state (SPEC-EDITOR §G2 / M0 acceptance).
 */

type Listener = () => void;

const SELECTED_KEY = 'motioncore.editor.compositionId';

let comps: CompMeta[] = [];
let ready = false;
let previewWin: Window | null = null;
let desiredId: string | null = null;

const compsSubs = new Set<Listener>();
const selectedSubs = new Set<Listener>();

function post(msg: ToPreview): void {
  previewWin?.postMessage(msg, window.location.origin);
}

function emit(subs: Set<Listener>): void {
  for (const fn of subs) fn();
}

export function initShellBridge(): void {
  window.addEventListener('message', (e: MessageEvent<ToShell>) => {
    if (e.origin !== window.location.origin) return;
    const msg = e.data;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'mc:ready') {
      comps = msg.comps;
      ready = true;
      if (!desiredId || !comps.some((c) => c.id === desiredId)) {
        const saved = sessionStorage.getItem(SELECTED_KEY);
        desiredId = saved && comps.some((c) => c.id === saved) ? saved : (comps[0]?.id ?? null);
      }
      if (desiredId) {
        const meta = comps.find((c) => c.id === desiredId);
        if (meta) playback.setComp(meta);
        post({ type: 'mc:show', id: desiredId });
        post({ type: 'mc:frame', frame: playback.get().frame });
      }
      // Re-arm the probe after every preview (re)load — overrides survive HMR (§G2).
      post({ type: 'mc:overrides', overrides: overridesStore.get() });
      setSelected(null);
      emit(compsSubs);
      emit(selectedSubs);
    } else if (msg.type === 'mc:meta') {
      if (msg.comp.id === desiredId) playback.setComp(msg.comp);
    } else if (msg.type === 'mc:selected') {
      setSelected(msg.info);
    } else if (msg.type === 'mc:override-commit') {
      void commitOverride(msg.target, msg.patch);
    } else if (msg.type === 'mc:key') {
      // The iframe has focus during canvas work; transport/undo keys are forwarded
      // here and replayed on the shell window so one keyboard map rules (§3.4).
      window.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: msg.key,
          shiftKey: msg.shiftKey,
          ctrlKey: msg.ctrlKey,
          metaKey: msg.metaKey,
          altKey: msg.altKey,
        }),
      );
    }
  });

  // Override broadcasts flow to the probe for live application.
  initElementState((overrides: OverrideEntry[]) => {
    post({ type: 'mc:overrides', overrides });
  });

  // Push playhead changes into the iframe — imperative subscription, no React on this path.
  let lastSent = -1;
  playback.subscribe(() => {
    const f = playback.get().frame;
    if (ready && f !== lastSent) {
      lastSent = f;
      post({ type: 'mc:frame', frame: f });
    }
  });
}

export function setPreviewWindow(win: Window | null): void {
  previewWin = win;
}

export function show(id: string): void {
  desiredId = id;
  sessionStorage.setItem(SELECTED_KEY, id);
  const meta = comps.find((c) => c.id === id);
  if (meta) playback.setComp(meta);
  post({ type: 'mc:show', id });
  post({ type: 'mc:frame', frame: playback.get().frame });
  emit(selectedSubs);
}

export const compsStore = {
  subscribe: (fn: Listener): (() => void) => {
    compsSubs.add(fn);
    return () => compsSubs.delete(fn);
  },
  get: (): CompMeta[] => comps,
};

export const selectedStore = {
  subscribe: (fn: Listener): (() => void) => {
    selectedSubs.add(fn);
    return () => selectedSubs.delete(fn);
  },
  get: (): string | null => desiredId,
};
