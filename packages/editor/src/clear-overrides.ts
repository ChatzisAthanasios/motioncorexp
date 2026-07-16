/**
 * Maintenance utility: clear ALL staged canvas overrides on a RUNNING editor via the
 * live protocol (so the UI and preview update instantly — editing the sidecar on disk
 * would not reach the in-memory store).
 *
 * Run: tsx src/clear-overrides.ts <ws-base e.g. 127.0.0.1:5280> <token>
 */
import WebSocket from 'ws';

const host = process.argv[2];
const token = process.argv[3];
if (!host || !token) {
  process.stderr.write('usage: tsx src/clear-overrides.ts <host:port> <token>\n');
  process.exit(1);
}

const ws = new WebSocket(`ws://${host}/__mc/ws?t=${token}`);
let nextId = 1;
const pending = new Map<number, (m: Record<string, unknown>) => void>();

function request(msg: Record<string, unknown>): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ ...msg, id }));
  });
}

ws.on('message', (buf) => {
  const m = JSON.parse(String(buf)) as Record<string, unknown>;
  if (typeof m.id === 'number' && pending.has(m.id)) {
    pending.get(m.id)!(m);
    pending.delete(m.id);
  }
});

ws.on('open', () => {
  void (async () => {
    const state = await request({ type: 'override.get' });
    const overrides = (state.overrides ?? []) as Array<{ target: Record<string, unknown> }>;
    process.stdout.write(`staged overrides: ${overrides.length}\n`);
    for (const o of overrides) {
      await request({ type: 'override.clear', target: o.target });
      process.stdout.write(`  cleared ${String(o.target.file)}:${String(o.target.line)}\n`);
    }
    const after = await request({ type: 'override.get' });
    process.stdout.write(`remaining: ${((after.overrides ?? []) as unknown[]).length}\n`);
    ws.close();
    process.exit(0);
  })();
});

ws.on('error', (e) => {
  process.stderr.write(`ws error: ${String(e)}\n`);
  process.exit(1);
});
