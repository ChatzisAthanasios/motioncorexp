/**
 * M3+M4 smoke (SPEC-EDITOR §13): drive the editor protocol directly over WS against
 * examples/editor-demo —
 *   1. still.check renders a pipeline-true frame and serves it (§G3);
 *   2. job.start spawns a REAL `motioncore render`, streams frame progress, cancels
 *      cleanly (§G4);
 *   3. agent.prompt runs a tiny scoped edit on feature.tsx (live if the local
 *      Claude Code auth works; otherwise the error must surface as a structured
 *      agent.result, never a crash) — then reverts via the checkpoint and asserts
 *      the file is byte-identical (§F7).
 *
 * Run: MOTIONCORE_CHROME=<chrome> pnpm --filter @motioncore/editor smoke:ai
 */
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { startEditor } from './index';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const projectRoot = path.join(repoRoot, 'examples', 'editor-demo');
const entry = path.join(projectRoot, 'src', 'index.tsx');
const featureFile = path.join(projectRoot, 'src', 'scenes', 'feature.tsx');

type Msg = Record<string, unknown>;

class WsDriver {
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<number, (m: Msg) => void>();
  private listeners: Array<(m: Msg) => void> = [];

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.ws.on('message', (buf) => {
      const m = JSON.parse(String(buf)) as Msg;
      const id = typeof m.id === 'number' ? m.id : null;
      if (id !== null && this.pending.has(id)) {
        this.pending.get(id)!(m);
        this.pending.delete(id);
        return;
      }
      for (const fn of this.listeners) fn(m);
    });
  }

  ready(): Promise<void> {
    return new Promise((r) => this.ws.on('open', () => r()));
  }

  request(msg: Msg, timeoutMs = 120_000): Promise<Msg> {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const t = setTimeout(() => reject(new Error(`timeout waiting for reply to ${String(msg.type)}`)), timeoutMs);
      this.pending.set(id, (m) => {
        clearTimeout(t);
        resolve(m);
      });
      this.ws.send(JSON.stringify({ ...msg, id }));
    });
  }

  waitFor(pred: (m: Msg) => boolean, timeoutMs: number, label: string): Promise<Msg> {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`timeout waiting for ${label}`)), timeoutMs);
      const fn = (m: Msg): void => {
        if (pred(m)) {
          clearTimeout(t);
          this.listeners = this.listeners.filter((x) => x !== fn);
          resolve(m);
        }
      };
      this.listeners.push(fn);
    });
  }

  onEach(fn: (m: Msg) => void): void {
    this.listeners.push(fn);
  }

  close(): void {
    this.ws.close();
  }
}

async function main(): Promise<void> {
  const chrome = process.env.MOTIONCORE_CHROME ?? process.env.PUPPETEER_EXECUTABLE_PATH;
  if (!chrome || !existsSync(chrome)) {
    throw new Error('Set MOTIONCORE_CHROME to a Chrome binary.');
  }
  const originalFeature = readFileSync(featureFile, 'utf8');

  process.stdout.write('▶ starting Editor on examples/editor-demo …\n');
  const editor = await startEditor({ entryPoint: entry, port: 5393 });
  const base = editor.url.split('?')[0] as string;
  const ws = new WsDriver(`${base.replace('http', 'ws')}__mc/ws?t=${editor.token}`);
  await ws.ready();
  process.stdout.write(`  ${editor.url}\n`);

  try {
    /* 1 — true-frame still (§G3) */
    const still = await ws.request({ type: 'still.check', compId: 'demo', frame: 100 }, 180_000);
    if (still.ok !== true || typeof still.url !== 'string') {
      throw new Error(`still.check failed: ${String(still.error)}`);
    }
    const stillUrl = new URL(String(still.url), base);
    stillUrl.searchParams.set('t', editor.token);
    const img = await fetch(stillUrl);
    if (img.status !== 200) throw new Error(`still URL returned ${img.status}`);
    const bytes = (await img.arrayBuffer()).byteLength;
    if (bytes < 10_000) throw new Error(`still suspiciously small (${bytes}B)`);
    process.stdout.write(`  ✔ still.check → pipeline-true PNG served (${Math.round(bytes / 1024)} KB)\n`);

    /* 2 — render job: start → progress → cancel (§G4) */
    await ws.request({ type: 'job.start', compId: 'demo' });
    const progressed = await ws.waitFor(
      (m) =>
        m.type === 'job.state' &&
        (m.jobs as Array<{ progress: { frame: number } | null }>).some((j) => (j.progress?.frame ?? 0) > 0),
      240_000,
      'render progress',
    );
    const running = (progressed.jobs as Array<{ id: string; progress: { frame: number; total: number } | null }>)[0];
    process.stdout.write(`  ✔ job.start → real render progressing (frame ${running?.progress?.frame}/${running?.progress?.total})\n`);
    await ws.request({ type: 'job.cancel', jobId: running!.id });
    const cancelled = await ws.waitFor(
      (m) => m.type === 'job.state' && (m.jobs as Array<{ status: string }>)[0]?.status === 'cancelled',
      30_000,
      'job cancelled',
    );
    void cancelled;
    process.stdout.write('  ✔ job.cancel → status cancelled\n');

    /* 3 — agent run (§F): tiny scoped edit, then checkpoint revert */
    ws.onEach((m) => {
      if (m.type === 'agent.event') {
        const kind = String(m.kind);
        const detail = kind === 'tool_use' ? String(m.tool) : String(m.text ?? '').slice(0, 90);
        process.stdout.write(`    [agent:${kind}] ${detail}\n`);
      }
    });
    const startedReply = await ws.request(
      {
        type: 'agent.prompt',
        compId: 'demo',
        scope: 'scene',
        sceneId: 'feature',
        prompt:
          'In the subtitle below the counter, change the text "renders, byte-identical" to "renders, byte-identical, every time". Make ONLY that minimal edit, then verify.',
      },
      60_000,
    );
    if (startedReply.ok !== true) {
      throw new Error(`agent.prompt refused: ${String(startedReply.error)}`);
    }
    const runId = String(startedReply.runId);
    process.stdout.write(`  agent run ${runId} started — streaming:\n`);
    const result = await ws.waitFor(
      (m) => m.type === 'agent.result' && m.runId === runId,
      600_000,
      'agent.result',
    );

    const checkpointId = String(result.checkpointId);
    if (result.ok === true) {
      const after = readFileSync(featureFile, 'utf8');
      if (!after.includes('every time')) throw new Error('agent reported success but the edit is missing');
      const diff = result.diff as Array<{ file: string }>;
      process.stdout.write(
        `  ✔ LIVE agent run succeeded — $${Number(result.costUsd ?? 0).toFixed(3)}, ${String(result.numTurns)} turns, ${diff.length} file(s) changed\n`,
      );
      const rev = await ws.request({ type: 'agent.revert', checkpointId });
      if (rev.ok !== true) throw new Error(`revert failed: ${String(rev.error)}`);
      const restored = readFileSync(featureFile, 'utf8');
      if (restored !== originalFeature) throw new Error('revert did not restore the file byte-identical');
      process.stdout.write('  ✔ checkpoint revert restored feature.tsx byte-identical\n');
    } else {
      // No auth / CLI missing: the failure must be STRUCTURED, and the file untouched.
      process.stdout.write(`  ⚠ agent run did not complete: ${String(result.error)}\n`);
      const untouched = readFileSync(featureFile, 'utf8') === originalFeature;
      if (!untouched) {
        const rev = await ws.request({ type: 'agent.revert', checkpointId });
        if (rev.ok !== true || readFileSync(featureFile, 'utf8') !== originalFeature) {
          throw new Error('file changed by a failed run and revert did not restore it');
        }
        process.stdout.write('  ✔ partial edit reverted via checkpoint\n');
      } else {
        process.stdout.write('  ✔ failure was structured (agent.result) and the file is untouched\n');
      }
    }

    process.stdout.write('\n✔ PASS — still.check, render job lifecycle, agent run + checkpoint safety.\n');
  } finally {
    ws.close();
    await editor.close();
    const { writeFileSync } = await import('node:fs');
    writeFileSync(featureFile, originalFeature, 'utf8');
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`\n✖ SMOKE FAIL — ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
  process.exit(1);
});
