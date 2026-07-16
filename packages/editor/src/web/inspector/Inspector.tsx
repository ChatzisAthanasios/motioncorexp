import { useState, useSyncExternalStore } from 'react';
import { playback } from '../state/playback';
import { AiPanel } from './AiPanel';
import { manifestForComp, manifestsStore, runOp } from '../state/manifest';
import { selectionStore } from '../state/selection';
import { bake, clearOverride, commitOverride, elementStore, overridesStore } from '../state/element';
import type { OverridePatch } from '../shared/overrides';
import { TRANSITION_TYPES } from '../shared/scene-layout';

/**
 * The context-switching inspector (SPEC-EDITOR §3.1): element selected → Design tab
 * (geometry inputs write overrides through the same path as canvas drags); scene
 * selected → scene fields (duration edits are the trim codemod); nothing → composition
 * summary + the un-baked staging list with the Bake action (§D6).
 */

function NumField({
  label,
  value,
  placeholder,
  onCommit,
}: {
  label: string;
  value: number | null;
  placeholder?: string;
  onCommit: (v: number | null) => void;
}) {
  return (
    <label className="mce-field">
      <span>{label}</span>
      <input
        type="number"
        value={value ?? ''}
        placeholder={placeholder ?? '—'}
        onChange={(e) => {
          const raw = e.target.value;
          onCommit(raw === '' ? null : Number(raw));
        }}
      />
    </label>
  );
}

function ElementPanel() {
  const info = useSyncExternalStore(elementStore.subscribe, elementStore.get);
  if (!info) return null;
  const { target, patch } = info;
  const set = (p: OverridePatch): void => {
    void commitOverride(target, p);
  };
  const tx = patch.translate?.[0] ?? 0;
  const ty = patch.translate?.[1] ?? 0;

  return (
    <div className="mce-panel">
      <div className="mce-panel-head">
        <span className="mce-chip">{info.tag}</span>
        <span className="mce-panel-file" title={`${target.file}:${target.line}`}>
          {target.file.split('/').pop()}:{target.line}
        </span>
      </div>

      <div className="mce-fields">
        <NumField label="X" value={patch.translate ? tx : null} placeholder="0" onCommit={(v) => set({ translate: v === null && ty === 0 ? null : [v ?? 0, ty] })} />
        <NumField label="Y" value={patch.translate ? ty : null} placeholder="0" onCommit={(v) => set({ translate: tx === 0 && v === null ? null : [tx, v ?? 0] })} />
        {info.isText ? (
          <NumField label="Font" value={patch.fontSize ?? null} onCommit={(v) => set({ fontSize: v })} />
        ) : (
          <>
            <NumField label="W" value={patch.width ?? null} onCommit={(v) => set({ width: v })} />
            <NumField label="H" value={patch.height ?? null} onCommit={(v) => set({ height: v })} />
          </>
        )}
        <NumField label="Rot°" value={patch.rotate ?? null} onCommit={(v) => set({ rotate: v })} />
        <NumField label="Opac" value={patch.opacity ?? null} placeholder="1" onCommit={(v) => set({ opacity: v })} />
      </div>

      {info.isText && (
        <label className="mce-field mce-field-wide">
          <span>Text</span>
          <input
            type="text"
            defaultValue={patch.text ?? info.text ?? ''}
            key={`${target.file}:${target.line}:${target.nth}`}
            onKeyDown={(e) => {
              if (e.key === 'Enter') set({ text: (e.target as HTMLInputElement).value });
            }}
            onBlur={(e) => {
              const v = e.target.value;
              if (v !== (patch.text ?? info.text ?? '')) set({ text: v });
            }}
          />
        </label>
      )}

      <div className="mce-panel-actions">
        <button className="mce-btn-primary" onClick={() => void bake(target.file)} title="Merge this file's staged overrides into the TSX (SPEC-EDITOR §D6)">
          Bake file to code
        </button>
        <button onClick={() => void clearOverride(target)}>Clear</button>
      </div>
      <p className="mce-hint">
        Drag on canvas to move · handles resize{info.isText ? ' (font size — never scale)' : ''} ·
        double-click edits text · edits stage here until baked.
      </p>
    </div>
  );
}

function ScenePanel() {
  useSyncExternalStore(manifestsStore.subscribe, manifestsStore.get);
  const sel = useSyncExternalStore(selectionStore.subscribe, selectionStore.get);
  const st = useSyncExternalStore(playback.subscribe, playback.get);
  const manifest = manifestForComp(st.comp?.id);
  if (!sel || !manifest || manifest.file !== sel.file) return null;
  const scene = manifest.scenes[sel.index];
  if (!scene) return null;

  return (
    <div className="mce-panel">
      <div className="mce-panel-head">
        <span className="mce-chip mce-chip-scene">scene</span>
        <span className="mce-panel-file">{scene.title}</span>
      </div>
      <div className="mce-fields">
        <NumField
          label="Frames"
          value={scene.durationInFrames}
          onCommit={(v) => {
            if (v && v >= 1) void runOp(manifest.file, { kind: 'trim', index: sel.index, durationInFrames: v });
          }}
        />
      </div>
      <label className="mce-field mce-field-wide">
        <span>Transition → next</span>
        <select
          value={scene.transition?.type ?? ''}
          onChange={(e) => {
            const type = e.target.value;
            void runOp(manifest.file, {
              kind: 'setTransition',
              index: sel.index,
              transition: type ? { type, durationInFrames: scene.transition?.durationInFrames ?? 12 } : null,
            });
          }}
        >
          <option value="">none</option>
          {TRANSITION_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <p className="mce-hint">Duration and transition edits are codemods on {manifest.file.split('/').pop()}.</p>
    </div>
  );
}

function CompPanel() {
  const st = useSyncExternalStore(playback.subscribe, playback.get);
  const overrides = useSyncExternalStore(overridesStore.subscribe, overridesStore.get);
  const comp = st.comp;
  if (!comp) return null;

  return (
    <div className="mce-panel">
      <div className="mce-panel-head">
        <span className="mce-chip mce-chip-comp">composition</span>
        <span className="mce-panel-file">{comp.id}</span>
      </div>
      <p className="mce-hint">
        {comp.width}×{comp.height} · {comp.fps}fps · {comp.durationInFrames} frames
      </p>
      {overrides.length > 0 ? (
        <>
          <div className="mce-unbaked">
            <span className="mce-unbaked-badge">{overrides.length}</span> un-baked override
            {overrides.length === 1 ? '' : 's'} — export excludes them until baked.
          </div>
          <div className="mce-panel-actions">
            <button className="mce-btn-primary" onClick={() => void bake()}>
              Bake all to code
            </button>
          </div>
        </>
      ) : (
        <p className="mce-hint">Click any element on the canvas to select and edit it.</p>
      )}
    </div>
  );
}

export function Inspector() {
  const info = useSyncExternalStore(elementStore.subscribe, elementStore.get);
  const sel = useSyncExternalStore(selectionStore.subscribe, selectionStore.get);
  const [tab, setTab] = useState<'design' | 'ai'>('design');
  return (
    <section className="mce-inspector">
      <div className="mce-tabs">
        <button className={tab === 'design' ? 'is-active' : ''} onClick={() => setTab('design')}>
          Design
        </button>
        <button className={tab === 'ai' ? 'is-active' : ''} onClick={() => setTab('ai')}>
          AI ✦
        </button>
      </div>
      {tab === 'ai' ? (
        <AiPanel />
      ) : info ? (
        <ElementPanel />
      ) : sel ? (
        <ScenePanel />
      ) : (
        <CompPanel />
      )}
    </section>
  );
}
