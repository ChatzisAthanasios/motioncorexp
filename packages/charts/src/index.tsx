// @motioncore/charts — data-viz where geometry comes from d3-scale/d3-shape and ALL
// motion is a pure function of the frame (SPEC-EDITORIAL §3.4 / §C.2). No d3.transition,
// no d3.select-driven animation, no CSS @keyframes. Text is never scaled (§11).
import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame, useVideoConfig } from '@motioncore/core';
import { scaleLinear, scaleBand } from 'd3-scale';
import { line as d3line, area as d3area, curveMonotoneX } from 'd3-shape';

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
const easeOut = (t: number): number => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const FONT = 'Inter, Segoe UI, Helvetica, Arial, sans-serif';
const AXIS = 'rgba(255,255,255,0.5)';
const INK = '#e8ebff';

export interface Datum {
  label: string;
  value: number;
  color?: string;
}

const DEFAULT_COLORS = ['#6f4cff', '#23d5ab', '#5b8cff', '#ff6b9d', '#ffb454', '#7ce38b', '#b78cff', '#4fd1c5'];
const colorAt = (i: number, c?: string): string => c ?? DEFAULT_COLORS[i % DEFAULT_COLORS.length]!;

// ─── BigNumber ──────────────────────────────────────────────────────────────
export interface BigNumberProps {
  from?: number;
  to: number;
  /** Frames the count-up takes. Default 60. */
  durationInFrames?: number;
  at?: number;
  format?: (v: number) => string;
  label?: string;
  color?: string;
  fontSize?: number;
  style?: CSSProperties;
}

/**
 * A big animated takeaway number (SPEC-EDITORIAL §C.2) — extends v1's AnimatedCounter
 * with a formatter + label. Count-up eased (not linear), locale-aware via `format`.
 */
export function BigNumber({ from = 0, to, durationInFrames = 60, at = 0, format, label, color = '#fff', fontSize = 140, style }: BigNumberProps) {
  const frame = useCurrentFrame();
  const p = easeOut(clamp01((frame - at) / durationInFrames));
  const value = from + (to - from) * p;
  const text = format ? format(value) : Math.round(value).toLocaleString('en-US');
  return (
    <div style={{ fontFamily: FONT, textAlign: 'center', color, ...style }}>
      <div style={{ fontSize, fontWeight: 800, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{text}</div>
      {label && <div style={{ fontSize: Math.round(fontSize * 0.16), fontWeight: 600, opacity: 0.75, marginTop: 12, textTransform: 'uppercase', letterSpacing: 3 }}>{label}</div>}
    </div>
  );
}

// ─── Chart frame helper ───────────────────────────────────────────────────────
interface Box { width: number; height: number; margin: { top: number; right: number; bottom: number; left: number }; }
function useBox(width?: number, height?: number, margin?: Partial<Box['margin']>): Box {
  const cfg = useVideoConfig();
  return {
    width: width ?? Math.min(cfg.width, 960),
    height: height ?? Math.min(cfg.height, 540),
    margin: { top: 40, right: 40, bottom: 56, left: 64, ...margin },
  };
}

// ─── BarChart ───────────────────────────────────────────────────────────────
export interface BarChartProps {
  data: Datum[];
  width?: number;
  height?: number;
  at?: number;
  /** Frames each bar takes to grow. Default 18. */
  durationInFrames?: number;
  /** Frames between successive bars. Default 4. */
  stagger?: number;
  animateIn?: 'grow' | 'none';
  valueFormat?: (v: number) => string;
  style?: CSSProperties;
}

/** Vertical bar chart; bars grow from the axis by frame (SPEC-EDITORIAL §C.2). */
export function BarChart({ data, width, height, at = 0, durationInFrames = 18, stagger = 4, animateIn = 'grow', valueFormat, style }: BarChartProps) {
  const frame = useCurrentFrame();
  const box = useBox(width, height);
  const iw = box.width - box.margin.left - box.margin.right;
  const ih = box.height - box.margin.top - box.margin.bottom;
  const x = scaleBand<string>().domain(data.map((d) => d.label)).range([0, iw]).padding(0.28);
  const max = Math.max(1, ...data.map((d) => d.value));
  const y = scaleLinear().domain([0, max]).range([ih, 0]).nice();

  return (
    <svg viewBox={`0 0 ${box.width} ${box.height}`} style={{ fontFamily: FONT, ...style }} width={box.width} height={box.height}>
      <g transform={`translate(${box.margin.left},${box.margin.top})`}>
        {y.ticks(4).map((t, i) => (
          <g key={i} transform={`translate(0,${y(t)})`}>
            <line x1={0} x2={iw} stroke="rgba(255,255,255,0.08)" />
            <text x={-12} y={4} textAnchor="end" fill={AXIS} fontSize={13}>{t}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const p = animateIn === 'none' ? 1 : easeOut(clamp01((frame - at - i * stagger) / durationInFrames));
          const bh = (ih - y(d.value)) * p;
          const bx = x(d.label) ?? 0;
          return (
            <g key={d.label}>
              <rect x={bx} y={ih - bh} width={x.bandwidth()} height={bh} rx={6} fill={colorAt(i, d.color)} />
              <text x={bx + x.bandwidth() / 2} y={ih + 24} textAnchor="middle" fill={INK} fontSize={14} fontWeight={600}>{d.label}</text>
              <text x={bx + x.bandwidth() / 2} y={ih - bh - 8} textAnchor="middle" fill={INK} fontSize={14} fontWeight={700} opacity={p}>
                {valueFormat ? valueFormat(d.value) : d.value}
              </text>
            </g>
          );
        })}
      </g>
    </svg>
  );
}

// ─── LineChart / AreaChart ────────────────────────────────────────────────────
export interface SeriesPoint { x: number; y: number; }
export interface LineChartProps {
  data: SeriesPoint[];
  width?: number;
  height?: number;
  at?: number;
  durationInFrames?: number;
  color?: string;
  drawOn?: boolean;
  area?: boolean;
  style?: CSSProperties;
}

/** Line/area chart; the path draws on via stroke-dashoffset by frame (SPEC-EDITORIAL §C.2). */
export function LineChart({ data, width, height, at = 0, durationInFrames = 45, color = '#6f4cff', drawOn = true, area = false, style }: LineChartProps) {
  const frame = useCurrentFrame();
  const box = useBox(width, height);
  const iw = box.width - box.margin.left - box.margin.right;
  const ih = box.height - box.margin.top - box.margin.bottom;
  const xs = data.map((d) => d.x);
  const ys = data.map((d) => d.y);
  const x = scaleLinear().domain([Math.min(...xs), Math.max(...xs)]).range([0, iw]);
  const y = scaleLinear().domain([Math.min(0, ...ys), Math.max(...ys)]).range([ih, 0]).nice();
  const p = easeInOut(clamp01((frame - at) / durationInFrames));

  const lineGen = d3line<SeriesPoint>().x((d) => x(d.x)).y((d) => y(d.y)).curve(curveMonotoneX);
  const areaGen = d3area<SeriesPoint>().x((d) => x(d.x)).y0(ih).y1((d) => y(d.y)).curve(curveMonotoneX);
  const path = lineGen(data) ?? '';
  const areaPath = areaGen(data) ?? '';

  return (
    <svg viewBox={`0 0 ${box.width} ${box.height}`} style={{ fontFamily: FONT, ...style }} width={box.width} height={box.height}>
      <g transform={`translate(${box.margin.left},${box.margin.top})`}>
        {y.ticks(4).map((t, i) => (
          <line key={i} y1={y(t)} y2={y(t)} x1={0} x2={iw} stroke="rgba(255,255,255,0.08)" />
        ))}
        {area && <path d={areaPath} fill={color} opacity={0.18 * (drawOn ? p : 1)} />}
        <path
          d={path}
          fill="none"
          stroke={color}
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          strokeDasharray={1}
          strokeDashoffset={drawOn ? 1 - p : 0}
        />
      </g>
    </svg>
  );
}

/** Area chart — LineChart with the fill on. */
export function AreaChart(props: LineChartProps) {
  return <LineChart {...props} area />;
}

// ─── ComparisonBars ───────────────────────────────────────────────────────────
export interface ComparisonBarsProps {
  a: Datum;
  b: Datum;
  width?: number;
  height?: number;
  at?: number;
  durationInFrames?: number;
  valueFormat?: (v: number) => string;
  style?: CSSProperties;
}

/** Two horizontal bars compared head-to-head (SPEC-EDITORIAL §C.2). */
export function ComparisonBars({ a, b, width, height, at = 0, durationInFrames = 24, valueFormat, style }: ComparisonBarsProps) {
  const frame = useCurrentFrame();
  const box = useBox(width, height, { left: 120 });
  const iw = box.width - box.margin.left - box.margin.right;
  const rows = [a, b];
  const max = Math.max(1, a.value, b.value);
  const x = scaleLinear().domain([0, max]).range([0, iw]);
  const rowH = 64;
  const p = easeOut(clamp01((frame - at) / durationInFrames));

  return (
    <svg viewBox={`0 0 ${box.width} ${box.height}`} style={{ fontFamily: FONT, ...style }} width={box.width} height={box.height}>
      <g transform={`translate(${box.margin.left},${box.margin.top})`}>
        {rows.map((d, i) => (
          <g key={d.label} transform={`translate(0,${i * (rowH + 28)})`}>
            <text x={-16} y={rowH / 2 + 6} textAnchor="end" fill={INK} fontSize={20} fontWeight={700}>{d.label}</text>
            <rect x={0} y={0} width={x(d.value) * p} height={rowH} rx={10} fill={colorAt(i, d.color)} />
            <text x={x(d.value) * p + 12} y={rowH / 2 + 6} fill={INK} fontSize={20} fontWeight={800} opacity={p}>
              {valueFormat ? valueFormat(d.value) : d.value}
            </text>
          </g>
        ))}
      </g>
    </svg>
  );
}

// ─── BarChartRace ─────────────────────────────────────────────────────────────
export interface RaceRow { [key: string]: string | number; }
export interface BarChartRaceProps {
  data: RaceRow[];
  /** Key holding the date/step (rows are grouped + ordered by it). */
  dateKey: string;
  /** Key holding the entity name. */
  nameKey: string;
  /** Key holding the numeric value. */
  valueKey: string;
  topN?: number;
  width?: number;
  height?: number;
  /** Frames per date step. Default 30. */
  framesPerStep?: number;
  at?: number;
  valueFormat?: (v: number) => string;
  style?: CSSProperties;
}

/**
 * Bar-chart race (SPEC-EDITORIAL §C.2): interpolates each entity's value AND rank
 * between date-keyed snapshots, so bars smoothly overtake each other. Frame-driven.
 */
export function BarChartRace({ data, dateKey, nameKey, valueKey, topN = 10, width, height, framesPerStep = 30, at = 0, valueFormat, style }: BarChartRaceProps) {
  const frame = useCurrentFrame();
  const box = useBox(width, height, { left: 160, right: 120 });
  const iw = box.width - box.margin.left - box.margin.right;
  const ih = box.height - box.margin.top - box.margin.bottom;

  // Group snapshots by date (stable order of first appearance).
  const dates: Array<string | number> = [];
  const byDate = new Map<string | number, Map<string, number>>();
  for (const row of data) {
    const d = row[dateKey] as string | number;
    const name = String(row[nameKey]);
    const val = Number(row[valueKey]);
    if (!byDate.has(d)) {
      byDate.set(d, new Map());
      dates.push(d);
    }
    byDate.get(d)!.set(name, val);
  }
  const names = Array.from(new Set(data.map((r) => String(r[nameKey]))));

  const local = Math.max(0, frame - at);
  const stepF = local / framesPerStep;
  const i0 = Math.min(dates.length - 1, Math.floor(stepF));
  const i1 = Math.min(dates.length - 1, i0 + 1);
  const t = easeInOut(clamp01(stepF - i0));

  const valueOf = (di: number, name: string): number => byDate.get(dates[di]!)?.get(name) ?? 0;
  const current = names.map((name) => ({ name, value: valueOf(i0, name) + (valueOf(i1, name) - valueOf(i0, name)) * t }));

  // Interpolate RANK too (rank-position tweening).
  const rankOf = (di: number): Map<string, number> => {
    const sorted = [...names].sort((a, b) => valueOf(di, b) - valueOf(di, a));
    const m = new Map<string, number>();
    sorted.forEach((n, r) => m.set(n, r));
    return m;
  };
  const r0 = rankOf(i0);
  const r1 = rankOf(i1);
  const withRank = current
    .map((c) => ({ ...c, rank: (r0.get(c.name) ?? 0) + ((r1.get(c.name) ?? 0) - (r0.get(c.name) ?? 0)) * t }))
    .filter((c) => c.rank < topN + 0.999)
    .sort((a, b) => a.rank - b.rank);

  const max = Math.max(1, ...current.map((c) => c.value));
  const x = scaleLinear().domain([0, max]).range([0, iw]);
  const rowH = ih / topN;

  return (
    <svg viewBox={`0 0 ${box.width} ${box.height}`} style={{ fontFamily: FONT, ...style }} width={box.width} height={box.height}>
      <g transform={`translate(${box.margin.left},${box.margin.top})`}>
        {withRank.map((c, idx) => {
          const bw = x(c.value);
          const barH = rowH * 0.78;
          const color = DEFAULT_COLORS[names.indexOf(c.name) % DEFAULT_COLORS.length]!;
          return (
            <g key={c.name} transform={`translate(0,${c.rank * rowH})`}>
              <rect x={0} y={0} width={Math.max(0, bw)} height={barH} rx={6} fill={color} opacity={idx < topN ? 1 : 0} />
              <text x={-12} y={barH / 2 + 5} textAnchor="end" fill={INK} fontSize={16} fontWeight={700}>{c.name}</text>
              <text x={bw + 10} y={barH / 2 + 5} fill={INK} fontSize={16} fontWeight={700} style={{ fontVariantNumeric: 'tabular-nums' }}>
                {valueFormat ? valueFormat(c.value) : Math.round(c.value)}
              </text>
            </g>
          );
        })}
        <text x={iw} y={ih + 4} textAnchor="end" fill={AXIS} fontSize={40} fontWeight={800} opacity={0.5}>
          {String(dates[i0])}
        </text>
      </g>
    </svg>
  );
}

// ─── Timeline ─────────────────────────────────────────────────────────────────
export interface TimelineEvent { at: number; label: string; }
export interface TimelineProps {
  events: TimelineEvent[];
  width?: number;
  height?: number;
  from?: number;
  durationInFrames?: number;
  color?: string;
  style?: CSSProperties;
}

/** A horizontal timeline whose events reveal in sequence (SPEC-EDITORIAL §C.2). */
export function Timeline({ events, width, height, from = 0, durationInFrames = 90, color = '#6f4cff', style }: TimelineProps) {
  const frame = useCurrentFrame();
  const box = useBox(width, height ?? 220);
  const iw = box.width - box.margin.left - box.margin.right;
  const p = clamp01((frame - from) / durationInFrames);
  const cy = 60;

  return (
    <svg viewBox={`0 0 ${box.width} ${box.height}`} style={{ fontFamily: FONT, ...style }} width={box.width} height={box.height}>
      <g transform={`translate(${box.margin.left},${box.margin.top})`}>
        <line x1={0} y1={cy} x2={iw} y2={cy} stroke="rgba(255,255,255,0.2)" strokeWidth={3} />
        <line x1={0} y1={cy} x2={iw * p} y2={cy} stroke={color} strokeWidth={3} />
        {events.map((e, i) => {
          const ex = (i / Math.max(1, events.length - 1)) * iw;
          const shown = p >= i / Math.max(1, events.length - 1);
          const op = shown ? 1 : 0.2;
          return (
            <g key={i} transform={`translate(${ex},0)`} opacity={op}>
              <circle cx={0} cy={cy} r={8} fill={shown ? color : 'rgba(255,255,255,0.3)'} />
              <text x={0} y={cy - 20} textAnchor="middle" fill={INK} fontSize={16} fontWeight={700}>{e.label}</text>
            </g>
          );
        })}
      </g>
    </svg>
  );
}

export type { ReactNode };
