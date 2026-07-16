import { useSyncExternalStore } from 'react';
import { playback } from '../state/playback';

function timecode(frame: number, fps: number): string {
  const seconds = frame / fps;
  const m = Math.floor(seconds / 60);
  const s = String(Math.floor(seconds % 60)).padStart(2, '0');
  const f = String(frame % fps).padStart(2, '0');
  return `${m}:${s}.${f}`;
}

/**
 * Transport bar (SPEC-EDITOR §3.4): parity with Studio's Player controls — step /
 * play-pause / scrubber with in-out band / readout / markers — plus the shuttle-rate
 * indicator (J/K/L). Everything drives the one playback store.
 */
export function Transport() {
  const st = useSyncExternalStore(playback.subscribe, playback.get);
  const comp = st.comp;
  if (!comp) return <div className="mce-transport mce-transport-empty">no composition</div>;

  const lastFrame = Math.max(1, comp.durationInFrames - 1);
  const { frame, playing, rate, inFrame, outFrame } = st;

  const pct = (f: number): number => (f / lastFrame) * 100;

  return (
    <div className="mce-transport">
      <div className="mce-buttons">
        <button title="First frame (Home)" onClick={() => playback.seekStart()}>⏮</button>
        <button title="Step back (←)" onClick={() => playback.step(-1)}>◀</button>
        <button className="mce-play" title="Play / Pause (Space · J/K/L shuttle)" onClick={() => playback.toggle()}>
          {playing ? '⏸' : '▶'}
        </button>
        <button title="Step forward (→)" onClick={() => playback.step(1)}>▶</button>
        <button title="Last frame (End)" onClick={() => playback.seekEnd()}>⏭</button>
        {playing && Math.abs(rate) !== 1 && (
          <span className="mce-rate">{rate > 0 ? `${rate}×` : `${Math.abs(rate)}×◀`}</span>
        )}
      </div>

      <input
        className="mce-scrubber"
        type="range"
        min={0}
        max={lastFrame}
        step={1}
        value={frame}
        onChange={(e) => playback.seek(Number(e.target.value))}
        style={{
          background: `linear-gradient(90deg,
            #2a2f45 0%, #2a2f45 ${pct(inFrame)}%,
            #3a4570 ${pct(inFrame)}%, #6f4cff ${pct(frame)}%,
            #3a4570 ${pct(frame)}%, #3a4570 ${pct(outFrame)}%,
            #2a2f45 ${pct(outFrame)}%, #2a2f45 100%)`,
        }}
      />

      <div className="mce-readout">
        <span className="mce-frameno">
          {frame}
          <span className="mce-dim"> / {lastFrame}</span>
        </span>
        <span className="mce-time">{timecode(frame, comp.fps)}</span>
      </div>

      <div className="mce-markers">
        <button title="Set in marker (i)" onClick={() => playback.setIn()}>In {inFrame}</button>
        <button title="Set out marker (o)" onClick={() => playback.setOut()}>Out {outFrame}</button>
      </div>

      <div className="mce-meta">
        {comp.width}×{comp.height} · {comp.fps}fps
      </div>
    </div>
  );
}
