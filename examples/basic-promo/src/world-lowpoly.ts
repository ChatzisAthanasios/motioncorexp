// A deliberately LOW-POLY world used only as an editorial map bed (the Johnny-Harris
// "global network" beat in `booleans-vox`). @motioncore/maps needs geometry supplied
// by the caller (nothing is fetched implicitly), and this repo ships no world-atlas
// data — so these are hand-authored, coarse continent silhouettes in [lng, lat].
// They are NOT cartographically precise; they only need to read as "a world map" at a
// glance and give <Choropleth>/<Route>/<Pin> real coordinates to project onto.
//
// Each feature carries a short `id` (NA/SA/EU/AF/AS/OC) so <Choropleth> can key on it.

type Ring = [number, number][];
type Feature = {
  type: 'Feature';
  id: string;
  properties: { name: string };
  geometry: { type: 'Polygon'; coordinates: Ring[] };
};

const poly = (id: string, name: string, ring: Ring): Feature => ({
  type: 'Feature',
  id,
  properties: { name },
  geometry: { type: 'Polygon', coordinates: [ring] },
});

const NORTH_AMERICA: Ring = [
  [-168, 66], [-150, 71], [-125, 70], [-100, 72], [-82, 73], [-60, 83], [-55, 60],
  [-52, 47], [-66, 44], [-70, 41], [-75, 35], [-80, 25], [-97, 26], [-98, 18],
  [-88, 15], [-83, 9], [-105, 20], [-117, 32], [-124, 40], [-125, 48], [-135, 58],
  [-150, 59], [-168, 66],
];

const SOUTH_AMERICA: Ring = [
  [-81, 8], [-72, 11], [-60, 10], [-50, 0], [-35, -6], [-38, -13], [-48, -25],
  [-58, -35], [-65, -42], [-72, -52], [-75, -45], [-71, -30], [-70, -18], [-76, -14],
  [-81, -5], [-81, 8],
];

const EUROPE: Ring = [
  [-10, 36], [-9, 44], [-2, 49], [2, 51], [-5, 58], [5, 62], [12, 66], [28, 71],
  [40, 66], [38, 55], [30, 50], [28, 45], [20, 42], [16, 40], [8, 44], [3, 42],
  [-6, 37], [-10, 36],
];

const AFRICA: Ring = [
  [-17, 15], [-16, 21], [-10, 30], [0, 36], [11, 37], [24, 32], [32, 31], [43, 12],
  [51, 12], [43, -1], [40, -15], [35, -24], [26, -34], [18, -35], [12, -17], [9, -1],
  [6, 4], [-8, 4], [-14, 9], [-17, 15],
];

const ASIA: Ring = [
  [28, 45], [30, 50], [40, 66], [60, 70], [90, 73], [105, 77], [140, 73], [160, 68],
  [170, 66], [160, 60], [135, 55], [142, 50], [130, 42], [122, 40], [120, 35],
  [122, 30], [110, 20], [105, 10], [100, 6], [95, 16], [90, 22], [80, 10], [77, 8],
  [73, 20], [68, 24], [57, 25], [50, 30], [45, 40], [35, 42], [28, 45],
];

const OCEANIA: Ring = [
  [113, -22], [122, -18], [131, -12], [142, -11], [147, -19], [153, -28], [150, -38],
  [141, -38], [130, -32], [123, -34], [115, -34], [114, -28], [113, -22],
];

export const world = {
  type: 'FeatureCollection' as const,
  features: [
    poly('NA', 'North America', NORTH_AMERICA),
    poly('SA', 'South America', SOUTH_AMERICA),
    poly('EU', 'Europe', EUROPE),
    poly('AF', 'Africa', AFRICA),
    poly('AS', 'Asia', ASIA),
    poly('OC', 'Oceania', OCEANIA),
  ],
};

// A few real city coordinates [lng, lat] for pins/routes on the network beat.
export const CITY = {
  london: [-0.13, 51.5] as [number, number],
  newYork: [-74.0, 40.7] as [number, number],
  tokyo: [139.7, 35.7] as [number, number],
  saoPaulo: [-46.6, -23.5] as [number, number],
};
