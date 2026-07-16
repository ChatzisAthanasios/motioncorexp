import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  listCompositions,
  getComposition,
  resolveMetadata,
  setActiveFps,
  type CompositionConfig,
} from '@motioncore/core';
import { FrameContext, VideoConfigContext } from '@motioncore/core/preview';
import { frameStore, showStore, postToShell } from './bridge';

/**
 * Renders the selected composition at natural size through the SAME contexts the
 * renderer's bootstrap provides (SPEC-EDITOR §G1) — a paused editor frame is exactly
 * the frame `motioncore render` would capture. The shell owns the playhead and scales
 * the iframe; this side only maps (compositionId, frame) → pixels.
 */
export function PreviewRoot() {
  const shownId = useSyncExternalStore(showStore.subscribe, showStore.get);
  const frame = useSyncExternalStore(frameStore.subscribe, frameStore.get);

  // Announce the registry once per (re)load. After a user-source reload, the fresh
  // mc:ready tells the shell to re-handshake (re-send show + frame) — that is how
  // editor state survives HMR (SPEC-EDITOR §G2).
  useEffect(() => {
    const comps = listCompositions().map((c) => ({
      id: c.id,
      fps: c.fps,
      width: c.width,
      height: c.height,
      durationInFrames: c.durationInFrames,
    }));
    postToShell({ type: 'mc:ready', comps });
  }, []);

  const base = shownId ? getComposition(shownId) : undefined;

  // Resolve calculateMetadata (VO-driven durations etc.) so the editor's scrubber
  // range matches what a render would produce — same pattern as Studio's App.
  const [resolved, setResolved] = useState<CompositionConfig | undefined>(undefined);
  useEffect(() => {
    if (!base) {
      setResolved(undefined);
      return;
    }
    setActiveFps(base.fps);
    setResolved(base);
    postToShell({
      type: 'mc:meta',
      comp: {
        id: base.id,
        fps: base.fps,
        width: base.width,
        height: base.height,
        durationInFrames: base.durationInFrames,
      },
    });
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
        postToShell({
          type: 'mc:meta',
          comp: {
            id: base.id,
            fps: m.fps,
            width: m.width,
            height: m.height,
            durationInFrames: m.durationInFrames,
          },
        });
      })
      .catch(() => {
        if (alive) setResolved(base);
      });
    return () => {
      alive = false;
    };
  }, [base]);

  if (!resolved) return null;

  const { component: Comp, fps, width, height, durationInFrames, defaultProps } = resolved;
  const clamped = Math.min(Math.max(0, frame), durationInFrames - 1);

  return (
    <div style={{ width, height, overflow: 'hidden', position: 'relative' }}>
      <VideoConfigContext.Provider value={{ fps, width, height, durationInFrames }}>
        <FrameContext.Provider value={clamped}>
          <Comp {...(defaultProps ?? {})} />
        </FrameContext.Provider>
      </VideoConfigContext.Provider>
    </div>
  );
}
