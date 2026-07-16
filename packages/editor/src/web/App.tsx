import { useEffect, useSyncExternalStore } from 'react';
import { playback } from './state/playback';
import { compsStore, selectedStore, show } from './state/shellBridge';
import { wsStore } from './state/wsClient';
import { manifestForComp, runOp, undo, redo, toastStore } from './state/manifest';
import { selectionStore, selectScene } from './state/selection';
import { elementStore } from './state/element';
import { Stage } from './canvas/Stage';
import { Transport } from './canvas/Transport';
import { Timeline } from './timeline/Timeline';
import { Inspector } from './inspector/Inspector';
import { CompositionPicker } from './rail/CompositionPicker';
import { RenderPanel } from './rail/RenderPanel';

/** Global keys (SPEC-EDITOR §3.4): transport, scene ops, undo. Zoom keys live in Stage/Timeline. */
function useShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target;
      if (
        t instanceof HTMLInputElement ||
        t instanceof HTMLTextAreaElement ||
        (t instanceof HTMLElement && t.isContentEditable)
      ) {
        return;
      }

      // Edit ops (Ctrl/Cmd) first — they must not fall through to transport keys.
      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === 'z') {
          e.preventDefault();
          void (e.shiftKey ? redo() : undo());
          return;
        }
        if (k === 'y') {
          e.preventDefault();
          void redo();
          return;
        }
        if (k === 'd') {
          const sel = selectionStore.get();
          if (sel) {
            e.preventDefault();
            void runOp(sel.file, { kind: 'duplicate', index: sel.index });
          }
          return;
        }
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        // Element selection wins (the probe owns element deletion later); scene next.
        if (elementStore.get()) return;
        const sel = selectionStore.get();
        if (sel) {
          e.preventDefault();
          selectScene(null);
          void runOp(sel.file, { kind: 'delete', index: sel.index });
        }
        return;
      }

      const step = e.shiftKey ? 10 : 1;
      switch (e.key) {
        case ' ':
          e.preventDefault();
          playback.toggle();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          playback.step(-step);
          break;
        case 'ArrowRight':
          e.preventDefault();
          playback.step(step);
          break;
        case 'Home':
          playback.seekStart();
          break;
        case 'End':
          playback.seekEnd();
          break;
        case 'i':
          playback.setIn();
          break;
        case 'o':
          playback.setOut();
          break;
        case 'j':
        case 'J':
          playback.shuttle(-1);
          break;
        case 'k':
        case 'K':
          playback.pause();
          break;
        case 'l':
        case 'L':
          playback.shuttle(1);
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export function App() {
  useShortcuts();
  const comps = useSyncExternalStore(compsStore.subscribe, compsStore.get);
  const selectedId = useSyncExternalStore(selectedStore.subscribe, selectedStore.get);
  const ws = useSyncExternalStore(wsStore.subscribe, wsStore.get);
  const toast = useSyncExternalStore(toastStore.subscribe, toastStore.get);
  const st = useSyncExternalStore(playback.subscribe, playback.get);
  const manifest = manifestForComp(st.comp?.id);

  return (
    <div className="mce-app">
      <aside className="mce-rail">
        <div className="mce-brand">
          <span className="mce-dot" /> Motioncore <span className="mce-brand-sub">Editor</span>
        </div>
        <CompositionPicker comps={comps} selectedId={selectedId} onSelect={show} />
        <RenderPanel />
        <div className="mce-rail-foot">
          <span className={`mce-ws mce-ws-${ws}`} title={`editor protocol: ${ws}`} />
          {manifest
            ? `${manifest.scenes.length} scenes · ${manifest.mode}`
            : 'canvas editing (M2) · AI (M3) follow per SPEC-EDITOR'}
        </div>
      </aside>
      <main className="mce-main">
        <Stage />
        <Timeline />
        <Transport />
      </main>
      <Inspector />
      {toast && <div className="mce-toast">{toast}</div>}
    </div>
  );
}
