import gsap from 'gsap';
import { useRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useVideoConfig } from '@motioncore/core';
import { useSeekedTimeline } from './use-seeked-timeline';
import { tokens } from './tokens';

export interface GlowCardProps {
  children: ReactNode;
  /** Length of the entrance (frames). Defaults to the `standard` token. */
  durationInFrames?: number;
  /** Frames to wait (relative to the enclosing Sequence) before the entrance starts. */
  delayInFrames?: number;
  /** Glow + accent colour. Defaults to the accent token. */
  glow?: string;
  /** Card surface colour. A translucent dark glass by default. */
  surface?: string;
  /** Set false to drop the slow ambient breathing of the glow (entrance still plays). */
  pulse?: boolean;
  ease?: string;
  style?: CSSProperties;
}

/**
 * A feature/testimonial callout that enters with a scale + fade + rise and carries
 * a soft ambient glow (SPEC §8.3). Two seeked timelines drive it: a one-shot
 * entrance, and an infinite, gently-breathing glow. Both are GSAP-seeked, so they
 * are pure functions of the frame — `seek()` resolves the repeating pulse
 * path-independently, so it stays frame-identical across parallel render chunks.
 *
 * Zero-config rule (SPEC §1/§8.4): with only `children` this must already look
 * like a finished card — hence the built-in glass surface, border, radius, padding,
 * and layered glow shadow.
 */
export function GlowCard({
  children,
  durationInFrames,
  delayInFrames = 0,
  glow = tokens.palette.accent,
  surface = 'rgba(255,255,255,0.06)',
  pulse = true,
  ease = tokens.easing.entrance,
  style,
}: GlowCardProps) {
  const { fps } = useVideoConfig();
  const cardRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const durationSec = (durationInFrames ?? Math.round(tokens.durations.standard * fps)) / fps;
  const delaySec = delayInFrames / fps;

  // Entrance: hidden → settled. set()+to() (never from()) so the pre-delay state is
  // deterministic and the card is reliably invisible until its delay elapses.
  useSeekedTimeline(
    (tl) => {
      const el = cardRef.current;
      if (!el) return;
      gsap.set(el, { opacity: 0, scale: 0.92, y: 18, transformOrigin: '50% 60%' });
      tl.to(el, { opacity: 1, scale: 1, y: 0, duration: durationSec, ease }, delaySec);
    },
    [durationSec, delaySec, ease],
  );

  // Ambient glow: a slow, infinite breathe. repeat:-1 + yoyo is deterministic under
  // seek() (unlike yoyoEase / repeatRefresh, which are forbidden — SPEC §8.1).
  useSeekedTimeline(
    (tl) => {
      const el = glowRef.current;
      if (!el) return;
      gsap.set(el, { opacity: pulse ? 0.45 : 0.6 });
      if (pulse) {
        tl.to(el, { opacity: 0.8, duration: 1.6, ease: 'sine.inOut', repeat: -1, yoyo: true });
      }
    },
    [pulse],
  );

  return (
    <div style={{ position: 'relative', display: 'inline-block', ...style }}>
      {/* Soft colour bloom behind the card. */}
      <div
        ref={glowRef}
        aria-hidden
        style={{
          position: 'absolute',
          inset: -2,
          borderRadius: tokens.radius.lg + 6,
          background: glow,
          filter: 'blur(34px)',
          pointerEvents: 'none',
        }}
      />
      <div
        ref={cardRef}
        style={{
          position: 'relative',
          padding: '28px 32px',
          borderRadius: tokens.radius.lg,
          background: surface,
          border: `1px solid ${glow}55`,
          boxShadow: `0 18px 60px -20px ${glow}80, inset 0 1px 0 rgba(255,255,255,0.12)`,
          backdropFilter: 'blur(6px)',
          WebkitBackdropFilter: 'blur(6px)',
          color: tokens.palette.paper,
        }}
      >
        {children}
      </div>
    </div>
  );
}
