import type { CompMeta } from '../shared/messages';

/** Left-rail composition list (SPEC-EDITOR §3.1) — registry as reported by the preview. */
export function CompositionPicker({
  comps,
  selectedId,
  onSelect,
}: {
  comps: CompMeta[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  if (comps.length === 0) {
    return (
      <div className="mce-picker-empty">
        Waiting for the preview to report compositions… If this persists, check that the
        entry file calls <code>registerComposition</code>.
      </div>
    );
  }
  return (
    <nav className="mce-comp-list">
      {comps.map((c) => (
        <button
          key={c.id}
          className={`mce-comp${c.id === selectedId ? ' is-active' : ''}`}
          onClick={() => onSelect(c.id)}
        >
          <span className="mce-comp-id">{c.id}</span>
          <span className="mce-comp-meta">
            {c.width}×{c.height} · {c.durationInFrames}f · {c.fps}fps
          </span>
        </button>
      ))}
    </nav>
  );
}
