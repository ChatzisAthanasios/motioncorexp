import path from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { query, tool, createSdkMcpServer } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { parse } from '@babel/parser';
import type { AgentResultWire, ManifestWire } from '../web/shared/messages';
import { targetKey } from '../web/shared/overrides';
import { bakeFile, type OverrideStore } from './overrides';

const norm = (p: string): string => p.replace(/\\/g, '/');

/**
 * The per-scene AI service (SPEC-EDITOR §F). Each prompt is one Claude Agent SDK
 * query() scoped hard to the scene's file:
 *  - reads are free within the project; WRITES are gated by canUseTool to the
 *    allowlisted files — the agent cannot touch the manifest or other scenes (§F4);
 *  - in-process MCP tools give it pipeline-true stills and a verify gate (§F6);
 *  - a file-snapshot checkpoint brackets every run — revert is one click (§F7).
 *    (Spec sketched git shadow refs; file snapshots of the allowlisted files are
 *    equivalent for scoped runs and safer inside a dirty monorepo.)
 *  - sessions resume per scene so "make it more blue" follows "add a chart" (§F2).
 *
 * Auth: the SDK uses ANTHROPIC_API_KEY, or the local `claude` CLI's own login when
 * the SDK spawns it. Failures surface as agent.result errors, never crashes.
 */

export interface AgentDeps {
  projectRoot: string;
  manifests: () => ManifestWire[];
  still: (compId: string, frame: number, scale?: number) => Promise<string | null>;
  overrides: OverrideStore;
  broadcast: (msg: unknown) => void;
}

interface Checkpoint {
  id: string;
  label: string;
  at: string;
  files: Record<string, string>; // rel path → content at checkpoint time
}

const SYSTEM_APPEND = `
You are the scene-editing agent inside the Motioncore Editor.

Motioncore mental model — NON-NEGOTIABLE:
- A composition is a PURE FUNCTION of the frame number: useCurrentFrame() in, pixels out.
- Never use Math.random(), Date.now(), timers, requestAnimationFrame, or network fetches
  in composition code. Use the seeded random(seed) from @motioncore/core if randomness
  is needed. Animation goes through interpolate(), spring(), or the motion kernel's
  components/useSeekedTimeline — never wall-clock time.
- Determinism rules learned in production:
  (1) NEVER apply fractional transform:scale() to text — it breaks chunk continuity.
      To resize text, change fontSize.
  (2) NEVER animate the position of rounded/shadowed HTML boxes across frames — they
      drift ±1px between render chunks. Draw moving decorated shapes as inline SVG.
- Prefer motion-kernel components (KenBurnsImage, FadeIn, AnimatedCounter, GlowCard,
  NoiseGradientBackground, KineticText, GlitchText, PostProcessLayer, charts from
  @motioncore/charts, …) over hand-rolled animation. Zero-config output must look good.

Hard scope: you may EDIT ONLY the file(s) listed in the task. Reads are fine anywhere
(read the project's kit/helper files to reuse their components and palette).

Creative latitude — match the scale of the request:
- Small asks ("move the title", "change the color") → surgical, idiomatic edits.
- "Remake / redo / rebuild this scene" asks → FULL creative freedom: you may rewrite
  the scene file from scratch, restructure its internals, add new sub-components in
  the same file, and design freely — PROVIDED you keep (1) the same exported
  component name(s) and file path, (2) the scene's <Audio> narration line unless
  asked to change it, (3) purity: everything a function of the frame, and (4) the
  determinism rules above. Bold is fine; broken is not.

Definition of done, in order:
1. Make the requested change in the allowed file(s).
2. Call mcp verify_files — it must report every edited file parses.
3. Call mcp render_still at a representative frame and confirm the change visually.
`;

export class AgentService {
  private sessionsPath: string;
  private checkpointsDir: string;
  private sessions: Record<string, string> = {};
  private runs = new Map<string, { interrupt: () => Promise<void> }>();

  constructor(private deps: AgentDeps) {
    const base = path.join(deps.projectRoot, '.motioncore', 'editor');
    this.sessionsPath = path.join(base, 'sessions.json');
    this.checkpointsDir = path.join(base, 'checkpoints');
    mkdirSync(this.checkpointsDir, { recursive: true });
    try {
      this.sessions = JSON.parse(readFileSync(this.sessionsPath, 'utf8')) as Record<string, string>;
    } catch {
      this.sessions = {};
    }
  }

  private saveSessions(): void {
    mkdirSync(path.dirname(this.sessionsPath), { recursive: true });
    writeFileSync(this.sessionsPath, JSON.stringify(this.sessions, null, 2), 'utf8');
  }

  /** Resolve the edit allowlist for a prompt scope (§F4/§F8). */
  private filesForScope(
    compId: string,
    scope: 'scene' | 'video',
    sceneId?: string,
  ): { files: string[]; label: string } | { error: string } {
    const manifest = this.deps.manifests().find((m) => m.compositionId === compId);
    if (!manifest) return { error: `no scene manifest for composition "${compId}"` };
    if (scope === 'scene') {
      const scene = manifest.scenes.find((s) => s.id === sceneId);
      if (!scene) return { error: `scene "${sceneId}" not found` };
      if (!scene.file) return { error: `scene "${sceneId}" has no resolvable component file` };
      return { files: [scene.file], label: scene.title };
    }
    const files = new Set<string>();
    const rel = path.relative(this.deps.projectRoot, manifest.file.replace(/\//g, path.sep));
    files.add(norm(rel));
    for (const s of manifest.scenes) if (s.file) files.add(s.file);
    return { files: [...files], label: `whole video (${compId})` };
  }

  private snapshot(files: string[], label: string): Checkpoint {
    const cp: Checkpoint = {
      id: `ckpt_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`,
      label,
      at: new Date().toISOString(),
      files: {},
    };
    for (const rel of files) {
      const abs = path.join(this.deps.projectRoot, rel);
      if (existsSync(abs)) cp.files[rel] = readFileSync(abs, 'utf8');
    }
    writeFileSync(path.join(this.checkpointsDir, `${cp.id}.json`), JSON.stringify(cp), 'utf8');
    return cp;
  }

  revert(checkpointId: string): { ok: boolean; error?: string } {
    const file = path.join(this.checkpointsDir, `${checkpointId.replace(/[^a-z0-9_]/gi, '')}.json`);
    if (!existsSync(file)) return { ok: false, error: 'checkpoint not found' };
    const cp = JSON.parse(readFileSync(file, 'utf8')) as Checkpoint;
    for (const [rel, content] of Object.entries(cp.files)) {
      writeFileSync(path.join(this.deps.projectRoot, rel), content, 'utf8');
    }
    return { ok: true };
  }

  async interrupt(runId: string): Promise<void> {
    await this.runs.get(runId)?.interrupt();
  }

  start(req: {
    compId: string;
    scope: 'scene' | 'video';
    sceneId?: string;
    prompt: string;
  }): { ok: true; runId: string } | { ok: false; error: string } {
    const scoped = this.filesForScope(req.compId, req.scope, req.sceneId);
    if ('error' in scoped) return { ok: false, error: scoped.error };
    const runId = `run_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
    void this.loop(runId, req, scoped.files, scoped.label);
    return { ok: true, runId };
  }

  private async loop(
    runId: string,
    req: { compId: string; scope: 'scene' | 'video'; sceneId?: string; prompt: string },
    files: string[],
    label: string,
  ): Promise<void> {
    const { broadcast, projectRoot } = this.deps;
    const emit = (kind: 'init' | 'text' | 'tool_use' | 'tool_result' | 'error', extra: { text?: string; tool?: string } = {}): void => {
      broadcast({ type: 'agent.event', runId, kind, ...extra });
    };

    // Staged canvas overrides on the target files: auto-bake what Tier-1 can (the
    // agent must see real code, §D6 — but that's OUR job, not a chore for the user).
    // Unbakeable ones are cleared and handed to the agent as explicit intent. This
    // happens BEFORE the checkpoint, so "revert" keeps the user's canvas tweak.
    let overrideNote = '';
    const stagedByFile = this.deps.overrides.byFile();
    for (const file of files) {
      const entries = stagedByFile.get(file);
      if (!entries || entries.length === 0) continue;
      try {
        const abs = path.join(projectRoot, file);
        const { source, bakedKeys } = bakeFile(abs, entries);
        if (bakedKeys.length > 0) {
          writeFileSync(abs, source, 'utf8');
          this.deps.overrides.removeMany(bakedKeys);
        }
        const unbaked = entries.filter((e) => !bakedKeys.includes(targetKey(e.target)));
        if (unbaked.length > 0) {
          overrideNote +=
            `\nThe user also made these canvas adjustments (could not be merged mechanically) — ` +
            `incorporate their INTENT into ${file}:\n` +
            JSON.stringify(unbaked.map((u) => ({ target: u.target, patch: u.patch })), null, 2);
          this.deps.overrides.removeMany(unbaked.map((u) => targetKey(u.target)));
        }
      } catch {
        /* bake trouble: leave staged; the agent sees the file as-is */
      }
    }
    broadcast({ type: 'override.state', overrides: this.deps.overrides.list() });

    const checkpoint = this.snapshot(files, `${label}: ${req.prompt.slice(0, 60)}`);
    const allowAbs = new Set(files.map((f) => norm(path.join(projectRoot, f))));
    const sessionKey = `${req.compId}:${req.sceneId ?? '__video__'}`;
    const started = Date.now();

    const mcp = createSdkMcpServer({
      name: 'mce',
      version: '1.0.0',
      tools: [
        tool(
          'render_still',
          'Render a pipeline-true still of the composition at a frame (PNG, half scale).',
          { frame: z.number().describe('absolute composition frame') },
          async (args) => {
            const file = await this.deps.still(req.compId, args.frame, 0.5);
            if (!file) {
              return {
                content: [{ type: 'text' as const, text: 'still renderer unavailable (no Chrome?) — rely on code review instead' }],
              };
            }
            const data = readFileSync(file).toString('base64');
            return { content: [{ type: 'image' as const, data, mimeType: 'image/png' }] };
          },
        ),
        tool(
          'get_manifest',
          'Get the scene manifest for the composition being edited (ids, durations, files, transitions).',
          {},
          async () => {
            const m = this.deps.manifests().find((x) => x.compositionId === req.compId);
            return { content: [{ type: 'text' as const, text: JSON.stringify(m ?? null, null, 2) }] };
          },
        ),
        tool(
          'verify_files',
          'Verify the edited files still parse as valid TSX (the post-edit gate). Always call before finishing.',
          {},
          async () => {
            const errors = this.parseCheck(files);
            return {
              content: [
                {
                  type: 'text' as const,
                  text: errors.length === 0 ? 'OK — all files parse.' : `PARSE ERRORS:\n${errors.join('\n')}`,
                },
              ],
            };
          },
        ),
      ],
    });

    const promptText = [
      `Task (scope: ${req.scope === 'scene' ? `scene "${req.sceneId}" — ${label}` : label}):`,
      req.prompt,
      overrideNote,
      '',
      `You may edit ONLY: ${files.join(', ')} (relative to ${norm(projectRoot)}).`,
      'Follow the definition of done from your instructions (edit → verify_files → render_still).',
    ].join('\n');

    const attempt = async (resumeId: string | undefined): Promise<Record<string, unknown> | null> => {
      let res: Record<string, unknown> | null = null;
      const q = query({
        prompt: promptText,
        options: {
          cwd: projectRoot,
          resume: resumeId,
          // Auth: the spawned Claude Code CLI's own login (subscription) or
          // ANTHROPIC_API_KEY. MOTIONCORE_CLAUDE optionally points at a specific
          // Claude Code executable to spawn.
          ...(process.env.MOTIONCORE_CLAUDE
            ? { pathToClaudeCodeExecutable: process.env.MOTIONCORE_CLAUDE }
            : {}),
          maxTurns: 50,
          systemPrompt: { type: 'preset', preset: 'claude_code', append: SYSTEM_APPEND },
          allowedTools: [
            'Read',
            'Glob',
            'Grep',
            'mcp__mce__render_still',
            'mcp__mce__get_manifest',
            'mcp__mce__verify_files',
          ],
          disallowedTools: ['WebSearch', 'WebFetch', 'Task', 'Bash', 'NotebookEdit'],
          mcpServers: { mce: mcp },
          canUseTool: async (toolName: string, input: Record<string, unknown>) => {
            if (toolName === 'Edit' || toolName === 'Write' || toolName === 'MultiEdit') {
              const p = norm(String(input.file_path ?? ''));
              if (allowAbs.has(p)) return { behavior: 'allow' as const, updatedInput: input };
              return {
                behavior: 'deny' as const,
                message: `Out of scope. You may edit only: ${files.join(', ')}`,
              };
            }
            return { behavior: 'deny' as const, message: 'Tool not permitted in the editor agent.' };
          },
        },
      });
      this.runs.set(runId, { interrupt: () => q.interrupt().then(() => undefined) });

      for await (const msg of q as AsyncIterable<Record<string, unknown>>) {
        const type = msg.type as string;
        if (type === 'system' && (msg as { subtype?: string }).subtype === 'init') {
          const sid = (msg as { session_id?: string }).session_id;
          if (sid) {
            this.sessions[sessionKey] = sid;
            this.saveSessions();
          }
          emit('init');
        } else if (type === 'assistant') {
          const content = (msg as { message?: { content?: Array<Record<string, unknown>> } }).message?.content ?? [];
          for (const block of content) {
            if (block.type === 'text' && typeof block.text === 'string' && block.text.trim()) {
              emit('text', { text: block.text });
            } else if (block.type === 'tool_use') {
              emit('tool_use', { tool: String(block.name ?? 'tool') });
            }
          }
        } else if (type === 'result') {
          res = msg;
        }
      }
      return res;
    };

    // A resumed session can be poisoned (e.g. a run that died mid-tool-call leaves a
    // transcript the API rejects with "tool_use ids must be unique"). Continuity is a
    // nicety, not worth bricking the scene's AI: on those signatures, drop the stored
    // session and retry ONCE fresh.
    const badSession = (txt: string | undefined): boolean =>
      !!txt &&
      /tool_use.*ids must be unique|invalid_request_error|no conversation found|session.*not found/i.test(
        txt,
      );
    const errText = (m: Record<string, unknown> | null): string | undefined =>
      m && (m as { is_error?: boolean }).is_error
        ? String((m as { result?: string }).result ?? '')
        : undefined;

    let resultMsg: Record<string, unknown> | null = null;
    try {
      const resumeId = this.sessions[sessionKey];
      let caught: string | undefined;
      try {
        resultMsg = await attempt(resumeId);
      } catch (err) {
        caught = err instanceof Error ? err.message : String(err);
      }
      if (resumeId && (badSession(caught) || badSession(errText(resultMsg)))) {
        emit('text', { text: '(stored scene session was unusable — retrying with a fresh session)' });
        delete this.sessions[sessionKey];
        this.saveSessions();
        resultMsg = null;
        caught = undefined;
        try {
          resultMsg = await attempt(undefined);
        } catch (err) {
          caught = err instanceof Error ? err.message : String(err);
        }
      }
      if (caught) emit('error', { text: caught });
    } finally {
      this.runs.delete(runId);
    }

    // Post-run gate (§F6): never trust self-report alone — re-parse the allowlist.
    const parseErrors = this.parseCheck(files);
    const diff: AgentResultWire['diff'] = [];
    for (const rel of files) {
      const abs = path.join(projectRoot, rel);
      const after = existsSync(abs) ? readFileSync(abs, 'utf8') : '';
      const before = checkpoint.files[rel] ?? '';
      if (before !== after) diff.push({ file: rel, before, after });
    }

    const subtype = (resultMsg as { subtype?: string } | null)?.subtype;
    // The CLI delivers API failures as subtype "success" with is_error=true and the
    // error text in `result` — never trust subtype alone (found by smoke:ai).
    const isErr = Boolean((resultMsg as { is_error?: boolean } | null)?.is_error);
    let resultText = (resultMsg as { result?: string } | null)?.result;
    // Auth failures deserve a human sentence, not a raw 401 blob. Expired OAuth =
    // the user's Claude Code login lapsed; a fresh `/login` fixes the editor too
    // (the SDK's CLI shares the same credential store).
    if (resultText && /401|authentication|OAuth.*expired|\/login/i.test(resultText)) {
      resultText = `Claude auth failed — your Claude Code login has expired or is invalid. Run \`claude /login\` in a terminal (or set ANTHROPIC_API_KEY), then retry this prompt. [${resultText.slice(0, 160)}]`;
    }
    const sdkOk = subtype === 'success' && !isErr;
    const result: AgentResultWire = {
      type: 'agent.result',
      runId,
      ok: sdkOk && parseErrors.length === 0,
      error: sdkOk
        ? parseErrors.length > 0
          ? 'agent finished but files no longer parse — revert or re-prompt'
          : undefined
        : (resultText ??
          (resultMsg ? `agent stopped: ${subtype}` : 'agent errored before finishing')),
      costUsd: (resultMsg as { total_cost_usd?: number } | null)?.total_cost_usd,
      numTurns: (resultMsg as { num_turns?: number } | null)?.num_turns,
      durationMs: Date.now() - started,
      checkpointId: checkpoint.id,
      diff,
      parseErrors,
    };
    broadcast(result);
  }

  private parseCheck(files: string[]): string[] {
    const errors: string[] = [];
    for (const rel of files) {
      const abs = path.join(this.deps.projectRoot, rel);
      if (!existsSync(abs)) continue;
      try {
        parse(readFileSync(abs, 'utf8'), { sourceType: 'module', plugins: ['typescript', 'jsx'] });
      } catch (err) {
        errors.push(`${rel}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return errors;
  }
}
