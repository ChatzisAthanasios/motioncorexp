import type { CSSProperties, ReactNode } from 'react';
import { registerComposition, Sequence, useCurrentFrame, interpolate } from '@motioncore/core';
import { Highlighter, Emphasis, DrawOn } from '@motioncore/motion-kernel';

/**
 * `booleans` — a ~40-second explainer for one glossary term from
 * bitcoinmachine.cc: **Boolean** truthiness in Bitcoin Script (glossary
 * module 3). The counterintuitive rule: an item is FALSE only if it is the
 * empty array [] or negative zero [0x80]; everything else — 0x01, 0xFF,
 * multi-byte values — is TRUE.
 *
 * ── Inspired by: VOX (explainer desk) ────────────────────────────────────────
 * Vox's editorial motion-graphics language, studied for this piece: a light,
 * paper-ish canvas (deliberately un-slick — "editorial, not an ad"), BOLD
 * kinetic typography synced to the beat, colour-block HIGHLIGHTER swipes over
 * key words, hand-drawn ANNOTATIONS (circles/arrows/underlines), collage cards
 * with slightly imperfect tilt, a punchy red accent, and the surprising-rule
 * reveal. This exercises motioncore's v2 editorial kit directly: <Highlighter>
 * (the marker swipe), <DrawOn> (sketchy annotation), <Emphasis> (word pop).
 *
 * Determinism: the kit components are built determinism-safe (Highlighter
 * animates width; Emphasis translates, never scales text; DrawOn is an SVG
 * stroke). All other text uses opacity + translateY only.
 */

const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 30;

const S = { cold: 150, wrong: 180, rule: 270, gotcha: 180, why: 165, signoff: 120 };
const TOTAL = Object.values(S).reduce((a, b) => a + b, 0); // 1065 = 35.5s

// ── Vox editorial palette (light) ────────────────────────────────────────────────
const V = {
  paper: '#f4f1e9',
  paper2: '#eae6da',
  ink: '#17171a',
  red: '#e5352b',
  yellow: '#ffe14d',
  blue: '#2a7de1',
  green: '#37a35b',
  gray: '#8a857a',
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

// ── editorial paper backdrop with faint grain + a thin top rule ─────────────────
function Backdrop() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, ${V.paper} 0%, ${V.paper2} 100%)` }}>
      <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.045 }}>
        <filter id="bl-grain"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4" /></filter>
        <rect width="100%" height="100%" filter="url(#bl-grain)" />
      </svg>
    </div>
  );
}

// section tag chip (Vox "BREAKING"-style label)
function Tag({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const frame = useCurrentFrame();
  return (
    <div style={{ ...rise(frame, delay, 12), display: 'inline-flex', alignItems: 'center', gap: 10, fontFamily: SANS, fontWeight: 800, fontSize: 18, letterSpacing: 3, textTransform: 'uppercase', color: V.paper, background: V.red, padding: '8px 16px', borderRadius: 4 }}>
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
function SceneFrame({ dur, padding = 110, children, justify = 'center' }: { dur: number; padding?: number; children: ReactNode; justify?: CSSProperties['justifyContent'] }) {
  const frame = useCurrentFrame();
  const opacity = fadeInOut(frame, 0, 10, dur - 12, dur);
  return <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: justify, textAlign: 'left', padding, opacity }}>{children}</div>;
}

// A byte "evidence card" stamped TRUE or FALSE.
function ByteCard({ value, note, truthy, appear = 1, tilt = 0, stamp = 1 }: { value: string; note: string; truthy: boolean; appear?: number; tilt?: number; stamp?: number }) {
  const col = truthy ? V.green : V.red;
  return (
    <div style={{ opacity: appear, transform: `translateY(${(1 - appear) * 24}px) rotate(${tilt}deg)`, position: 'relative', width: 250, background: V.paper, border: `2px solid ${V.ink}`, borderRadius: 6, padding: '22px 18px 18px', boxShadow: '6px 8px 0 rgba(23,23,26,0.14)' }}>
      <div style={{ fontFamily: MONO, fontSize: 34, fontWeight: 700, color: V.ink }}>{value}</div>
      <div style={{ fontFamily: SANS, fontSize: 16, color: V.gray, marginTop: 8 }}>{note}</div>
      {/* the stamp */}
      <div style={{ position: 'absolute', right: -14, bottom: -14, opacity: stamp, transform: `rotate(-8deg) translateY(${(1 - stamp) * 10}px)`, fontFamily: SANS, fontWeight: 900, fontSize: 22, letterSpacing: 1, color: V.paper, background: col, border: `3px solid ${col}`, padding: '6px 12px', borderRadius: 4, boxShadow: '3px 3px 0 rgba(23,23,26,0.2)' }}>
        {truthy ? 'TRUE' : 'FALSE'}
      </div>
    </div>
  );
}

// ════════════ 1 — COLD OPEN ═════════════════════════════════════════════════════
function Cold() {
  const frame = useCurrentFrame();
  return (
    <SceneFrame dur={S.cold}>
      <Tag delay={4}>Script · Booleans · Module 03</Tag>
      <div style={{ marginTop: 26 }}>
        <Big delay={12} size={150}>
          <span style={{ color: V.ink }}>TRUE</span> <span style={{ color: V.gray, fontWeight: 400, fontSize: 90 }}>or</span> <span style={{ color: V.red }}>FALSE?</span>
        </Big>
      </div>
      <div style={{ marginTop: 30 }}>
        <Highlighter at={40} color={V.yellow} durationInFrames={16} stepFps={12} style={{ fontFamily: SANS, fontWeight: 800, fontSize: 44, color: V.ink }}>
          Bitcoin's rule is weirder than you think.
        </Highlighter>
      </div>
    </SceneFrame>
  );
}

// ════════════ 2 — THE INTUITION IS WRONG ════════════════════════════════════════
function Wrong() {
  const frame = useCurrentFrame();
  return (
    <SceneFrame dur={S.wrong}>
      <Note delay={4} size={34} color={V.ink} style={{ fontWeight: 700 }}>You'd assume it works like everywhere else:</Note>
      <div style={{ marginTop: 34, display: 'flex', gap: 60, alignItems: 'center' }}>
        <div style={{ position: 'relative' }}>
          <Big delay={16} size={92}><span style={{ color: V.gray }}>0</span> <span style={{ fontSize: 46, color: V.gray, fontWeight: 500 }}>means</span> <span style={{ color: V.red }}>false</span></Big>
          <DrawOn shape="circle" at={38} durationInFrames={24} color={V.red} strokeWidth={5} style={{ position: 'absolute', left: -30, top: -20, width: 480, height: 150 }} />
        </div>
      </div>
      <div style={{ marginTop: 30 }}>
        <Big delay={30} size={92}><span style={{ color: V.gray }}>1</span> <span style={{ fontSize: 46, color: V.gray, fontWeight: 500 }}>means</span> <span style={{ color: V.green }}>true</span></Big>
      </div>
      <Note delay={70} size={40} color={V.ink} style={{ marginTop: 40, fontWeight: 800 }}>
        In Bitcoin Script… <span style={{ color: V.red }}>it's stranger than that.</span>
      </Note>
    </SceneFrame>
  );
}

// ════════════ 3 — THE RULE (the gallery of bytes) ═══════════════════════════════
function Rule() {
  const frame = useCurrentFrame();
  const cards = [
    { value: '[ ]', note: 'empty array', truthy: false, tilt: -2, d: 26 },
    { value: '0x80', note: 'negative zero', truthy: false, tilt: 2, d: 40 },
    { value: '0x01', note: 'the number 1', truthy: true, tilt: -1.5, d: 96 },
    { value: '0xFF', note: '255', truthy: true, tilt: 2, d: 110 },
    { value: '0x0100', note: '256, two bytes', truthy: true, tilt: -2, d: 124 },
  ];
  return (
    <SceneFrame dur={S.rule} justify="center">
      <Note delay={2} size={30} color={V.ink} style={{ fontWeight: 800, letterSpacing: 1 }}>THE ACTUAL RULE →</Note>
      <div style={{ display: 'flex', gap: 26, marginTop: 30, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        {cards.map((c, i) => (
          <ByteCard key={i} value={c.value} note={c.note} truthy={c.truthy} tilt={c.tilt} appear={appearAt(frame, c.d, 12)} stamp={appearAt(frame, c.d + 12, 10)} />
        ))}
      </div>
      <div style={{ marginTop: 46 }}>
        <Highlighter at={150} color={V.yellow} durationInFrames={18} style={{ fontFamily: SANS, fontWeight: 900, fontSize: 52, color: V.ink }}>
          There are only <span style={{ color: V.red }}>two</span> ways to be false.
        </Highlighter>
      </div>
      <Note delay={186} size={26} color={V.gray} style={{ marginTop: 22 }}>
        Empty, or negative zero. <span style={{ color: V.ink }}>Every other byte pattern is true</span> — even 0xFF, even multi-byte.
      </Note>
    </SceneFrame>
  );
}

// ════════════ 4 — THE GOTCHA (kinetic montage) ══════════════════════════════════
function Gotcha() {
  const frame = useCurrentFrame();
  const rows = [
    { n: '255', v: 'true', c: V.green, d: 8 },
    { n: '256', v: 'true', c: V.green, d: 30 },
    { n: 'a million', v: 'true', c: V.green, d: 52 },
    { n: 'negative zero', v: 'false', c: V.red, d: 74 },
  ];
  return (
    <SceneFrame dur={S.gotcha}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {rows.map((r, i) => {
          const a = appearAt(frame, r.d, 10);
          return (
            <div key={i} style={{ opacity: a, transform: `translateX(${(1 - a) * -30}px)`, display: 'flex', alignItems: 'baseline', gap: 24 }}>
              <span style={{ fontFamily: SANS, fontWeight: 900, fontSize: 62, color: V.ink, minWidth: 460 }}>{r.n}?</span>
              <span style={{ fontFamily: SANS, fontWeight: 900, fontSize: 62, color: r.c }}>{r.v}</span>
            </div>
          );
        })}
      </div>
      <div style={{ marginTop: 44 }}>
        <Big delay={104} size={58} color={V.ink}>
          Truth isn't a <Emphasis at={124} color={V.red}>number</Emphasis>.
        </Big>
        <Big delay={120} size={58} color={V.ink} style={{ marginTop: 6 }}>
          It's a <span style={{ color: V.blue }}>pattern of bytes.</span>
        </Big>
      </div>
    </SceneFrame>
  );
}

// ════════════ 5 — WHY IT MATTERS ════════════════════════════════════════════════
function Why() {
  const frame = useCurrentFrame();
  return (
    <SceneFrame dur={S.why}>
      <Tag delay={2}>So comparisons stay clean</Tag>
      <Note delay={12} size={38} color={V.ink} style={{ fontWeight: 700, marginTop: 24, maxWidth: 1500 }}>
        When an opcode like <span style={{ fontFamily: MONO, color: V.blue }}>OP_EQUAL</span> answers a question,
      </Note>
      <div style={{ display: 'flex', gap: 30, marginTop: 34, alignItems: 'center' }}>
        <div style={{ ...rise(frame, 30, 20), display: 'flex', alignItems: 'center', gap: 14, fontFamily: MONO, fontSize: 34, fontWeight: 700, color: V.green, background: V.paper, border: `2px solid ${V.green}`, borderRadius: 8, padding: '16px 22px', boxShadow: '5px 6px 0 rgba(55,163,91,0.25)' }}>
          true → <span style={{ color: V.ink }}>0x01</span>
        </div>
        <div style={{ ...rise(frame, 44, 20), display: 'flex', alignItems: 'center', gap: 14, fontFamily: MONO, fontSize: 34, fontWeight: 700, color: V.red, background: V.paper, border: `2px solid ${V.red}`, borderRadius: 8, padding: '16px 22px', boxShadow: '5px 6px 0 rgba(229,53,43,0.22)' }}>
          false → <span style={{ color: V.ink }}>[ ]</span>
        </div>
      </div>
      <Note delay={78} size={30} color={V.gray} style={{ marginTop: 34, maxWidth: 1400 }}>
        …it pushes the <span style={{ color: V.ink, fontWeight: 700 }}>canonical</span> answer — never a random non-zero — so the next step is never ambiguous.
      </Note>
    </SceneFrame>
  );
}

// ════════════ 6 — SIGN-OFF ══════════════════════════════════════════════════════
function Signoff() {
  const frame = useCurrentFrame();
  const url = appearAt(frame, 40, 12);
  const btn = appearAt(frame, 54, 12);
  return (
    <SceneFrame dur={S.signoff} justify="center">
      <Big delay={4} size={72} color={V.ink}>In Script, <span style={{ color: V.green }}>TRUE</span> just means:</Big>
      <div style={{ marginTop: 18 }}>
        <Highlighter at={26} color={V.yellow} durationInFrames={18} style={{ fontFamily: SANS, fontWeight: 900, fontSize: 72, color: V.ink }}>
          not empty, not negative zero.
        </Highlighter>
      </div>
      <div style={{ opacity: url, marginTop: 40, fontFamily: MONO, fontSize: 26, letterSpacing: 2, color: V.blue }}>
        bitcoinmachine.cc<span style={{ color: V.gray }}> / module 03 · comparison</span>
      </div>
      <div style={{ opacity: btn, transform: `translateY(${(1 - btn) * 14}px)`, marginTop: 26, fontFamily: SANS, fontWeight: 800, fontSize: 24, color: V.paper, background: V.red, borderRadius: 6, padding: '16px 32px' }}>
        Test a value yourself →
      </div>
    </SceneFrame>
  );
}

function FadeBookends() {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 14, TOTAL - 18, TOTAL - 1], [1, 0, 0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', inset: 0, background: V.paper, opacity, pointerEvents: 'none' }} />;
}

function BooleansExplainer() {
  let from = 0;
  const at = (dur: number): number => { const f = from; from += dur; return f; };
  return (
    <div style={{ position: 'absolute', inset: 0, background: V.paper }}>
      <Backdrop />
      <Sequence from={at(S.cold)} durationInFrames={S.cold}><Cold /></Sequence>
      <Sequence from={at(S.wrong)} durationInFrames={S.wrong}><Wrong /></Sequence>
      <Sequence from={at(S.rule)} durationInFrames={S.rule}><Rule /></Sequence>
      <Sequence from={at(S.gotcha)} durationInFrames={S.gotcha}><Gotcha /></Sequence>
      <Sequence from={at(S.why)} durationInFrames={S.why}><Why /></Sequence>
      <Sequence from={at(S.signoff)} durationInFrames={S.signoff}><Signoff /></Sequence>
      <FadeBookends />
    </div>
  );
}

registerComposition({ id: 'booleans', component: BooleansExplainer, durationInFrames: TOTAL, fps: FPS, width: WIDTH, height: HEIGHT });
