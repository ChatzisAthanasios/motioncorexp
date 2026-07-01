// @motioncore/captions — frame-pure animated captions (SPEC-EDITORIAL §3.3 / §A.4).
//
// Components read a Caption[] JSON (produced by `motioncore transcribe`) or inline
// captions, group them into pages, and reveal the active word synced to the VO. All
// motion is a pure function of the frame; the JSON load is gated behind delayRender.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import {
  useCurrentFrame,
  useVideoConfig,
  delayRender,
  continueRender,
  isRendering,
  createTikTokStyleCaptions,
  type Caption,
  type TikTokPage,
} from '@motioncore/core';

const DEFAULT_ACCENT = '#6f4cff';

/** Hex (#rgb / #rrggbb) → rgba() string. Non-hex inputs pass through (best effort). */
function hexToRgba(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  let h = m[1]!;
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

interface CacheEntry {
  captions?: Caption[];
  promise: Promise<Caption[]>;
}
function cache(): Map<string, CacheEntry> {
  const g = globalThis as Record<string, unknown>;
  const key = '__motioncore_captions_cache__';
  if (!g[key]) g[key] = new Map<string, CacheEntry>();
  return g[key] as Map<string, CacheEntry>;
}

async function loadCaptions(src: string): Promise<Caption[]> {
  try {
    const res = await fetch(src);
    if (!res.ok) throw new Error(`fetch ${src} → ${res.status}`);
    return (await res.json()) as Caption[];
  } catch {
    return []; // degrade to no captions rather than hang the render
  }
}

/**
 * Load Caption[] from a URL (gated behind delayRender) or use inline captions.
 *
 * Determinism (SPEC-EDITORIAL §11 caption-sync): the barrier is armed in a LAYOUT
 * effect — which runs synchronously during the commit, before the renderer polls the
 * barrier — so a fresh render context can never capture caption-less frames before the
 * JSON loads. It is released only in a PASSIVE effect that runs after the render where
 * the loaded captions are in the DOM, so the captured frame always includes them. This
 * makes captions frame-identical across parallel chunks.
 */
function useCaptions(src: string | undefined, inline: Caption[] | undefined): Caption[] {
  const [captions, setCaptions] = useState<Caption[] | null>(
    () => inline ?? (src ? cache().get(src)?.captions ?? null : null),
  );
  const handleRef = useRef<number | undefined>(undefined);

  useLayoutEffect(() => {
    if (inline || !src) {
      setCaptions(inline ?? []);
      return;
    }
    const existing = cache().get(src);
    if (existing?.captions) {
      setCaptions(existing.captions);
      return;
    }
    // Arm the barrier synchronously (layout effect commits before the renderer polls).
    if (isRendering()) handleRef.current = delayRender(`captions: ${src}`, { timeoutInMilliseconds: 30_000 });
    const entry: CacheEntry = existing ?? { promise: loadCaptions(src) };
    if (!existing) cache().set(src, entry);
    let cancelled = false;
    entry.promise.then((c) => {
      entry.captions = c;
      if (!cancelled) setCaptions(c);
    });
    return () => {
      cancelled = true;
    };
  }, [src, inline]);

  // Release only AFTER the render that includes the loaded captions has committed.
  useEffect(() => {
    if (captions !== null && handleRef.current !== undefined) {
      continueRender(handleRef.current);
      handleRef.current = undefined;
    }
  });

  return captions ?? [];
}

/** Pop the active word: 0→1 over ~180ms, a deterministic damped overshoot. */
function activePop(elapsedMs: number): number {
  const p = Math.min(1, Math.max(0, elapsedMs / 180));
  // Critically-damped-ish settle with a small overshoot, pure function of p.
  return 1 - Math.pow(1 - p, 3);
}

export interface TikTokCaptionsProps {
  /** URL to a Caption[] JSON (staticFile path). Mutually exclusive with `captions`. */
  src?: string;
  /** Inline captions (alternative to `src`). */
  captions?: Caption[];
  /** Combine tokens closer than this (ms) onto one page. Low = word-by-word. Default 400. */
  combineWithinMs?: number;
  /** Style for the currently-spoken word. Merged over the premium default. */
  activeStyle?: CSSProperties;
  /** Style for the caption container. */
  style?: CSSProperties;
  /** Base font size (px). Default: ~5% of composition height. */
  fontSize?: number;
  /** Accent color for the active word. Default #6f4cff. */
  accent?: string;
}

/**
 * TikTok/karaoke captions: the active word pops (weight + scale + accent) as it is
 * spoken. Premium-by-default — drop it in with just `src` and it looks produced.
 *
 * @example
 *   <TikTokCaptions src={staticFile('explainer/captions.json')} combineWithinMs={400} />
 */
export function TikTokCaptions({
  src,
  captions: inline,
  combineWithinMs = 400,
  activeStyle,
  style,
  fontSize,
  accent = DEFAULT_ACCENT,
}: TikTokCaptionsProps) {
  const frame = useCurrentFrame();
  const { fps, height } = useVideoConfig();
  const captions = useCaptions(src, inline);
  const tMs = (frame / fps) * 1000;

  const pages = useMemo<TikTokPage[]>(
    () => (captions.length ? createTikTokStyleCaptions({ captions, combineTokensWithinMilliseconds: combineWithinMs }).pages : []),
    [captions, combineWithinMs],
  );

  // The page active now (or the most recent one that has started).
  const page = useMemo(() => {
    let current: TikTokPage | undefined;
    for (const p of pages) {
      if (p.startMs <= tMs && tMs < p.startMs + p.durationMs + 400) current = p;
      else if (p.startMs <= tMs) current = p;
      if (p.startMs > tMs) break;
    }
    return current;
  }, [pages, tMs]);

  if (!page) return null;

  const size = fontSize ?? Math.round(height * 0.05);
  const container: CSSProperties = {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: '14%',
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 0,
    padding: '0 8%',
    textAlign: 'center',
    fontFamily: 'Inter, Segoe UI, Helvetica, Arial, sans-serif',
    fontWeight: 800,
    fontSize: size,
    lineHeight: 1.15,
    color: '#ffffff',
    textShadow: '0 2px 10px rgba(0,0,0,0.55)',
    ...style,
  };

  return (
    <div style={container}>
      {page.tokens.map((tok, i) => {
        const active = tok.fromMs <= tMs && tMs < tok.toMs;
        const spoken = tMs >= tok.fromMs;
        const pop = active ? activePop(tMs - tok.fromMs) : 0;
        // The active-word "pop" is conveyed WITHOUT transforms on text — a fractional
        // scale/translate re-rasters glyphs non-deterministically across parallel render
        // contexts (§11 caption-sync). Only color + a fading accent chip (opacity/alpha)
        // change, which raster identically everywhere.
        const tokenStyle: CSSProperties = {
          whiteSpace: 'pre', // preserve leading spaces so words don't jam (research gotcha)
          display: 'inline-block',
          borderRadius: 8,
          background: active ? hexToRgba(accent, 0.22 * pop) : 'transparent',
          boxShadow: active ? `0 0 0 ${Math.round(2 * pop)}px ${hexToRgba(accent, 0.28 * pop)}` : 'none',
          color: active ? '#ffffff' : spoken ? '#ffffff' : 'rgba(255,255,255,0.5)',
          fontWeight: active ? 900 : 800,
          transition: 'none',
          ...(active ? activeStyle : null),
        };
        return (
          <span key={i} style={tokenStyle}>
            {tok.text}
          </span>
        );
      })}
    </div>
  );
}

export interface CaptionsProps {
  src?: string;
  captions?: Caption[];
  /** Combine tokens closer than this (ms) onto one subtitle line. Default 1200 (phrases). */
  combineWithinMs?: number;
  style?: CSSProperties;
  fontSize?: number;
}

/**
 * Clean subtitle band: shows the current phrase (no per-word karaoke). Good for a
 * documentary/explainer register. Same loading + sync as <TikTokCaptions>.
 */
export function Captions({ src, captions: inline, combineWithinMs = 1200, style, fontSize }: CaptionsProps) {
  const frame = useCurrentFrame();
  const { fps, height } = useVideoConfig();
  const captions = useCaptions(src, inline);
  const tMs = (frame / fps) * 1000;

  const pages = useMemo<TikTokPage[]>(
    () => (captions.length ? createTikTokStyleCaptions({ captions, combineTokensWithinMilliseconds: combineWithinMs }).pages : []),
    [captions, combineWithinMs],
  );
  const page = pages.find((p) => p.startMs <= tMs && tMs < p.startMs + p.durationMs + 300);
  if (!page) return null;

  const size = fontSize ?? Math.round(height * 0.038);
  const band: CSSProperties = {
    position: 'absolute',
    left: '50%',
    bottom: '8%',
    transform: 'translateX(-50%)',
    maxWidth: '80%',
    padding: '10px 22px',
    borderRadius: 12,
    background: 'rgba(8,10,18,0.62)',
    backdropFilter: 'blur(6px)',
    color: '#fff',
    fontFamily: 'Inter, Segoe UI, Helvetica, Arial, sans-serif',
    fontWeight: 600,
    fontSize: size,
    lineHeight: 1.3,
    textAlign: 'center',
    ...style,
  };
  return <div style={band}>{page.text}</div>;
}
