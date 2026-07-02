import type { CSSProperties, ReactNode } from 'react';
import { registerComposition, useCurrentFrame, interpolate, staticFile } from '@motioncore/core';
import { Highlighter, Emphasis, DrawOn, KenBurnsImage, SourceCard, Chyron, PostProcessLayer } from '@motioncore/motion-kernel';
import { AIClip } from '@motioncore/media';
import { GeoMap, Choropleth, Route, Pin } from '@motioncore/maps';
import { BarChartRace, Timeline, BigNumber } from '@motioncore/charts';
import { TransitionSeries, CameraTrack, linearTiming, whipPan } from '@motioncore/transitions';
import { world, CITY } from './world-lowpoly';

/**
 * `booleans-vox` — the FULL-COLLAGE companion to `booleans.tsx`. Same topic (Boolean
 * truthiness in Bitcoin Script, glossary module 03) and same Vox editorial register,
 * but where `booleans.tsx` deliberately stayed on a flat paper canvas, this piece
 * exercises EVERY Vox signature the motioncore kit ships — so you can render both and
 * compare the "generic kinetic type" version against the real "Vox collage" version.
 *
 * Signature → component, all used below:
 *   1  Highlighter marker swipe ............ <Highlighter>            (kinetic-text)
 *   2  Hand-drawn circles/arrows ........... <DrawOn>                 (annotations)
 *   3  Word-pop emphasis ................... <Emphasis>               (kinetic-text)
 *   4  Photo bed / archival stills ......... <KenBurnsImage>          (motion-kernel)
 *   5  Cut-out b-roll & AI footage ......... <AIClip>/<OffthreadVideo>(media)
 *   6  Animated maps ...................... <GeoMap>/<Choropleth>/<Route>/<Pin> (maps)
 *   7  Data viz / bar-chart-race .......... <BarChartRace>/<Timeline>/<BigNumber> (charts)
 *   8  Source cards & citations ........... <SourceCard>/<Chyron>    (lower-thirds)
 *   9  Virtual-camera whip-pans ........... <CameraTrack>/whipPan()/<TransitionSeries> (transitions)
 *   10 Halftone / newsprint texture ....... CSS mix-blend-mode        (real Chrome)
 *
 * Determinism note: this piece prioritises the LOOK. <CameraTrack> applies a gentle
 * scale to the whole frame (incl. text), which is a known chunk-continuity tradeoff
 * (SPEC §11) — fine for a single-process render, but keep the zoom subtle. Everything
 * else (Highlighter width-swipe, Emphasis translate, DrawOn/route stroke-dashoffset,
 * chart/map SVG geometry, KenBurns/OffthreadVideo <img>) is determinism-safe.
 */

const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 30;

const S = { cold: 168, wrong: 168, rule: 246, map: 264, data: 264, gotcha: 168, signoff: 132 };
const TXN = 16; // linear transition length (frames) per cut
const SCENES = Object.values(S);
const TOTAL = SCENES.reduce((a, b) => a + b, 0) - (SCENES.length - 1) * TXN; // 1314 = 43.8s

// ── Vox editorial palette (light) ─────────────────────────────────────────────────
const V = {
  paper: '#f4f1e9',
  paper2: '#eae6da',
  ink: '#17171a',
  red: '#e5352b',
  yellow: '#ffe14d',
  blue: '#2a7de1',
  green: '#37a35b',
  gray: '#8a857a',
  dark: '#0b1024',
  dark2: '#111834',
} as const;

const SANS = '"Helvetica Neue", "Arial Black", Arial, "Segoe UI", sans-serif';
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

// ════════════ shared editorial furniture ════════════════════════════════════════
function Tag({ children, delay = 0, bg = V.red }: { children: ReactNode; delay?: number; bg?: string }) {
  const frame = useCurrentFrame();
  return (
    <div style={{ ...rise(frame, delay, 12), display: 'inline-flex', alignItems: 'center', gap: 10, fontFamily: SANS, fontWeight: 800, fontSize: 18, letterSpacing: 3, textTransform: 'uppercase', color: V.paper, background: bg, padding: '8px 16px', borderRadius: 4 }}>
      <span style={{ width: 8, height: 8, borderRadius: '50%', background: V.paper }} />
      {children}
    </div>
  );
}
function Big({ children, size = 96, delay = 4, color = V.ink, style }: { children: ReactNode; size?: number; delay?: number; color?: string; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  return <div style={{ ...rise(frame, delay, 26), fontFamily: SANS, fontWeight: 900, fontSize: size, lineHeight: 1.02, letterSpacing: -2, color, ...style }}>{children}</div>;
}
function Note({ children, size = 30, delay = 10, color = V.gray, style }: { children: ReactNode; size?: number; delay?: number; color?: string; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  return <div style={{ ...rise(frame, delay, 16), fontFamily: SANS, fontWeight: 500, fontSize: size, lineHeight: 1.4, color, ...style }}>{children}</div>;
}

// #10 — halftone / newsprint texture via a repeating dot pattern in multiply blend.
function HalftoneOverlay({ opacity = 0.5, blend = 'multiply' as const }: { opacity?: number; blend?: CSSProperties['mixBlendMode'] }) {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        opacity,
        mixBlendMode: blend,
        backgroundImage: 'radial-gradient(rgba(23,23,26,0.55) 1px, transparent 1.4px)',
        backgroundSize: '5px 5px',
      }}
    />
  );
}

// #4 — a Ken-Burns archival still bed with a paper scrim so text stays legible.
function ArchivalBed({ src, focal, dur, scrim = 'rgba(244,241,233,0.62)' }: { src: string; focal: { x: number; y: number }; dur: number; scrim?: string }) {
  return (
    <>
      <KenBurnsImage src={src} durationInFrames={dur} focalPoint={focal} startScale={1.06} endScale={1.2} />
      <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, ${scrim}, rgba(234,230,218,0.86))` }} />
    </>
  );
}

// A left-aligned "editorial page" scene (light paper).
function PaperScene({ children, padding = 110 }: { children: ReactNode; padding?: number }) {
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center', textAlign: 'left', padding }}>
      {children}
    </div>
  );
}

// A centered "data card" scene (dark inset — where charts/maps read best).
function DarkScene({ children }: { children: ReactNode }) {
  return (
    <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 120% 100% at 50% 30%, ${V.dark2} 0%, ${V.dark} 100%)`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 70 }}>
      {children}
    </div>
  );
}

// #7c — a byte "evidence card" stamped TRUE / FALSE (kept from the flat version).
function ByteCard({ value, note, truthy, appear = 1, tilt = 0 }: { value: string; note: string; truthy: boolean; appear?: number; tilt?: number }) {
  const col = truthy ? V.green : V.red;
  return (
    <div style={{ opacity: appear, transform: `translateY(${(1 - appear) * 24}px) rotate(${tilt}deg)`, position: 'relative', width: 240, background: V.paper, border: `2px solid ${V.ink}`, borderRadius: 6, padding: '22px 18px 18px', boxShadow: '6px 8px 0 rgba(23,23,26,0.16)' }}>
      <div style={{ fontFamily: MONO, fontSize: 34, fontWeight: 700, color: V.ink }}>{value}</div>
      <div style={{ fontFamily: SANS, fontSize: 16, color: V.gray, marginTop: 8 }}>{note}</div>
      <div style={{ position: 'absolute', right: -14, bottom: -14, transform: 'rotate(-8deg)', fontFamily: SANS, fontWeight: 900, fontSize: 22, letterSpacing: 1, color: V.paper, background: col, padding: '6px 12px', borderRadius: 4, boxShadow: '3px 3px 0 rgba(23,23,26,0.2)' }}>
        {truthy ? 'TRUE' : 'FALSE'}
      </div>
    </div>
  );
}

// ════════════ 1 — COLD OPEN (archival bed + chyron + highlighter) ════════════════
function Cold() {
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <ArchivalBed src={staticFile('booleans-vox/bv-archival.svg')} focal={{ x: 0.42, y: 0.45 }} dur={S.cold} />
      <PaperScene>
        <Tag delay={4}>Script · Booleans · Module 03</Tag>
        <div style={{ marginTop: 24 }}>
          <Big delay={12} size={158}>
            <span style={{ color: V.ink }}>TRUE</span> <span style={{ color: V.gray, fontWeight: 400, fontSize: 92 }}>or</span> <span style={{ color: V.red }}>FALSE?</span>
          </Big>
        </div>
        <div style={{ marginTop: 26 }}>
          {/* #1 Highlighter marker swipe */}
          <Highlighter at={40} color={V.yellow} durationInFrames={16} stepFps={12} style={{ fontFamily: SANS, fontWeight: 800, fontSize: 46, color: V.ink }}>
            Bitcoin's rule is weirder than you think.
          </Highlighter>
        </div>
      </PaperScene>
      {/* #8 Chyron — news-style lower bar */}
      <Chyron at={30} label="BREAKING" accent={V.red} text="In Bitcoin Script, 0xFF counts as TRUE — and so does almost everything else." />
    </div>
  );
}

// ════════════ 2 — THE INTUITION IS WRONG (drawn circle + emphasis) ═══════════════
function Wrong() {
  return (
    <PaperScene>
      <Note delay={4} size={34} color={V.ink} style={{ fontWeight: 700 }}>You'd assume it works like everywhere else:</Note>
      <div style={{ position: 'relative', marginTop: 30 }}>
        <Big delay={16} size={96}><span style={{ color: V.gray }}>0</span> <span style={{ fontSize: 48, color: V.gray, fontWeight: 500 }}>means</span> <span style={{ color: V.red }}>false</span></Big>
        {/* #2 DrawOn — hand-drawn circle scribbled around "0 means false" */}
        <DrawOn shape="circle" at={40} durationInFrames={26} color={V.red} strokeWidth={5} seed="wrong-0" style={{ left: -34, top: -26, width: 520, height: 170 }} />
      </div>
      <div style={{ marginTop: 26 }}>
        <Big delay={30} size={96}><span style={{ color: V.gray }}>1</span> <span style={{ fontSize: 48, color: V.gray, fontWeight: 500 }}>means</span> <span style={{ color: V.green }}>true</span></Big>
      </div>
      <Big delay={72} size={62} color={V.ink} style={{ marginTop: 44 }}>
        {/* #3 Emphasis — word pop on "stranger" */}
        In Bitcoin Script… it's <Emphasis at={92} color={V.red}>stranger</Emphasis> than that.
      </Big>
      {/* a small drawn arrow underscoring the punchline (reveals via stroke-dashoffset from `at`) */}
      <div style={{ position: 'relative', width: 220, height: 90 }}>
        <DrawOn shape="arrow" at={104} durationInFrames={20} color={V.blue} strokeWidth={5} seed="wrong-arrow" style={{ left: 40, top: 0, width: 150, height: 90 }} />
      </div>
    </PaperScene>
  );
}

// ════════════ 3 — THE RULE (byte gallery + big number + highlighter) ═════════════
function Rule() {
  const frame = useCurrentFrame();
  const cards = [
    { value: '[ ]', note: 'empty array', truthy: false, tilt: -2, d: 24 },
    { value: '0x80', note: 'negative zero', truthy: false, tilt: 2, d: 38 },
    { value: '0x01', note: 'the number 1', truthy: true, tilt: -1.5, d: 92 },
    { value: '0xFF', note: '255', truthy: true, tilt: 2, d: 106 },
    { value: '0x0100', note: '256 · two bytes', truthy: true, tilt: -2, d: 120 },
  ];
  return (
    <PaperScene padding={90}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 60, width: '100%' }}>
        <div>
          <Note delay={2} size={28} color={V.ink} style={{ fontWeight: 800, letterSpacing: 1 }}>THE ACTUAL RULE →</Note>
          <div style={{ display: 'flex', gap: 22, marginTop: 26, flexWrap: 'wrap', maxWidth: 1120, alignItems: 'flex-start' }}>
            {cards.map((c, i) => (
              <ByteCard key={i} value={c.value} note={c.note} truthy={c.truthy} tilt={c.tilt} appear={appearAt(frame, c.d, 12)} />
            ))}
          </div>
        </div>
        {/* #7a BigNumber — the takeaway stat */}
        <div style={{ marginLeft: 'auto', textAlign: 'center', paddingRight: 20 }}>
          <BigNumber to={2} at={140} durationInFrames={26} fontSize={210} color={V.red} label="ways to be false" format={(v) => String(Math.round(v))} />
        </div>
      </div>
      <div style={{ marginTop: 48 }}>
        <Highlighter at={178} color={V.yellow} durationInFrames={18} style={{ fontFamily: SANS, fontWeight: 900, fontSize: 52, color: V.ink }}>
          Empty, or negative zero. Everything else is TRUE.
        </Highlighter>
      </div>
    </PaperScene>
  );
}

// ════════════ 4 — GLOBAL NETWORK (the Johnny-Harris map beat) ════════════════════
function NetworkMap() {
  const nodesByRegion: Record<string, number> = { NA: 8200, EU: 9100, AS: 6400, SA: 1200, AF: 800, OC: 1500 };
  return (
    <DarkScene>
      <Big delay={6} size={56} color={V.paper} style={{ letterSpacing: -1, textAlign: 'center' }}>
        Every node applies the <span style={{ color: V.yellow }}>same</span> rule.
      </Big>
      <Note delay={18} size={26} color="rgba(255,255,255,0.7)" style={{ marginTop: 10, marginBottom: 22, textAlign: 'center', maxWidth: 1100 }}>
        ~27,000 machines worldwide check truthiness byte-for-byte — a payment only settles if they all agree.
      </Note>
      <div style={{ position: 'relative', width: 1200, height: 600, borderRadius: 18, background: 'rgba(4,6,16,0.6)', border: '1px solid rgba(120,140,220,0.18)', boxShadow: '0 30px 80px rgba(0,0,0,0.45)', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {/* #6 GeoMap + Choropleth + Route + Pin */}
        <GeoMap projection="naturalEarth" features={world} width={1180} height={580}>
          <Choropleth data={nodesByRegion} colors={['#16204a', V.blue]} at={20} durationInFrames={34} />
          <Route from={CITY.london} to={CITY.newYork} arc color={V.red} strokeWidth={4} drawOn={{ from: 74, frames: 44 }} />
          <Route from={CITY.newYork} to={CITY.tokyo} arc color={V.yellow} strokeWidth={3} drawOn={{ from: 118, frames: 46 }} />
          <Pin lnglat={CITY.london} label="London" color={V.yellow} at={60} />
          <Pin lnglat={CITY.newYork} label="New York" color={V.yellow} at={104} />
          <Pin lnglat={CITY.tokyo} label="Tokyo" color={V.yellow} at={150} />
          <Pin lnglat={CITY.saoPaulo} label="São Paulo" color={V.yellow} at={168} />
        </GeoMap>
      </div>
      {/* #8 SourceCard — citation for the on-screen data */}
      <SourceCard at={40} corner="bottom-right" style={{ margin: 24 }}>Bitnodes — reachable nodes, 2024</SourceCard>
    </DarkScene>
  );
}

// ════════════ 5 — DATA (bar-chart race → timeline) ═══════════════════════════════
const RACE = ((): Array<{ year: number; country: string; nodes: number }> => {
  const series: Record<string, number[]> = {
    'United States': [3800, 4700, 6100, 7400, 8200],
    Germany: [1600, 2100, 2600, 1900, 1750],
    France: [700, 900, 1200, 1500, 1650],
    Netherlands: [900, 1000, 1150, 1250, 1300],
    Canada: [500, 650, 780, 900, 1000],
    Singapore: [300, 520, 700, 820, 900],
  };
  const years = [2016, 2018, 2020, 2022, 2024];
  const rows: Array<{ year: number; country: string; nodes: number }> = [];
  years.forEach((year, i) => {
    for (const country of Object.keys(series)) rows.push({ year, country, nodes: series[country]![i]! });
  });
  return rows;
})();

const MILESTONES = [
  { at: 0, label: '2009 · Genesis' },
  { at: 1, label: '2010 · value rules' },
  { at: 2, label: '2012 · P2SH' },
  { at: 3, label: '2017 · SegWit' },
  { at: 4, label: '2021 · Taproot' },
];

function DataScene() {
  const frame = useCurrentFrame();
  const raceOpacity = fadeInOut(frame, 0, 12, 150, 168);
  const timeOpacity = interpolate(frame, [160, 178], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeInOutCubic });
  return (
    <DarkScene>
      {/* Part 1 — the network grew (bar-chart race) */}
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 70, opacity: raceOpacity }}>
        <Big delay={4} size={52} color={V.paper} style={{ textAlign: 'center', letterSpacing: -1 }}>
          The network kept <span style={{ color: V.yellow }}>growing</span> —
        </Big>
        {/* #7b BarChartRace */}
        <BarChartRace data={RACE} dateKey="year" nameKey="country" valueKey="nodes" topN={6} width={1240} height={520} framesPerStep={30} at={12} valueFormat={(v) => Math.round(v).toLocaleString('en-US')} style={{ marginTop: 8 }} />
        <SourceCard at={20} corner="bottom-left" style={{ margin: 24 }}>Bitnodes — reachable nodes by country</SourceCard>
      </div>
      {/* Part 2 — on rules set years ago (timeline) */}
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 70, opacity: timeOpacity }}>
        <Big size={52} color={V.paper} style={{ textAlign: 'center', letterSpacing: -1 }}>
          — on consensus rules set <span style={{ color: V.yellow }}>years ago.</span>
        </Big>
        {/* #7c Timeline */}
        <Timeline events={MILESTONES} from={172} durationInFrames={80} color={V.blue} width={1500} height={280} style={{ marginTop: 30 }} />
        <Note delay={250} size={24} color="rgba(255,255,255,0.66)" style={{ marginTop: 6 }}>
          The truthiness rule hasn't changed since day one.
        </Note>
      </div>
    </DarkScene>
  );
}

// ════════════ 6 — THE GOTCHA (real b-roll footage, treated) ══════════════════════
function Gotcha() {
  const frame = useCurrentFrame();
  const rows = [
    { n: '255?', v: 'true', c: V.green, d: 14 },
    { n: '256?', v: 'true', c: V.green, d: 34 },
    { n: 'a million?', v: 'true', c: V.green, d: 54 },
  ];
  return (
    <div style={{ position: 'absolute', inset: 0, background: V.dark, overflow: 'hidden' }}>
      {/* #5 AIClip / OffthreadVideo — real footage composited under the type. It is
          blurred + desaturated so the source clip's own text becomes a moody texture
          rather than competing with the overlay (standard Vox b-roll treatment). */}
      <AIClip src={staticFile('broll/chain.mp4')} startFrom={90} playbackRate={1} fit="cover" style={{ filter: 'blur(5px) saturate(0.5) contrast(1.05) brightness(0.8)' }} />
      {/* duotone + legibility treatment (blend the footage toward the Vox palette) */}
      <div style={{ position: 'absolute', inset: 0, background: V.red, mixBlendMode: 'multiply', opacity: 0.28 }} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(7,5,12,0.92) 0%, rgba(7,5,12,0.78) 55%, rgba(7,5,12,0.6) 100%)' }} />
      <div style={{ position: 'absolute', inset: 0, background: 'rgba(6,5,12,0.34)' }} />
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 120 }}>
        <Tag delay={4} bg={V.ink}>The gotcha</Tag>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 26 }}>
          {rows.map((r, i) => {
            const a = appearAt(frame, r.d, 10);
            return (
              <div key={i} style={{ opacity: a, transform: `translateX(${(1 - a) * -30}px)`, display: 'flex', alignItems: 'baseline', gap: 24 }}>
                <span style={{ fontFamily: SANS, fontWeight: 900, fontSize: 70, color: V.paper, minWidth: 420 }}>{r.n}</span>
                <span style={{ fontFamily: SANS, fontWeight: 900, fontSize: 70, color: r.c }}>{r.v}</span>
              </div>
            );
          })}
        </div>
        <Big delay={92} size={66} color={V.paper} style={{ marginTop: 26 }}>
          Only <Emphasis at={112} color={V.red}>negative zero</Emphasis> flips to false.
        </Big>
        <Note delay={128} size={30} color="rgba(255,255,255,0.72)" style={{ marginTop: 10 }}>
          Truth isn't a number — it's a <span style={{ color: V.yellow, fontWeight: 700 }}>pattern of bytes.</span>
        </Note>
      </div>
      <SourceCard at={20} corner="bottom-right" raw style={{ margin: 22 }}>b-roll · bitcoinmachine.cc</SourceCard>
      <HalftoneOverlay opacity={0.28} blend="screen" />
    </div>
  );
}

// ════════════ 7 — SIGN-OFF (archival bed + highlighter + CTA) ════════════════════
function Signoff() {
  const frame = useCurrentFrame();
  const url = appearAt(frame, 40, 12);
  const btn = appearAt(frame, 54, 12);
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <ArchivalBed src={staticFile('booleans-vox/bv-circuit.svg')} focal={{ x: 0.5, y: 0.42 }} dur={S.signoff} scrim="rgba(244,241,233,0.66)" />
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center', padding: 120 }}>
        <Big delay={4} size={78} color={V.ink}>In Script, <span style={{ color: V.green }}>TRUE</span> just means:</Big>
        <div style={{ marginTop: 18 }}>
          <Highlighter at={26} color={V.yellow} durationInFrames={18} style={{ fontFamily: SANS, fontWeight: 900, fontSize: 78, color: V.ink }}>
            not empty, not negative zero.
          </Highlighter>
        </div>
        <div style={{ opacity: url, marginTop: 42, fontFamily: MONO, fontSize: 27, letterSpacing: 2, color: V.blue }}>
          bitcoinmachine.cc<span style={{ color: V.gray }}> / module 03 · comparison</span>
        </div>
        <div style={{ opacity: btn, transform: `translateY(${(1 - btn) * 14}px)`, marginTop: 26, fontFamily: SANS, fontWeight: 800, fontSize: 25, color: V.paper, background: V.red, borderRadius: 6, padding: '16px 34px' }}>
          Test a value yourself →
        </div>
      </div>
    </div>
  );
}

// ════════════ global fade bookends (composition-level frame) ═════════════════════
function FadeBookends() {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 16, TOTAL - 18, TOTAL - 1], [1, 0, 0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', inset: 0, background: V.paper, opacity, pointerEvents: 'none' }} />;
}

// ════════════ composition ════════════════════════════════════════════════════════
const cut = (dir: 'from-left' | 'from-right') => ({ timing: linearTiming({ durationInFrames: TXN }), present: whipPan(dir) });

function BooleansVox() {
  return (
    <PostProcessLayer grain vignette>
      <div style={{ position: 'absolute', inset: 0, background: V.paper, color: V.ink, fontFamily: SANS, overflow: 'hidden' }}>
        {/* #9 CameraTrack — a persistent virtual-camera drift across every cut */}
        <CameraTrack keyframes={[{ at: 0, zoom: 1.06, x: 16, y: 8 }, { at: TOTAL, zoom: 1.11, x: -16, y: -8 }]}>
          {/* #9 TransitionSeries + whipPan — the fast-cut editorial spine */}
          <TransitionSeries>
            <TransitionSeries.Scene durationInFrames={S.cold}><Cold /></TransitionSeries.Scene>
            <TransitionSeries.Transition {...cut('from-right')} />
            <TransitionSeries.Scene durationInFrames={S.wrong}><Wrong /></TransitionSeries.Scene>
            <TransitionSeries.Transition {...cut('from-left')} />
            <TransitionSeries.Scene durationInFrames={S.rule}><Rule /></TransitionSeries.Scene>
            <TransitionSeries.Transition {...cut('from-right')} />
            <TransitionSeries.Scene durationInFrames={S.map}><NetworkMap /></TransitionSeries.Scene>
            <TransitionSeries.Transition {...cut('from-right')} />
            <TransitionSeries.Scene durationInFrames={S.data}><DataScene /></TransitionSeries.Scene>
            <TransitionSeries.Transition {...cut('from-left')} />
            <TransitionSeries.Scene durationInFrames={S.gotcha}><Gotcha /></TransitionSeries.Scene>
            <TransitionSeries.Transition {...cut('from-right')} />
            <TransitionSeries.Scene durationInFrames={S.signoff}><Signoff /></TransitionSeries.Scene>
          </TransitionSeries>
        </CameraTrack>
        {/* #10 newsprint texture sits above the scenes, fixed to the frame */}
        <HalftoneOverlay opacity={0.5} />
        <FadeBookends />
      </div>
    </PostProcessLayer>
  );
}

registerComposition({ id: 'booleans-vox', component: BooleansVox, durationInFrames: TOTAL, fps: FPS, width: WIDTH, height: HEIGHT });
