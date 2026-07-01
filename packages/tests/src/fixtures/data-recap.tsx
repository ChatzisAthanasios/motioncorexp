import { registerComposition } from '@motioncore/core';
import { BarChartRace, BigNumber, BarChart } from '@motioncore/charts';
import { GeoMap, Choropleth, Route, Pin, GeoHighlight } from '@motioncore/maps';

/**
 * Phase C determinism gate (SPEC-EDITORIAL §7 acceptance): a bar-chart-race, a
 * big-number takeaway, and a choropleth map with a drawn-on route — all synced to
 * frame cues, must be frame-identical across concurrency. Uses tiny inline geometry
 * so the test needs no external atlas.
 */
const FPS = 30;
const DURATION = 90;

// Minimal inline geometry: three square "countries" with ids A/B/C.
const square = (x: number, y: number, s = 30): number[][][] => [[[x, y], [x + s, y], [x + s, y - s], [x, y - s], [x, y]]];
const world = {
  type: 'FeatureCollection' as const,
  features: [
    { type: 'Feature' as const, id: 'A', geometry: { type: 'Polygon' as const, coordinates: square(-40, 40) } },
    { type: 'Feature' as const, id: 'B', geometry: { type: 'Polygon' as const, coordinates: square(0, 20) } },
    { type: 'Feature' as const, id: 'C', geometry: { type: 'Polygon' as const, coordinates: square(30, 50) } },
  ],
};

const race = [
  { year: 2020, name: 'Alpha', value: 10 },
  { year: 2020, name: 'Beta', value: 6 },
  { year: 2020, name: 'Gamma', value: 3 },
  { year: 2021, name: 'Alpha', value: 12 },
  { year: 2021, name: 'Beta', value: 14 },
  { year: 2021, name: 'Gamma', value: 8 },
  { year: 2022, name: 'Alpha', value: 15 },
  { year: 2022, name: 'Beta', value: 20 },
  { year: 2022, name: 'Gamma', value: 22 },
];

function DataRecap() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#080b16', display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <BigNumber from={0} to={40000} durationInFrames={60} format={(v) => '$' + Math.round(v).toLocaleString('en-US')} label="rendered" fontSize={90} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <BarChart data={[{ label: 'A', value: 30 }, { label: 'B', value: 55 }, { label: 'C', value: 42 }]} width={440} height={280} at={6} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <BarChartRace data={race} dateKey="year" nameKey="name" valueKey="value" topN={3} width={440} height={280} framesPerStep={30} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <GeoMap projection="naturalEarth" features={world} width={440} height={280}>
          <Choropleth data={{ A: 10, B: 20, C: 30 }} at={10} />
          <GeoHighlight geo="B" at={30} />
          <Route from={[-25, 25]} to={[45, 35]} arc drawOn={{ from: 20, frames: 40 }} />
          <Pin lnglat={[15, 5]} label="hub" at={40} />
        </GeoMap>
      </div>
    </div>
  );
}

registerComposition({ id: 'data-recap', component: DataRecap, fps: FPS, width: 960, height: 540, durationInFrames: DURATION });
