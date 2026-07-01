import { useEffect, useMemo, useState } from 'react';
import { listCompositions, getComposition, resolveMetadata, setActiveFps, type CompositionConfig } from '@motioncore/core';
import { Player } from './Player';

const LAST_ID_KEY = 'motioncore.studio.compositionId';

/**
 * Studio shell: a composition picker (left) + the live <Player> (right). Compositions
 * are read from the registry via listCompositions() — cheap, no mounting (SPEC §10).
 * The actual component is pulled with getComposition() only for the selected one.
 */
export function App() {
  const comps = useMemo(() => listCompositions(), []);
  const [selectedId, setSelectedId] = useState<string>(() => {
    const saved = sessionStorage.getItem(LAST_ID_KEY);
    if (saved && comps.some((c) => c.id === saved)) return saved;
    return comps[0]?.id ?? '';
  });

  const select = (id: string): void => {
    setSelectedId(id);
    sessionStorage.setItem(LAST_ID_KEY, id);
  };

  const base = selectedId ? getComposition(selectedId) : undefined;

  // Resolve calculateMetadata (SPEC-EDITORIAL §3.1) on load so the preview reflects
  // the VO-driven duration/props — Studio ≈ render. Falls back to the static config.
  const [resolved, setResolved] = useState<CompositionConfig | undefined>(base);
  useEffect(() => {
    if (!base) {
      setResolved(undefined);
      return;
    }
    setActiveFps(base.fps);
    setResolved(base); // show static config immediately; refine once resolved
    let alive = true;
    resolveMetadata(base.id, base.defaultProps ?? {})
      .then((m) => {
        if (!alive) return;
        setActiveFps(m.fps);
        setResolved({
          ...base,
          durationInFrames: m.durationInFrames,
          fps: m.fps,
          width: m.width,
          height: m.height,
          defaultProps: m.props,
        });
      })
      .catch(() => {
        if (alive) setResolved(base);
      });
    return () => {
      alive = false;
    };
  }, [base]);

  const config = resolved;

  if (comps.length === 0) {
    return (
      <div className="mc-empty">
        <h1>Motioncore Studio</h1>
        <p>No compositions are registered. Call <code>registerComposition(&#123;…&#125;)</code> in your entry file.</p>
      </div>
    );
  }

  return (
    <div className="mc-app">
      <aside className="mc-sidebar">
        <div className="mc-brand">
          <span className="mc-dot" /> Motioncore <span className="mc-brand-sub">Studio</span>
        </div>
        <nav className="mc-comp-list">
          {comps.map((c) => (
            <button
              key={c.id}
              className={`mc-comp${c.id === selectedId ? ' is-active' : ''}`}
              onClick={() => select(c.id)}
            >
              <span className="mc-comp-id">{c.id}</span>
              <span className="mc-comp-meta">
                {c.width}×{c.height} · {c.durationInFrames}f · {c.fps}fps
              </span>
            </button>
          ))}
        </nav>
      </aside>
      <main className="mc-stage-wrap">
        {config ? (
          // Remount the Player when the composition (or its resolved duration) changes.
          <Player key={`${config.id}:${config.durationInFrames}:${config.fps}`} config={config} />
        ) : (
          <div className="mc-empty">
            <p>Composition “{selectedId}” is no longer registered.</p>
          </div>
        )}
      </main>
    </div>
  );
}
