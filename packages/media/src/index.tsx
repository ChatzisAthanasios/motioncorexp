// @motioncore/media — frame-accurate video import (SPEC-EDITORIAL §3.8 / §A.5).
//
// HTML <video> is NOT frame-accurate (seek imprecision → flicker), so it can't be
// screenshotted deterministically. <OffthreadVideo> instead asks the renderer to
// extract the EXACT source frame out-of-process via ffmpeg (the bundler's
// /__motioncore_frame endpoint) and presents it as a still <img>, gated on the
// image load with delayRender. Studio previews with a real <video> for smoothness.
//
// This is the seam that lets a composition composite AI-generated clips (Runway/Veo/
// HeyGen) and stock footage as deterministic layers UNDER code-controlled captions,
// data, and brand — "own the parts AI gets wrong." The same seam carries chroma
// keying (green-screen removal happens inside the ffmpeg extraction, keyed into the
// frame cache) and alpha passthrough for VP9/ProRes-alpha sources, plus `timeRemap`
// speed ramps — every remapped frame is just another independent extraction.
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame, useVideoConfig, delayRender, continueRender, isRendering } from '@motioncore/core';

/**
 * Green/blue-screen removal spec, applied inside the ffmpeg frame extraction
 * (`chromakey` → optional `despill` → `format=rgba`). Render-only: the Studio
 * preview `<video>` shows the clip unkeyed.
 */
export interface ChromaKeySpec {
  /** Key color to remove, '#rrggbb' ('#rgb' shorthand accepted). */
  color: string;
  /** chromakey similarity — how far from `color` still keys: 0.01 (exact color only) to 1 (everything). Default 0.1. */
  similarity?: number;
  /** chromakey blend — edge softness (partial transparency near the threshold), 0–1. Default 0.05. */
  blend?: number;
  /**
   * Despill pass after keying (removes key-color bounce on edges).
   * `true` = `{ type: 'green', mix: 1 }`; pass an object to tune, `false` to skip. Default true.
   */
  despill?: boolean | { type?: 'green' | 'blue'; mix?: number };
}

export interface OffthreadVideoProps {
  /** Video URL — a staticFile() path (downloaded stock/AI b-roll under public/). */
  src: string;
  /** Frames into the source to start. Default 0. Ignored when `timeRemap` is set. */
  startFrom?: number;
  /** Playback speed multiplier (source frames advanced per composition frame). Default 1. Ignored when `timeRemap` is set. */
  playbackRate?: number;
  /** object-fit for the frame. Default 'cover'. */
  fit?: CSSProperties['objectFit'];
  /**
   * Chroma-key the clip during extraction (green/blue-screen removal), compositing
   * it transparently over the layers below. Render-only: the Studio preview shows
   * the clip unkeyed.
   */
  chromaKey?: ChromaKeySpec;
  /**
   * Force RGBA extraction (preserve the source's own alpha channel) without keying —
   * VP9/VP8-alpha .webm, ProRes 4444 .mov. Default: auto — true when `src` ends in
   * .webm/.mov, false otherwise. Render-only (Studio previews the raw clip).
   */
  transparent?: boolean;
  /**
   * Map the composition frame (Sequence-relative) to an ABSOLUTE source frame —
   * speed ramps, freeze frames, ping-pong. When set, `startFrom`/`playbackRate` are
   * IGNORED (timeRemap wins). MUST be a pure function of `frame` (no Date/random/
   * mutable state): it re-executes independently in every parallel render chunk, and
   * any impurity shows up as chunk-boundary flicker. Non-monotonic maps are fine —
   * each frame is an independent extraction.
   */
  timeRemap?: (frame: number) => number;
  style?: CSSProperties;
  className?: string;
}

function sourceTimeSeconds(startFrom: number, frame: number, playbackRate: number, fps: number): number {
  return Math.max(0, (startFrom + Math.max(0, frame) * playbackRate) / fps);
}

/** Containers that can carry an alpha channel — .webm (VP8/VP9-alpha) and .mov (ProRes 4444). */
function hasAlphaContainer(src: string): boolean {
  return /\.(webm|mov)([?#]|$)/i.test(src);
}

const validNumber = (v: number, name: string): number => {
  if (!Number.isFinite(v)) throw new Error(`OffthreadVideo: chromaKey.${name} must be a finite number, got ${v}.`);
  return v;
};

function normalizeHexColor(input: string): string {
  const raw = input.trim().replace(/^#/, '').toLowerCase();
  const hex = /^[0-9a-f]{3}$/.test(raw) ? raw.split('').map((c) => c + c).join('') : raw;
  if (!/^[0-9a-f]{6}$/.test(hex)) {
    throw new Error(`OffthreadVideo: chromaKey.color must be a '#rrggbb' hex color, got '${input}'.`);
  }
  return `#${hex}`;
}

/**
 * Canonical, fixed-order cache-key string for a ChromaKeySpec: lowercase '#rrggbb',
 * toFixed(6) numbers, defaults filled — `{ color }` and `{ color, similarity: 0.1 }`
 * share one cache entry, and key order/float formatting can never fork the cache
 * (which is why this is NOT JSON.stringify). The string doubles as the `ck` wire
 * param to the bundler's /__motioncore_frame endpoint and as the render-cache
 * identity for the extracted PNG.
 *
 * Shape: '#rrggbb:<similarity>:<blend>:none' or '#rrggbb:<similarity>:<blend>:<green|blue>:<mix>'.
 */
export function canonicalChroma(spec: ChromaKeySpec): string {
  const color = normalizeHexColor(spec.color);
  const similarity = validNumber(spec.similarity ?? 0.1, 'similarity');
  const blend = validNumber(spec.blend ?? 0.05, 'blend');
  const despill = spec.despill ?? true;
  const despillPart =
    despill === false
      ? 'none'
      : despill === true
        ? 'green:1.000000'
        : `${despill.type ?? 'green'}:${validNumber(despill.mix ?? 1, 'despill.mix').toFixed(6)}`;
  return `${color}:${similarity.toFixed(6)}:${blend.toFixed(6)}:${despillPart}`;
}

/**
 * Render-mode: an <img> of the exact extracted frame. A single element whose src
 * updates each frame; the async-asset barrier is armed in a layout effect keyed on
 * the url (so it re-arms when the target frame changes) and released either when the
 * image loads or when the url changes/unmounts — never leaked (which would hang the
 * barrier). onError also releases, so a missing clip degrades instead of timing out.
 */
function ExtractedFrame({ url, style }: { url: string; style: CSSProperties }) {
  const handleRef = useRef<number | undefined>(undefined);

  useLayoutEffect(() => {
    const handle = delayRender(`OffthreadVideo ${url}`, { timeoutInMilliseconds: 60_000 });
    handleRef.current = handle;
    return () => {
      continueRender(handle);
      if (handleRef.current === handle) handleRef.current = undefined;
    };
  }, [url]);

  // Release the specific handle armed for the image THIS event fired on — captured at
  // event time, not read from the shared ref at call time. If `url` ever advances while
  // a previous frame's img.decode() is still pending, that decode rejects with AbortError
  // and its handler must NOT release the current frame's freshly-armed handle; passing the
  // captured handle makes the stale release a harmless no-op (continueRender is a delete).
  const settle = (handle: number | undefined): void => {
    if (handle === undefined) return;
    continueRender(handle);
    if (handleRef.current === handle) handleRef.current = undefined;
  };
  // Release only once the bitmap is fully DECODED (not merely loaded), so the
  // compositor can paint it on the next frame without a decode race — otherwise a
  // fresh render context can capture a half-settled paint right after a chunk boundary.
  const onLoad = (e: React.SyntheticEvent<HTMLImageElement>): void => {
    const handle = handleRef.current;
    const img = e.currentTarget;
    if (typeof img.decode === 'function') img.decode().then(() => settle(handle), () => settle(handle));
    else settle(handle);
  };
  // decoding="sync" forces the browser to decode synchronously (no progressive/async
  // decode that could race the screenshot); combined with img.decode() + the renderer's
  // double-rAF, a fresh context paints the frame identically to a warmed one.
  return <img src={url} style={style} decoding="sync" onLoad={onLoad} onError={() => settle(handleRef.current)} draggable={false} />;
}

/**
 * Studio preview: a real <video> seeked to the source time — smooth, not frame-exact,
 * and UNKEYED (chromaKey/transparent apply only to the render-time ffmpeg extraction;
 * there is no deterministic CSS equivalent for keying a live <video>).
 */
function PreviewVideo({ src, time, style }: { src: string; time: number; style: CSSProperties }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (v && Math.abs(v.currentTime - time) > 0.01) {
      try {
        v.currentTime = time;
      } catch {
        /* not seekable yet */
      }
    }
  }, [time]);
  return <video ref={ref} src={src} muted playsInline preload="auto" style={style} />;
}

/**
 * Composite a video clip as a deterministic layer. In render, the exact source frame
 * is extracted via ffmpeg and shown as a still (frame-identical across chunks); in
 * Studio, a <video> previews it smoothly (always unkeyed — chromaKey/transparent are
 * render-only).
 *
 * @example
 *   <OffthreadVideo src={staticFile('broll/city.mp4')} startFrom={30} />
 *   <OffthreadVideo src={staticFile('presenter.mp4')} chromaKey={{ color: '#00ff00' }} />
 *   <OffthreadVideo src={staticFile('broll/city.mp4')} timeRemap={(f) => (f < 30 ? f * 2 : 60 + (f - 30) * 0.5)} />
 */
export function OffthreadVideo({
  src,
  startFrom = 0,
  playbackRate = 1,
  fit = 'cover',
  chromaKey,
  transparent,
  timeRemap,
  style,
  className,
}: OffthreadVideoProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  // timeRemap wins over startFrom/playbackRate; both paths clamp to t >= 0.
  const time = timeRemap ? Math.max(0, timeRemap(frame)) / fps : sourceTimeSeconds(startFrom, frame, playbackRate, fps);

  const boxStyle: CSSProperties = {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: fit,
    display: 'block',
    ...style,
  };

  if (isRendering()) {
    const wantsAlpha = transparent ?? hasAlphaContainer(src);
    const ck = chromaKey ? canonicalChroma(chromaKey) : wantsAlpha ? 'alpha' : '';
    const url = `/__motioncore_frame?src=${encodeURIComponent(src)}&t=${time.toFixed(6)}${ck ? `&ck=${encodeURIComponent(ck)}` : ''}`;
    return <ExtractedFrame url={url} style={boxStyle} />;
  }
  return <div className={className} style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}><PreviewVideo src={src} time={time} style={boxStyle} /></div>;
}

/**
 * Semantic alias for AI-generated b-roll (Runway/Veo/HeyGen clips fetched to public/).
 * Identical behaviour to <OffthreadVideo>; the name documents intent at the call site.
 */
export const AIClip = OffthreadVideo;
export type AIClipProps = OffthreadVideoProps;

// ─── Flyover (Tier 3) — pre-rendered globe plates + camera-tracked labels ─────
//
// The pragmatic path to the Johnny Harris 3D-flyover look: render the camera move
// in Google Earth Studio (or any 3D tool) to an mp4 "plate", composite it as a
// deterministic layer via <OffthreadVideo>, and pin 2.5D labels to terrain
// features with screen-space tracks exported from the same camera. Labels move
// with translate/opacity ONLY (no scale) so text stays chunk-deterministic.
// See GUIDE.md §11 "Harris-style map flyover" for the full pipeline.

export interface FlyoverTrackPoint {
  /** Composition frame (relative to the enclosing Sequence / the Flyover start). */
  at: number;
  /** Screen position in composition px (where the tracked feature sits on the plate). */
  x: number;
  y: number;
  /** Optional per-keyframe opacity (fade a label out as it leaves frame). */
  opacity?: number;
}

export interface FlyoverProps extends OffthreadVideoProps {
  children?: ReactNode;
}

/**
 * A flyover shot: the pre-rendered plate underneath, tracked overlays on top.
 *
 *   <Flyover src={staticFile('plates/athens-orbit.mp4')}>
 *     <FlyoverLabel label="ACROPOLIS" track={acropolisTrack} />
 *   </Flyover>
 */
export function Flyover({ children, ...video }: FlyoverProps) {
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      <OffthreadVideo {...video} />
      {children}
    </div>
  );
}

const smoothstep = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

function sampleTrack(track: FlyoverTrackPoint[], frame: number): { x: number; y: number; opacity: number } {
  if (track.length === 0) return { x: 0, y: 0, opacity: 0 };
  const first = track[0]!;
  if (frame <= first.at) return { x: first.x, y: first.y, opacity: first.opacity ?? 1 };
  const last = track[track.length - 1]!;
  if (frame >= last.at) return { x: last.x, y: last.y, opacity: last.opacity ?? 1 };
  for (let i = 0; i < track.length - 1; i++) {
    const a = track[i]!;
    const b = track[i + 1]!;
    if (frame >= a.at && frame <= b.at) {
      const t = smoothstep((frame - a.at) / (b.at - a.at || 1));
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        opacity: (a.opacity ?? 1) + ((b.opacity ?? 1) - (a.opacity ?? 1)) * t,
      };
    }
  }
  return { x: last.x, y: last.y, opacity: last.opacity ?? 1 };
}

export interface FlyoverLabelProps {
  /** Screen-space keyframes of the tracked feature (sparse is fine — smoothstep-eased). */
  track: FlyoverTrackPoint[];
  /** Label text for the default pill. Ignored when children are given. */
  label?: string;
  color?: string;
  /** Frame the label fades in. Default: the first track keyframe. */
  at?: number;
  /** Fade-in length in frames. Default 10. */
  fadeFrames?: number;
  /** Stem height in px between the anchor dot and the pill. Default 34. */
  stemHeight?: number;
  /** Custom overlay (replaces dot+stem+pill) anchored at the tracked point. */
  children?: ReactNode;
  style?: CSSProperties;
}

/**
 * A 2.5D label glued to a terrain feature on the plate — anchor dot, stem, pill
 * (or your own children). Driven purely by the frame from its keyframe track.
 *
 * The default visual is a single SVG (like <Pin>/<Route> in @motioncore/maps):
 * HTML rounded/shadowed boxes moving under transform rasterize at chunk-dependent
 * phases (fresh vs warmed contexts disagree by ±1 AA pixel); inline SVG geometry
 * paints identically everywhere. Translate/opacity only — never scale — so any
 * text obeys the determinism rule.
 */
export function FlyoverLabel({
  track,
  label,
  color = '#ffb454',
  at,
  fadeFrames = 10,
  stemHeight = 34,
  children,
  style,
}: FlyoverLabelProps) {
  const frame = useCurrentFrame();
  const p = sampleTrack(track, frame);
  const start = at ?? track[0]?.at ?? 0;
  const fadeIn = Math.min(1, Math.max(0, (frame - start) / Math.max(1, fadeFrames)));
  const opacity = p.opacity * smoothstep(fadeIn);
  if (opacity <= 0) return null;

  if (children) {
    return (
      <div style={{ position: 'absolute', left: 0, top: 0, transform: `translate(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px)`, opacity, pointerEvents: 'none', ...style }}>
        {children}
      </div>
    );
  }

  const text = label ?? '';
  const fontSize = 22;
  // No DOM measurement (that would be nondeterministic across chunks) — estimate
  // the pill from the glyph count; Inter Bold uppercase runs ≈ 0.68em per char.
  const pillW = Math.round(text.length * fontSize * 0.68 + 26);
  const pillH = 36;
  const pillBottom = -(stemHeight + 3);

  return (
    <svg
      width={1}
      height={1}
      style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none', opacity, ...style }}
      aria-hidden={label ? undefined : true}
    >
      <g transform={`translate(${p.x.toFixed(2)},${p.y.toFixed(2)})`}>
        <circle r={5} fill={color} stroke="rgba(0,0,0,0.35)" strokeWidth={3} />
        <line x1={0} y1={-5} x2={0} y2={pillBottom} stroke={color} strokeWidth={2} />
        <rect x={-pillW / 2} y={pillBottom - pillH} width={pillW} height={pillH} rx={6} fill="rgba(5, 7, 13, 0.72)" stroke={color} strokeWidth={1.5} />
        <text
          x={0}
          y={pillBottom - pillH / 2}
          textAnchor="middle"
          dominantBaseline="central"
          fill="#fff"
          fontFamily="Inter, sans-serif"
          fontSize={fontSize}
          fontWeight={700}
          letterSpacing="0.08em"
        >
          {text}
        </text>
      </g>
    </svg>
  );
}
