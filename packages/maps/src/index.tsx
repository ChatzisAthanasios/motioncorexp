// @motioncore/maps — editorial maps (SPEC-EDITORIAL §C.1). The default backend is
// d3-geo → SVG, which is trivially deterministic (pure props → SVG). The camera
// (center/zoom/rotate — the rotating globe) and the projectionMorph globe-unroll are
// driven purely by the frame. Geometry is supplied by the caller (inline `features`
// or a `src` GeoJSON/TopoJSON loaded via delayRender) so nothing is fetched implicitly.
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, Children, isValidElement } from 'react';
import type { CSSProperties, ReactNode, ReactElement } from 'react';
import { useCurrentFrame, delayRender, continueRender, isRendering } from '@motioncore/core';
import {
  geoMercator,
  geoNaturalEarth1,
  geoEqualEarth,
  geoAlbersUsa,
  geoOrthographic,
  geoPath,
  geoProjection,
  geoRotation,
  geoMercatorRaw,
  geoNaturalEarth1Raw,
  geoEqualEarthRaw,
  geoOrthographicRaw,
  type GeoProjection,
  type GeoRawProjection,
} from 'd3-geo';
import { scaleSequential } from 'd3-scale';
import { feature } from 'topojson-client';

export type FeatureCollection = { type: 'FeatureCollection'; features: GeoFeature[] };
export type GeoFeature = { type: 'Feature'; id?: string | number; properties?: Record<string, unknown>; geometry: unknown };

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
const smoothstep = (t: number): number => t * t * (3 - 2 * t);
/** Stable path-number formatter: 3 decimals, `-0` normalized, byte-identical everywhere. */
const fmtN = (v: number): string => {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? '0' : String(r);
};

/** Live map context: projection, path builder, pixel size, loaded features. */
export interface MapCtx {
  project: (lnglat: [number, number]) => [number, number] | null;
  pathOf: (feature: unknown) => string;
  width: number;
  height: number;
  features: GeoFeature[];
}
const MapContext = createContext<MapCtx | null>(null);
/**
 * Access the live map context inside <GeoMap> — `project` turns [lng, lat] into
 * pixels (null off-projection, e.g. the back hemisphere on 'orthographic'), `pathOf`
 * turns a GeoJSON feature into an SVG `d`. The hook for user-land overlays.
 */
export const useMap = (): MapCtx => {
  const c = useContext(MapContext);
  if (!c) throw new Error('This map component must be used inside <GeoMap>.');
  return c;
};

const PROJECTIONS: Record<string, () => GeoProjection> = {
  mercator: geoMercator,
  naturalEarth: geoNaturalEarth1,
  equalEarth: geoEqualEarth,
  albersUsa: geoAlbersUsa,
  orthographic: () => geoOrthographic().clipAngle(90),
};

// ─── projectionMorph ──────────────────────────────────────────────────────────
/** Projections that can morph (raw-backed; albersUsa is composite and cannot). */
export type MorphableProjection = 'mercator' | 'naturalEarth' | 'equalEarth' | 'orthographic';

// d3-geo exports the raw projections as plain (lambda, phi) → [x, y] functions at
// runtime; @types/d3-geo mistypes them as zero-arg factories, hence the casts.
const RAW_PROJECTIONS: Record<MorphableProjection, GeoRawProjection> = {
  mercator: geoMercatorRaw as unknown as GeoRawProjection,
  naturalEarth: geoNaturalEarth1Raw as unknown as GeoRawProjection,
  equalEarth: geoEqualEarthRaw as unknown as GeoRawProjection,
  orthographic: geoOrthographicRaw as unknown as GeoRawProjection,
};

export interface ProjectionMorphSpec {
  /** Projection rendered at the start of the morph. */
  from: MorphableProjection;
  /** Projection rendered at the end of the morph. */
  to: MorphableProjection;
  /** Frame the morph starts (Sequence-relative). */
  at: number;
  /** Morph length in frames. */
  durationInFrames: number;
}

/**
 * Interpolated-raw projection (the Jason-Davies technique): lerp the two raw
 * point transforms, wrap with geoProjection, and interpolate clipAngle between the
 * endpoints (90 for orthographic, 179.9 ≈ antimeridian for planar) so the globe
 * unrolls cleanly. At t<=0 / t>=1 the real factory-built end projections are
 * returned, so rest frames are byte-identical to plain `projection` output.
 * Pure math per frame — chunk-deterministic.
 */
function morphProjection(spec: ProjectionMorphSpec, frame: number): GeoProjection {
  const rawTable = RAW_PROJECTIONS as Partial<Record<string, GeoRawProjection>>;
  const fromRaw = rawTable[spec.from];
  const toRaw = rawTable[spec.to];
  if (!fromRaw || !toRaw) {
    const bad = String(!fromRaw ? spec.from : spec.to);
    throw new Error(
      `GeoMap: projectionMorph does not support "${bad}"` +
        (bad === 'albersUsa' ? ' — composite projections have no raw form to interpolate' : '') +
        `. Use one of: ${Object.keys(RAW_PROJECTIONS).join(', ')}.`,
    );
  }
  const t = smoothstep(clamp01((frame - spec.at) / Math.max(1, spec.durationInFrames)));
  if (t <= 0) return (PROJECTIONS[spec.from] ?? geoMercator)();
  if (t >= 1) return (PROJECTIONS[spec.to] ?? geoMercator)();
  const raw: GeoRawProjection = (lambda: number, phi: number): [number, number] => {
    const pa = fromRaw(lambda, phi);
    const pb = toRaw(lambda, phi);
    return [pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t];
  };
  const clipOf = (name: MorphableProjection): number => (name === 'orthographic' ? 90 : 179.9);
  const ca = clipOf(spec.from);
  const cb = clipOf(spec.to);
  return geoProjection(raw).clipAngle(ca + (cb - ca) * t);
}

export interface MapCameraKeyframe {
  at: number;
  /** Center [lng, lat] the camera points at. */
  center?: [number, number];
  /** Zoom factor relative to the fitted view (1 = fit). */
  zoom?: number;
  /**
   * Projection rotation [lambda, phi] or [lambda, phi, gamma] in degrees — the
   * globe spin. On 'orthographic', aim at a point with rotate: [-lng, -lat] and do
   * NOT mix with `center` (back-hemisphere centers project to null and the
   * recentring degrades to a no-op). Raw degrees are lerped between keyframes, so
   * author a continuous spin monotonically (e.g. lambda 0 → 360). No effect on
   * 'albersUsa' (composite projections expose no rotate).
   */
  rotate?: [number, number] | [number, number, number];
}

export interface MapCameraProps {
  keyframes: MapCameraKeyframe[];
}
/** Declares camera keyframes; <GeoMap> reads them to drive the projection by frame. */
export function MapCamera(_props: MapCameraProps): null {
  return null;
}
(MapCamera as unknown as Record<string, string>).__mcRole = 'map-camera';

type CameraSample = { center?: [number, number]; zoom: number; rotate?: [number, number, number] };

const normRotate = (r?: [number, number] | [number, number, number]): [number, number, number] | undefined => {
  if (!r) return undefined;
  return r.length === 3 ? r : [r[0], r[1], 0];
};

function sampleCamera(keyframes: MapCameraKeyframe[], frame: number): CameraSample {
  if (keyframes.length === 0) return { zoom: 1 };
  const ks = [...keyframes].sort((a, b) => a.at - b.at);
  if (frame <= ks[0]!.at) return { center: ks[0]!.center, zoom: ks[0]!.zoom ?? 1, rotate: normRotate(ks[0]!.rotate) };
  const last = ks[ks.length - 1]!;
  if (frame >= last.at) return { center: last.center, zoom: last.zoom ?? 1, rotate: normRotate(last.rotate) };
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
      const ra = normRotate(a.rotate);
      const rb = normRotate(b.rotate);
      const rotate =
        ra && rb
          ? ([ra[0] + (rb[0] - ra[0]) * t, ra[1] + (rb[1] - ra[1]) * t, ra[2] + (rb[2] - ra[2]) * t] as [number, number, number])
          : (rb ?? ra);
      return { center, zoom: za + (zb - za) * t, rotate };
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
  /**
   * Animate between two projections (the globe-unroll). Raw-projection
   * interpolation evaluated per frame — pure math, chunk-deterministic. While set,
   * `projection` is ignored; outside the [at, at + durationInFrames] window the
   * real end projections render, so rest frames match plain `projection` output.
   * 'albersUsa' cannot morph (composite — no raw form) and throws.
   */
  projectionMorph?: ProjectionMorphSpec;
  style?: CSSProperties;
  children?: ReactNode;
}

/**
 * A map (SPEC-EDITORIAL §C.1). d3-geo SVG backend by default — deterministic and cheap.
 * Fit the projection to the geometry, optionally drive a <MapCamera> by frame, and place
 * <Choropleth>/<Route>/<FlowArrows>/<Pin>/<GeoHighlight>/<GeoImage>/<MapLegend> children.
 * projection="orthographic" is the native globe — spin it with <MapCamera> rotate
 * keyframes; `projectionMorph` unrolls the globe into a flat map (or back).
 *
 * @example
 *   <GeoMap projection="orthographic" features={world}>
 *     <MapCamera keyframes={[{ at: 0, rotate: [0, -20] }, { at: 240, rotate: [360, -20] }]} />
 *     <Route from={[2.35,48.85]} to={[-74,40.7]} arc drawOn={{ from: 0, frames: 45 }} />
 *   </GeoMap>
 */
export function GeoMap({ projection = 'mercator', features, src, topojsonObject, width = 1280, height = 720, projectionMorph, style, children }: GeoMapProps) {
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
    const proj = projectionMorph ? morphProjection(projectionMorph, frame) : (PROJECTIONS[projection] ?? geoMercator)();
    if (fc.features.length > 0) {
      try {
        proj.fitSize([width, height], fc as never);
      } catch {
        /* projection can't fit (e.g. albersUsa on world) — leave default */
      }
    }
    const cam = sampleCamera(cameraKeyframes, frame);
    // Rotate after fitSize (the fitted orthographic disc is rotation-independent)
    // and before recentring. Runtime-guarded: composite projections (albersUsa)
    // expose no rotate despite the GeoProjection typing.
    if (cam.rotate && typeof proj.rotate === 'function') proj.rotate(cam.rotate);
    if (cam.center) {
      const baseScale = proj.scale();
      proj.scale(baseScale * (cam.zoom || 1));
      const [cx, cy] = proj(cam.center) ?? [width / 2, height / 2];
      proj.translate([proj.translate()[0] + (width / 2 - cx), proj.translate()[1] + (height / 2 - cy)]);
    } else if (cam.zoom && cam.zoom !== 1) {
      proj.scale(proj.scale() * cam.zoom);
    }
    const path = geoPath(proj);
    // d3 point projection ignores clipping (orthographicRaw mirrors the back
    // hemisphere onto the visible disc), so clipped projections need an explicit
    // visibility test: rotate the point, then it is visible iff its great-circle
    // distance from the projection origin is within the clip angle. Closed form —
    // this is what makes <Pin> et al. vanish behind a spinning globe.
    // (d3 quirk: with antimeridian cutting — no clip circle — clipAngle() reports
    // 0, not null, because it computes `null * degrees`; only >0 means a circle.)
    const clipDeg = typeof proj.clipAngle === 'function' ? proj.clipAngle() : null;
    const hasClipCircle = clipDeg !== null && clipDeg > 0;
    const rotation = hasClipCircle && typeof proj.rotate === 'function' ? geoRotation(proj.rotate()) : null;
    const cosClip = hasClipCircle ? Math.cos((clipDeg * Math.PI) / 180) : -1;
    return {
      project: (ll) => {
        if (rotation) {
          const r = rotation(ll);
          const cosDist = Math.cos((r[1] * Math.PI) / 180) * Math.cos((r[0] * Math.PI) / 180);
          if (cosDist < cosClip - 1e-6) return null;
        }
        return proj(ll) ?? null;
      },
      pathOf: (f) => path(f as never) ?? '',
      width,
      height,
      features: fc.features,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, projection, width, height, frame, JSON.stringify(cameraKeyframes), JSON.stringify(projectionMorph ?? null)]);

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

// ─── FlowArrows ───────────────────────────────────────────────────────────────
export interface FlowSpec {
  /** Origin [lng, lat]. */
  from: [number, number];
  /** Destination [lng, lat]. */
  to: [number, number];
  /** Relative magnitude — ribbon width scales linearly with value / max(values). */
  value: number;
  /** Per-flow color. Default: the FlowArrows `color` prop. */
  color?: string;
}

export interface FlowArrowsProps {
  /** Trade-flow ribbons, each from → to with a magnitude. */
  flows: FlowSpec[];
  /** Ribbon width in px at the tail of the largest flow. Default 16. */
  maxWidth?: number;
  /** Default ribbon color (per-flow `color` overrides). Default '#ffb454'. */
  color?: string;
  /** Fill opacity of each ribbon. Default 0.85. */
  opacity?: number;
  /** Lift flows on a quadratic arc like <Route>. Default true. */
  arc?: boolean;
  /** Draw-on window — ribbons grow tail → head. Default: fully drawn. */
  drawOn?: { from: number; frames: number };
  /** Frames between successive flows' draw-on starts. Default 0. */
  stagger?: number;
}

/**
 * Tapered ribbon between two arc-length-uniform offset polylines: sample the
 * quadratic via the cumulative-length sampler, offset each sample along its normal
 * by a half-width that tapers linearly tail → head, close the polygon. Closed form,
 * no DOM measurement, chunk-deterministic.
 */
function ribbonPath(
  a: [number, number],
  b: [number, number],
  ctrl: [number, number] | null,
  p: number,
  halfWidth: number,
): string {
  const M = 32;
  const left: string[] = [];
  const right: string[] = [];
  for (let i = 0; i <= M; i++) {
    const u = i / M; // fraction of the VISIBLE ribbon — the tip stays arrowhead-thin mid-growth
    const s = pointAtRouteLength(a, b, ctrl, u * p);
    const rad = (s.angle * Math.PI) / 180;
    const nx = -Math.sin(rad);
    const ny = Math.cos(rad);
    const hw = halfWidth * (1 - 0.78 * u); // taper: tail 1 → head 0.22
    left.push(`${fmtN(s.x + nx * hw)},${fmtN(s.y + ny * hw)}`);
    right.push(`${fmtN(s.x - nx * hw)},${fmtN(s.y - ny * hw)}`);
  }
  right.reverse();
  return `M${left.join(' L')} L${right.join(' L')} Z`;
}

/**
 * Trade-flow ribbons (the "X exports to Y" map signature): tapered filled arcs
 * from origin to destination, width scaled by `value`, arrowhead riding the
 * growing head. Same projected-endpoint + synthesized-quadratic idiom as <Route>;
 * flows with an endpoint off the projection (back hemisphere on 'orthographic')
 * are skipped. Must be used inside <GeoMap>.
 */
export function FlowArrows({ flows, maxWidth = 16, color = '#ffb454', opacity = 0.85, arc = true, drawOn, stagger = 0 }: FlowArrowsProps) {
  const map = useMap();
  const frame = useCurrentFrame();
  if (flows.length === 0) return null;
  const maxVal = Math.max(...flows.map((f) => Math.abs(f.value)), 1e-9);
  return (
    <g>
      {flows.map((flow, i) => {
        const a = map.project(flow.from);
        const b = map.project(flow.to);
        if (!a || !b) return null;
        const p = drawOn ? clamp01((frame - drawOn.from - i * stagger) / Math.max(1, drawOn.frames)) : 1;
        if (p <= 0) return null;
        const ctrl: [number, number] | null = arc
          ? [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.28]
          : null;
        const w = Math.max(1.5, maxWidth * (Math.abs(flow.value) / maxVal));
        const d = ribbonPath(a, b, ctrl, p, w / 2);
        const head = pointAtRouteLength(a, b, ctrl, p);
        const c = flow.color ?? color;
        const ah = Math.max(4, w * 0.9);
        return (
          <g key={i} opacity={opacity}>
            <path d={d} fill={c} />
            <g transform={`translate(${fmtN(head.x)},${fmtN(head.y)}) rotate(${fmtN(head.angle)})`}>
              <path d={`M${fmtN(ah * 1.6)},0 L0,${fmtN(ah)} L0,${fmtN(-ah)} Z`} fill={c} />
            </g>
          </g>
        );
      })}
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

// ─── GeoImage ─────────────────────────────────────────────────────────────────
export interface GeoImageProps {
  /** Geographic bounds [[lngWest, latSouth], [lngEast, latNorth]]. */
  bounds: [[number, number], [number, number]];
  /** Image URL — use staticFile(); never a render-time remote fetch. */
  href: string;
  /** Peak opacity, 0–1. Default 1. */
  opacity?: number;
  /** Fade-in start frame. Default 0. */
  at?: number;
  /** Fade-in length in frames. Default 12. */
  durationInFrames?: number;
}

const geoImageCache = (): Set<string> => {
  const g = globalThis as { __mcGeoImageLoaded?: Set<string> };
  return (g.__mcGeoImageLoaded ??= new Set());
};

/**
 * A georeferenced raster (satellite tile, historical map, heat overlay) glued to
 * lng/lat bounds. Only the NW/SE corners are projected and the raster is drawn as a
 * screen-space rectangle, so under curved projections (naturalEarth, orthographic)
 * this is an AFFINE APPROXIMATION of the true warp — accurate at small extents /
 * high zoom; avoid continent-scale overlays on non-Mercator projections. Renders
 * above the base features (child order); vanishes when either corner is off the
 * projection or the projected box is degenerate. Loading is gated by
 * delayRender/continueRender and degrades (renders anyway) on image error.
 */
export function GeoImage({ bounds, href, opacity = 1, at = 0, durationInFrames = 12 }: GeoImageProps) {
  const map = useMap();
  const frame = useCurrentFrame();
  const [handle] = useState<number | undefined>(() => {
    if (typeof document === 'undefined' || geoImageCache().has(href)) return undefined;
    return delayRender(`GeoImage: ${href}`, { timeoutInMilliseconds: 28_000 });
  });
  useEffect(() => {
    if (handle === undefined) return;
    let released = false;
    const release = (): void => {
      if (released) return;
      released = true;
      continueRender(handle);
    };
    if (typeof Image === 'undefined') {
      release();
      return;
    }
    const img = new Image();
    img.onload = () => {
      geoImageCache().add(href);
      release();
    };
    img.onerror = release; // degrade: render the (possibly broken) image, never hang
    img.src = href;
    if (img.complete && img.naturalWidth > 0) {
      geoImageCache().add(href);
      release();
    }
    return () => {
      img.onload = null;
      img.onerror = null;
      release(); // parallel workers unmount before load — never leak the handle
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const nw = map.project([bounds[0][0], bounds[1][1]]);
  const se = map.project([bounds[1][0], bounds[0][1]]);
  if (!nw || !se) return null;
  const w = se[0] - nw[0];
  const h = se[1] - nw[1];
  if (w <= 0 || h <= 0) return null;
  const p = smoothstep(clamp01((frame - at) / Math.max(1, durationInFrames)));
  if (p <= 0) return null;
  return <image href={href} x={nw[0]} y={nw[1]} width={w} height={h} preserveAspectRatio="none" opacity={opacity * p} />;
}

// ─── MapLegend ────────────────────────────────────────────────────────────────
export interface MapLegendProps {
  /** Heading above the ramp. Default: none. */
  title?: string;
  /** [low, high] ramp colors — match your <Choropleth> colors. */
  colors: [string, string];
  /** [min, max] data domain labelled at the ramp ends. */
  domain: [number, number];
  /** Screen corner. Default 'bl'. */
  position?: 'tl' | 'tr' | 'bl' | 'br';
  /** Entrance start frame. Default 0. */
  at?: number;
  /** Entrance length in frames (fade + translate only — text never scales). Default 12. */
  durationInFrames?: number;
  style?: CSSProperties;
}

const fmtLegend = (v: number): string => {
  const abs = Math.abs(v);
  if (abs >= 1e9) return `${Math.round(v / 1e8) / 10}B`;
  if (abs >= 1e6) return `${Math.round(v / 1e5) / 10}M`;
  if (abs >= 1e3) return `${Math.round(v / 100) / 10}k`;
  return String(Math.round(v * 100) / 100);
};

/**
 * A screen-space color-ramp legend pinned to a corner of the map — pairs with
 * <Choropleth> (same interpolateHex ramp). Pure SVG in the map's pixel space, no
 * geo projection involved; enters by fade + rise only (determinism: no transform
 * scale on live text). Must be used inside <GeoMap>.
 */
export function MapLegend({ title, colors, domain, position = 'bl', at = 0, durationInFrames = 12, style }: MapLegendProps) {
  const map = useMap();
  const frame = useCurrentFrame();
  const p = smoothstep(clamp01((frame - at) / Math.max(1, durationInFrames)));
  if (p <= 0) return null;
  const barW = 140;
  const barH = 10;
  const margin = 26;
  const steps = 24;
  const titleH = title ? 22 : 0;
  const blockH = titleH + barH + 18;
  const x = position === 'tr' || position === 'br' ? map.width - margin - barW : margin;
  const y = position === 'tl' || position === 'tr' ? margin : map.height - margin - blockH;
  const rise = (1 - p) * 10;
  const halo = { paintOrder: 'stroke' } as const;
  return (
    <g transform={`translate(${x},${fmtN(y + rise)})`} opacity={p} aria-hidden style={style}>
      {title && (
        <text x={0} y={14} fill="#fff" fontSize={14} fontWeight={700} fontFamily="Inter, sans-serif" style={halo} stroke="#0b1024" strokeWidth={3}>
          {title}
        </text>
      )}
      <g>
        {Array.from({ length: steps }, (_, i) => (
          <rect
            key={i}
            x={fmtN((i / steps) * barW)}
            y={titleH}
            width={fmtN(barW / steps + 0.6)}
            height={barH}
            fill={interpolateHex(colors[0], colors[1], i / (steps - 1))}
          />
        ))}
        <rect x={0} y={titleH} width={barW} height={barH} fill="none" stroke="#0b1024" strokeWidth={1} />
      </g>
      <text x={0} y={titleH + barH + 14} fill="#fff" fontSize={12} fontWeight={600} fontFamily="Inter, sans-serif" style={halo} stroke="#0b1024" strokeWidth={3}>
        {fmtLegend(domain[0])}
      </text>
      <text x={barW} y={titleH + barH + 14} textAnchor="end" fill="#fff" fontSize={12} fontWeight={600} fontFamily="Inter, sans-serif" style={halo} stroke="#0b1024" strokeWidth={3}>
        {fmtLegend(domain[1])}
      </text>
    </g>
  );
}

/**
 * Deterministic hex → hex color lerp (the <Choropleth>/<MapLegend> ramp).
 * `t` is clamped to [0, 1]; malformed hex falls back to the base map blue.
 */
export function interpolateHex(a: string, b: string, t: number): string {
  const pa = hex(a);
  const pb = hex(b);
  const c = (i: number): number => Math.round(pa[i]! + (pb[i]! - pa[i]!) * clamp01(t));
  return `rgb(${c(0)}, ${c(1)}, ${c(2)})`;
}
function hex(h: string): [number, number, number] {
  const raw = h.trim().replace(/^#/, '').toLowerCase();
  // Expand '#rgb' shorthand to '#rrggbb' so short hex behaves like it does everywhere else.
  const s = /^[0-9a-f]{3}$/.test(raw) ? raw.split('').map((c) => c + c).join('') : raw;
  if (!/^[0-9a-f]{6}$/.test(s)) return [20, 32, 63];
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}
