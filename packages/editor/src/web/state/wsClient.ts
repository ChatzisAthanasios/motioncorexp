/**
 * Editor protocol client (SPEC-EDITOR §5): one WebSocket to /__mc/ws with
 * id-correlated request/response plus type-keyed broadcast listeners. Reconnects
 * with backoff; the 'hello' broadcast doubles as the "resync now" signal.
 */

type Listener = () => void;
type MsgHandler = (msg: Record<string, unknown>) => void;

let ws: WebSocket | null = null;
let nextId = 1;
let wsState: 'connecting' | 'connected' | 'closed' = 'connecting';

const pending = new Map<
  number,
  { resolve: (msg: Record<string, unknown>) => void; reject: (err: Error) => void; timer: number }
>();
const byType = new Map<string, Set<MsgHandler>>();
const stateSubs = new Set<Listener>();

function emitState(): void {
  for (const fn of stateSubs) fn();
}

function dispatch(msg: Record<string, unknown>): void {
  const id = typeof msg.id === 'number' ? msg.id : null;
  if (id !== null && pending.has(id)) {
    const p = pending.get(id)!;
    pending.delete(id);
    window.clearTimeout(p.timer);
    p.resolve(msg);
    return;
  }
  const handlers = byType.get(String(msg.type ?? ''));
  if (handlers) for (const fn of handlers) fn(msg);
}

function connect(): void {
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${window.location.host}/__mc/ws`);
  wsState = 'connecting';
  emitState();
  ws.addEventListener('open', () => {
    wsState = 'connected';
    emitState();
  });
  ws.addEventListener('message', (e) => {
    try {
      dispatch(JSON.parse(String(e.data)) as Record<string, unknown>);
    } catch {
      /* ignore malformed frames */
    }
  });
  ws.addEventListener('close', () => {
    wsState = 'closed';
    emitState();
    for (const [, p] of pending) {
      window.clearTimeout(p.timer);
      p.reject(new Error('editor socket closed'));
    }
    pending.clear();
    window.setTimeout(connect, 2000);
  });
  ws.addEventListener('error', () => ws?.close());
}

export function initWs(): void {
  connect();
}

export function request<T extends Record<string, unknown>>(
  msg: Record<string, unknown>,
  timeoutMs = 10_000,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      reject(new Error('editor socket not connected'));
      return;
    }
    const id = nextId++;
    const timer = window.setTimeout(() => {
      pending.delete(id);
      reject(new Error('editor request timed out'));
    }, timeoutMs);
    pending.set(id, { resolve: resolve as (msg: Record<string, unknown>) => void, reject, timer });
    ws.send(JSON.stringify({ ...msg, id }));
  });
}

export function on(type: string, fn: MsgHandler): () => void {
  let set = byType.get(type);
  if (!set) {
    set = new Set();
    byType.set(type, set);
  }
  set.add(fn);
  return () => set.delete(fn);
}

export const wsStore = {
  subscribe: (fn: Listener): (() => void) => {
    stateSubs.add(fn);
    return () => stateSubs.delete(fn);
  },
  get: (): 'connecting' | 'connected' | 'closed' => wsState,
};
