---
name: map-explainer
description: Build a Vox/Johnny-Harris-style map explainer with Motioncore — animated geography, choropleths, drawn-on routes, pins, and a virtual camera move, cut to a voiceover. Use for geography, logistics, history, or news explainers.
---

# Map explainer

`@motioncore/maps` renders d3-geo to SVG (deterministic by default). Supply geometry inline or load a GeoJSON/TopoJSON to `public/`.

```tsx
import { GeoMap, Choropleth, GeoHighlight, Route, Pin, MapCamera } from '@motioncore/maps';
import { defineCues, staticFile } from '@motioncore/core';

defineCues({ france: 6, route: 9, zoom: 12 });
<GeoMap projection="mercator" src={staticFile('world.geo.json')} width={1920} height={1080}>
  <Choropleth data={byCountry} at={0} />
  <GeoHighlight geo="FR" at={cue('france')} />
  <Route from={[2.35, 48.85]} to={[-74, 40.7]} arc drawOn={{ from: cue('route'), frames: 45 }} />
  <Pin lnglat={[2.35, 48.85]} label="Paris" at={cue('france')} />
  <MapCamera keyframes={[{ at: 0, zoom: 1 }, { at: cue('zoom'), center: [2.35, 48.85], zoom: 3 }]} />
</GeoMap>
```

## Rules

- SVG/d3-geo backend is the deterministic default — cover most editorial map moments with it.
- The camera is driven purely by the frame (keyframes → projection scale/center). Reveal regions/routes on VO cues.
- Routes draw on via `stroke-dashoffset`; pins drop in on a cue.
- Need a photoreal fly-over? `backend="mapbox"` (MapLibre/Mapbox GL) is the opt-in — it must be gated (`interactive:false`, `fadeDuration:0`, capture on `map.once('idle')`, `concurrency=1`).
- Get world geometry once (e.g. Natural Earth / world-atlas TopoJSON) and commit it to `public/` — never fetch at render time.
