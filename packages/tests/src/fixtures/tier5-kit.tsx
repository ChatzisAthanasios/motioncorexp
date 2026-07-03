import { Loop, registerComposition, Sequence, staticFile, useCurrentFrame } from '@motioncore/core';
import {
  ArchivalStack,
  CutList,
  Emitter,
  LineBoil,
  MorphGroup,
  MotionTrail,
  ParticleField,
  shake,
  SpeedLines,
  Swarm,
  ZoomPortal,
} from '@motioncore/motion-kernel';
import { NumberPlane, Tex, TexTransform, usePlane, VectorField } from '@motioncore/math';
import { Code, CodeDiff } from '@motioncore/code';
import { FlowArrows, GeoImage, GeoMap, MapCamera, MapLegend, Pin, Route } from '@motioncore/maps';
import type { FeatureCollection, GeoFeature } from '@motioncore/maps';
import { OffthreadVideo } from '@motioncore/media';

// Tier 5 kit gate: every Tier-5 component in a chunk-boundary-sensitive state.
// 120 frames at concurrency 8 puts a seam exactly every 15 frames (15/30/…/105),
// so the fixture keeps something mid-flight at each of them: a NumberPlane
// mid-matrix-warp (20–70) with a usePlane dot riding the warp, VectorField dashes
// flowing every frame, Tex mid-fade + TexTransform mid-glyph-morph (10–50), a
// token-granularity CodeDiff mid-slide (10–50) with its focus dim mid-ramp
// (30–50) and a char-reveal Code whose cursor types until ~frame 70 then blinks
// across the later seams, a MorphGroup morphing unequal subpath counts (10–55),
// a ZoomPortal diving through three vector LODs for the whole comp, a CutList
// cutting exactly ON every seam, an orthographic GeoMap rotating every frame
// with FlowArrows growing 10–80 and pins crossing the limb, a second GeoMap
// mid projection-morph (20–100) carrying Route/GeoImage/MapLegend, a prewarmed
// ParticleField with births/deaths straddling every seam, an Emitter whose
// Sequence cold-mounts exactly at seam 45, a Swarm whose table prefix must be
// rebuilt identically by chunk workers mounting at 30+, an ArchivalStack dealt
// at 10/18/26 (chunk 2 cold-decodes the same bitmaps), LineBoil swapping its
// on-threes turbulence seed exactly at frame 60, a shake window straddling
// 58–82, SpeedLines flickering across seam 60, a MotionTrail mid-traversal,
// an infinite <Loop> wrapping off-grid at 14 frames plus a finite one holding
// its last frame across seam 75, and three OffthreadVideo layers of the
// VP9-alpha clip (plain alpha, chroma-keyed, and a timeRemap ramp/freeze/
// reverse whose source times repeat across seams).
//
// SpectrumBars / WaveformLine / PulseRing are deliberately absent: their `src`
// is required and analysis always runs the fetch + AudioContext pipeline —
// there is no static-levels prop — so they cannot run without an audio asset.
const FPS = 30;
const DUR = 120;

const ALPHA = staticFile('alpha.webm'); // 2s 320x180 VP9-alpha (left half transparent)

// ── Inline geo features (no fetch) ──────────────────────────────────────────
const geoBox = (id: string, c: Array<[number, number]>): GeoFeature => ({
  type: 'Feature',
  id,
  geometry: { type: 'Polygon', coordinates: [c] },
});
const WORLD: FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    geoBox('eu', [[-10, 35], [30, 35], [30, 60], [-10, 60], [-10, 35]]),
    geoBox('sa', [[-80, -40], [-40, -40], [-40, 5], [-80, 5], [-80, -40]]),
    geoBox('as', [[100, 20], [145, 20], [145, 45], [100, 45], [100, 20]]),
  ],
};
// 1x1 transparent-ish PNG for GeoImage (affine corner projection).
const PX =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

// ── Code panel sources ──────────────────────────────────────────────────────
const CODE_BEFORE = [
  'function greet(name) {',
  "  const msg = 'hi ' + name;",
  '  return msg;',
  '}',
].join('\n');
const CODE_AFTER = [
  'function greet(name: string): string {',
  '  const msg = `hi ${name}`;',
  '  return msg.toUpperCase();',
  '}',
].join('\n');

// ── Multi-subpath morph glyphs (unequal counts → extras collapse/grow) ──────
const GLYPH_A = 'M2,2L10,2L10,10L2,10ZM4,4L8,4L8,8L4,8Z';
const GLYPH_B = 'M2,2L10,2L10,10L2,10ZM4,4L8,4L8,8L4,8ZM14,14L20,14L20,20L14,20Z';

// ── Archival stills: tiny inline SVG data URIs (deterministic, zero assets) ──
const still = (body: string): string =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 48">${body}</svg>`,
  )}`;
const SCRAPS = [
  still('<rect x="6" y="6" width="52" height="36" fill="#8fa3c8"/>'),
  still('<circle cx="32" cy="24" r="18" fill="#c88f8f"/>'),
  still('<path d="M32 6 L58 42 L6 42 Z" fill="#8fc89b"/>'),
];

// ── CutList contents: static SVG stamps, cuts landing exactly ON the seams ──
const CUT_SHAPES = [
  <svg key="r" width={64} height={44} viewBox="0 0 64 44" aria-hidden>
    <rect x={10} y={8} width={44} height={28} rx={6} fill="#23d5ab" />
  </svg>,
  <svg key="c" width={64} height={44} viewBox="0 0 64 44" aria-hidden>
    <circle cx={32} cy={22} r={16} fill="#5b8cff" />
  </svg>,
  <svg key="t" width={64} height={44} viewBox="0 0 64 44" aria-hidden>
    <path d="M32 4 L58 40 L6 40 Z" fill="#ffb454" />
  </svg>,
];
const CUTS = Array.from({ length: 7 }, (_, i) => ({
  at: (i + 1) * 15,
  children: CUT_SHAPES[i % 3],
}));

/** Dot riding the NumberPlane warp via usePlane (mid-warp at seams 30/45/60). */
function PlaneDot() {
  const { toPx } = usePlane();
  const [cx, cy] = toPx(2, 1);
  return <circle cx={Math.round(cx * 100) / 100} cy={Math.round(cy * 100) / 100} r={4} fill="#ffd24a" />;
}

/** Local-frame sweep for <Loop> — restarts every iteration, holds when finite. */
function Sweep({ color }: { color: string }) {
  const f = useCurrentFrame();
  return (
    <svg width={100} height={16} viewBox="0 0 100 16" aria-hidden style={{ display: 'block' }}>
      <circle cx={4 + f * 6.5} cy={8} r={4} fill={color} />
      <rect x={2} y={13} width={Math.max(1, f * 6.5)} height={2} fill={color} opacity={0.5} />
    </svg>
  );
}

function T() {
  const frame = useCurrentFrame();
  const s = shake(frame, { at: 58, durationInFrames: 24, amplitude: 6, seed: 'tier5-shake' });
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#0d1126', overflow: 'hidden' }}>
      {/* Full-bleed math stage: grid mid-warp 20–70, flowing vector field. */}
      <NumberPlane
        matrix={[
          { at: 20, matrix: [[1, 0], [0, 1]] },
          { at: 70, matrix: [[0, -1], [1, 0]] },
        ]}
        drawInFrames={24}
        style={{ position: 'absolute', inset: 0 }}
      >
        <PlaneDot />
      </NumberPlane>
      <VectorField
        f={(x, y) => [-y, x]}
        streamlines={8}
        steps={40}
        opacity={0.3}
        seed="tier5-field"
        style={{ position: 'absolute', inset: 0 }}
      />

      {/* Ambient particles: prewarmed field, emitter cold-mounting AT seam 45. */}
      <ParticleField
        seed="tier5-motes"
        count={20}
        direction="up"
        shape="spark"
        color={['#ffb454', '#ff7a3d']}
        opacityRange={[0.2, 0.5]}
      />
      <Sequence from={45} durationInFrames={75}>
        <Emitter
          seed="tier5-emitter"
          origin={[62, 268]}
          spreadDeg={40}
          rate={14}
          speed={200}
          gravity={260}
          drag={0.8}
          grow={0.5}
          lifeRange={[20, 45]}
          color={['#8f6fff', '#6f4cff']}
        />
      </Sequence>

      {/* Code panel: token morph 10–50 + focus dim 30–50; char reveal + cursor. */}
      <CodeDiff
        before={CODE_BEFORE}
        after={CODE_AFTER}
        lang="ts"
        at={10}
        durationInFrames={40}
        focus={[2, 3]}
        focusAt={30}
        focusInFrames={20}
        fontSize={8}
        style={{ position: 'absolute', left: 8, top: 4 }}
      />
      <Code
        lang="ts"
        revealBy="char"
        at={4}
        charsPerFrame={0.9}
        cursor
        fontSize={8}
        style={{ position: 'absolute', left: 8, top: 62 }}
      >
        {CODE_BEFORE}
      </Code>

      {/* Staged-LOD dive across the whole comp (vector children only). */}
      <ZoomPortal
        at={4}
        durationInFrames={110}
        width={160}
        height={90}
        stages={[
          { scale: 1, children: <circle cx={640} cy={360} r={200} fill="#6f4cff" /> },
          { scale: 12, children: <rect x={560} y={280} width={160} height={160} fill="#23d5ab" /> },
          { scale: 140, children: <path d="M600,320L680,400" stroke="#f5f6fb" strokeWidth={4} /> },
        ]}
        style={{ position: 'absolute', left: 8, top: 118 }}
      />

      {/* TeX: fade-in at 4, glyph-matched transform mid-morph 10–50. */}
      <Tex tex="e^{i\pi}+1=0" fontSize={16} at={4} style={{ position: 'absolute', left: 8, top: 214 }} />
      <TexTransform
        from="x^2"
        to="x^2 + 2x + 1"
        at={10}
        durationInFrames={40}
        fontSize={16}
        style={{ position: 'absolute', left: 96, top: 214 }}
      />

      {/* <Loop>: infinite off-grid 14-frame wrap; finite loop holding across 75. */}
      <div style={{ position: 'absolute', left: 8, top: 248 }}>
        <Loop durationInFrames={14}>
          <Sweep color="#31d0aa" />
        </Loop>
      </div>
      <div style={{ position: 'absolute', left: 120, top: 248 }}>
        <Sequence from={30} durationInFrames={60}>
          <Loop durationInFrames={9} times={4}>
            <Sweep color="#ff8fa3" />
          </Loop>
        </Sequence>
      </div>

      {/* Multi-subpath morph, extras mid-collapse across seams 15/30/45. */}
      <MorphGroup
        paths={[GLYPH_A, GLYPH_B]}
        at={10}
        stepFrames={45}
        holdFrames={5}
        viewBox="0 0 24 24"
        width={44}
        fill="#ffb454"
        style={{ position: 'absolute', left: 200, top: 4 }}
      />

      {/* Hard cuts landing exactly ON the c8 seams (15/30/…/105). */}
      <CutList before={CUT_SHAPES[2]} cuts={CUTS} style={{ position: 'absolute', left: 200, top: 56 }} />

      {/* Boids: table replayed identically by workers cold-mounting at 30+. */}
      <Sequence from={30} durationInFrames={90}>
        <Swarm
          seed="tier5-swarm"
          durationInFrames={90}
          count={12}
          bounds={{ x: 200, y: 106, width: 90, height: 70 }}
          speed={70}
          perception={50}
        />
      </Sequence>

      {/* Paper collage dealt at 10/18/26 — chunk 2 cold-decodes mid-pile. */}
      <ArchivalStack
        seed="tier5-stack"
        at={10}
        items={[
          { src: SCRAPS[0]!, caption: 'Athens, 1972', x: 5, y: 62 },
          { src: SCRAPS[1]!, rotateDeg: 5, x: -8, y: 70 },
          { src: SCRAPS[2]!, x: 12, y: 78 },
        ]}
        itemWidth={56}
        itemHeight={40}
        scatter={8}
      />

      {/* Impact kit on one SVG stage: shake 58–82, boil seed-swap at 60, trail mid-flight. */}
      <svg viewBox="0 0 480 270" aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
        <g transform={`translate(${s.dx} ${s.dy}) rotate(${s.rotateDeg})`}>
          <LineBoil amount={3} seed="tier5-boil">
            <path d="M240,258 C300,244 380,268 470,250" fill="none" stroke="#f5f6fb" strokeWidth={2.5} />
          </LineBoil>
          <MotionTrail d="M210,250 C260,120 380,250 470,60" at={20} durationInFrames={80} copies={6}>
            <circle r={5} fill="#8f6fff" />
          </MotionTrail>
        </g>
      </svg>
      <div style={{ position: 'absolute', left: 352, top: 64 }}>
        <SpeedLines at={56} durationInFrames={16} innerRadius={16} outerRadius={48} thickness={5} seed="tier5-lines" />
      </div>

      {/* Globe mid-spin every frame; flows grow 10–80; pins cross the limb. */}
      <div style={{ position: 'absolute', left: 300, top: 4 }}>
        <GeoMap projection="orthographic" features={WORLD} width={172} height={120}>
          <MapCamera
            keyframes={[
              { at: 0, rotate: [0, -20], zoom: 1 },
              { at: 120, rotate: [180, -20], zoom: 1.15 },
            ]}
          />
          <Pin lnglat={[10, 48]} label="EU" />
          <Pin lnglat={[-170, -10]} label="FAR" />
          <FlowArrows
            flows={[
              { from: [-60, -20], to: [10, 48], value: 100 },
              { from: [116, 39], to: [10, 48], value: 40, color: '#23d5ab' },
            ]}
            drawOn={{ from: 10, frames: 70 }}
            stagger={8}
            maxWidth={5}
          />
        </GeoMap>
      </div>

      {/* Globe-unroll mid-morph 20–100 + route/image/legend overlays. */}
      <div style={{ position: 'absolute', left: 300, top: 128 }}>
        <GeoMap
          projectionMorph={{ from: 'orthographic', to: 'naturalEarth', at: 20, durationInFrames: 80 }}
          features={WORLD}
          width={172}
          height={78}
        >
          <Route from={[2.35, 48.85]} to={[-74, 40.7]} drawOn={{ from: 0, frames: 45 }} marker="plane" markerSize={7} />
          <GeoImage bounds={[[-8, 37], [28, 58]]} href={PX} opacity={0.6} at={15} />
          <MapLegend title="Exports" colors={['#14203f', '#6f4cff']} domain={[0, 1500000]} position="br" at={30} />
        </GeoMap>
      </div>

      {/* Video seam: VP9-alpha plain, chroma-keyed, and a timeRemap ramp/freeze/
          reverse — all source times stay under the clip's 2s. */}
      <div style={{ position: 'absolute', left: 300, top: 212, width: 54, height: 34, overflow: 'hidden' }}>
        <Sequence from={0} durationInFrames={56}>
          <OffthreadVideo src={ALPHA} />
        </Sequence>
      </div>
      <div style={{ position: 'absolute', left: 358, top: 212, width: 54, height: 34, overflow: 'hidden' }}>
        <OffthreadVideo src={ALPHA} playbackRate={0.45} chromaKey={{ color: '#3aa35c', similarity: 0.3, blend: 0.1 }} />
      </div>
      <div style={{ position: 'absolute', left: 416, top: 212, width: 54, height: 34, overflow: 'hidden' }}>
        <OffthreadVideo src={ALPHA} timeRemap={(f) => (f < 28 ? f * 2 : f < 50 ? 55 : Math.max(0, 55 - (f - 50)))} />
      </div>
    </div>
  );
}

registerComposition({ id: 'tier5-kit', component: T, fps: FPS, width: 480, height: 270, durationInFrames: DUR });
