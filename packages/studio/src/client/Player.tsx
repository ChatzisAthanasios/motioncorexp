import { useCallback, useEffect, useRef, useState } from 'react';
import type { CompositionConfig } from '@motioncore/core';
import { FrameContext, VideoConfigContext } from '@motioncore/core/preview';

const FRAME_KEY = 'motioncore.studio.frame';
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/**
 * Real-time preview of one composition (SPEC §10). A requestAnimationFrame loop
 * advances `frame` off the REAL wall clock at the composition's fps — the one place
 * real-time frame updates are correct (preview, not capture). It feeds the very same
 * FrameContext/VideoConfigContext the renderer's bootstrap sets, so preview ≈ render.
 *
 * Playback loops within the in/out markers; the scrubber, frame-step, and keyboard
 * shortcuts all drive the same `frame` state, so a paused frame here is exactly the
 * frame `motioncore render` would capture.
 */
export function Player({ config }: { config: CompositionConfig }) {
  const { id, component: Comp, fps, width, height, durationInFrames, defaultProps } = config;
  const lastFrame = durationInFrames - 1;
  const storageKey = `${FRAME_KEY}:${id}`;

  const [frame, setFrameState] = useState<number>(() => {
    const saved = Number(sessionStorage.getItem(storageKey));
    return Number.isFinite(saved) ? clamp(saved, 0, lastFrame) : 0;
  });
  const [playing, setPlaying] = useState(false);
  const [inFrame, setInFrame] = useState(0);
  const [outFrame, setOutFrame] = useState(lastFrame);
  const [fit, setFit] = useState(1);

  const frameRef = useRef(frame);
  frameRef.current = frame;
  const inRef = useRef(inFrame);
  inRef.current = inFrame;
  const outRef = useRef(outFrame);
  outRef.current = outFrame;

  const setFrame = useCallback(
    (f: number) => setFrameState(clamp(Math.round(f), 0, lastFrame)),
    [lastFrame],
  );

  // Persist the frame when paused so an HMR full-reload restores the view.
  useEffect(() => {
    if (!playing) sessionStorage.setItem(storageKey, String(frame));
  }, [frame, playing, storageKey]);

  // Real-time playback loop, looping within [in, out]. Reads markers from refs so
  // adjusting them mid-play doesn't restart the loop.
  useEffect(() => {
    if (!playing) return;
    const anchorWall = performance.now();
    let anchorFrame = frameRef.current;
    if (anchorFrame < inRef.current || anchorFrame >= outRef.current) anchorFrame = inRef.current;

    let raf = 0;
    const loop = (now: number): void => {
      const span = Math.max(1, outRef.current - inRef.current + 1);
      const raw = anchorFrame + ((now - anchorWall) / 1000) * fps;
      const wrapped = inRef.current + Math.floor((((raw - inRef.current) % span) + span) % span);
      setFrame(wrapped);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, fps, setFrame]);

  // Fit the composition into the stage area.
  const stageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = (): void => {
      const pad = 48;
      setFit(Math.max(0.05, Math.min((el.clientWidth - pad) / width, (el.clientHeight - pad) / height)));
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [width, height]);

  // Keyboard transport.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.target instanceof HTMLInputElement) return;
      const step = e.shiftKey ? 10 : 1;
      switch (e.key) {
        case ' ':
          e.preventDefault();
          setPlaying((p) => !p);
          break;
        case 'ArrowLeft':
          e.preventDefault();
          setPlaying(false);
          setFrame(frameRef.current - step);
          break;
        case 'ArrowRight':
          e.preventDefault();
          setPlaying(false);
          setFrame(frameRef.current + step);
          break;
        case 'Home':
          setPlaying(false);
          setFrame(0);
          break;
        case 'End':
          setPlaying(false);
          setFrame(lastFrame);
          break;
        case 'i':
          setInFrame(Math.min(frameRef.current, outRef.current));
          break;
        case 'o':
          setOutFrame(Math.max(frameRef.current, inRef.current));
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lastFrame, setFrame]);

  const seconds = frame / fps;
  const timecode = `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}.${String(frame % fps).padStart(2, '0')}`;

  return (
    <div className="mc-player">
      <div className="mc-stage" ref={stageRef}>
        <div
          className="mc-frame"
          style={{ width, height, transform: `scale(${fit})`, transformOrigin: 'center center' }}
        >
          <VideoConfigContext.Provider value={{ fps, width, height, durationInFrames }}>
            <FrameContext.Provider value={frame}>
              <Comp {...(defaultProps ?? {})} />
            </FrameContext.Provider>
          </VideoConfigContext.Provider>
        </div>
      </div>

      <div className="mc-controls">
        <div className="mc-transport">
          <button title="First frame (Home)" onClick={() => { setPlaying(false); setFrame(0); }}>⏮</button>
          <button title="Step back (←)" onClick={() => { setPlaying(false); setFrame(frame - 1); }}>◀</button>
          <button className="mc-play" title="Play / Pause (Space)" onClick={() => setPlaying((p) => !p)}>
            {playing ? '⏸' : '▶'}
          </button>
          <button title="Step forward (→)" onClick={() => { setPlaying(false); setFrame(frame + 1); }}>▶</button>
          <button title="Last frame (End)" onClick={() => { setPlaying(false); setFrame(lastFrame); }}>⏭</button>
        </div>

        <input
          className="mc-scrubber"
          type="range"
          min={0}
          max={lastFrame}
          step={1}
          value={frame}
          onChange={(e) => { setPlaying(false); setFrame(Number(e.target.value)); }}
          style={{
            // Tint the elapsed portion + show in/out as a band.
            background: `linear-gradient(90deg,
              #2a2f45 0%, #2a2f45 ${(inFrame / lastFrame) * 100}%,
              #3a4570 ${(inFrame / lastFrame) * 100}%, #6f4cff ${(frame / lastFrame) * 100}%,
              #3a4570 ${(frame / lastFrame) * 100}%, #3a4570 ${(outFrame / lastFrame) * 100}%,
              #2a2f45 ${(outFrame / lastFrame) * 100}%, #2a2f45 100%)`,
          }}
        />

        <div className="mc-readout">
          <span className="mc-frameno">{frame}<span className="mc-dim"> / {lastFrame}</span></span>
          <span className="mc-time">{timecode}</span>
        </div>

        <div className="mc-markers">
          <button title="Set in marker (i)" onClick={() => setInFrame(Math.min(frame, outFrame))}>In {inFrame}</button>
          <button title="Set out marker (o)" onClick={() => setOutFrame(Math.max(frame, inFrame))}>Out {outFrame}</button>
        </div>

        <div className="mc-meta">
          {width}×{height} · {fps}fps
        </div>
      </div>
    </div>
  );
}
