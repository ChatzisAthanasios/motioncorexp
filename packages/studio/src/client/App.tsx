import { useMemo, useState } from 'react';
import { listCompositions, getComposition } from '@motioncore/core';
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

  const config = selectedId ? getComposition(selectedId) : undefined;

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
          // Remount the Player when the composition changes so frame/play state resets cleanly.
          <Player key={config.id} config={config} />
        ) : (
          <div className="mc-empty">
            <p>Composition “{selectedId}” is no longer registered.</p>
          </div>
        )}
      </main>
    </div>
  );
}
