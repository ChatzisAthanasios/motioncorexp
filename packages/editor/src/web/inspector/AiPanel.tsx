import { useState, useSyncExternalStore } from 'react';
import { playback } from '../state/playback';
import { manifestForComp, manifestsStore } from '../state/manifest';
import { selectionStore } from '../state/selection';
import { agentStore, interruptRun, revertCheckpoint, sendPrompt, type AgentRun } from '../state/agent';
import { lineDiff } from '../shared/diff';

/**
 * The per-scene AI tab (SPEC-EDITOR §F5): prompt box scoped to the selected scene
 * (or the whole video), streamed task feed, result card with diff + one-click revert
 * to the pre-run checkpoint. Cost and turn counts are shown, never hidden.
 */

function DiffBlock({ file, before, after }: { file: string; before: string; after: string }) {
  const [open, setOpen] = useState(false);
  const lines = lineDiff(before, after);
  const changed = lines.filter((l) => l.kind !== 'ctx').length;
  return (
    <div className="mce-diff">
      <button className="mce-diff-head" onClick={() => setOpen(!open)}>
        {open ? '▾' : '▸'} {file.split('/').pop()} · {changed} line{changed === 1 ? '' : 's'}
      </button>
      {open && (
        <pre className="mce-diff-body">
          {lines.map((l, i) => (
            <div key={i} className={`mce-diff-${l.kind}`}>
              {l.kind === 'add' ? '+' : l.kind === 'del' ? '−' : ' '} {l.text}
            </div>
          ))}
        </pre>
      )}
    </div>
  );
}

function RunCard({ run }: { run: AgentRun }) {
  const r = run.result;
  return (
    <div className={`mce-run mce-run-${run.status}`}>
      <div className="mce-run-prompt">
        <span className="mce-run-scope">{run.scopeLabel}</span> {run.prompt}
      </div>

      <div className="mce-run-feed">
        {run.events.map((e, i) => {
          if (e.kind === 'tool_use') {
            return (
              <div key={i} className="mce-run-tool">
                ⚙ {e.tool}
              </div>
            );
          }
          if (e.kind === 'text' && e.text) {
            return (
              <div key={i} className="mce-run-text">
                {e.text}
              </div>
            );
          }
          if (e.kind === 'error') {
            return (
              <div key={i} className="mce-run-error">
                ✖ {e.text}
              </div>
            );
          }
          return null;
        })}
        {run.status === 'running' && <div className="mce-run-live">working…</div>}
      </div>

      {run.status === 'running' ? (
        <div className="mce-panel-actions">
          <button onClick={() => void interruptRun(run.runId)}>Stop</button>
        </div>
      ) : (
        r && (
          <div className="mce-run-result">
            <div className="mce-run-meta">
              {r.ok ? '✔ done' : `✖ ${r.error ?? 'failed'}`}
              {r.costUsd != null && ` · $${r.costUsd.toFixed(3)}`}
              {r.numTurns != null && ` · ${r.numTurns} turns`}
              {r.durationMs != null && ` · ${Math.round(r.durationMs / 1000)}s`}
            </div>
            {r.parseErrors.length > 0 && (
              <div className="mce-run-error">files no longer parse: {r.parseErrors.join(' · ')}</div>
            )}
            {r.diff.map((d) => (
              <DiffBlock key={d.file} {...d} />
            ))}
            {(r.diff.length > 0 || !r.ok) && (
              <div className="mce-panel-actions">
                <button onClick={() => void revertCheckpoint(r.checkpointId)}>
                  Revert to before this prompt
                </button>
              </div>
            )}
          </div>
        )
      )}
    </div>
  );
}

export function AiPanel() {
  const st = useSyncExternalStore(playback.subscribe, playback.get);
  useSyncExternalStore(manifestsStore.subscribe, manifestsStore.get);
  const sel = useSyncExternalStore(selectionStore.subscribe, selectionStore.get);
  const runs = useSyncExternalStore(agentStore.subscribe, agentStore.get);
  const [prompt, setPrompt] = useState('');

  const comp = st.comp;
  const manifest = manifestForComp(comp?.id);
  if (!comp) return null;
  if (!manifest || manifest.mode !== 'convention') {
    return (
      <div className="mce-panel">
        <p className="mce-hint">
          AI editing needs the <code>defineScenes</code> convention (SPEC-EDITOR §C2) so prompts
          can be scoped to one scene's file. See <code>examples/editor-demo</code>.
        </p>
      </div>
    );
  }

  const scene = sel && sel.file === manifest.file ? manifest.scenes[sel.index] : undefined;
  const scope: 'scene' | 'video' = scene ? 'scene' : 'video';
  const scopeLabel = scene ? `scene: ${scene.title}` : `whole video: ${comp.id}`;
  const running = runs.some((r) => r.status === 'running');

  const run = (): void => {
    const text = prompt.trim();
    if (!text || running) return;
    setPrompt('');
    void sendPrompt({
      compId: comp.id,
      scope,
      sceneId: scene?.id,
      scopeLabel,
      prompt: text,
    });
  };

  return (
    <div className="mce-panel">
      <div className="mce-panel-head">
        <span className="mce-chip">AI</span>
        <span className="mce-panel-file">{scopeLabel}</span>
      </div>
      <textarea
        className="mce-ai-prompt"
        placeholder={
          scene
            ? `Edit "${scene.title}" (${scene.file ?? 'unresolved file'})… e.g. "make the title punchier and add a subtle shake when the counter lands"`
            : 'Whole-video prompt… select a scene on the timeline to scope tighter (cheaper, safer).'
        }
        value={prompt}
        rows={4}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') run();
        }}
      />
      <div className="mce-panel-actions">
        <button className="mce-btn-primary" disabled={running || !prompt.trim()} onClick={run}>
          {running ? 'agent running…' : 'Run (Ctrl+Enter)'}
        </button>
      </div>
      <p className="mce-hint">
        The agent may edit only {scope === 'scene' ? "this scene's file" : "this video's scene files"};
        every run is checkpointed and revertible. Requires ANTHROPIC_API_KEY or a logged-in Claude Code CLI.
      </p>
      {runs.map((r) => (
        <RunCard key={r.runId} run={r} />
      ))}
    </div>
  );
}
