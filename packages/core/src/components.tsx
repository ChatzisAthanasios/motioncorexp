import { Children, isValidElement, useContext, useEffect } from 'react';
import type { FC, ReactNode, ReactElement } from 'react';
import { FrameContext, SequenceContext, VideoConfigContext, AudioOffsetContext } from './contexts';
import { isRendering } from './environment';
import { registerAudioAsset } from './audio-manifest';
import { cueSeconds } from './cues';

export interface SequenceProps {
  from: number;
  durationInFrames: number;
  children: ReactNode;
}

/**
 * Time-shifts its children so they see frame 0 at composition frame `from`.
 * Children outside [from, from + durationInFrames) are unmounted (not hidden),
 * so off-screen sequences cost nothing and cannot leak frame state. See SPEC §6.3.
 */
export const Sequence: FC<SequenceProps> = ({ from, durationInFrames, children }) => {
  const parent = useContext(SequenceContext);
  const frame = useContext(FrameContext);
  const cumulatedFrom = (parent?.cumulatedFrom ?? 0) + from;
  const local = frame - cumulatedFrom;
  if (local < 0 || local >= durationInFrames) return null;
  return (
    <SequenceContext.Provider value={{ cumulatedFrom, durationInFrames }}>{children}</SequenceContext.Provider>
  );
};

export interface SeriesProps {
  children: ReactNode;
}

/**
 * Lays its children back-to-back. Each child must carry a `durationInFrames`
 * prop; the Nth child starts when the previous ones have elapsed.
 */
export const Series: FC<SeriesProps> = ({ children }) => {
  let offset = 0;
  const items = Children.toArray(children).filter(isValidElement) as ReactElement<{ durationInFrames?: number }>[];
  return (
    <>
      {items.map((child, i) => {
        const dur = Number(child.props.durationInFrames ?? 0);
        const from = offset;
        offset += dur;
        return (
          <Sequence key={i} from={from} durationInFrames={dur}>
            {child}
          </Sequence>
        );
      })}
    </>
  );
};

export interface AudioProps {
  /** Audio URL — a staticFile() path or a data: URI. */
  src: string;
  /** Frames into the source to start playing (trims the head). Default 0. */
  startFrom?: number;
  /** Frames into the source to stop (trims the tail). Default: play to the end. */
  endAt?: number;
  /** Linear gain: a constant, or a per-frame function (frame is relative to the audio start). */
  volume?: number | ((frame: number) => number);
  /** Speed multiplier (1 = normal). Muxed via atempo. Default 1. */
  playbackRate?: number;
  /** Loop the source to fill its active window. Default false. */
  loop?: boolean;
  /** Mute (dropped from the mux). Default false. */
  muted?: boolean;
}

/**
 * Declares an audio track (SPEC-EDITORIAL §3.5 / §A.1). Renders no pixels; in
 * render mode it registers a declaration — src, timing, per-frame volume envelope —
 * into the audio manifest, which the renderer unions across chunks and the encoder
 * muxes with ffmpeg. Its active window is the nearest enclosing <Sequence> (or the
 * whole composition at top level), so wrap it in <Sequence from={cue('x')}> to place
 * SFX, or drop it at the root for the narration bed.
 */
export const Audio: FC<AudioProps> = ({
  src,
  startFrom = 0,
  endAt,
  volume = 1,
  playbackRate = 1,
  loop = false,
  muted = false,
}) => {
  const seq = useContext(SequenceContext);
  const cfg = useContext(VideoConfigContext);
  const audioOffset = useContext(AudioOffsetContext);
  const fps = cfg?.fps ?? 30;

  const startInVideoFrame = (seq?.cumulatedFrom ?? 0) + audioOffset;
  const windowDuration = Math.max(0, (seq?.durationInFrames ?? cfg?.durationInFrames ?? 0) - audioOffset);
  const trackFrames = endAt != null ? Math.max(0, endAt - startFrom) : Infinity;
  const durationInFrames = loop ? windowDuration : Math.min(windowDuration, trackFrames);

  // Precompute the volume envelope for the WHOLE window from the (pure) volume fn +
  // fps, so it is independent of which frames a given render chunk covers.
  const volKey = typeof volume === 'function' ? 'fn' : String(volume);

  useEffect(() => {
    if (!isRendering() || muted || durationInFrames <= 0) return;
    const envelope = new Array<number>(durationInFrames);
    for (let f = 0; f < durationInFrames; f++) {
      const v = typeof volume === 'function' ? volume(f) : volume;
      envelope[f] = Math.max(0, Number.isFinite(v) ? v : 0);
    }
    registerAudioAsset({
      src,
      startInVideoFrame,
      durationInFrames,
      startFromSeconds: startFrom / fps,
      endAtSeconds: endAt != null ? endAt / fps : null,
      playbackRate,
      loop,
      muted,
      volume: envelope,
    });
    // volKey stands in for the volume function identity so we don't re-register every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, startInVideoFrame, durationInFrames, startFrom, endAt, playbackRate, loop, muted, fps, volKey]);

  return null;
};

export interface AudioDelayProps {
  /** Frames to add to nested <Audio> start times (visuals unaffected). */
  frames: number;
  children: ReactNode;
}

/**
 * Offsets the start of any nested <Audio> by `frames`, without moving visuals — the
 * building block <TransitionSeries> uses to keep narration sequential across a
 * transition overlap (SPEC-EDITORIAL §3.5 / §B.1). Accumulates through nesting.
 */
export const AudioDelay: FC<AudioDelayProps> = ({ frames, children }) => {
  const parent = useContext(AudioOffsetContext);
  return <AudioOffsetContext.Provider value={parent + frames}>{children}</AudioOffsetContext.Provider>;
};

export interface SfxProps {
  /** Audio URL — a staticFile() path or a data: URI. */
  src: string;
  /** Frame the sound lands on (relative to the enclosing Sequence). Default 0. */
  at?: number;
  /** Or land on a named cue (from defineCues). Takes precedence over `at`. */
  cue?: string;
  /** Start this many frames EARLY so a whoosh's swell peaks on the visual (2–3 is typical). */
  preRollFrames?: number;
  volume?: number;
  playbackRate?: number;
}

/**
 * A one-shot sound effect placed at a frame or cue — sugar over
 * `<Sequence from={…}><Audio …/></Sequence>` so pops and whooshes are one line.
 * The clip plays from its head at the landing frame (minus `preRollFrames`) and the
 * mux trims to the source length. Pair with `beat()` to land SFX on the music grid.
 */
export const Sfx: FC<SfxProps> = ({ src, at = 0, cue, preRollFrames = 0, volume = 1, playbackRate = 1 }) => {
  const cfg = useContext(VideoConfigContext);
  const seq = useContext(SequenceContext);
  const fps = cfg?.fps ?? 30;
  const land = cue ? Math.round(cueSeconds(cue) * fps) : at;
  const start = Math.max(0, land - Math.max(0, preRollFrames));
  const window = seq?.durationInFrames ?? cfg?.durationInFrames ?? 0;
  const dur = Math.max(1, window - start);
  return (
    <Sequence from={start} durationInFrames={dur}>
      <Audio src={src} volume={volume} playbackRate={playbackRate} />
    </Sequence>
  );
};

export interface RevealAtProps {
  /** Reveal at a named cue (from defineCues). Mutually exclusive with `from`. */
  cue?: string;
  /** Reveal at an explicit composition frame. Ignored if `cue` is set. */
  from?: number;
  /** How long to stay mounted. Default: to the end of the composition. */
  durationInFrames?: number;
  children: ReactNode;
}

/**
 * Sugar over <Sequence>: mounts its children at a cue (or frame) and keeps them to
 * the end of the composition by default (SPEC-EDITORIAL §A.3). `<RevealAt cue="x">`.
 */
export const RevealAt: FC<RevealAtProps> = ({ cue, from = 0, durationInFrames, children }) => {
  const cfg = useContext(VideoConfigContext);
  const fps = cfg?.fps ?? 30;
  const start = cue ? Math.round(cueSeconds(cue) * fps) : from;
  const total = cfg?.durationInFrames ?? start + (durationInFrames ?? 0);
  const dur = durationInFrames ?? Math.max(0, total - start);
  return (
    <Sequence from={start} durationInFrames={dur}>
      {children}
    </Sequence>
  );
};
