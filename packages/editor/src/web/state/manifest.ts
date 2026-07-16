import type { ManifestWire, SceneWire, TimelineOp, WsServerMsg } from '../shared/messages';
import { on, request } from './wsClient';

/**
 * Client manifest model + optimistic timeline ops + unified undo (SPEC-EDITOR §E6).
 * Ops apply to the local model instantly (≤150 ms perceived budget), then go to the
 * server; the authoritative manifest.state broadcast replaces the local guess. A
 * rejected op (stale rev, view-only, codemod refusal) rolls back via refresh + toast.
 * Undo = the server-computed inverse op, replayed through the same path.
 */

type Listener = () => void;

let manifests: ManifestWire[] = [];
const manifestSubs = new Set<Listener>();

let toastMsg: string | null = null;
let toastTimer: number | null = null;
const toastSubs = new Set<Listener>();

interface HistEntry {
  file: string;
  op: TimelineOp;
  inverse: TimelineOp;
}

const undoStack: HistEntry[] = [];
const redoStack: HistEntry[] = [];

function emit(subs: Set<Listener>): void {
  for (const fn of subs) fn();
}

export function toast(msg: string): void {
  toastMsg = msg;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastMsg = null;
    emit(toastSubs);
  }, 4000);
  emit(toastSubs);
}

export function initManifests(): void {
  on('manifest.state', (raw) => {
    const msg = raw as unknown as Extract<WsServerMsg, { type: 'manifest.state' }>;
    manifests = msg.manifests;
    emit(manifestSubs);
  });
  on('hello', () => {
    void refresh();
  });
}

export async function refresh(): Promise<void> {
  try {
    const r = await request<Extract<WsServerMsg, { type: 'manifest.state' }>>({
      type: 'manifest.get',
    });
    manifests = r.manifests;
    emit(manifestSubs);
  } catch {
    /* socket down; the hello handler retries on reconnect */
  }
}

export const manifestsStore = {
  subscribe: (fn: Listener): (() => void) => {
    manifestSubs.add(fn);
    return () => manifestSubs.delete(fn);
  },
  get: (): ManifestWire[] => manifests,
};

export const toastStore = {
  subscribe: (fn: Listener): (() => void) => {
    toastSubs.add(fn);
    return () => toastSubs.delete(fn);
  },
  get: (): string | null => toastMsg,
};

export function manifestForComp(compId: string | undefined): ManifestWire | undefined {
  if (!compId) return undefined;
  return manifests.find((m) => m.compositionId === compId);
}

/* ── optimistic local application ──────────────────────────────────────────── */

function applyLocal(m: ManifestWire, op: TimelineOp): void {
  const scenes = m.scenes;
  switch (op.kind) {
    case 'reorder': {
      const [moved] = scenes.splice(op.from, 1);
      if (moved) scenes.splice(op.to, 0, moved);
      break;
    }
    case 'trim': {
      const s = scenes[op.index];
      if (s) s.durationInFrames = Math.max(1, Math.round(op.durationInFrames));
      break;
    }
    case 'duplicate': {
      const s = scenes[op.index];
      if (s) {
        const copy: SceneWire = { ...s, id: `${s.id}-copy`, transition: s.transition && { ...s.transition } };
        scenes.splice(op.index + 1, 0, copy);
      }
      break;
    }
    case 'delete': {
      scenes.splice(op.index, 1);
      break;
    }
    case 'setTransition': {
      const s = scenes[op.index];
      if (s) s.transition = op.transition ? { ...op.transition } : null;
      break;
    }
    case 'insertRaw':
      // Raw source can't be modeled client-side; the broadcast will fill it in.
      break;
    default:
      break;
  }
}

/* ── ops + undo ────────────────────────────────────────────────────────────── */

interface OpResult {
  ok: boolean;
  inverse?: TimelineOp;
  rev?: string;
  error?: string;
}

async function send(file: string, op: TimelineOp): Promise<OpResult> {
  const m = manifests.find((x) => x.file === file);
  if (!m) return { ok: false, error: 'manifest disappeared' };
  const baseRev = m.rev;
  applyLocal(m, op);
  emit(manifestSubs);
  try {
    const r = await request<OpResult & Record<string, unknown>>({
      type: 'timeline.op',
      file,
      baseRev,
      op,
    });
    if (!r.ok) {
      toast(r.error ?? 'edit refused');
      await refresh();
    }
    return r;
  } catch (err) {
    toast(err instanceof Error ? err.message : 'edit failed');
    await refresh();
    return { ok: false };
  }
}

export async function runOp(file: string, op: TimelineOp): Promise<boolean> {
  const r = await send(file, op);
  if (r.ok && r.inverse) {
    undoStack.push({ file, op, inverse: r.inverse });
    redoStack.length = 0;
  }
  return r.ok;
}

export async function undo(): Promise<void> {
  const e = undoStack.pop();
  if (!e) return;
  const r = await send(e.file, e.inverse);
  if (r.ok && r.inverse) {
    redoStack.push({ file: e.file, op: e.inverse, inverse: r.inverse });
  }
}

export async function redo(): Promise<void> {
  const e = redoStack.pop();
  if (!e) return;
  const r = await send(e.file, e.inverse);
  if (r.ok && r.inverse) {
    undoStack.push({ file: e.file, op: e.inverse, inverse: r.inverse });
  }
}
