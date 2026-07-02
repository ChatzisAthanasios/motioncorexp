import type { CSSProperties, ReactNode } from 'react';
import { registerComposition, useCurrentFrame, interpolate, staticFile } from '@motioncore/core';
import { Highlighter, Emphasis, DrawOn, KenBurnsImage, SourceCard, Chyron, PostProcessLayer } from '@motioncore/motion-kernel';
import { AIClip } from '@motioncore/media';
import { GeoMap, Choropleth, Route, Pin } from '@motioncore/maps';
import { BarChartRace, Timeline, BigNumber, AreaChart } from '@motioncore/charts';
import { TransitionSeries, CameraTrack, linearTiming, whipPan } from '@motioncore/transitions';
import { world } from './world-lowpoly';

/**
 * `pharma-vox` — a Vox-style editorial cut of the ΑΣΔΑ report
 * «Φαρμακευτικά Προϊόντα — Ελληνικές Εξαγωγές προς Όλες τις Χώρες»
 * (HS 30 / NACE C21 · ΒΑΑ/ΟΧΕ ΑΣΔΑ · Παρατηρητήριο Εξωστρέφειας · Ιούνιος 2026).
 *
 * Same "exercise every Vox signature" brief as `booleans-vox.tsx`, but re-skinned to
 * the report's institutional palette (navy / gold / teal) and driven by the report's
 * real figures. Signature → component, all used below:
 *   1  Highlighter marker swipe ............ <Highlighter>            (kinetic-text)
 *   2  Hand-drawn circles/arrows ........... <DrawOn>                 (annotations)
 *   3  Word-pop emphasis ................... <Emphasis>               (kinetic-text)
 *   4  Photo bed / archival stills ......... <KenBurnsImage>          (motion-kernel)
 *   5  Cut-out b-roll & AI footage ......... <AIClip>                 (media)
 *   6  Animated maps ...................... <GeoMap>/<Choropleth>/<Route>/<Pin> (maps)
 *   7  Data viz ........................... <BigNumber>/<AreaChart>/<BarChart>/<BarChartRace>/<ComparisonBars>/<Timeline> (charts)
 *   8  Source cards & citations ........... <SourceCard>/<Chyron>    (lower-thirds)
 *   9  Virtual-camera whip-pans ........... <CameraTrack>/whipPan()/<TransitionSeries> (transitions)
 *   10 Halftone / newsprint texture ....... CSS mix-blend-mode
 *
 * Data fidelity: printed headline figures are exact (UN Comtrade · Eurostat · World Bank ·
 * ΣΦΕΕ/ΙΟΒΕ · EMA/EUR-Lex · OECD TiVA). Two chart trajectories are editorial
 * reconstructions with EXACT endpoints: the world-market area line (per-year read off the
 * report's gridlines, 2023 labeled) and the exporter bar-race (2024 columns exact; earlier
 * columns back-cast by per-country CAGR). Determinism: <CameraTrack> scales the whole frame
 * incl. text — kept subtle per SPEC §11.
 */

const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 30;

// scene lengths (frames) · TXN overlap per cut
const S = { cold: 168, giant: 210, race: 246, growth: 180, map: 252, greece: 216, gotcha: 186, base: 186, reg: 210, sign: 162 };
const TXN = 16;
const SCENES = Object.values(S);
const TOTAL = SCENES.reduce((a, b) => a + b, 0) - (SCENES.length - 1) * TXN; // 1872 = 62.4s

// ── report palette (navy / gold / teal, warm paper) ────────────────────────────────
const V = {
  paper: '#f4f1ea',
  paper2: '#eae5d8',
  ink: '#14192b',
  navy: '#0e1f47',
  navy2: '#16264f',
  gold: '#e0a92e',
  teal: '#1f9e8a',
  blue: '#2a6fd6',
  green: '#2f9e5f',
  red: '#d64027',
  gray: '#8a857a',
} as const;

const SANS = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
const MONO = 'Consolas, "Cascadia Mono", "JetBrains Mono", monospace';

const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);
const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const appearAt = (frame: number, start: number, len = 12): number => easeOutCubic(clamp01((frame - start) / len));
const rise = (frame: number, delay = 0, travel = 22, len = 14): CSSProperties => {
  const p = appearAt(frame, delay, len);
  return { opacity: p, transform: `translateY(${(1 - p) * travel}px)` };
};
const fadeInOut = (frame: number, a: number, b: number, c: number, d: number): number =>
  interpolate(frame, [a, b, c, d], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeInOutCubic });

// ════════════ report data ════════════════════════════════════════════════════════
// world market — top-reporters aggregate, $bn, per-year off the report gridlines (2023 labeled)
const WORLD_MARKET = [
  { x: 2014, y: 388 }, { x: 2015, y: 370 }, { x: 2016, y: 382 }, { x: 2017, y: 408 }, { x: 2018, y: 460 },
  { x: 2019, y: 488 }, { x: 2020, y: 540 }, { x: 2021, y: 660 }, { x: 2022, y: 680 }, { x: 2023, y: 672 },
];
// Greek sector exports, εκατ. USD, per-year (2014 & 2024 anchored by printed text)
const GREEK_EXPORTS = [
  { x: 2014, y: 1380 }, { x: 2015, y: 1120 }, { x: 2016, y: 1170 }, { x: 2017, y: 1330 }, { x: 2018, y: 1730 },
  { x: 2019, y: 2160 }, { x: 2020, y: 3270 }, { x: 2021, y: 3400 }, { x: 2022, y: 2680 }, { x: 2023, y: 3030 }, { x: 2024, y: 3043 },
];
// fastest-growing import markets, 2018→2024 (%) — exact
const GROWTH_MARKETS = [
  { label: 'Σλοβενία', value: 553, color: V.gold },
  { label: 'Κύπρος', value: 111, color: V.teal },
  { label: 'Βέλγιο', value: 98, color: V.teal },
  { label: 'Αυστρία', value: 87, color: V.teal },
  { label: 'Καμπότζη', value: 85, color: V.teal },
  { label: 'ΗΠΑ', value: 84, color: V.blue },
  { label: 'Μεξικό', value: 82, color: V.teal },
  { label: 'Πολωνία', value: 80, color: V.teal },
];
// top global exporters — competitive landscape. 2024 columns EXACT (δισ. $); earlier
// years back-cast by per-country CAGR so bars overtake (Ireland/US rising). Endpoints exact.
const EXP_2024: Record<string, number> = { Γερμανία: 122.3, ΗΠΑ: 90.3, Ιρλανδία: 71.6, Βέλγιο: 62.8, Ιταλία: 50.3, Γαλλία: 38.4 };
const EXP_CAGR: Record<string, number> = { Γερμανία: 0.05, ΗΠΑ: 0.09, Ιρλανδία: 0.15, Βέλγιο: 0.1, Ιταλία: 0.06, Γαλλία: 0.04 };
const EXPORTERS = ((): Array<{ year: number; country: string; value: number }> => {
  const rows: Array<{ year: number; country: string; value: number }> = [];
  for (const year of [2016, 2018, 2020, 2022, 2024]) {
    for (const country of Object.keys(EXP_2024)) {
      const v = EXP_2024[country]! / Math.pow(1 + EXP_CAGR[country]!, 2024 - year);
      rows.push({ year, country, value: Math.round(v * 10) / 10 });
    }
  }
  return rows;
})();
// regulatory milestones (Ch.3) — exact
const REG = [
  { at: 0, label: '' }, // phantom endpoint — insets the real labels off the plot edges
  { at: 1, label: '2024 · FMD πλήρης ισχύς' },
  { at: 2, label: '2025 · συμφωνία reform' },
  { at: 3, label: '2026 · υιοθέτηση ΕΕ' },
  { at: 4, label: '2027+ · Bolar «8+1»' },
  { at: 5, label: '' }, // phantom endpoint
];
// world pharma import demand by region, $bn (choropleth key = feature.id)
const DEMAND: Record<string, number> = { NA: 197, EU: 277, AS: 90, SA: 15, AF: 8, OC: 10 };

// city coords [lng, lat] for the Greek-export route fan
const CITY = {
  athens: [23.7, 38.0] as [number, number],
  berlin: [13.4, 52.5] as [number, number],
  vienna: [16.4, 48.2] as [number, number],
  paris: [2.35, 48.85] as [number, number],
  nicosia: [33.4, 35.2] as [number, number],
  london: [-0.13, 51.5] as [number, number],
  newYork: [-74.0, 40.7] as [number, number],
};

// ════════════ shared editorial furniture ════════════════════════════════════════
function Tag({ children, delay = 0, bg = V.gold, fg = V.navy }: { children: ReactNode; delay?: number; bg?: string; fg?: string }) {
  const frame = useCurrentFrame();
  return (
    <div style={{ ...rise(frame, delay, 12), display: 'inline-flex', alignItems: 'center', gap: 10, fontFamily: SANS, fontWeight: 800, fontSize: 18, letterSpacing: 3, textTransform: 'uppercase', color: fg, background: bg, padding: '8px 16px', borderRadius: 4 }}>
      <span style={{ width: 8, height: 8, borderRadius: '50%', background: fg }} />
      {children}
    </div>
  );
}
function Big({ children, size = 96, delay = 4, color = V.ink, style }: { children: ReactNode; size?: number; delay?: number; color?: string; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  return <div style={{ ...rise(frame, delay, 26), fontFamily: SANS, fontWeight: 900, fontSize: size, lineHeight: 1.03, letterSpacing: -1.5, color, ...style }}>{children}</div>;
}
function Note({ children, size = 30, delay = 10, color = V.gray, style }: { children: ReactNode; size?: number; delay?: number; color?: string; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  return <div style={{ ...rise(frame, delay, 16), fontFamily: SANS, fontWeight: 500, fontSize: size, lineHeight: 1.4, color, ...style }}>{children}</div>;
}

// #10 — halftone / newsprint texture via a repeating dot pattern in multiply blend.
function HalftoneOverlay({ opacity = 0.5, blend = 'multiply' as const }: { opacity?: number; blend?: CSSProperties['mixBlendMode'] }) {
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity, mixBlendMode: blend, backgroundImage: 'radial-gradient(rgba(14,31,71,0.5) 1px, transparent 1.4px)', backgroundSize: '5px 5px' }} />
  );
}

// #4 — a Ken-Burns archival still bed with a paper scrim so text stays legible.
function ArchivalBed({ src, focal, dur, scrim = 'rgba(244,241,234,0.60)' }: { src: string; focal: { x: number; y: number }; dur: number; scrim?: string }) {
  return (
    <>
      <KenBurnsImage src={src} durationInFrames={dur} focalPoint={focal} startScale={1.06} endScale={1.2} />
      <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, ${scrim}, rgba(234,229,216,0.85))` }} />
    </>
  );
}

function PaperScene({ children, padding = 124 }: { children: ReactNode; padding?: number }) {
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center', textAlign: 'left', padding }}>
      {children}
    </div>
  );
}

function DarkScene({ children }: { children: ReactNode }) {
  return (
    <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 120% 100% at 50% 26%, ${V.navy2} 0%, ${V.navy} 100%)`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 70 }}>
      {children}
    </div>
  );
}

// a card inset used behind charts on dark scenes
function DataCard({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div style={{ position: 'relative', borderRadius: 18, background: 'rgba(4,8,22,0.55)', border: '1px solid rgba(120,150,220,0.16)', boxShadow: '0 30px 80px rgba(0,0,0,0.45)', padding: 26, ...style }}>
      {children}
    </div>
  );
}

// ════════════ 1 — COLD OPEN (archival bed + chyron + highlighter) ════════════════
function Cold() {
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <ArchivalBed src={staticFile('pharma-vox/pv-molecule.svg')} focal={{ x: 0.72, y: 0.42 }} dur={S.cold} />
      <PaperScene>
        <Tag delay={4}>Κλάδος · HS 30 / NACE C21</Tag>
        <div style={{ marginTop: 22 }}>
          <Big delay={12} size={150} color={V.navy}>Φαρμακευτικά</Big>
          <Big delay={20} size={150} color={V.navy}>Προϊόντα<span style={{ color: V.gold }}>.</span></Big>
        </div>
        <div style={{ marginTop: 22 }}>
          {/* #1 Highlighter marker swipe */}
          <Highlighter at={44} color={V.gold} durationInFrames={16} stepFps={12} style={{ fontFamily: SANS, fontWeight: 800, fontSize: 42, color: V.navy }}>
            Ελληνικές εξαγωγές προς όλες τις χώρες.
          </Highlighter>
        </div>
      </PaperScene>
      {/* #8 Chyron — news-style lower bar */}
      <Chyron at={30} label="ΑΝΑΛΥΣΗ" accent={V.gold} text="Εξαγωγές $3,04 δισ. το 2024 · #1 βιομηχανικό εξαγωγικό προϊόν — αλλά τα ⅔ είναι επανεξαγωγές." />
    </div>
  );
}

// ════════════ 2 — THE GLOBAL GIANT (big number + area chart) ══════════════════════
function GlobalGiant() {
  return (
    <DarkScene>
      <Big delay={4} size={56} color={V.paper} style={{ textAlign: 'center', letterSpacing: -1 }}>
        Μια αγορά-<span style={{ color: V.gold }}>γίγαντας.</span>
      </Big>
      <div style={{ display: 'flex', alignItems: 'center', gap: 70, marginTop: 18 }}>
        {/* #7a BigNumber — headline stat */}
        <div style={{ textAlign: 'center' }}>
          <BigNumber to={760} at={16} durationInFrames={30} fontSize={190} color={V.gold} label="δισ. $ · παγκόσμιες εξαγωγές HS 30 (2023)" format={(v) => `$${Math.round(v)}`} />
        </div>
        {/* #7b AreaChart — the multi-year climb */}
        <DataCard>
          <div style={{ fontFamily: SANS, fontWeight: 700, fontSize: 22, color: V.paper, marginBottom: 6 }}>Παγκόσμια αγορά · κορυφαίοι εξαγωγείς (δισ. $)</div>
          <AreaChart data={WORLD_MARKET} width={720} height={330} at={20} durationInFrames={54} color={V.teal} drawOn />
          <div style={{ fontFamily: MONO, fontSize: 18, color: 'rgba(255,255,255,0.6)', marginTop: 4 }}>2014 → 2023 · ≈ $672B (2023)</div>
        </DataCard>
      </div>
      <div style={{ marginTop: 22 }}>
        <Highlighter at={92} color={V.gold} durationInFrames={18} style={{ fontFamily: SANS, fontWeight: 900, fontSize: 40, color: V.paper }}>
          CAGR 6,3% — σταθερή πολυετής άνοδος.
        </Highlighter>
      </div>
      {/* #8 SourceCard */}
      <SourceCard at={26} corner="bottom-right" style={{ margin: 24 }}>UN Comtrade · 2023</SourceCard>
    </DarkScene>
  );
}

// ════════════ 3 — THE COMPETITION (bar-chart race) ═══════════════════════════════
function Competitors() {
  return (
    <DarkScene>
      <Big delay={4} size={52} color={V.paper} style={{ textAlign: 'center', letterSpacing: -1 }}>
        Ποιοι διεκδικούν τους <span style={{ color: V.gold }}>ίδιους αγοραστές;</span>
      </Big>
      <Note delay={16} size={25} color="rgba(255,255,255,0.72)" style={{ marginTop: 8, marginBottom: 14, textAlign: 'center', maxWidth: 1150 }}>
        Η αξία συγκεντρώνεται σε Γερμανία, ΗΠΑ &amp; Ιρλανδία — κόμβους πρωτότυπων &amp; βιολογικών. Η Ιρλανδία ανεβαίνει ταχύτατα.
      </Note>
      {/* #7c BarChartRace */}
      <BarChartRace data={EXPORTERS} dateKey="year" nameKey="country" valueKey="value" topN={6} width={1280} height={520} framesPerStep={44} at={16} valueFormat={(v) => `$${(Math.round(v * 10) / 10).toFixed(1)}B`} />
      <SourceCard at={20} corner="bottom-left" style={{ margin: 24 }}>UN Comtrade · εξαγωγές δισ. $ · τροχιά ενδεικτική, 2024 πραγματικά</SourceCard>
    </DarkScene>
  );
}

// ════════════ 4 — WHERE DEMAND GROWS (custom leaderboard + emphasis + drawn circle) ══
function GrowthMarkets() {
  const frame = useCurrentFrame();
  const maxV = 553;
  const barMaxW = 720;
  return (
    <PaperScene padding={118}>
      <Tag delay={2} bg={V.green} fg={V.paper}>Δυναμικοί προορισμοί</Tag>
      <Big delay={8} size={54} color={V.navy} style={{ marginTop: 14 }}>
        Πού μεγαλώνει η ζήτηση <span style={{ color: V.gray, fontWeight: 500, fontSize: 32 }}>(εισαγωγές 2018→2024)</span>
      </Big>
      <div style={{ position: 'relative', marginTop: 22, display: 'flex', flexDirection: 'column', gap: 11 }}>
        {GROWTH_MARKETS.map((r, i) => {
          const p = appearAt(frame, 14 + i * 5, 16);
          const w = Math.max(3, (r.value / maxV) * barMaxW * p);
          const top = i === 0;
          return (
            <div key={r.label} style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
              <div style={{ width: 176, textAlign: 'right', fontFamily: SANS, fontWeight: 700, fontSize: 25, color: V.navy }}>{r.label}</div>
              <div style={{ height: 28, width: w, borderRadius: 5, background: top ? V.gold : (r.color ?? V.teal), boxShadow: '2px 2px 0 rgba(14,31,71,0.12)' }} />
              <div style={{ fontFamily: SANS, fontWeight: 800, fontSize: 25, color: top ? V.red : V.navy, opacity: p }}>+{r.value}%</div>
            </div>
          );
        })}
        {/* #2 DrawOn — ring the runaway leader (Slovenia) */}
        <DrawOn shape="circle" at={44} durationInFrames={26} color={V.red} strokeWidth={5} seed="slovenia" style={{ left: 150, top: -14, width: 840, height: 70 }} />
      </div>
      <Big delay={80} size={40} color={V.navy} style={{ marginTop: 24 }}>
        Η Σλοβενία εκτοξεύθηκε <Emphasis at={94} color={V.red} scale={1.2}>+553%</Emphasis> — νέος κόμβος διαμετακόμισης.
      </Big>
    </PaperScene>
  );
}

// ════════════ 5 — WHERE GREEK PHARMA GOES (map beat) ═════════════════════════════
function MapScene() {
  return (
    <DarkScene>
      <Big delay={6} size={54} color={V.paper} style={{ letterSpacing: -1, textAlign: 'center' }}>
        Πού πηγαίνει το <span style={{ color: V.gold }}>ελληνικό φάρμακο.</span>
      </Big>
      <Note delay={18} size={25} color="rgba(255,255,255,0.72)" style={{ marginTop: 8, marginBottom: 18, textAlign: 'center', maxWidth: 1150 }}>
        ~78% προς ευρωπαϊκές αγορές · #1 προορισμός η Γερμανία (€356 εκατ.) — ενώ η μεγαλύτερη παγκόσμια αγορά, οι ΗΠΑ, μένει ευκαιρία.
      </Note>
      <div style={{ position: 'relative', width: 1220, height: 600, borderRadius: 18, background: 'rgba(4,8,22,0.6)', border: '1px solid rgba(120,150,220,0.18)', boxShadow: '0 30px 80px rgba(0,0,0,0.45)', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {/* #6 GeoMap + Choropleth + Route + Pin */}
        <GeoMap projection="naturalEarth" features={world} width={1200} height={580}>
          <Choropleth data={DEMAND} colors={['#16264f', V.teal]} at={16} durationInFrames={34} />
          <Route from={CITY.athens} to={CITY.berlin} arc color={V.gold} strokeWidth={4} drawOn={{ from: 60, frames: 34 }} />
          <Route from={CITY.athens} to={CITY.vienna} arc color={V.teal} strokeWidth={3} drawOn={{ from: 74, frames: 30 }} />
          <Route from={CITY.athens} to={CITY.paris} arc color={V.teal} strokeWidth={3} drawOn={{ from: 84, frames: 32 }} />
          <Route from={CITY.athens} to={CITY.nicosia} arc color={V.teal} strokeWidth={3} drawOn={{ from: 94, frames: 26 }} />
          <Route from={CITY.athens} to={CITY.london} arc color={V.teal} strokeWidth={3} drawOn={{ from: 104, frames: 34 }} />
          {/* long-haul opportunity route to the biggest market */}
          <Route from={CITY.athens} to={CITY.newYork} arc color={V.red} strokeWidth={3} drawOn={{ from: 128, frames: 46 }} />
          <Pin lnglat={CITY.athens} label="Ελλάδα" color={V.gold} at={48} />
          <Pin lnglat={CITY.berlin} label="Γερμανία · €356εκ" color={V.gold} at={96} />
          <Pin lnglat={CITY.newYork} label="ΗΠΑ · #1 παγκόσμια αγορά" color={V.red} at={168} />
        </GeoMap>
      </div>
      {/* #2 DrawOn — an arrow pointing at the Greece hub */}
      <SourceCard at={30} corner="bottom-right" style={{ margin: 24 }}>UN Comtrade · ΕΛΣΤΑΤ · εξαγωγές 2024</SourceCard>
    </DarkScene>
  );
}

// ════════════ 6 — GREECE RISES (area chart + big number) ═════════════════════════
function GreeceRises() {
  return (
    <PaperScene padding={120}>
      <Tag delay={2} bg={V.blue} fg={V.paper}>Θέση Ελλάδας</Tag>
      <div style={{ display: 'flex', alignItems: 'center', gap: 64, marginTop: 16, width: '100%' }}>
        <div>
          <Big delay={8} size={62} color={V.navy}>
            Μικρό μερίδιο — <span style={{ color: V.green }}>ταχύτατη άνοδος.</span>
          </Big>
          <div style={{ marginTop: 18 }}>
            {/* #7e AreaChart — Greek exports climb */}
            <AreaChart data={GREEK_EXPORTS} width={720} height={300} at={16} durationInFrames={52} color={V.blue} drawOn />
            <div style={{ fontFamily: MONO, fontSize: 18, color: V.gray, marginTop: 4 }}>εκατ. $ · 2014 → 2024 · $3.043M (2024)</div>
          </div>
        </div>
        <div style={{ textAlign: 'center', marginLeft: 'auto' }}>
          {/* #7f BigNumber */}
          <BigNumber to={8.2} at={30} durationInFrames={30} fontSize={168} color={V.green} label="% CAGR εξαγωγών 2014–2024" format={(v) => `${(Math.round(v * 10) / 10).toFixed(1)}`} />
          <Big delay={70} size={34} color={V.navy} style={{ marginTop: 8 }}>
            <Emphasis at={84} color={V.green} scale={1.2}>διπλάσιος</Emphasis> του παγκόσμιου
          </Big>
        </div>
      </div>
      <div style={{ marginTop: 22 }}>
        <Highlighter at={120} color={V.gold} durationInFrames={18} style={{ fontFamily: SANS, fontWeight: 900, fontSize: 40, color: V.navy }}>
          Από $1,38 σε $3,04 δισ. — #1 βιομηχανικό εξαγωγικό προϊόν το 2025.
        </Highlighter>
      </div>
    </PaperScene>
  );
}

// ════════════ 7 — THE GOTCHA (real b-roll, treated) ══════════════════════════════
function Gotcha() {
  const frame = useCurrentFrame();
  const rows = [
    { n: 'Εγχώρια παραγωγή', v: '~34%', c: V.teal, d: 16 },
    { n: 'Επανεξαγωγές (παράλληλο εμπόριο)', v: '~66%', c: V.red, d: 40 },
  ];
  return (
    <div style={{ position: 'absolute', inset: 0, background: V.navy, overflow: 'hidden' }}>
      {/* #5 AIClip — real footage composited under the type, blurred + duotoned into a
          moody texture (standard Vox b-roll treatment) so it reads as light, not content. */}
      <AIClip src={staticFile('pharma-vox/pv-broll.mp4')} startFrom={20} playbackRate={1} fit="cover" style={{ filter: 'blur(3px) saturate(1.1) contrast(1.05) brightness(1.05)' }} />
      <div style={{ position: 'absolute', inset: 0, background: V.red, mixBlendMode: 'multiply', opacity: 0.16 }} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(8,10,26,0.9) 0%, rgba(8,10,26,0.66) 55%, rgba(8,10,26,0.42) 100%)' }} />
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 118 }}>
        <Tag delay={4} bg={V.red} fg={V.paper}>Η παγίδα των μεγεθών</Tag>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 24 }}>
          {rows.map((r, i) => {
            const a = appearAt(frame, r.d, 10);
            return (
              <div key={i} style={{ opacity: a, transform: `translateX(${(1 - a) * -30}px)`, display: 'flex', alignItems: 'baseline', gap: 24 }}>
                <span style={{ fontFamily: SANS, fontWeight: 900, fontSize: 60, color: r.c, minWidth: 200 }}>{r.v}</span>
                <span style={{ fontFamily: SANS, fontWeight: 700, fontSize: 40, color: V.paper }}>{r.n}</span>
              </div>
            );
          })}
        </div>
        <div style={{ position: 'relative', marginTop: 26 }}>
          <Big delay={78} size={58} color={V.paper}>
            Τα <Emphasis at={96} color={V.red} scale={1.24}>⅔</Emphasis> των «εξαγωγών» δεν είναι εγχώρια παραγωγή.
          </Big>
          {/* #2 DrawOn — circle the 66% caveat */}
          <DrawOn shape="circle" at={60} durationInFrames={26} color={V.red} strokeWidth={5} seed="reexports" style={{ left: -18, top: -150, width: 360, height: 120 }} />
        </div>
        <Note delay={110} size={28} color="rgba(255,255,255,0.76)" style={{ marginTop: 12 }}>
          Ακριβέστερος δείκτης παραγωγής: η <span style={{ color: V.gold, fontWeight: 700 }}>ΑΠΑ C21 — €1,30 δισ.</span>
        </Note>
      </div>
      <SourceCard at={20} corner="bottom-right" raw style={{ margin: 22 }}>EDJNet · Eurostat · OECD TiVA</SourceCard>
      <HalftoneOverlay opacity={0.22} blend="screen" />
    </div>
  );
}

// ════════════ 8 — THE REAL PRODUCTION BASE (comparison bars) ═════════════════════
function RealBase() {
  const frame = useCurrentFrame();
  const rows = [
    { label: 'Ελλάδα', value: 1.3, color: V.blue },
    { label: 'Γερμανία', value: 25.7, color: '#b9b3a2' },
  ];
  const maxV = 25.7;
  const barMaxW = 700;
  return (
    <DarkScene>
      <Big delay={4} size={52} color={V.paper} style={{ textAlign: 'center', letterSpacing: -1 }}>
        Η πραγματική <span style={{ color: V.gold }}>παραγωγική βάση.</span>
      </Big>
      <Note delay={16} size={25} color="rgba(255,255,255,0.72)" style={{ marginTop: 8, marginBottom: 16, textAlign: 'center', maxWidth: 1050 }}>
        Ακαθάριστη Προστιθέμενη Αξία κλάδου (C21, 2024) — μικρή έναντι των μεγάλων κόμβων, αλλά σε ισχυρή τροχιά.
      </Note>
      <DataCard style={{ padding: '34px 54px' }}>
        {/* #7g head-to-head bars (custom — the kit's ComparisonBars clips the max-value
            end label at its SVG viewport, so this keeps the €25.7 label fully on-screen) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
          {rows.map((d, i) => {
            const p = appearAt(frame, 18 + i * 12, 28);
            const w = Math.max(8, (d.value / maxV) * barMaxW * p);
            return (
              <div key={d.label} style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
                <div style={{ width: 150, textAlign: 'right', fontFamily: SANS, fontWeight: 700, fontSize: 26, color: V.paper }}>{d.label}</div>
                <div style={{ height: 52, width: w, borderRadius: 8, background: d.color, boxShadow: '3px 3px 0 rgba(0,0,0,0.22)' }} />
                <div style={{ fontFamily: SANS, fontWeight: 800, fontSize: 26, color: V.paper, opacity: p }}>€{d.value.toFixed(1)} δισ.</div>
              </div>
            );
          })}
        </div>
        <div style={{ fontFamily: MONO, fontSize: 17, color: 'rgba(255,255,255,0.6)', textAlign: 'center', marginTop: 18 }}>ΑΠΑ/GVA κλάδου C21 (2024)</div>
      </DataCard>
      <div style={{ display: 'flex', alignItems: 'center', gap: 40, marginTop: 20 }}>
        <BigNumber to={69} at={40} durationInFrames={28} fontSize={120} color={V.green} label="% άνοδος ΑΠΑ C21 (2014→2024)" format={(v) => `+${Math.round(v)}`} />
        <Note delay={64} size={26} color="rgba(255,255,255,0.8)" style={{ maxWidth: 560 }}>
          Πρωταθλητές CDMO/γενοσήμων: <span style={{ color: V.gold, fontWeight: 700 }}>DEMO</span> (96 χώρες, προμηθευτής ΟΗΕ/ΠΟΥ), Pharmathen (90+), Rafarm (60+).
        </Note>
      </div>
    </DarkScene>
  );
}

// ════════════ 9 — THE OPENING (regulatory timeline) ══════════════════════════════
// On a dark card so the Timeline's light-ink event labels read (the kit styles chart
// text for dark surfaces — the earlier paper version rendered them white-on-white).
function RegOpening() {
  return (
    <DarkScene>
      <Tag delay={2} bg={V.gold} fg={V.navy}>Κανονιστικό πλαίσιο · η ευκαιρία</Tag>
      <Big delay={8} size={56} color={V.paper} style={{ marginTop: 14, textAlign: 'center' }}>
        Η μεγαλύτερη μεταρρύθμιση σε <Emphasis at={30} color={V.red} scale={1.16}>20+ έτη.</Emphasis>
      </Big>
      {/* #7h Timeline */}
      <Timeline events={REG} from={20} durationInFrames={90} color={V.teal} width={1500} height={220} style={{ marginTop: 10 }} />
      <div style={{ position: 'relative', marginTop: 6 }}>
        {/* #1 Highlighter */}
        <Highlighter at={112} color={V.gold} durationInFrames={18} style={{ fontFamily: SANS, fontWeight: 900, fontSize: 40, color: V.navy }}>
          Διευρυμένη Bolar &amp; σχήμα «8+1» — υπέρ των ελληνικών γενοσήμων.
        </Highlighter>
        {/* #2 DrawOn — underline the payoff */}
        <DrawOn shape="underline" at={136} durationInFrames={22} color={V.red} strokeWidth={5} seed="bolar" style={{ left: 0, top: 46, width: 860, height: 40 }} />
      </div>
    </DarkScene>
  );
}

// ════════════ 10 — SIGN-OFF (archival bed + highlighter + CTA) ═══════════════════
function Signoff() {
  const frame = useCurrentFrame();
  const list = [
    'Πιστοποιήσεις GMP/GDP — το «διαβατήριο»',
    'Στόχευση σύνθετων γενοσήμων & CDMO — από όγκο σε αξία',
    'ESG/CSRD ως κριτήριο επιλογής προμηθευτή',
  ];
  const cta = appearAt(frame, 70, 12);
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <ArchivalBed src={staticFile('pharma-vox/pv-europe.svg')} focal={{ x: 0.42, y: 0.5 }} dur={S.sign} scrim="rgba(244,241,234,0.62)" />
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center', padding: 120 }}>
        <Big delay={4} size={72} color={V.navy}>Μία έκθεση = <span style={{ color: V.teal }}>δεκάδες αγορές.</span></Big>
        <div style={{ marginTop: 16 }}>
          <Highlighter at={24} color={V.gold} durationInFrames={18} style={{ fontFamily: SANS, fontWeight: 900, fontSize: 52, color: V.navy }}>
            CPhI Worldwide — η πύλη για μια ΜΜΕ.
          </Highlighter>
        </div>
        <div style={{ marginTop: 26, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {list.map((t, i) => {
            const a = appearAt(frame, 40 + i * 10, 12);
            return (
              <div key={i} style={{ opacity: a, transform: `translateX(${(1 - a) * -20}px)`, display: 'flex', alignItems: 'center', gap: 14, fontFamily: SANS, fontWeight: 600, fontSize: 27, color: V.ink }}>
                <span style={{ color: V.gold, fontWeight: 900 }}>▸</span>{t}
              </div>
            );
          })}
        </div>
        <div style={{ opacity: cta, transform: `translateY(${(1 - cta) * 14}px)`, marginTop: 30, display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ fontFamily: SANS, fontWeight: 800, fontSize: 25, color: V.paper, background: V.navy, borderRadius: 6, padding: '15px 30px' }}>
            Παρατηρητήριο Εξωστρέφειας
          </div>
          <div style={{ fontFamily: MONO, fontSize: 21, letterSpacing: 1, color: V.navy }}>ΒΑΑ/ΟΧΕ ΑΣΔΑ · Ιούνιος 2026</div>
        </div>
      </div>
    </div>
  );
}

// ════════════ global fade bookends ═══════════════════════════════════════════════
function FadeBookends() {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 16, TOTAL - 18, TOTAL - 1], [1, 0, 0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', inset: 0, background: V.navy, opacity, pointerEvents: 'none' }} />;
}

// ════════════ composition ════════════════════════════════════════════════════════
const cut = (dir: 'from-left' | 'from-right') => ({ timing: linearTiming({ durationInFrames: TXN }), present: whipPan(dir) });

function PharmaVox() {
  return (
    <PostProcessLayer grain vignette>
      <div style={{ position: 'absolute', inset: 0, background: V.paper, color: V.ink, fontFamily: SANS, overflow: 'hidden' }}>
        {/* #9 CameraTrack — a persistent virtual-camera drift across every cut */}
        <CameraTrack keyframes={[{ at: 0, zoom: 1.035, x: 10, y: 6 }, { at: TOTAL, zoom: 1.075, x: -10, y: -6 }]}>
          {/* #9 TransitionSeries + whipPan — the fast-cut editorial spine */}
          <TransitionSeries>
            <TransitionSeries.Scene durationInFrames={S.cold}><Cold /></TransitionSeries.Scene>
            <TransitionSeries.Transition {...cut('from-right')} />
            <TransitionSeries.Scene durationInFrames={S.giant}><GlobalGiant /></TransitionSeries.Scene>
            <TransitionSeries.Transition {...cut('from-right')} />
            <TransitionSeries.Scene durationInFrames={S.race}><Competitors /></TransitionSeries.Scene>
            <TransitionSeries.Transition {...cut('from-left')} />
            <TransitionSeries.Scene durationInFrames={S.growth}><GrowthMarkets /></TransitionSeries.Scene>
            <TransitionSeries.Transition {...cut('from-right')} />
            <TransitionSeries.Scene durationInFrames={S.map}><MapScene /></TransitionSeries.Scene>
            <TransitionSeries.Transition {...cut('from-left')} />
            <TransitionSeries.Scene durationInFrames={S.greece}><GreeceRises /></TransitionSeries.Scene>
            <TransitionSeries.Transition {...cut('from-right')} />
            <TransitionSeries.Scene durationInFrames={S.gotcha}><Gotcha /></TransitionSeries.Scene>
            <TransitionSeries.Transition {...cut('from-left')} />
            <TransitionSeries.Scene durationInFrames={S.base}><RealBase /></TransitionSeries.Scene>
            <TransitionSeries.Transition {...cut('from-right')} />
            <TransitionSeries.Scene durationInFrames={S.reg}><RegOpening /></TransitionSeries.Scene>
            <TransitionSeries.Transition {...cut('from-right')} />
            <TransitionSeries.Scene durationInFrames={S.sign}><Signoff /></TransitionSeries.Scene>
          </TransitionSeries>
        </CameraTrack>
        {/* #10 newsprint texture fixed to the frame */}
        <HalftoneOverlay opacity={0.42} />
        <FadeBookends />
      </div>
    </PostProcessLayer>
  );
}

registerComposition({ id: 'pharma-vox', component: PharmaVox, durationInFrames: TOTAL, fps: FPS, width: WIDTH, height: HEIGHT });
