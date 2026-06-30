/**
 * Design tokens. Every premium component reads from here, so changing brand
 * defaults is a one-file edit (SPEC §8.2). Durations are in seconds (GSAP's
 * unit); type sizes/radii are in px.
 */
export const tokens = {
  easing: {
    entrance: 'power3.out',
    settle: 'power2.inOut',
    exit: 'power2.in',
  },
  durations: {
    quick: 0.4,
    standard: 0.6,
    slow: 1.0,
  },
  typeScale: {
    hero: 76,
    headline: 44,
    body: 22,
    caption: 15,
  },
  fontWeights: {
    regular: 400,
    medium: 500,
    bold: 700,
  },
  radius: {
    sm: 8,
    md: 16,
    lg: 24,
  },
  palette: {
    // A small curated set — meant to make naive usage look intentional, not to
    // replace real brand input.
    ink: '#05070d',
    paper: '#f5f6fb',
    accent: '#6f4cff',
    accentSoft: '#5b8cff',
    mint: '#23d5ab',
    gradients: {
      night: ['#0b1437', '#3b1d6e'] as const,
      teal: ['#06302b', '#0f7a6b'] as const,
      ember: ['#3a0b3a', '#b3321f'] as const,
    },
  },
} as const;

export type Tokens = typeof tokens;
