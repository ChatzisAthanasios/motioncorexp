import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { playback } from '../state/playback';
import { setPreviewWindow } from '../state/shellBridge';
import { request } from '../state/wsClient';
import { toast } from '../state/manifest';

const clampScale = (n: number): number => Math.min(8, Math.max(0.05, n));

/**
 * The canvas (SPEC-EDITOR §3.1): hosts the preview iframe at natural composition size,
 * scaled to fit (or to a manual Ctrl+wheel zoom; 0 returns to fit). The iframe mounts
 * exactly once — the registry announcement (mc:ready) comes FROM it, and its
 * WindowProxy stays stable across preview reloads, so the bridge target never dangles.
 * Pointer events are off for M0; the M2 manipulation overlay will own input.
 */
export function Stage() {
  const st = useSyncExternalStore(playback.subscribe, playback.get);
  const comp = st.comp;
  const width = comp?.width ?? 1280;
  const height = comp?.height ?? 720;

  const stageRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [fit, setFit] = useState(1);
  const [zoom, setZoom] = useState<number | null>(null); // null = fit
  // True-frame check (SPEC-EDITOR §G3): the real pipeline's still, over the live
  // preview, with a comparison slider — truth is one click away.
  const [still, setStill] = useState<{ url: string; pct: number } | null>(null);
  const [stillBusy, setStillBusy] = useState(false);

  const checkTrueFrame = async (): Promise<void> => {
    if (!comp || stillBusy) return;
    setStillBusy(true);
    try {
      const r = await request<{ ok: boolean; url?: string; error?: string }>(
        { type: 'still.check', compId: comp.id, frame: st.frame },
        90_000,
      );
      if (r.ok && r.url) setStill({ url: r.url, pct: 50 });
      else toast(r.error ?? 'true-frame render failed');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'true-frame render failed');
    } finally {
      setStillBusy(false);
    }
  };

  useEffect(() => {
    setPreviewWindow(iframeRef.current?.contentWindow ?? null);
    return () => setPreviewWindow(null);
  }, []);

  // Fit the composition into the stage area (same approach as Studio's Player).
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = (): void => {
      const pad = 48;
      setFit(clampScale(Math.min((el.clientWidth - pad) / width, (el.clientHeight - pad) / height)));
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [width, height]);

  // Ctrl+wheel zoom — native non-passive listener so preventDefault works.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent): void => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setZoom((z) => clampScale((z ?? fit) * Math.exp(-e.deltaY / 300)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [fit]);

  // 0 = back to fit (keyboard zoom lives here; transport keys live in useShortcuts).
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === '0') setZoom(null);
      else if (e.key === '+' || e.key === '=') setZoom((z) => clampScale((z ?? fit) * 1.25));
      else if (e.key === '-') setZoom((z) => clampScale((z ?? fit) / 1.25));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fit]);

  const scale = zoom ?? fit;

  return (
    <div className="mce-stage" ref={stageRef}>
      {/* Absolute centering: translate(-50%,-50%) is size-independent, so a comp
          LARGER than the stage (1920×1080 in a laptop window) still centers before
          the scale shrinks it — grid centering start-aligns oversized items. */}
      <div
        className="mce-frame-box"
        style={{ width, height, transform: `translate(-50%, -50%) scale(${scale})` }}
      >
        <iframe
          ref={iframeRef}
          title="motioncore preview"
          src="/preview/"
          width={width}
          height={height}
          style={{ border: 0, display: 'block' }}
        />
        {still && (
          <>
            <img
              className="mce-still-overlay"
              src={still.url}
              alt="pipeline-true frame"
              style={{ width, height, clipPath: `inset(0 ${100 - still.pct}% 0 0)` }}
            />
            <div className="mce-still-divider" style={{ left: `${still.pct}%` }} />
          </>
        )}
      </div>
      {still && (
        <div className="mce-still-bar">
          <span>true render ◀</span>
          <input
            type="range"
            min={0}
            max={100}
            value={still.pct}
            onChange={(e) => setStill({ ...still, pct: Number(e.target.value) })}
          />
          <span>▶ live preview</span>
          <button onClick={() => setStill(null)}>✕</button>
        </div>
      )}
      <div className="mce-stage-tools">
        <button
          className="mce-truframe-btn"
          disabled={stillBusy}
          title="Render this frame through the REAL pipeline (headless Chrome) and compare (SPEC-EDITOR §G3)"
          onClick={() => void checkTrueFrame()}
        >
          {stillBusy ? 'rendering…' : '⎘ True frame'}
        </button>
        <div className="mce-zoom-badge">
          {Math.round(scale * 100)}%{zoom === null ? ' · fit' : ''}
        </div>
      </div>
    </div>
  );
}
