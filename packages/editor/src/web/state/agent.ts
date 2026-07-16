import type { AgentEventWire, AgentResultWire } from '../shared/messages';
import { on, request } from './wsClient';
import { toast } from './manifest';

/**
 * AI-run state on the shell (SPEC-EDITOR §F5): streamed events per run, result cards
 * with diff + checkpoint revert. Runs live in memory for the session; checkpoints are
 * durable server-side.
 */

export interface AgentRun {
  runId: string;
  prompt: string;
  scopeLabel: string;
  status: 'running' | 'done' | 'failed';
  events: Array<{ kind: AgentEventWire['kind']; text?: string; tool?: string }>;
  result?: AgentResultWire;
}

type Listener = () => void;

let runs: AgentRun[] = [];
const subs = new Set<Listener>();

function emit(): void {
  for (const fn of subs) fn();
}

export function initAgent(): void {
  on('agent.event', (raw) => {
    const e = raw as unknown as AgentEventWire;
    const run = runs.find((r) => r.runId === e.runId);
    if (!run) return;
    run.events = [...run.events, { kind: e.kind, text: e.text, tool: e.tool }];
    runs = [...runs];
    emit();
  });
  on('agent.result', (raw) => {
    const r = raw as unknown as AgentResultWire;
    const run = runs.find((x) => x.runId === r.runId);
    if (!run) return;
    run.result = r;
    run.status = r.ok ? 'done' : 'failed';
    runs = [...runs];
    emit();
  });
}

export async function sendPrompt(args: {
  compId: string;
  scope: 'scene' | 'video';
  sceneId?: string;
  scopeLabel: string;
  prompt: string;
}): Promise<void> {
  try {
    const r = await request<{ ok: boolean; runId?: string; error?: string }>(
      { type: 'agent.prompt', compId: args.compId, scope: args.scope, sceneId: args.sceneId, prompt: args.prompt },
      30_000,
    );
    if (!r.ok || !r.runId) {
      toast(r.error ?? 'agent refused the prompt');
      return;
    }
    runs = [
      { runId: r.runId, prompt: args.prompt, scopeLabel: args.scopeLabel, status: 'running', events: [] },
      ...runs,
    ];
    emit();
  } catch (err) {
    toast(err instanceof Error ? err.message : 'agent start failed');
  }
}

export async function interruptRun(runId: string): Promise<void> {
  try {
    await request({ type: 'agent.interrupt', runId });
  } catch {
    /* run may already be over */
  }
}

export async function revertCheckpoint(checkpointId: string): Promise<void> {
  try {
    const r = await request<{ ok: boolean; error?: string }>({ type: 'agent.revert', checkpointId });
    toast(r.ok ? 'reverted to checkpoint' : (r.error ?? 'revert failed'));
  } catch (err) {
    toast(err instanceof Error ? err.message : 'revert failed');
  }
}

export const agentStore = {
  subscribe: (fn: Listener): (() => void) => {
    subs.add(fn);
    return () => subs.delete(fn);
  },
  get: (): AgentRun[] => runs,
};
