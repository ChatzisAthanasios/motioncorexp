import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame } from '@motioncore/core';
import { tokens } from './tokens';

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
const easeOut = (t: number): number => 1 - Math.pow(1 - t, 3);
const FONT = 'Inter, Segoe UI, Helvetica, Arial, sans-serif';

export interface CalloutProps {
  children: ReactNode;
  /** Frame it animates in. Default 0. */
  at?: number;
  accent?: string;
  style?: CSSProperties;
}

/**
 * A callout card that scales + fades in (SPEC-EDITORIAL §B.2) — for a key point or
 * an on-screen aside. Premium-by-default: soft card, accent edge, gentle overshoot.
 */
export function Callout({ children, at = 0, accent = tokens.palette.accent, style }: CalloutProps) {
  const frame = useCurrentFrame();
  const p = easeOut(clamp01((frame - at) / 14));
  return (
    <div
      style={{
        display: 'inline-block',
        // translateY + opacity (not scale) — scale() on a text card re-rasters glyphs
        // non-deterministically across parallel render chunks (§11 no-scale-on-text).
        transform: `translateY(${((1 - p) * 14).toFixed(3)}px)`,
        opacity: p,
        padding: '18px 24px',
        borderRadius: tokens.radius.md,
        background: 'rgba(255,255,255,0.96)',
        color: tokens.palette.ink,
        borderLeft: `5px solid ${accent}`,
        boxShadow: '0 18px 50px rgba(0,0,0,0.28)',
        fontFamily: FONT,
        fontSize: 22,
        fontWeight: 600,
        lineHeight: 1.35,
        maxWidth: 620,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export interface QuoteCardProps {
  children: ReactNode;
  /** Attribution (e.g. "NYT, 2025"). */
  cite?: string;
  at?: number;
  accent?: string;
  style?: CSSProperties;
}

/**
 * A pull-quote card (SPEC-EDITORIAL §B.2): a large quote mark, the quotation, and a
 * cited attribution, rising in together.
 */
export function QuoteCard({ children, cite, at = 0, accent = tokens.palette.accent, style }: QuoteCardProps) {
  const frame = useCurrentFrame();
  const p = easeOut(clamp01((frame - at) / 16));
  return (
    <div
      style={{
        display: 'inline-block',
        transform: `translateY(${(1 - p) * 18}px)`,
        opacity: p,
        padding: '28px 34px',
        borderRadius: tokens.radius.lg,
        background: tokens.palette.ink,
        color: tokens.palette.paper,
        maxWidth: 760,
        fontFamily: FONT,
        position: 'relative',
        ...style,
      }}
    >
      <div style={{ position: 'absolute', top: 4, left: 18, fontSize: 84, lineHeight: 1, color: accent, fontFamily: 'Georgia, serif', opacity: 0.9 }}>“</div>
      <div style={{ fontSize: 30, fontWeight: 600, lineHeight: 1.35, marginTop: 24, position: 'relative' }}>{children}</div>
      {cite && <div style={{ marginTop: 16, fontSize: 17, fontWeight: 500, color: accent, letterSpacing: 0.3 }}>— {cite}</div>}
    </div>
  );
}
