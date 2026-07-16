import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame, interpolate } from '@motioncore/core';

/**
 * `_mario-kit` — everything shared by the `mario` explainer's scenes: constants,
 * easing helpers, the retro 5×7 pixel font, the pixel-art sprite engine + sprites,
 * backgrounds (arcade CRT / pixel grid / SMB sky), and the UI primitives
 * (Stage/Eyebrow/Line/Caption/Header/ActTag/Halo/BuildStage).
 *
 * Determinism: every value is a pure function of the frame — no Math.random /
 * Date.now / timers (seeded LCG only); text never uses transform:scale (pixel
 * art is <rect>, body text uses opacity/translate); moving decorated shapes are
 * inline SVG.
 */

export const WIDTH = 1920;
export const HEIGHT = 1080;
export const FPS = 30;

// ── palette ────────────────────────────────────────────────────────────────────
export const C = {
  bg0: '#05060d',
  bg1: '#0c1022',
  bg2: '#161c38',
  ink: '#f2f5ff',
  dim: '#9aa3c2',
  faint: '#5b6488',
  red: '#e2231a',
  redDk: '#a5150e',
  blue: '#2a5cd6',
  blueDk: '#173a95',
  gold: '#ffce3d',
  green: '#3fa63f',
  greenDk: '#227a22',
  sky: '#5c94fc',
  skin: '#f4b784',
  brick: '#c66a2c',
  grid: 'rgba(120,140,205,0.08)',
} as const;

export const SANS = '"Segoe UI", Helvetica, Arial, sans-serif';
export const MONO = 'Consolas, "Cascadia Mono", "JetBrains Mono", monospace';
export const SERIF = 'Georgia, "Times New Roman", serif';

// ── easing / reveal helpers ──────────────────────────────────────────────────────
export const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);
export const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutBack = (t: number): number => {
  const c1 = 1.70158; const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
export const appearAt = (frame: number, start: number, len = 12): number => easeOutCubic(clamp01((frame - start) / len));
export const fadeInOut = (frame: number, a: number, b: number, c: number, d: number): number =>
  interpolate(frame, [a, b, c, d], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeInOutCubic });
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

// ── deterministic randomness (seeded LCG) ─────────────────────────────────────────
export function seeded(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

// ════════════════════════════════════════════════════════════════════════════
//  RETRO 5×7 PIXEL FONT  (uppercase A–Z, 0–9, punctuation) — authentic arcade text
// ════════════════════════════════════════════════════════════════════════════
export const PX: Record<string, string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.####', '#....', '#....', '#..##', '#...#', '#...#', '.####'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  J: ['..###', '...#.', '...#.', '...#.', '#..#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#.#.#', '#..##', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '..##.', '.#...', '#....', '#####'],
  '3': ['#####', '...#.', '..#..', '...#.', '....#', '#...#', '.###.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  '-': ['.....', '.....', '.....', '.###.', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  '?': ['.###.', '#...#', '....#', '..##.', '..#..', '.....', '..#..'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  "'": ['..#..', '..#..', '..#..', '.....', '.....', '.....', '.....'],
  ':': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.....'],
  '×': ['.....', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '.....'],
};

export const GLYPH_W = 5;
export const GLYPH_H = 7;
export const pixelTextWidth = (text: string, cell: number, gap = 1): number =>
  text.length * (GLYPH_W + gap) * cell - gap * cell;

// Renders a string as blocky pixel-font text (deterministic <rect> grid, optional shadow).
export function PixelText({ text, cell, x, y, color, opacity = 1, gap = 1, shadow, shadowColor = 'rgba(0,0,0,0.55)' }:
  { text: string; cell: number; x: number; y: number; color: string; opacity?: number; gap?: number; shadow?: boolean; shadowColor?: string }) {
  const chars = text.toUpperCase().split('');
  const cells: ReactNode[] = [];
  const so = shadow ? cell : 0;
  chars.forEach((chRaw, ci) => {
    const g = PX[chRaw] ?? PX[' ']!;
    const gx = x + ci * (GLYPH_W + gap) * cell;
    for (let r = 0; r < g.length; r++) {
      const row = g[r]!;
      for (let c = 0; c < row.length; c++) {
        if (row[c] !== '#') continue;
        const px = gx + c * cell;
        const py = y + r * cell;
        if (shadow) cells.push(<rect key={`s${ci}-${r}-${c}`} x={px + so} y={py + so} width={cell} height={cell} fill={shadowColor} />);
        cells.push(<rect key={`${ci}-${r}-${c}`} x={px} y={py} width={cell} height={cell} fill={color} />);
      }
    }
  });
  return <g opacity={opacity}>{cells}</g>;
}
// Convenience: centered pixel-text at a given baseline-top y.
export function PixelHeading({ text, cell, y, color, opacity = 1, gap = 1, shadow = true }:
  { text: string; cell: number; y: number; color: string; opacity?: number; gap?: number; shadow?: boolean }) {
  const w = pixelTextWidth(text, cell, gap);
  return <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}><PixelText text={text} cell={cell} x={(WIDTH - w) / 2} y={y} color={color} opacity={opacity} gap={gap} shadow={shadow} /></svg>;
}

// ════════════════════════════════════════════════════════════════════════════
//  PIXEL-ART SPRITE ENGINE
// ════════════════════════════════════════════════════════════════════════════
// Renders a char-grid as a grid of <rect> cells. Ragged rows are fine (each row
// uses its own length). '.'/' ' = empty. `only` restricts to a set of keys
// (used to reveal the Mario sprite one layer at a time).
export function PixelArt({ art, pal, cell, x, y, only, opacity = 1, inset = 0.5 }:
  { art: string[]; pal: Record<string, string>; cell: number; x: number; y: number; only?: Set<string>; opacity?: number; inset?: number }) {
  const cells: ReactNode[] = [];
  for (let r = 0; r < art.length; r++) {
    const row = art[r]!;
    for (let c = 0; c < row.length; c++) {
      const ch = row[c]!;
      if (ch === '.' || ch === ' ') continue;
      if (only && !only.has(ch)) continue;
      const color = pal[ch];
      if (!color) continue;
      cells.push(<rect key={`${r}-${c}`} x={x + c * cell} y={y + r * cell} width={cell - inset} height={cell - inset} fill={color} />);
    }
  }
  return <g opacity={opacity}>{cells}</g>;
}

// ── the hero: one composite grid, revealed key-by-key ─────────────────────────
// keys: k skin · n nose · h hair · c cap · v brim · e eye · m mustache
//       r shirt/sleeve · s hand · o overalls · u button · t boot
export const MARIO: string[] = [
  '.....ccccc.....', // 0  cap dome
  '...ccccccccc...', // 1
  '..ccccccccccc..', // 2
  '..vvvvvvvvvvv..', // 3  cap brim
  '.hhkkkkkkkkkhh.', // 4  hair sides + forehead
  '.hkkkkkkkkkkkh.', // 5
  '.hkkeekkkeekkh.', // 6  eyes
  '..kkkknnnkkkk..', // 7  nose (big, centred)
  '..kkkmnnnmkkk..', // 8  nose + mustache begins
  '..mmmmmmmmmmm..', // 9  mustache
  '...mmmmmmmmm...', // 10 mustache taper
  '....kkkkkkk....', // 11 chin / neck
  '...rrrrrrrrr...', // 12 shirt collar
  '.ssrrrrrrrrrss.', // 13 sleeves + hands
  '.ssrrooooorrss.', // 14 overalls begin
  '...roooouoor...', // 15 overalls + button
  '...ooooooooo...', // 16 overalls
  '..oooo...oooo..', // 17 legs split
  '.tttt.....tttt.', // 18 boots
];
export const MARIO_PAL: Record<string, string> = {
  k: C.skin, n: '#e2915a', h: '#5b3410', c: C.red, v: C.redDk,
  e: '#26263a', m: '#4a2a0e', r: C.red, s: C.skin, o: C.blue, u: C.gold, t: '#4a2a10',
};
export const REVEAL = {
  head: new Set('kn'.split('')),
  hair: new Set('knh'.split('')),
  hat: new Set('knhcv'.split('')),
  face: new Set('knhcvem'.split('')),
  shirt: new Set('knhcvemrs'.split('')),
  overalls: new Set('knhcvemrsou'.split('')),
  full: new Set('knhcvemrsout'.split('')),
} as const;
export const MARIO_W = 15;
export const MARIO_H = 19;

// "Jumpman" — the crude 1981 carpenter (no mustache detail, overalls/undershirt swapped).
export const JUMP_PAL: Record<string, string> = { ...MARIO_PAL, r: C.blue, o: C.red, v: '#7a1a12' };

// A green-clad brother (Luigi) — same grid, recoloured.
export const LUIGI_PAL: Record<string, string> = { ...MARIO_PAL, c: C.green, v: C.greenDk, r: C.green, o: C.blueDk };

// Goomba — keys: G body · T foot · e eye · b brow
export const GOOMBA: string[] = [
  '..GGGGGG..',
  '.GGGGGGGG.',
  'GGGGGGGGGG',
  'GGbbGGbbGG',
  'GeeGGGGeeG',
  'GGGGGGGGGG',
  '.GGGGGGGG.',
  '..T.TT.T..',
  '.TTT..TTT.',
];
export const GOOMBA_PAL: Record<string, string> = { G: '#9a5a2a', T: '#2a2a2a', e: '#f7f3ea', b: '#2a2a2a' };

// Super Mushroom — keys: M cap · W spot · S stem · e eye
export const MUSHROOM: string[] = [
  '...MMMM...',
  '..MMMMMM..',
  '.MWWMMWWM.',
  'MWWMMMMWWM',
  'MMMMMMMMMM',
  '.SSeSSeSS.',
  '.SSeSSeSS.',
  '..SSSSSS..',
];
export const MUSH_PAL: Record<string, string> = { M: C.red, W: '#fff4e2', S: '#f4d9b0', e: '#2a2a35' };

// Question block — keys: D outline · Q block · ? mark · o rivet
export const QBLOCK: string[] = [
  'DDDDDDDD',
  'DoQQQQoD',
  'DQ.??.QD',
  'DQQ.?QQD',
  'DQQ.?QQD',
  'DQQ..QQD',
  'DoQ..QoD',
  'DDDDDDDD',
];
export const QBLOCK_PAL: Record<string, string> = { D: '#7a3f10', Q: C.gold, '?': '#7a3f10', o: '#fff0c0' };

// Coin — keys: G ring · D face · h highlight
export const COIN: string[] = [
  '..GGGG..',
  '.GGDDGG.',
  'GGDhhDGG',
  'GGDhhDGG',
  'GGDhhDGG',
  'GGDhhDGG',
  '.GGDDGG.',
  '..GGGG..',
];
export const COIN_PAL: Record<string, string> = { G: C.gold, D: '#c68a12', h: '#fff0b0' };

// Brick block
export const BRICK: string[] = [
  'bbbbbbbb',
  'b..b...b',
  'bbbbbbbb',
  '.b...b..',
  'bbbbbbbb',
  'b..b...b',
  'bbbbbbbb',
  '.b...b..',
];
export const BRICK_PAL: Record<string, string> = { b: '#b5501f' };

// Barrel (Donkey Kong) — keys: B body · R rib · o cap
export const BARREL: string[] = [
  '.oBBBBo.',
  'oBBBBBBo',
  'BRRRRRRB',
  'BBBBBBBB',
  'BRRRRRRB',
  'oBBBBBBo',
  '.oBBBBo.',
];
export const BARREL_PAL: Record<string, string> = { B: '#c07a2a', R: '#7a3f10', o: '#8a5a20' };

// A little green warp pipe (drawn directly, not char-grid, in scenes).

// ════════════════════════════════════════════════════════════════════════════
//  BACKGROUNDS
// ════════════════════════════════════════════════════════════════════════════
export function ScanLines({ opacity = 0.14 }: { opacity?: number }) {
  return <div style={{ position: 'absolute', inset: 0, backgroundImage: 'repeating-linear-gradient(to bottom, rgba(0,0,0,0) 0px, rgba(0,0,0,0) 2px, rgba(0,0,0,0.5) 3px, rgba(0,0,0,0) 4px)', opacity, pointerEvents: 'none' }} />;
}

// Arcade / CRT backdrop with a slow field of drifting pixel motes.
export function ArcadeBg() {
  const frame = useCurrentFrame();
  const motes = Array.from({ length: 30 }, (_, i) => {
    const r = seeded(i * 71 + 13);
    const bx = r() * WIDTH; const by = r() * HEIGHT;
    const sp = 0.15 + r() * 0.5;
    const y = (by + frame * sp) % HEIGHT;
    const op = 0.05 + 0.1 * (0.5 + 0.5 * Math.sin(frame * 0.03 + i));
    const size = 3 + Math.floor(r() * 3) * 2;
    const col = [C.red, C.blue, C.gold, C.green][i % 4]!;
    return { x: Math.round(bx / 4) * 4, y: Math.round(y / 4) * 4, op, size, col };
  });
  return (
    <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 120% 100% at 50% 40%, ${C.bg1} 0%, ${C.bg0} 100%)` }}>
      <div style={{ position: 'absolute', inset: 0, backgroundImage: `radial-gradient(${C.grid} 1.5px, transparent 1.5px)`, backgroundSize: '48px 48px', maskImage: 'radial-gradient(ellipse 80% 80% at 50% 46%, black 22%, transparent 88%)', WebkitMaskImage: 'radial-gradient(ellipse 80% 80% at 50% 46%, black 22%, transparent 88%)' }} />
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        {motes.map((m, i) => <rect key={i} x={m.x} y={m.y} width={m.size} height={m.size} fill={m.col} opacity={m.op} />)}
      </svg>
      <ScanLines opacity={0.12} />
      <div style={{ position: 'absolute', inset: 0, boxShadow: `inset 0 0 ${HEIGHT * 0.5}px ${HEIGHT * 0.22}px rgba(2,3,8,0.8)` }} />
    </div>
  );
}

// The pixel-grid "canvas" backdrop used through the engineering act.
export function GridBg() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 120% 100% at 50% 45%, ${C.bg1} 0%, ${C.bg0} 100%)` }}>
      <ScanLines opacity={0.08} />
      <div style={{ position: 'absolute', inset: 0, boxShadow: `inset 0 0 ${HEIGHT * 0.45}px ${HEIGHT * 0.2}px rgba(2,3,8,0.72)` }} />
    </div>
  );
}

// Super-Mario-Bros. world backdrop: sky, drifting pixel clouds, rolling hills, ground.
export function SkyBg() {
  const frame = useCurrentFrame();
  const groundY = 900;
  const cloud = (cx: number, cy: number, s: number) => (
    <g fill="#ffffff">
      {['..WWW..', '.WWWWW.', 'WWWWWWW'].map((row, r) => row.split('').map((ch, c) => ch === 'W'
        ? <rect key={`${r}-${c}`} x={cx + c * s} y={cy + r * s} width={s} height={s} /> : null))}
    </g>
  );
  const hill = (hx: number, s: number, big: boolean) => {
    const rows = big ? ['....HHH....', '..HHHHHHH..', 'HHHHHHHHHHH'] : ['..HHH..', 'HHHHHHH'];
    return <g fill={C.greenDk}>{rows.map((row, r) => row.split('').map((ch, c) => ch === 'H'
      ? <rect key={`${r}-${c}`} x={hx + c * s} y={groundY - (rows.length - r) * s} width={s} height={s} /> : null))}</g>;
  };
  return (
    <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(${C.sky} 0%, #7ea8fc 78%, #7ea8fc 100%)` }}>
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        {[[200, 180], [760, 120], [1300, 200], [1650, 140]].map(([x, y], i) => {
          const drift = (frame * 0.25 + (x as number)) % (WIDTH + 200) - 100;
          return <g key={i} opacity={0.95}>{cloud(drift, y as number, 18)}</g>;
        })}
        {hill(120, 26, true)}
        {hill(1500, 26, true)}
        {hill(760, 26, false)}
        {/* ground strip */}
        <rect x={0} y={groundY} width={WIDTH} height={HEIGHT - groundY} fill={C.brick} />
        {Array.from({ length: Math.ceil(WIDTH / 48) + 1 }, (_, i) => (
          <g key={i} fill="#8a3f14" opacity={0.55}>
            <rect x={i * 48} y={groundY} width={3} height={48} />
            <rect x={i * 48 + 24} y={groundY + 48} width={3} height={48} />
            <rect x={0} y={groundY + 46} width={WIDTH} height={3} />
          </g>
        ))}
      </svg>
      <div style={{ position: 'absolute', inset: 0, boxShadow: `inset 0 0 ${HEIGHT * 0.4}px ${HEIGHT * 0.14}px rgba(20,20,60,0.28)` }} />
    </div>
  );
}

// A green warp pipe, drawn directly at (x, groundY-height).
export function Pipe({ x, groundY, h, w = 150, appear = 1 }: { x: number; groundY: number; h: number; w?: number; appear?: number }) {
  const rimW = w + 26;
  const top = groundY - h;
  return (
    <g opacity={appear}>
      <rect x={x - 13} y={top} width={rimW} height={40} fill={C.green} stroke={C.greenDk} strokeWidth={4} />
      <rect x={x - 13} y={top} width={16} height={40} fill="#7fe07f" opacity={0.7} />
      <rect x={x} y={top + 40} width={w} height={h - 40} fill={C.green} stroke={C.greenDk} strokeWidth={4} />
      <rect x={x + 8} y={top + 40} width={14} height={h - 40} fill="#7fe07f" opacity={0.6} />
    </g>
  );
}

// ════════════════════════════════════════════════════════════════════════════
//  UI PRIMITIVES  (ported from the proven `attention` explainer)
// ════════════════════════════════════════════════════════════════════════════
export type SceneProps = { dur: number };

export function Stage({ dur, children }: { dur: number; children: ReactNode }) {
  const frame = useCurrentFrame();
  const opacity = fadeInOut(frame, 0, 14, dur - 16, dur);
  return <div style={{ position: 'absolute', inset: 0, opacity, translate: '2px 0px' }}>{children}</div>;
}
export function Eyebrow({ children, delay = 0, color = C.gold, style }: { children: ReactNode; delay?: number; color?: string; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  const a = appearAt(frame, delay, 12);
  return <div style={{ opacity: a, transform: `translateY(${(1 - a) * 8}px)`, fontFamily: MONO, fontWeight: 700, fontSize: 20, letterSpacing: 5, textTransform: 'uppercase', color, ...style }}>{children}</div>;
}
export function Line({ children, delay = 4, size = 42, color = C.ink, font = SANS, weight = 400, style }: { children: ReactNode; delay?: number; size?: number; color?: string; font?: string; weight?: number; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  const a = appearAt(frame, delay, 15);
  return <div style={{ opacity: a, transform: `translateY(${(1 - a) * 14}px)`, fontFamily: font, fontWeight: weight, fontSize: size, lineHeight: 1.34, color, ...style }}>{children}</div>;
}
export function Caption({ children, top = 872 }: { children: ReactNode; top?: number }) {
  return <div style={{ position: 'absolute', left: 0, right: 0, top, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '0 200px', gap: 14 }}>{children}</div>;
}
export function Header({ children, top = 118 }: { children: ReactNode; top?: number }) {
  return <div style={{ position: 'absolute', left: 0, right: 0, top, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 12 }}>{children}</div>;
}
// A numbered "ACT n / 4" tag reinforcing the lesson structure.
export function ActTag({ n, label, color, delay = 2 }: { n: number; label: string; color: string; delay?: number }) {
  const frame = useCurrentFrame();
  const a = appearAt(frame, delay, 12);
  return (
    <div style={{ opacity: a, transform: `translateY(${(1 - a) * 8}px)`, display: 'inline-flex', alignItems: 'center', gap: 14, fontFamily: MONO, fontWeight: 700, fontSize: 19, letterSpacing: 4, textTransform: 'uppercase', color }}>
      <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 34, height: 34, border: `2px solid ${color}`, fontFamily: MONO, fontSize: 18 }}>{n}</span>
      {label}
    </div>
  );
}
// A soft glowing halo behind a hero element (SVG — deterministic).
export function Halo({ cx, cy, r, color, strength = 0.5 }: { cx: number; cy: number; r: number; color: string; strength?: number }) {
  return <><circle cx={cx} cy={cy} r={r} fill={color} opacity={0.05 * strength * 2} /><circle cx={cx} cy={cy} r={r * 0.72} fill="none" stroke={color} strokeWidth={2} opacity={0.22 * strength * 2} /></>;
}

// ── shared cast members (used by more than one scene) ─────────────────────────
// a generic cartoon sailor (Popeye stand-in — NOT the real character)
export function Sailor({ x, y, s, crossed = false }: { x: number; y: number; s: number; crossed?: boolean }) {
  const art = [
    '..HHHH..',
    '.HHHHHH.',
    '.kkkkkk.',
    '.keknek.',
    '.kkkMkk.',
    '.kMMMMk.',
    '..kkkk..',
    '.BBBBBB.',
    'BBBBBBBB',
    'B.BBBB.B',
    '..BB.B..',
  ];
  const pal: Record<string, string> = { H: '#f2f2f2', k: C.skin, e: '#26263a', n: '#e2915a', M: '#4a2a0e', B: '#2a6cd0' };
  return (
    <g>
      <PixelArt art={art} pal={pal} cell={s} x={x} y={y} />
      {crossed && <g stroke={C.red} strokeWidth={7} strokeLinecap="round" opacity={0.92}><line x1={x} y1={y} x2={x + 8 * s} y2={y + 11 * s} /><line x1={x + 8 * s} y1={y} x2={x} y2={y + 11 * s} /></g>}
    </g>
  );
}
export function Ape({ x, y, s }: { x: number; y: number; s: number }) {
  const art = [
    '..AAAAAA..',
    '.AAAAAAAA.',
    'AAfffffAA.',
    'AfeffefAfA',
    'AffMMMMffA',
    'AAfMMMMfAA',
    '.AAAAAAAA.',
    'AAAAAAAAAA',
    'AAAAAAAAAA',
    'AA.AAAA.AA',
  ];
  const pal: Record<string, string> = { A: '#6a4525', f: '#c79a5a', e: '#26263a', M: '#3a2410' };
  return <PixelArt art={art} pal={pal} cell={s} x={x} y={y} />;
}

// ── shared build-stage chrome (the engineering act) ───────────────────────────
export function PixelGrid({ x, y, cols, rows, cell, color = 'rgba(140,160,220,0.16)', appear = 1 }: { x: number; y: number; cols: number; rows: number; cell: number; color?: string; appear?: number }) {
  const lines: ReactNode[] = [];
  for (let c = 0; c <= cols; c++) lines.push(<line key={`v${c}`} x1={x + c * cell} y1={y} x2={x + c * cell} y2={y + rows * cell} stroke={color} strokeWidth={1} />);
  for (let r = 0; r <= rows; r++) lines.push(<line key={`h${r}`} x1={x} y1={y + r * cell} x2={x + cols * cell} y2={y + r * cell} stroke={color} strokeWidth={1} />);
  return <g opacity={appear}>{lines}</g>;
}

// A shared "build stage": the grid on the left, Mario revealed to a level, notes on the right.
export function BuildStage({ dur, act, title, only, highlight, notes, extra }:
  { dur: number; act: string; title: ReactNode; only: Set<string>; highlight?: { rows: [number, number]; label: string; color: string }; notes: { head: string; body: ReactNode; color: string }; extra?: ReactNode }) {
  const frame = useCurrentFrame();
  const cell = 34;
  const gx = 300;
  const gy = 250;
  const reveal = appearAt(frame, 40, 26);
  return (
    <Stage dur={dur}>
      <Header top={112}><Eyebrow delay={4} color={notes.color}>{act}</Eyebrow><Line delay={12} size={38} font={SANS} weight={700} style={{ marginTop: 4 }}>{title}</Line></Header>
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        <rect x={gx - 3} y={gy - 3} width={MARIO_W * cell + 6} height={MARIO_H * cell + 6} fill="none" stroke="rgba(140,160,220,0.3)" strokeWidth={2} />
        <PixelGrid x={gx} y={gy} cols={MARIO_W} rows={MARIO_H} cell={cell} appear={0.7} />
        <PixelArt art={MARIO} pal={MARIO_PAL} cell={cell} x={gx} y={gy} only={only} opacity={1} />
        {highlight && (
          <g opacity={appearAt(frame, 80, 16)}>
            <rect x={gx - 8} y={gy + highlight.rows[0] * cell - 6} width={MARIO_W * cell + 16} height={(highlight.rows[1] - highlight.rows[0] + 1) * cell + 12} fill="none" stroke={highlight.color} strokeWidth={3} strokeDasharray="8 6" />
            <text x={gx + MARIO_W * cell + 26} y={gy + ((highlight.rows[0] + highlight.rows[1]) / 2 + 0.5) * cell} fontFamily={MONO} fontSize={22} fill={highlight.color} fontWeight={700}>{highlight.label}</text>
          </g>
        )}
        {extra}
        {/* notes card on the right */}
        <g opacity={appearAt(frame, 60, 18)}>
          <rect x={1140} y={356} width={540} height={300} rx={16} fill={C.bg1} stroke={notes.color} strokeWidth={2} style={{ filter: `drop-shadow(0 0 18px ${notes.color}22)` }} />
          <rect x={1140} y={356} width={540} height={56} rx={16} fill={`${notes.color}18`} />
          <text x={1168} y={392} fontFamily={MONO} fontSize={22} fill={notes.color} fontWeight={700} letterSpacing={2}>{notes.head}</text>
        </g>
      </svg>
      <div style={{ position: 'absolute', left: 1168, top: 436, width: 490, opacity: appearAt(frame, 74, 18) }}>
        <div style={{ fontFamily: SANS, fontSize: 27, lineHeight: 1.45, color: C.ink }}>{notes.body}</div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 706, textAlign: 'center', opacity: reveal }} />
    </Stage>
  );
}
