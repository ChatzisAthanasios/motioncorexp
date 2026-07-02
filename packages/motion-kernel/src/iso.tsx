import { createContext, useContext } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame } from '@motioncore/core';
import { tokens } from './tokens';

/**
 * Isometric grid kit (Tier 3) — the Kurzgesagt/PolyMatter diorama vocabulary:
 * a 2:1 dimetric grid, extruded boxes with three-face shading, and tiles you can
 * park any sprite on. All closed-form projection math + SVG polygons; nothing is
 * measured from the DOM, so every frame is chunk-deterministic.
 *
 * Projection (tile = on-screen width of one cell diamond):
 *   screenX = (x − y) · tile/2
 *   screenY = (x + y) · tile/4 − z
 */

export interface IsoGridState {
  /** On-screen width of one cell diamond, in px. */
  tile: number;
  /** Screen position of cell (0,0)'s corner inside the <IsoGrid> box. */
  originX: number;
  originY: number;
}

const IsoContext = createContext<IsoGridState | null>(null);

function useIso(component: string): IsoGridState {
  const ctx = useContext(IsoContext);
  if (!ctx) throw new Error(`<${component}> must be used inside an <IsoGrid>.`);
  return ctx;
}

/** Project iso cell coords (x, y in cells; z in px of elevation) to screen px. */
export function isoProject(x: number, y: number, z: number, tile: number): { left: number; top: number } {
  return { left: ((x - y) * tile) / 2, top: ((x + y) * tile) / 4 - z };
}

// ─── Color helpers (shading derives every face from one base color) ───────────
function hexToRgb(h: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim());
  if (!m) return [111, 76, 255];
  const s = m[1]!;
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}

/** amt > 0 lightens toward white, amt < 0 darkens toward black. */
export function shade(color: string, amt: number): string {
  const [r, g, b] = hexToRgb(color);
  const f = (c: number): number => Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt));
  return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
}

// ─── IsoGrid ──────────────────────────────────────────────────────────────────
export interface IsoGridProps {
  /** On-screen width of one cell diamond, in px. Default 96. */
  tile?: number;
  /** Where cell (0,0) sits inside this box, as px or % strings. Default center. */
  origin?: [number | string, number | string];
  children: ReactNode;
  style?: CSSProperties;
}

/**
 * The diorama stage. Children address the world in CELL coordinates via
 * <IsoTile>/<IsoBox>/<IsoFloor>. Paint order follows document order — emit
 * far rows (small x+y) first, exactly like any 2D iso engine.
 *
 *   <IsoGrid tile={110}>
 *     <IsoFloor cols={6} rows={6} />
 *     <IsoBox at={[2, 3]} h={80} color="#6f4cff" />
 *     <IsoTile at={[4, 1]}><Sprite /></IsoTile>
 *   </IsoGrid>
 */
export function IsoGrid({ tile = 96, origin, children, style }: IsoGridProps) {
  const [ox, oy] = origin ?? ['50%', '50%'];
  const px = (v: number | string): string => (typeof v === 'number' ? `${v}px` : v);
  return (
    <div style={{ position: 'absolute', inset: 0, ...style }}>
      <div style={{ position: 'absolute', left: px(ox), top: px(oy), width: 0, height: 0 }}>
        <IsoContext.Provider value={{ tile, originX: 0, originY: 0 }}>{children}</IsoContext.Provider>
      </div>
    </div>
  );
}

// ─── IsoTile ──────────────────────────────────────────────────────────────────
export interface IsoTileProps {
  /** Cell coordinates [x, y]; fractions are fine (an actor mid-walk). */
  at: [number, number];
  /** Elevation in px (screen-up). Default 0. */
  z?: number;
  children: ReactNode;
  style?: CSSProperties;
}

/**
 * Anchors children at a cell. The anchor is the cell's diamond CENTER; children
 * are laid out from that point (position them with margins/transform-translate —
 * a sprite usually wants translate(-50%, -100%) to stand on the tile).
 */
export function IsoTile({ at, z = 0, children, style }: IsoTileProps) {
  const { tile } = useIso('IsoTile');
  const p = isoProject(at[0] + 0.5, at[1] + 0.5, z, tile);
  return (
    <div style={{ position: 'absolute', left: p.left, top: p.top, width: 0, height: 0, ...style }}>
      {children}
    </div>
  );
}

// ─── IsoFloor ─────────────────────────────────────────────────────────────────
export interface IsoFloorProps {
  cols?: number;
  rows?: number;
  /** Tile fill; a subtle checker is derived from it. */
  color?: string;
  /** Stroke color of the grid lines. Default: a darker shade of `color`. */
  lineColor?: string;
  /** Frame the reveal starts. Default 0 (fully shown). */
  at?: number;
  /** Frames of the ripple reveal (tiles fade in by distance from origin). Default 0 = instant. */
  revealFrames?: number;
  style?: CSSProperties;
}

/** The ground plane: cols × rows diamonds with a soft checker and optional ripple reveal. */
export function IsoFloor({ cols = 6, rows = 6, color = '#1b2447', lineColor, at = 0, revealFrames = 0, style }: IsoFloorProps) {
  const { tile } = useIso('IsoFloor');
  const frame = useCurrentFrame();
  const stroke = lineColor ?? shade(color, -0.35);
  const hw = tile / 2;
  const hh = tile / 4;

  const tiles: ReactNode[] = [];
  for (let s = 0; s <= cols + rows - 2; s++) {
    // Diagonal sweep keeps document order back-to-front.
    for (let x = 0; x < cols; x++) {
      const y = s - x;
      if (y < 0 || y >= rows) continue;
      const c = isoProject(x + 0.5, y + 0.5, 0, tile);
      let opacity = 1;
      if (revealFrames > 0) {
        const dist = (x + y) / Math.max(1, cols + rows - 2);
        const p = (frame - at - dist * revealFrames * 0.6) / (revealFrames * 0.4);
        opacity = Math.min(1, Math.max(0, p));
        if (opacity === 0) continue;
      }
      tiles.push(
        <polygon
          key={`${x},${y}`}
          points={`${c.left},${c.top - hh} ${c.left + hw},${c.top} ${c.left},${c.top + hh} ${c.left - hw},${c.top}`}
          fill={(x + y) % 2 === 0 ? color : shade(color, 0.06)}
          stroke={stroke}
          strokeWidth={1}
          opacity={opacity}
        />,
      );
    }
  }

  return (
    <svg width={1} height={1} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', ...style }} aria-hidden>
      {tiles}
    </svg>
  );
}

// ─── IsoBox ───────────────────────────────────────────────────────────────────
export interface IsoBoxProps {
  /** Cell the box's origin corner sits on. */
  at: [number, number];
  /** Footprint in cells. Default 1×1. */
  w?: number;
  d?: number;
  /** Extrusion height in px. Default: tile/2. */
  h?: number;
  /** Elevation of the base above the floor, in px (hops/floats). Default 0. */
  z?: number;
  /** Base color; top/left/right faces are shaded from it. */
  color?: string;
  /** Frame the box starts rising out of the floor. Default: none (full height always). */
  riseAt?: number;
  /** Frames the rise takes. Default 14. */
  riseFrames?: number;
  style?: CSSProperties;
  children?: ReactNode;
}

const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;

/**
 * An extruded building block with the classic three-face iso shading, optionally
 * growing out of the floor on `riseAt` (extrusion is recomputed per frame — real
 * geometry, no CSS scale, so it is text-rule-safe by construction). Children are
 * anchored at the CENTER of the top face (put labels/icons there).
 */
export function IsoBox({ at, w = 1, d = 1, h, z = 0, color = tokens.palette.accent, riseAt, riseFrames = 14, style, children }: IsoBoxProps) {
  const { tile } = useIso('IsoBox');
  const frame = useCurrentFrame();
  const fullH = h ?? tile / 2;

  let height = fullH;
  if (riseAt !== undefined) {
    const p = Math.min(1, Math.max(0, (frame - riseAt) / Math.max(1, riseFrames)));
    if (p === 0) return null;
    height = fullH * easeOutCubic(p);
  }

  const [x, y] = at;
  const g = (cx: number, cy: number): { left: number; top: number } => isoProject(cx, cy, z, tile);
  const A = g(x, y); // back corner
  const B = g(x + w, y); // right corner
  const C = g(x + w, y + d); // front corner
  const D = g(x, y + d); // left corner
  const up = (p: { left: number; top: number }): { left: number; top: number } => ({ left: p.left, top: p.top - height });
  const At = up(A);
  const Bt = up(B);
  const Ct = up(C);
  const Dt = up(D);
  const pt = (p: { left: number; top: number }): string => `${p.left},${p.top}`;

  const topCenter = isoProject(x + w / 2, y + d / 2, z + height, tile);

  return (
    <>
      <svg width={1} height={1} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', ...style }} aria-hidden>
        {/* right face (B→C edge) */}
        <polygon points={`${pt(Bt)} ${pt(Ct)} ${pt(C)} ${pt(B)}`} fill={shade(color, -0.14)} />
        {/* left face (D→C edge) */}
        <polygon points={`${pt(Dt)} ${pt(Ct)} ${pt(C)} ${pt(D)}`} fill={shade(color, -0.34)} />
        {/* top face */}
        <polygon points={`${pt(At)} ${pt(Bt)} ${pt(Ct)} ${pt(Dt)}`} fill={shade(color, 0.18)} />
      </svg>
      {children && (
        <div style={{ position: 'absolute', left: topCenter.left, top: topCenter.top, width: 0, height: 0 }}>{children}</div>
      )}
    </>
  );
}
