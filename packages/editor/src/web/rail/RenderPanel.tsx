import { useSyncExternalStore } from 'react';
import { playback } from '../state/playback';
import { overridesStore } from '../state/element';
import { jobAction, jobsStore, startRender } from '../state/jobs';

/**
 * Render-job panel (SPEC-EDITOR §G4, Remotion-Studio pattern): export via the REAL
 * CLI pipeline, jobs as a list with progress, stack-trace-on-fail + retry, reveal.
 * The un-baked-overrides gate (§D6) is enforced server-side; the button mirrors it.
 */
export function RenderPanel() {
  const st = useSyncExternalStore(playback.subscribe, playback.get);
  const jobs = useSyncExternalStore(jobsStore.subscribe, jobsStore.get);
  const overrides = useSyncExternalStore(overridesStore.subscribe, overridesStore.get);
  const comp = st.comp;
  if (!comp) return null;
  const blocked = overrides.length > 0;

  return (
    <div className="mce-render">
      <button
        className="mce-btn-primary mce-render-btn"
        disabled={blocked}
        title={
          blocked
            ? `${overrides.length} un-baked override(s) — export renders CODE; bake first (SPEC-EDITOR §D6)`
            : `Render ${comp.id} via the real pipeline (bundle → capture → encode)`
        }
        onClick={() => void startRender(comp.id)}
      >
        Export {comp.id}.mp4
      </button>
      {blocked && <div className="mce-render-gate">bake {overrides.length} override(s) first</div>}

      {jobs.map((j) => (
        <div key={j.id} className={`mce-job mce-job-${j.status}`}>
          <div className="mce-job-head">
            <span className="mce-job-id">{j.compositionId}</span>
            <span className="mce-job-status">{j.status}</span>
          </div>
          {j.progress && (
            <div className="mce-job-bar">
              <div
                className="mce-job-fill"
                style={{ width: `${Math.round((j.progress.frame / Math.max(1, j.progress.total)) * 100)}%` }}
              />
              <span className="mce-job-frames">
                {j.progress.frame}/{j.progress.total}
              </span>
            </div>
          )}
          {j.error && <pre className="mce-job-error">{j.error}</pre>}
          <div className="mce-job-actions">
            {j.status === 'running' && <button onClick={() => void jobAction('job.cancel', j.id)}>Cancel</button>}
            {(j.status === 'failed' || j.status === 'cancelled') && (
              <button onClick={() => void jobAction('job.retry', j.id)}>Retry</button>
            )}
            {j.status === 'done' && <button onClick={() => void jobAction('job.reveal', j.id)}>Reveal</button>}
          </div>
        </div>
      ))}
    </div>
  );
}
