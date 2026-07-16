import type { RenderJobWire } from '../shared/messages';
import { on, request } from './wsClient';
import { toast } from './manifest';

/** Render-job state (SPEC-EDITOR §G4): server-authoritative list via job.state. */

type Listener = () => void;

let jobs: RenderJobWire[] = [];
const subs = new Set<Listener>();

function emit(): void {
  for (const fn of subs) fn();
}

export function initJobs(): void {
  on('job.state', (raw) => {
    jobs = (raw as { jobs: RenderJobWire[] }).jobs;
    emit();
  });
  on('hello', () => {
    void request<{ jobs: RenderJobWire[] }>({ type: 'job.get' })
      .then((r) => {
        jobs = r.jobs;
        emit();
      })
      .catch(() => undefined);
  });
}

export async function startRender(compId: string): Promise<void> {
  try {
    await request({ type: 'job.start', compId });
  } catch (err) {
    toast(err instanceof Error ? err.message : 'render start failed');
  }
}

export async function jobAction(type: 'job.cancel' | 'job.retry' | 'job.reveal', jobId: string): Promise<void> {
  try {
    await request({ type, jobId });
  } catch (err) {
    toast(err instanceof Error ? err.message : 'job action failed');
  }
}

export const jobsStore = {
  subscribe: (fn: Listener): (() => void) => {
    subs.add(fn);
    return () => subs.delete(fn);
  },
  get: (): RenderJobWire[] => jobs,
};
