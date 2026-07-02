// @motioncore/maps — editorial maps (SPEC-EDITORIAL §C.1). The default backend is
// d3-geo → SVG, which is trivially deterministic (pure props → SVG). The camera is
// driven purely by the frame. Geometry is supplied by the caller (inline `features`
// or a `src` GeoJSON/TopoJSON loaded via delayRender) so nothing is fetched implicitly.
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, Children, isValidElement } from 'react';
import type { CSSProperties, ReactNode, ReactElement } from 'react';
import { useCurrentFrame, delayRender, continueRender, isRendering } from '@motioncore/core';
import { geoMercator, geoNaturalEarth1, geoEqualEarth, geoAlbersUsa, geoPath, type GeoProjection } from 'd3-geo';
import { scaleSequential } from 'd3-scale';
import { feature } from 'topojson-client';

type FeatureCollection = { type: 'FeatureCollection'; features: GeoFeature[] };
type GeoFeature = { type: 'Feature'; id?: string | number; properties?: Record<string, unknown>; geometry: unknown };

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
const smoothstep = (t: number): number => t * t * (3 - 2 * t);

interface MapCtx {
  project: (lnglat: [number, number]) => [number, number] | null;
  pathOf: (feature: unknown) => string;
  width: number;
  height: number;
  features: GeoFeature[];
}
const MapContext = createContext<MapCtx | null>(null);
const useMap = (): MapCtx => {
  const c = useContext(MapContext);
  if (!c) throw new Error('This map component must be used inside <GeoMap>.');
  return c;
};

const PROJECTIONS: Record<string, () => GeoProjection> = {
  mercator: geoMercator,
  naturalEarth: geoNaturalEarth1,
  equalEarth: geoEqualEarth,
  albersUsa: geoAlbersUsa,
};

export interface MapCameraKeyframe {
  at: number;
  /** Center [lng, lat] the camera points at. */
  center?: [number, number];
  /** Zoom factor relative to the fitted view (1 = fit). */
  zoom?: number;
}

export interface MapCameraProps {
  keyframes: MapCameraKeyframe[];
}
/** Declares camera keyframes; <GeoMap> reads them to drive the projection by frame. */
export function MapCamera(_props: MapCameraProps): null {
  return null;
}
(MapCamera as unknown as Record<string, string>).__mcRole = 'map-camera';

function sampleCamera(keyframes: MapCameraKeyframe[], frame: number): { center?: [number, number]; zoom: number } {
  if (keyframes.length === 0) return { zoom: 1 };
  const ks = [...keyframes].sort((a, b) => a.at - b.at);
  if (frame <= ks[0]!.at) return { center: ks[0]!.center, zoom: ks[0]!.zoom ?? 1 };
  const last = ks[ks.length - 1]!;
  if (frame >= last.at) return { center: last.center, zoom: last.zoom ?? 1 };
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i]!;
    const b = ks[i + 1]!;
    if (frame >= a.at && frame <= b.at) {
      const t = smoothstep((frame - a.at) / (b.at - a.at || 1));
      const za = a.zoom ?? 1;
      const zb = b.zoom ?? 1;
      const ca = a.center;
      const cb = b.center;
      const center = ca && cb ? ([ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t] as [number, number]) : (cb ?? ca);
      return { center, zoom: za + (zb - za) * t };
    }
  }
  return { zoom: 1 };
}

export interface GeoMapProps {
  projection?: keyof typeof PROJECTIONS;
  /** Inline GeoJSON FeatureCollection. */
  features?: FeatureCollection;
  /** URL (staticFile) to a GeoJSON or TopoJSON to load via delayRender. */
  src?: string;
  /** TopoJSON object name (when `src`/`topology` is a TopoJSON). */
  topojsonObject?: string;
  width?: number;
  height?: number;
  /** Backend. 'svg' (default, deterministic) is the only one built in; 'mapbox' is a documented opt-in. */
  backend?: 'svg';
  style?: CSSProperties;
  children?: ReactNode;
}

/**
 * A map (SPEC-EDITORIAL §C.1). d3-geo SVG backend by default — deterministic and cheap.
 * Fit the projection to the geometry, optionally drive a <MapCamera> by frame, and place
 * <Choropleth>/<Route>/<Pin>/<GeoHighlight> children.
 *
 * @example
 *   <GeoMap projection="mercator" features={world}>
 *     <Choropleth data={byCountry} />
 *     <Route from={[2.35,48.85]} to={[-74,40.7]} arc drawOn={{ from: 0, frames: 45 }} />
 *   </GeoMap>
 */
export function GeoMap({ projection = 'mercator', features, src, topojsonObject, width = 1280, height = 720, style, children }: GeoMapProps) {
  const frame = useCurrentFrame();
  const [loaded, setLoaded] = useState<FeatureCollection | null>(features ?? null);
  const handleRef = useRef<number | undefined>(undefined);

  useLayoutEffect(() => {
    if (features || !src) {
      if (features) setLoaded(features);
      return;
    }
    if (isRendering()) handleRef.current = delayRender(`geomap: ${src}`, { timeoutInMilliseconds: 30_000 });
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(src);
        const json = (await res.json()) as unknown;
        const fc = normalizeGeo(json, topojsonObject);
        if (!cancelled) setLoaded(fc);
      } catch {
        if (!cancelled) setLoaded({ type: 'FeatureCollection', features: [] });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [src, features, topojsonObject]);

  useEffect(() => {
    if (loaded !== null && handleRef.current !== undefined) {
      continueRender(handleRef.current);
      handleRef.current = undefined;
    }
  });

  // Find a <MapCamera> child's keyframes.
  const cameraKeyframes: MapCameraKeyframe[] = [];
  Children.forEach(children, (child) => {
    if (isValidElement(child) && (child.type as unknown as Record<string, string>)?.__mcRole === 'map-camera') {
      cameraKeyframes.push(...((child.props as MapCameraProps).keyframes ?? []));
    }
  });

  const ctx = useMemo<MapCtx>(() => {
    const fc = loaded ?? { type: 'FeatureCollection', features: [] };
    const proj = (PROJECTIONS[projection] ?? geoMercator)();
    if (fc.features.length > 0) {
      try {
        proj.fitSize([width, height], fc as never);
      } catch {
        /* projection can't fit (e.g. albersUsa on world) — leave default */
      }
    }
    const cam = sampleCamera(cameraKeyframes, frame);
    if (cam.center) {
      const baseScale = proj.scale();
      proj.scale(baseScale * (cam.zoom || 1));
      const [cx, cy] = proj(cam.center) ?? [width / 2, height / 2];
      proj.translate([proj.translate()[0] + (width / 2 - cx), proj.translate()[1] + (height / 2 - cy)]);
    } else if (cam.zoom && cam.zoom !== 1) {
      proj.scale(proj.scale() * cam.zoom);
    }
    const path = geoPath(proj);
    return {
      project: (ll) => proj(ll) ?? null,
      pathOf: (f) => path(f as never) ?? '',
      width,
      height,
      features: fc.features,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, projection, width, height, frame, JSON.stringify(cameraKeyframes)]);

  return (
    <MapContext.Provider value={ctx}>
      <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} style={style}>
        <g>
          {ctx.features.map((f, i) => (
            <path key={i} d={ctx.pathOf(f)} fill="#182042" stroke="#2b3a6b" strokeWidth={0.6} />
          ))}
        </g>
        {children}
      </svg>
    </MapContext.Provider>
  );
}

function normalizeGeo(json: unknown, objectName?: string): FeatureCollection {
  const j = json as Record<string, unknown>;
  if (j?.type === 'FeatureCollection') return json as FeatureCollection;
  if (j?.type === 'Topology' && j.objects) {
    const objects = j.objects as Record<string, unknown>;
    const name = objectName ?? Object.keys(objects)[0]!;
    return feature(json as never, objects[name] as never) as unknown as FeatureCollection;
  }
  return { type: 'FeatureCollection', features: [] };
}

// ─── Choropleth ───────────────────────────────────────────────────────────────
export interface ChoroplethProps {
  /** Value per feature id. */
  data: Record<string, number>;
  /** Which feature property/id to key on. Default: feature.id. */
  idKey?: string;
  /** [low, high] colors. Default deep→bright accent. */
  colors?: [string, string];
  at?: number;
  durationInFrames?: number;
}

/** Fills each region by its data value; fades in by frame (SPEC-EDITORIAL §C.1). */
export function Choropleth({ data, idKey, colors = ['#14203f', '#6f4cff'], at = 0, durationInFrames = 20 }: ChoroplethProps) {
  const map = useMap();
  const frame = useCurrentFrame();
  const values = Object.values(data);
  const max = Math.max(1, ...values);
  const color = scaleSequential<string>((t) => interpolateHex(colors[0], colors[1], t)).domain([0, max]);
  const p = clamp01((frame - at) / durationInFrames);

  return (
    <g>
      {map.features.map((f, i) => {
        const id = String(idKey ? (f.properties?.[idKey] as string) : f.id);
        const v = data[id];
        if (v === undefined) return null;
        return <path key={i} d={map.pathOf(f)} fill={color(v)} opacity={p} stroke="#0b1024" strokeWidth={0.4} />;
      })}
    </g>
  );
}

// ─── GeoHighlight ─────────────────────────────────────────────────────────────
export interface GeoHighlightProps {
  geo: string;
  idKey?: string;
  color?: string;
  at?: number;
  durationInFrames?: number;
}

/** Highlights one region on a cue (SPEC-EDITORIAL §C.1). */
export function GeoHighlight({ geo, idKey, color = '#23d5ab', at = 0, durationInFrames = 14 }: GeoHighlightProps) {
  const map = useMap();
  const frame = useCurrentFrame();
  const p = smoothstep(clamp01((frame - at) / durationInFrames));
  const f = map.features.find((ff) => String(idKey ? ff.properties?.[idKey] : ff.id) === geo);
  if (!f) return null;
  return <path d={map.pathOf(f)} fill={color} opacity={0.85 * p} stroke={color} strokeWidth={1.5} />;
}

// ─── Route ────────────────────────────────────────────────────────────────────
export type RouteMarker = 'dot' | 'arrow' | 'plane';

export interface RouteProps {
  from: [number, number];
  to: [number, number];
  arc?: boolean;
  color?: string;
  strokeWidth?: number;
  drawOn?: { from: number; frames: number };
  /**
   * A marker riding the draw-on head — the plane/ship/dot at the tip of the growing
   * line (the RealLifeLore/Wendover signature). Built-ins point along the travel
   * direction; pass a ReactNode for a custom glyph (drawn facing +x, it is rotated
   * to the path tangent for you). The marker rests at the destination when done.
   */
  marker?: RouteMarker | ReactNode;
  /** Marker size in px. Default: strokeWidth * 4. */
  markerSize?: number;
}

/**
 * Point + travel angle at normalized arc length `p` ∈ [0,1] along the route. The
 * route is a straight line or one quadratic Bézier, sampled uniformly and
 * re-parameterized by cumulative length so the marker stays glued to the
 * stroke-dash head (dash progress is arc-length-based via pathLength={1}, while
 * raw Bézier t is not). Closed form — no DOM measurement, chunk-deterministic.
 */
function pointAtRouteLength(
  a: [number, number],
  b: [number, number],
  ctrl: [number, number] | null,
  p: number,
): { x: number; y: number; angle: number } {
  const at = (t: number): [number, number] => {
    if (!ctrl) return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const u = 1 - t;
    return [u * u * a[0] + 2 * u * t * ctrl[0] + t * t * b[0], u * u * a[1] + 2 * u * t * ctrl[1] + t * t * b[1]];
  };
  const tangentAt = (t: number): [number, number] => {
    if (!ctrl) return [b[0] - a[0], b[1] - a[1]];
    return [2 * (1 - t) * (ctrl[0] - a[0]) + 2 * t * (b[0] - ctrl[0]), 2 * (1 - t) * (ctrl[1] - a[1]) + 2 * t * (b[1] - ctrl[1])];
  };

  const N = 64;
  const cum = new Array<number>(N + 1);
  cum[0] = 0;
  let prev = at(0);
  for (let i = 1; i <= N; i++) {
    const pt = at(i / N);
    cum[i] = cum[i - 1]! + Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
    prev = pt;
  }
  const target = clamp01(p) * cum[N]!;
  let i = 1;
  while (i < N && cum[i]! < target) i++;
  const seg = cum[i]! - cum[i - 1]! || 1;
  const t = (i - 1 + (target - cum[i - 1]!) / seg) / N;

  const [x, y] = at(t);
  const [dx, dy] = tangentAt(t);
  return { x, y, angle: (Math.atan2(dy, dx) * 180) / Math.PI };
}

const MARKER_PATHS: Record<RouteMarker, (s: number) => ReactNode> = {
  dot: (s) => <circle r={s * 0.6} fill="currentColor" stroke="#fff" strokeWidth={1.5} />,
  arrow: (s) => <path d={`M${s},0 L${-0.7 * s},${0.6 * s} L${-0.4 * s},0 L${-0.7 * s},${-0.6 * s} Z`} fill="currentColor" />,
  plane: (s) => <path d={`M${s},0 L${-s},${0.7 * s} L${-0.45 * s},0 L${-s},${-0.7 * s} Z`} fill="currentColor" stroke="#fff" strokeWidth={1} strokeLinejoin="round" />,
};

/** A route between two lng/lat points that draws on via stroke-dashoffset (SPEC-EDITORIAL §C.1). */
export function Route({ from, to, arc = true, color = '#ffb454', strokeWidth = 3, drawOn, marker, markerSize }: RouteProps) {
  const map = useMap();
  const frame = useCurrentFrame();
  const a = map.project(from);
  const b = map.project(to);
  if (!a || !b) return null;

  const ctrl: [number, number] | null = arc
    ? [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.28]
    : null;
  const d = ctrl ? `M${a[0]},${a[1]} Q${ctrl[0]},${ctrl[1]} ${b[0]},${b[1]}` : `M${a[0]},${a[1]} L${b[0]},${b[1]}`;
  const p = drawOn ? clamp01((frame - drawOn.from) / drawOn.frames) : 1;

  const head = marker && p > 0 ? pointAtRouteLength(a, b, ctrl, p) : null;
  const s = markerSize ?? strokeWidth * 4;

  return (
    <g>
      <path d={d} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - p} />
      {p >= 1 && !marker && <circle cx={b[0]} cy={b[1]} r={strokeWidth + 1} fill={color} />}
      {head && (
        <g transform={`translate(${head.x},${head.y}) rotate(${head.angle})`} color={color}>
          {typeof marker === 'string' && marker in MARKER_PATHS ? MARKER_PATHS[marker as RouteMarker](s) : marker}
        </g>
      )}
    </g>
  );
}

// ─── Pin ──────────────────────────────────────────────────────────────────────
export interface PinProps {
  lnglat: [number, number];
  label?: string;
  color?: string;
  at?: number;
}

/** A labelled map pin that drops in on a cue (SPEC-EDITORIAL §C.1). */
export function Pin({ lnglat, label, color = '#ff6b9d', at = 0 }: PinProps) {
  const map = useMap();
  const frame = useCurrentFrame();
  const pt = map.project(lnglat);
  if (!pt) return null;
  const p = smoothstep(clamp01((frame - at) / 12));
  const drop = (1 - p) * 18;
  return (
    <g transform={`translate(${pt[0]},${pt[1] - drop})`} opacity={p}>
      <circle cx={0} cy={0} r={6} fill={color} stroke="#fff" strokeWidth={1.5} />
      {label && (
        <text x={0} y={-14} textAnchor="middle" fill="#fff" fontSize={16} fontWeight={700} fontFamily="Inter, sans-serif" style={{ paintOrder: 'stroke' }} stroke="#0b1024" strokeWidth={3}>
          {label}
        </text>
      )}
    </g>
  );
}

function interpolateHex(a: string, b: string, t: number): string {
  const pa = hex(a);
  const pb = hex(b);
  const c = (i: number): number => Math.round(pa[i]! + (pb[i]! - pa[i]!) * clamp01(t));
  return `rgb(${c(0)}, ${c(1)}, ${c(2)})`;
}
function hex(h: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim());
  if (!m) return [20, 32, 63];
  const s = m[1]!;
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}
