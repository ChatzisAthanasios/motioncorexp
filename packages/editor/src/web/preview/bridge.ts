import type { ToPreview, ToShell } from '../shared/messages';

/**
 * Preview-side bridge (SPEC-EDITOR §4.1): tiny external stores fed by postMessage so
 * the 60 Hz frame stream re-renders only frame consumers (via useSyncExternalStore),
 * never the whole tree.
 */

type Listener = () => void;

let frame = 0;
let shownId: string | null = null;
const frameSubs = new Set<Listener>();
const showSubs = new Set<Listener>();

export function initPreviewBridge(): void {
  window.addEventListener('message', (e: MessageEvent<ToPreview>) => {
    if (e.origin !== window.location.origin) return;
    const msg = e.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'mc:frame') {
      if (msg.frame !== frame) {
        frame = msg.frame;
        for (const fn of frameSubs) fn();
      }
    } else if (msg.type === 'mc:show') {
      if (msg.id !== shownId) {
        shownId = msg.id;
        for (const fn of showSubs) fn();
      }
    }
  });
}

export const frameStore = {
  subscribe: (fn: Listener): (() => void) => {
    frameSubs.add(fn);
    return () => frameSubs.delete(fn);
  },
  get: (): number => frame,
};

export const showStore = {
  subscribe: (fn: Listener): (() => void) => {
    showSubs.add(fn);
    return () => showSubs.delete(fn);
  },
  get: (): string | null => shownId,
};

export function postToShell(msg: ToShell): void {
  window.parent.postMessage(msg, window.location.origin);
}
