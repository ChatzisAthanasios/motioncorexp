import type { CompMeta } from '../shared/messages';

/**
 * Shell-owned playhead (SPEC-EDITOR §I1): one external store; the rAF loop advances
 * frames off the wall clock at the composition's fps ×rate (J/K/L shuttle), looping
 * within the in/out markers — semantics matching Studio's Player, so a paused frame
 * here is exactly the frame the renderer would capture. Components subscribe via
 * useSyncExternalStore; the bridge subscribes imperatively to push frames into the
 * preview iframe without any React re-render on that path.
 */

export interface PlaybackState {
  comp: CompMeta | null;
  frame: number;
  playing: boolean;
  /** Shuttle multiplier: 1 normal, ±2/±4 via repeated J/L. */
  rate: number;
  inFrame: number;
  outFrame: number;
}

type Listener = () => void;

const FRAME_KEY = 'motioncore.editor.frame';

class PlaybackStore {
  private state: PlaybackState = {
    comp: null,
    frame: 0,
    playing: false,
    rate: 1,
    inFrame: 0,
    outFrame: 0,
  };

  private subs = new Set<Listener>();
  private raf = 0;
  private anchorWall = 0;
  private anchorFrame = 0;

  get = (): PlaybackState => this.state;

  subscribe = (fn: Listener): (() => void) => {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  };

  private set(patch: Partial<PlaybackState>): void {
    this.state = { ...this.state, ...patch };
    for (const fn of this.subs) fn();
  }

  private lastFrame(): number {
    return Math.max(0, (this.state.comp?.durationInFrames ?? 1) - 1);
  }

  private clamp(f: number): number {
    return Math.min(this.lastFrame(), Math.max(0, Math.round(f)));
  }

  /**
   * New metadata for the shown composition. Same id = a calculateMetadata refinement:
   * keep the position, re-clamp; markers pinned to the full range follow the new end.
   * New id = switch: stop, restore the per-composition frame (survives reloads).
   */
  setComp(meta: CompMeta): void {
    const prev = this.state.comp;
    const last = Math.max(0, meta.durationInFrames - 1);
    if (prev && prev.id === meta.id) {
      const prevLast = Math.max(0, prev.durationInFrames - 1);
      const outWasFull = this.state.outFrame >= prevLast;
      this.set({
        comp: meta,
        frame: Math.min(this.state.frame, last),
        inFrame: Math.min(this.state.inFrame, last),
        outFrame: outWasFull ? last : Math.min(this.state.outFrame, last),
      });
      return;
    }
    this.pause();
    const saved = Number(sessionStorage.getItem(`${FRAME_KEY}:${meta.id}`));
    const frame = Number.isFinite(saved) ? Math.min(Math.max(0, Math.round(saved)), last) : 0;
    this.set({ comp: meta, frame, playing: false, rate: 1, inFrame: 0, outFrame: last });
  }

  private persist(): void {
    const { comp, frame } = this.state;
    if (comp) sessionStorage.setItem(`${FRAME_KEY}:${comp.id}`, String(frame));
  }

  /** Seek and stop — scrubber, ruler clicks, Home/End. */
  seek(f: number): void {
    this.stopLoop();
    this.set({ playing: false, frame: this.clamp(f) });
    this.persist();
  }

  seekStart(): void {
    this.seek(0);
  }

  seekEnd(): void {
    this.seek(this.lastFrame());
  }

  step(n: number): void {
    this.seek(this.state.frame + n);
  }

  play(rate = 1): void {
    if (!this.state.comp) return;
    const { inFrame, outFrame } = this.state;
    let anchor = this.state.frame;
    if (anchor < inFrame || anchor >= outFrame) anchor = rate >= 0 ? inFrame : outFrame;
    this.anchorWall = performance.now();
    this.anchorFrame = anchor;
    this.set({ playing: true, rate, frame: anchor });
    this.stopLoop();
    this.raf = requestAnimationFrame(this.loop);
  }

  pause(): void {
    this.stopLoop();
    if (this.state.playing) this.set({ playing: false });
    this.persist();
  }

  toggle(): void {
    if (this.state.playing) this.pause();
    else this.play(1);
  }

  /** J (dir −1) / L (dir +1): start at 1×; repeat in the same direction doubles to 4×. */
  shuttle(dir: 1 | -1): void {
    const { playing, rate } = this.state;
    if (playing && Math.sign(rate) === dir) {
      this.play(Math.min(4, Math.abs(rate) * 2) * dir);
    } else {
      this.play(dir);
    }
  }

  setIn(): void {
    this.set({ inFrame: Math.min(this.state.frame, this.state.outFrame) });
  }

  setOut(): void {
    this.set({ outFrame: Math.max(this.state.frame, this.state.inFrame) });
  }

  private stopLoop(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private loop = (now: number): void => {
    const { comp, inFrame, outFrame, rate, playing } = this.state;
    if (!comp || !playing) return;
    const span = Math.max(1, outFrame - inFrame + 1);
    const raw = this.anchorFrame + ((now - this.anchorWall) / 1000) * comp.fps * rate;
    const wrapped = inFrame + Math.floor((((raw - inFrame) % span) + span) % span);
    if (wrapped !== this.state.frame) this.set({ frame: wrapped });
    this.raf = requestAnimationFrame(this.loop);
  };
}

export const playback = new PlaybackStore();
