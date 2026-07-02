// Transition presentations (SPEC-EDITORIAL §B.1). A presentation returns the CSS for
// each side of a transition given progress p∈[0,1]: `enter` styles the incoming scene
// (revealed as p→1), `exit` styles the outgoing scene (hidden as p→1). All pure.
import type { CSSProperties } from 'react';

export interface Presentation {
  enter: (p: number) => CSSProperties;
  exit: (p: number) => CSSProperties;
  /**
   * Optional full-bleed layer <TransitionSeries> renders ABOVE both scenes during
   * the overlap — how film burns and light leaks put their flash on top of the cut.
   * Return the CSS for a plain absolutely-positioned div (background/opacity/blend).
   */
  overlay?: (p: number) => CSSProperties;
}

export type Direction = 'from-left' | 'from-right' | 'from-top' | 'from-bottom';

const AXIS: Record<Direction, { axis: 'X' | 'Y'; sign: number }> = {
  'from-left': { axis: 'X', sign: -1 },
  'from-right': { axis: 'X', sign: 1 },
  'from-top': { axis: 'Y', sign: -1 },
  'from-bottom': { axis: 'Y', sign: 1 },
};

/** Cross-fade. */
export function fade(): Presentation {
  return {
    enter: (p) => ({ opacity: p }),
    exit: (p) => ({ opacity: 1 - p }),
  };
}

/** Directional slide — the incoming scene slides in; the outgoing slides out the same way. */
export function slide(direction: Direction = 'from-right'): Presentation {
  const { axis, sign } = AXIS[direction];
  return {
    enter: (p) => ({ transform: `translate${axis}(${sign * 100 * (1 - p)}%)` }),
    exit: (p) => ({ transform: `translate${axis}(${-sign * 100 * p}%)` }),
  };
}

/** Hard-edged wipe — the incoming scene is revealed by a moving edge over the outgoing. */
export function wipe(direction: Direction = 'from-left'): Presentation {
  const inset: Record<Direction, (p: number) => string> = {
    'from-left': (p) => `inset(0 ${100 * (1 - p)}% 0 0)`,
    'from-right': (p) => `inset(0 0 0 ${100 * (1 - p)}%)`,
    'from-top': (p) => `inset(0 0 ${100 * (1 - p)}% 0)`,
    'from-bottom': (p) => `inset(${100 * (1 - p)}% 0 0 0)`,
  };
  return {
    enter: (p) => ({ clipPath: inset[direction](p) }),
    exit: () => ({}),
  };
}

/** Clock/radial wipe — the incoming scene is revealed by a sweeping conic mask. */
export function clockWipe(): Presentation {
  return {
    enter: (p) => {
      const deg = Math.max(0, Math.min(360, p * 360));
      const mask = `conic-gradient(from 0deg, #000 ${deg}deg, transparent ${deg}deg)`;
      return { WebkitMaskImage: mask, maskImage: mask } as CSSProperties;
    },
    exit: () => ({}),
  };
}

/** Whip-pan — directional slide with matched motion blur (the Vox fast-cut signature). */
export function whipPan(direction: Direction = 'from-right'): Presentation {
  const { axis, sign } = AXIS[direction];
  const blur = (amt: number): string => `blur(${amt.toFixed(1)}px)`;
  return {
    enter: (p) => ({
      transform: `translate${axis}(${sign * 60 * (1 - p)}%)`,
      filter: blur(24 * (1 - p)),
    }),
    exit: (p) => ({
      transform: `translate${axis}(${-sign * 60 * p}%)`,
      filter: blur(24 * p),
      opacity: 1 - p,
    }),
  };
}

/** Morph — cross-fade with a slight scale, for a soft dissolve between related shots. */
export function morph(): Presentation {
  return {
    enter: (p) => ({ opacity: p, transform: `scale(${1.04 - 0.04 * p})` }),
    exit: (p) => ({ opacity: 1 - p, transform: `scale(${1 - 0.04 * p})` }),
  };
}

/** Opacity bell that peaks at mid-transition — 0 at both edges so the flash never pops in. */
const bell = (p: number): number => Math.sin(Math.min(1, Math.max(0, p)) * Math.PI);

/**
 * Film burn (Tier 2) — the outgoing shot overexposes into a warm flash that peaks
 * mid-cut and reveals the incoming shot as it cools. Pure CSS (brightness + a
 * gradient overlay), deterministic.
 */
export function filmBurn(): Presentation {
  return {
    enter: (p) => ({
      opacity: p < 0.35 ? 0 : (p - 0.35) / 0.65,
      filter: `brightness(${1 + 1.6 * bell(p)}) sepia(${0.45 * bell(p)})`,
    }),
    exit: (p) => ({
      opacity: p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4,
      filter: `brightness(${1 + 2.2 * bell(p)}) sepia(${0.5 * bell(p)})`,
    }),
    overlay: (p) => ({
      background: `radial-gradient(circle at ${30 + 40 * p}% 60%, rgba(255,180,60,0.95) 0%, rgba(255,90,20,0.55) 35%, rgba(120,20,0,0) 72%)`,
      opacity: bell(p),
      mixBlendMode: 'screen',
    }),
  };
}

/**
 * Light leak (Tier 2) — a soft diagonal amber streak sweeps across the cut under a
 * gentle cross-fade; subtler than filmBurn. Deterministic CSS gradients only.
 */
export function lightLeak(): Presentation {
  return {
    enter: (p) => ({ opacity: p }),
    exit: (p) => ({ opacity: 1 - p, filter: `brightness(${1 + 0.35 * bell(p)})` }),
    overlay: (p) => ({
      background: [
        `linear-gradient(112deg, rgba(255,150,80,0) ${-35 + 120 * p}%, rgba(255,170,90,0.75) ${-5 + 120 * p}%, rgba(255,90,120,0.4) ${20 + 120 * p}%, rgba(255,150,80,0) ${45 + 120 * p}%)`,
        `radial-gradient(circle at ${100 - 80 * p}% 15%, rgba(255,220,160,0.5) 0%, rgba(255,220,160,0) 45%)`,
      ].join(', '),
      opacity: bell(p),
      mixBlendMode: 'screen',
    }),
  };
}
