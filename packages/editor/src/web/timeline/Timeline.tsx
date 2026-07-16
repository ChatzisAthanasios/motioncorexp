import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { playback } from '../state/playback';
import { manifestForComp, manifestsStore, runOp } from '../state/manifest';
import { selectionStore, selectScene } from '../state/selection';
import { sceneLayout } from '../shared/scene-layout';
import type { ManifestWire } from '../shared/messages';

/**
 * The scene timeline (SPEC-EDITOR §E). Every mutation here is a codemod on the
 * defineScenes array — drag-reorder moves an element, trim edits one integer literal
 * (§E2). Interactions are optimistic: the local model updates on pointer-up, the
 * server write lands within the 150 ms budget, and the authoritative broadcast
 * reconciles. Clips carry pipeline-true thumbnails when the thumb service has Chrome.
 */

const TRANSITION_CYCLE: Array<string | null> = [null, 'fade', 'slide', 'wipe', 'clockWipe'];
const PAD = 12;

function Ruler({
  total,
  fps,
  ppf,
  onSeek,
}: {
  total: number;
  fps: number;
  ppf: number;
  onSeek: (frame: number) => void;
}) {
  const stepSec = Math.max(1, Math.ceil(60 / (ppf * fps)));
  const ticks: number[] = [];
  for (let f = 0; f <= total; f += stepSec * fps) ticks.push(f);

  const seekFromEvent = (e: React.PointerEvent<HTMLDivElement>): void => {
    const rect = e.currentTarget.getBoundingClientRect();
    onSeek(Math.round((e.clientX - rect.left - PAD) / ppf));
  };

  return (
    <div
      className="mce-tl-ruler"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        seekFromEvent(e);
      }}
      onPointerMove={(e) => {
        if (e.buttons & 1) seekFromEvent(e);
      }}
    >
      {ticks.map((f) => (
        <div key={f} className="mce-tl-tick" style={{ left: PAD + f * ppf }}>
          <span>{Math.round(f / fps)}s</span>
        </div>
      ))}
    </div>
  );
}

function TransitionDiamond({
  manifest,
  index,
  x,
}: {
  manifest: ManifestWire;
  index: number;
  x: number;
}) {
  const tr = manifest.scenes[index]?.transition ?? null;
  const cycle = (): void => {
    const at = TRANSITION_CYCLE.indexOf(tr?.type ?? null);
    const next = TRANSITION_CYCLE[(at + 1) % TRANSITION_CYCLE.length] ?? null;
    void runOp(manifest.file, {
      kind: 'setTransition',
      index,
      transition: next ? { type: next, durationInFrames: tr?.durationInFrames ?? 12 } : null,
    });
  };
  return (
    <button
      className={`mce-tl-transition${tr ? ' has-transition' : ''}`}
      style={{ left: x }}
      title={tr ? `${tr.type} · ${tr.durationInFrames}f — click to cycle` : 'add transition'}
      onClick={cycle}
    >
      {tr ? tr.type.slice(0, 1).toUpperCase() : '+'}
    </button>
  );
}

export function Timeline() {
  const st = useSyncExternalStore(playback.subscribe, playback.get);
  useSyncExternalStore(manifestsStore.subscribe, manifestsStore.get);
  const selection = useSyncExternalStore(selectionStore.subscribe, selectionStore.get);

  const comp = st.comp;
  const manifest = manifestForComp(comp?.id);

  const wrapRef = useRef<HTMLDivElement>(null);
  const [panelW, setPanelW] = useState(800);
  const [zoom, setZoom] = useState(1);
  const [drag, setDrag] = useState<{ index: number; dx: number; target: number } | null>(null);
  const [trim, setTrim] = useState<{ index: number; dur: number } | null>(null);
  const [deadThumbs, setDeadThumbs] = useState<Set<string>>(new Set());

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPanelW(el.clientWidth));
    ro.observe(el);
    setPanelW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent): void => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      e.stopPropagation();
      setZoom((z) => Math.min(8, Math.max(0.25, z * Math.exp(-e.deltaY / 300))));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  if (!comp) return null;
  if (!manifest) {
    return (
      <div className="mce-timeline mce-tl-note">
        “{comp.id}” has no <code>defineScenes</code> manifest — the timeline is view-only here.
        See <code>examples/editor-demo</code> for the convention (SPEC-EDITOR §C2).
      </div>
    );
  }
  if (manifest.mode !== 'convention') {
    return (
      <div className="mce-timeline mce-tl-note">
        Timeline is view-only: {manifest.reason ?? 'the scene list is not a literal array'}.
      </div>
    );
  }

  const scenes = manifest.scenes;
  const durOf = (i: number): number =>
    trim && trim.index === i ? trim.dur : (scenes[i]?.durationInFrames ?? 1);
  const layout = sceneLayout(
    scenes.map((s, i) => ({ durationInFrames: durOf(i), transition: s.transition })),
  );
  const total = Math.max(comp.durationInFrames, layout[layout.length - 1]?.end ?? 1, 1);
  const ppf = Math.max(0.02, ((panelW - PAD * 2) / total) * zoom);

  const beginClipDrag = (i: number) => (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    let moved = false;
    let lastTarget = i;
    const move = (ev: PointerEvent): void => {
      const dx = ev.clientX - startX;
      if (!moved && Math.abs(dx) < 4) return;
      moved = true;
      const start = layout[i]?.start ?? 0;
      const centerF = start + dx / ppf + durOf(i) / 2;
      let target = 0;
      for (let j = 0; j < scenes.length; j++) {
        if (j === i) continue;
        const mid = ((layout[j]?.start ?? 0) + (layout[j]?.end ?? 0)) / 2;
        if (centerF > mid) target++;
      }
      lastTarget = target;
      setDrag({ index: i, dx, target });
    };
    const up = (): void => {
      window.removeEventListener('pointermove', move);
      setDrag(null);
      if (moved) {
        if (lastTarget !== i) {
          void runOp(manifest.file, { kind: 'reorder', from: i, to: lastTarget });
          selectScene({ file: manifest.file, index: lastTarget });
        }
      } else {
        selectScene({ file: manifest.file, index: i });
        playback.seek(layout[i]?.start ?? 0);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up, { once: true });
  };

  const beginTrim = (i: number) => (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const orig = scenes[i]?.durationInFrames ?? 1;
    let lastDur = orig;
    const move = (ev: PointerEvent): void => {
      lastDur = Math.max(1, Math.round(orig + (ev.clientX - startX) / ppf));
      setTrim({ index: i, dur: lastDur });
    };
    const up = (): void => {
      window.removeEventListener('pointermove', move);
      setTrim(null);
      if (lastDur !== orig) {
        void runOp(manifest.file, { kind: 'trim', index: i, durationInFrames: lastDur });
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up, { once: true });
  };

  return (
    <div className="mce-timeline" ref={wrapRef}>
      <Ruler total={total} fps={comp.fps} ppf={ppf} onSeek={(f) => playback.seek(f)} />

      <div className="mce-tl-track">
        {scenes.map((s, i) => {
          const span = layout[i];
          if (!span) return null;
          const mid = Math.floor(span.start + durOf(i) / 2);
          const thumbKey = `${comp.id}:${s.id}`;
          const isSelected =
            selection?.file === manifest.file && selection.index === i;
          return (
            <div
              key={s.id}
              data-scene-id={s.id}
              className={`mce-clip${isSelected ? ' is-selected' : ''}${drag?.index === i ? ' is-dragging' : ''}`}
              style={{
                left: PAD + span.start * ppf,
                width: Math.max(24, durOf(i) * ppf),
                transform: drag?.index === i ? `translateX(${drag.dx}px)` : undefined,
              }}
              onPointerDown={beginClipDrag(i)}
            >
              {!deadThumbs.has(thumbKey) && (
                <img
                  className="mce-clip-thumb"
                  alt=""
                  loading="lazy"
                  draggable={false}
                  src={`/__mc/thumb?comp=${encodeURIComponent(comp.id)}&frame=${mid}&rev=${manifest.rev}`}
                  onError={() =>
                    setDeadThumbs((prev) => new Set(prev).add(thumbKey))
                  }
                />
              )}
              <div className="mce-clip-label">
                <span className="mce-clip-title">{s.title}</span>
                <span className="mce-clip-dur">{durOf(i)}f</span>
              </div>
              <div className="mce-clip-trim" onPointerDown={beginTrim(i)} title="drag to trim duration" />
            </div>
          );
        })}

        {scenes.slice(0, -1).map((s, i) => (
          <TransitionDiamond
            key={`tr-${s.id}`}
            manifest={manifest}
            index={i}
            x={PAD + (layout[i + 1]?.start ?? 0) * ppf}
          />
        ))}

        {drag && drag.target !== drag.index && (
          <div
            className="mce-tl-insert"
            style={{
              left:
                PAD +
                (drag.target > drag.index
                  ? (layout[drag.target]?.end ?? 0)
                  : (layout[drag.target]?.start ?? 0)) *
                  ppf,
            }}
          />
        )}

        <div className="mce-tl-playhead" style={{ left: PAD + st.frame * ppf }} />
      </div>
    </div>
  );
}
