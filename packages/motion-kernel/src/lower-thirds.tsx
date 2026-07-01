import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame } from '@motioncore/core';
import { tokens } from './tokens';

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
const easeOut = (t: number): number => 1 - Math.pow(1 - t, 3);
const FONT = 'Inter, Segoe UI, Helvetica, Arial, sans-serif';

export interface LowerThirdProps {
  name: string;
  subtitle?: string;
  /** Frame it animates in. Default 0. */
  at?: number;
  accent?: string;
  style?: CSSProperties;
}

/**
 * Animated lower-third (SPEC-EDITORIAL §B.4): an accent bar wipes in, then the name
 * and subtitle rise. Premium-by-default house style shared with the type system.
 */
export function LowerThird({ name, subtitle, at = 0, accent = tokens.palette.accent, style }: LowerThirdProps) {
  const frame = useCurrentFrame();
  const local = frame - at;
  const bar = easeOut(clamp01(local / 12));
  const text = easeOut(clamp01((local - 6) / 12));
  return (
    <div style={{ position: 'absolute', left: 64, bottom: 84, display: 'flex', alignItems: 'stretch', gap: 16, fontFamily: FONT, ...style }}>
      <div style={{ width: 6, borderRadius: 3, background: accent, transform: `scaleY(${bar})`, transformOrigin: 'top' }} />
      <div style={{ opacity: text, transform: `translateY(${(1 - text) * 12}px)` }}>
        <div style={{ fontSize: 34, fontWeight: 700, color: '#fff', lineHeight: 1.1, textShadow: '0 2px 12px rgba(0,0,0,0.5)' }}>{name}</div>
        {subtitle && (
          <div style={{ fontSize: 19, fontWeight: 500, color: 'rgba(255,255,255,0.82)', marginTop: 4, textShadow: '0 2px 12px rgba(0,0,0,0.5)' }}>{subtitle}</div>
        )}
      </div>
    </div>
  );
}

export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

const CORNER: Record<Corner, CSSProperties> = {
  'top-left': { top: 40, left: 40 },
  'top-right': { top: 40, right: 40 },
  'bottom-left': { bottom: 40, left: 40 },
  'bottom-right': { bottom: 40, right: 40 },
};

export interface SourceCardProps {
  /** Source text (e.g. "NYT, 2025"). Prefixed with "Source: " unless `raw`. */
  children: ReactNode;
  at?: number;
  corner?: Corner;
  raw?: boolean;
  style?: CSSProperties;
}

/**
 * A citation card that fades in with its graphic (SPEC-EDITORIAL §B.4). Corner-anchored,
 * understated — for attributing a stat or a chart on screen.
 */
export function SourceCard({ children, at = 0, corner = 'bottom-right', raw = false, style }: SourceCardProps) {
  const frame = useCurrentFrame();
  const p = easeOut(clamp01((frame - at) / 12));
  return (
    <div
      style={{
        position: 'absolute',
        ...CORNER[corner],
        opacity: p,
        transform: `translateY(${(1 - p) * 8}px)`,
        padding: '7px 12px',
        borderRadius: 8,
        background: 'rgba(8,10,18,0.6)',
        color: 'rgba(255,255,255,0.86)',
        fontFamily: FONT,
        fontSize: 14,
        fontWeight: 500,
        letterSpacing: 0.2,
        ...style,
      }}
    >
      {raw ? children : <>Source: {children}</>}
    </div>
  );
}

export interface ChyronProps {
  text: string;
  /** Small label chip at the left (e.g. "LIVE", "BREAKING"). */
  label?: string;
  at?: number;
  accent?: string;
  style?: CSSProperties;
}

/**
 * A news-style chyron bar across the lower frame (SPEC-EDITORIAL §B.4): an accent
 * label chip + headline text, sliding up into place.
 */
export function Chyron({ text, label, at = 0, accent = tokens.palette.accent, style }: ChyronProps) {
  const frame = useCurrentFrame();
  const p = easeOut(clamp01((frame - at) / 14));
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 48,
        transform: `translateY(${(1 - p) * 40}px)`,
        opacity: p,
        display: 'flex',
        alignItems: 'stretch',
        fontFamily: FONT,
        ...style,
      }}
    >
      {label && (
        <div style={{ background: accent, color: '#fff', fontWeight: 800, fontSize: 20, letterSpacing: 1, padding: '14px 20px', display: 'flex', alignItems: 'center' }}>
          {label}
        </div>
      )}
      <div style={{ flex: 1, background: 'rgba(8,10,18,0.86)', color: '#fff', fontSize: 26, fontWeight: 600, padding: '14px 24px', display: 'flex', alignItems: 'center' }}>
        {text}
      </div>
    </div>
  );
}
