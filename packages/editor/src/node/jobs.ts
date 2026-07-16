import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import type { RenderJobWire } from '../web/shared/messages';

/**
 * Render-job queue (SPEC-EDITOR §G4): each job spawns the REAL CLI
 * (`pnpm exec motioncore render <id> <out>`) in the project directory — bundling,
 * capture, audio resolution, and encode all go through the exact pipeline the user
 * would run by hand, so an editor export is byte-identical to a CLI render of the
 * same commit (M4 acceptance). Progress is parsed from the CLI's own
 * "frame <done>/<total>" output. Jobs run serialized (Chrome is heavy, ENV-1).
 */
export class RenderJobService {
  private jobs: Array<RenderJobWire & { child?: ChildProcess }> = [];
  private queueTail: Promise<void> = Promise.resolve();

  constructor(
    private projectRoot: string,
    private entry: string,
    private broadcast: (msg: unknown) => void,
  ) {}

  list(): RenderJobWire[] {
    return this.jobs.map(({ child: _c, ...wire }) => wire);
  }

  private push(): void {
    this.broadcast({ type: 'job.state', jobs: this.list() });
  }

  start(compId: string): RenderJobWire {
    const id = `job_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
    const out = path.join(this.projectRoot, `${compId}-editor.mp4`);
    const job: RenderJobWire & { child?: ChildProcess } = {
      id,
      compositionId: compId,
      out,
      status: 'queued',
      progress: null,
      startedAt: new Date().toISOString(),
    };
    this.jobs.unshift(job);
    this.push();

    this.queueTail = this.queueTail.then(() => this.run(job)).catch(() => undefined);
    const { child: _c, ...wire } = job;
    return wire;
  }

  private run(job: RenderJobWire & { child?: ChildProcess }): Promise<void> {
    return new Promise((resolve) => {
      if (job.status === 'cancelled') {
        resolve();
        return;
      }
      job.status = 'running';
      this.push();

      const child = spawn(
        'pnpm',
        ['exec', 'motioncore', 'render', job.compositionId, job.out, '--entry', this.entry],
        { cwd: this.projectRoot, shell: true, env: process.env },
      );
      job.child = child;

      let lastErr = '';
      let lastPush = 0;
      const onChunk = (buf: Buffer): void => {
        const text = String(buf);
        const matches = [...text.matchAll(/frame (\d+)\/(\d+)/g)];
        const m = matches[matches.length - 1];
        if (m) {
          job.progress = { frame: Number(m[1]), total: Number(m[2]) };
          const now = Date.now();
          if (now - lastPush > 300) {
            lastPush = now;
            this.push();
          }
        }
      };
      child.stdout?.on('data', onChunk);
      child.stderr?.on('data', (buf: Buffer) => {
        lastErr = (lastErr + String(buf)).slice(-2000);
        onChunk(buf);
      });
      child.on('close', (code) => {
        job.child = undefined;
        if (job.status === 'cancelled') {
          /* keep cancelled */
        } else if (code === 0) {
          job.status = 'done';
          if (job.progress) job.progress = { ...job.progress, frame: job.progress.total };
        } else {
          job.status = 'failed';
          job.error = lastErr.trim().split('\n').slice(-8).join('\n') || `exit code ${code}`;
        }
        this.push();
        resolve();
      });
    });
  }

  cancel(jobId: string): void {
    const job = this.jobs.find((j) => j.id === jobId);
    if (!job) return;
    job.status = 'cancelled';
    if (job.child?.pid) {
      if (process.platform === 'win32') {
        // shell:true spawns a cmd tree — kill the whole tree.
        spawn('taskkill', ['/PID', String(job.child.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        job.child.kill('SIGTERM');
      }
    }
    this.push();
  }

  retry(jobId: string): void {
    const job = this.jobs.find((j) => j.id === jobId);
    if (job) this.start(job.compositionId);
  }

  reveal(jobId: string): void {
    const job = this.jobs.find((j) => j.id === jobId);
    if (!job) return;
    if (process.platform === 'win32') {
      spawn('explorer', [`/select,${path.resolve(job.out)}`], { stdio: 'ignore', detached: true }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', ['-R', job.out], { stdio: 'ignore', detached: true }).unref();
    } else {
      spawn('xdg-open', [path.dirname(job.out)], { stdio: 'ignore', detached: true }).unref();
    }
  }

  close(): void {
    for (const j of this.jobs) {
      if (j.status === 'running') this.cancel(j.id);
    }
  }
}
