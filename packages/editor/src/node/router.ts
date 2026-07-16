import path from 'node:path';
import { writeFileSync } from 'node:fs';
import type { EditorWsHub } from '../ws';
import type { WsClientMsg } from '../web/shared/messages';
import type { ScenesService } from './scenes/service';
import type { AgentService } from './agent';
import type { RenderJobService } from './jobs';
import type { ThumbService } from './thumbs';
import { bakeFile, type OverrideStore } from './overrides';

export interface RouterDeps {
  scenes: ScenesService;
  overrides: OverrideStore;
  agent: AgentService;
  jobs: RenderJobService;
  thumbs: ThumbService;
  projectRoot: string;
}

/**
 * WS message router (SPEC-EDITOR §5). Handlers run sequentially per message on the
 * Node event loop — combined with services reading files fresh per op, this
 * serializes all editor code writes (risk #7).
 */
export function makeWsHandler(deps: RouterDeps) {
  return (
    raw: unknown,
    ctx: { reply: (msg: unknown) => void; broadcast: EditorWsHub['broadcast'] },
  ): void => {
    const msg = raw as WsClientMsg;
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

    switch (msg.type) {
      case 'manifest.get': {
        ctx.reply({ id: msg.id, type: 'manifest.state', manifests: deps.scenes.list() });
        break;
      }

      case 'timeline.op': {
        const result = deps.scenes.apply(msg.file, msg.baseRev, msg.op);
        if (result.ok) {
          ctx.reply({ id: msg.id, type: 'op.result', ok: true, inverse: result.inverse, rev: result.rev });
          ctx.broadcast({ type: 'manifest.state', manifests: deps.scenes.list() });
        } else {
          ctx.reply({ id: msg.id, type: 'op.result', ok: false, error: result.error });
        }
        break;
      }

      case 'override.get': {
        ctx.reply({ id: msg.id, type: 'override.state', overrides: deps.overrides.list() });
        break;
      }

      case 'override.set': {
        deps.overrides.set(msg.target, msg.patch);
        ctx.reply({ id: msg.id, type: 'override.state', overrides: deps.overrides.list() });
        ctx.broadcast({ type: 'override.state', overrides: deps.overrides.list() });
        break;
      }

      case 'override.clear': {
        deps.overrides.clear(msg.target);
        ctx.reply({ id: msg.id, type: 'override.state', overrides: deps.overrides.list() });
        ctx.broadcast({ type: 'override.state', overrides: deps.overrides.list() });
        break;
      }

      case 'bake.run': {
        // Tier-1 bake (SPEC-EDITOR §D6): per file, apply what span surgery can,
        // write, un-stage the baked targets. Refused targets stay staged with reasons.
        try {
          const byFile = deps.overrides.byFile();
          const files: Array<{ file: string; baked: number }> = [];
          const reasons: string[] = [];
          for (const [rel, entries] of byFile) {
            if (msg.file && rel !== msg.file) continue;
            const abs = path.join(deps.projectRoot, rel);
            const { source, results, bakedKeys } = bakeFile(abs, entries);
            if (bakedKeys.length > 0) {
              writeFileSync(abs, source, 'utf8');
              deps.overrides.removeMany(bakedKeys);
            }
            files.push({ file: rel, baked: bakedKeys.length });
            for (const r of results) {
              if (!r.baked && r.reason) reasons.push(`${r.key}: ${r.reason}`);
            }
          }
          ctx.reply({
            id: msg.id,
            type: 'bake.result',
            ok: reasons.length === 0,
            files,
            error: reasons.length > 0 ? reasons.join(' · ') : undefined,
          });
          ctx.broadcast({ type: 'override.state', overrides: deps.overrides.list() });
        } catch (err) {
          ctx.reply({
            id: msg.id,
            type: 'bake.result',
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          });
        }
        break;
      }

      case 'agent.prompt': {
        // Staged canvas overrides on the TARGET files are auto-baked (or handed to
        // the agent as intent) inside AgentService — the user never has to bake
        // manually before prompting (§D6). Overrides on unrelated files don't block.
        const started = deps.agent.start({
          compId: msg.compId,
          scope: msg.scope,
          sceneId: msg.sceneId,
          prompt: msg.prompt,
        });
        ctx.reply({ id: msg.id, type: 'agent.started', ...started });
        break;
      }

      case 'agent.interrupt': {
        void deps.agent.interrupt(msg.runId);
        ctx.reply({ id: msg.id, type: 'agent.started', ok: true, runId: msg.runId });
        break;
      }

      case 'agent.revert': {
        const r = deps.agent.revert(msg.checkpointId);
        ctx.reply({ id: msg.id, type: 'agent.started', ok: r.ok, error: r.error });
        // File writes trigger the watcher → manifest.state broadcast + HMR reload.
        break;
      }

      case 'job.get': {
        ctx.reply({ id: msg.id, type: 'job.state', jobs: deps.jobs.list() });
        break;
      }

      case 'job.start': {
        // Export gate (§D6): un-baked overrides are excluded by design; make that
        // impossible to miss by refusing until baked.
        const staged = deps.overrides.list().length;
        if (staged > 0) {
          ctx.reply({ id: msg.id, type: 'job.state', jobs: deps.jobs.list() });
          ctx.broadcast({ type: 'job.state', jobs: deps.jobs.list() });
          break;
        }
        deps.jobs.start(msg.compId);
        ctx.reply({ id: msg.id, type: 'job.state', jobs: deps.jobs.list() });
        break;
      }

      case 'job.cancel': {
        deps.jobs.cancel(msg.jobId);
        ctx.reply({ id: msg.id, type: 'job.state', jobs: deps.jobs.list() });
        break;
      }

      case 'job.retry': {
        deps.jobs.retry(msg.jobId);
        ctx.reply({ id: msg.id, type: 'job.state', jobs: deps.jobs.list() });
        break;
      }

      case 'job.reveal': {
        deps.jobs.reveal(msg.jobId);
        ctx.reply({ id: msg.id, type: 'job.state', jobs: deps.jobs.list() });
        break;
      }

      case 'still.check': {
        deps.thumbs
          .still(msg.compId, msg.frame, 1)
          .then((file) => {
            if (!file) {
              ctx.reply({ id: msg.id, type: 'still.result', ok: false, error: 'still renderer unavailable (Chrome not found?)' });
              return;
            }
            ctx.reply({
              id: msg.id,
              type: 'still.result',
              ok: true,
              url: `/__mc/still?name=${encodeURIComponent(path.basename(file))}`,
            });
          })
          .catch((err: unknown) => {
            ctx.reply({
              id: msg.id,
              type: 'still.result',
              ok: false,
              error: err instanceof Error ? err.message : String(err),
            });
          });
        break;
      }

      default:
        break;
    }
  };
}
