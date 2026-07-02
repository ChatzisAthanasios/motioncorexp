import type { CSSProperties, ReactNode } from 'react';
import { registerComposition, Sequence, useCurrentFrame, interpolate } from '@motioncore/core';

/**
 * `multisig` — a ~45-second explainer for one glossary term from
 * bitcoinmachine.cc: **OP_CHECKMULTISIG**, the M-of-N signature check (glossary
 * module 8), told as a fable.
 *
 * ── Inspired by: TED-Ed ──────────────────────────────────────────────────────
 * TED-Ed's animated lessons frame an idea as a story or riddle and render it in
 * a warm, layered PAPER-CUTOUT / storybook style: parchment tones, soft paper
 * drop-shadows, gentle sway, characters, decorative flourishes, and a curious
 * "isn't that strange?" beat. Studied and reproduced here as a Bitcoin fable —
 * "The Vault of Many Keys" — where a council of guardians guards treasure that
 * opens for any M of N of them, and an ancient lock has a quirk nobody ever
 * fixed (the dummy OP_0 off-by-one bug, later constrained by BIP 147).
 *
 * Determinism: paper "sway" (continuous rotation) is applied only to SVG paper
 * shapes, never to text; all text uses opacity + translateY only.
 */

const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 30;

const S = { open: 180, council: 240, threshold: 225, unlock: 270, quirk: 270, moral: 165 };
const TOTAL = Object.values(S).reduce((a, b) => a + b, 0); // 1350 = 45s

// ── warm storybook palette ───────────────────────────────────────────────────────
const P = {
  paper0: '#f6ecd2',
  paper1: '#eaddb8',
  paper2: '#ddca9e',
  ink: '#3a2c1a',
  brown: '#6b4b2a',
  teal: '#2a6b6b',
  gold: '#c99a3a',
  goldDeep: '#a9781f',
  red: '#b5533f',
  sage: '#7a8b52',
  shadow: 'rgba(90,64,32,0.28)',
} as const;

const BOOK = '"Iowan Old Style", "Palatino Linotype", Georgia, "Book Antiqua", serif';
const HAND = 'Georgia, "Times New Roman", serif';

const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);
const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutBack = (t: number): number => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const appearAt = (frame: number, start: number, len = 12): number => easeOutCubic(clamp01((frame - start) / len));
const fadeInOut = (frame: number, a: number, b: number, c: number, d: number): number =>
  interpolate(frame, [a, b, c, d], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeInOutCubic });

// ── parchment backdrop with soft paper fibers + warm vignette ───────────────────
function Backdrop() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 120% 100% at 50% 30%, ${P.paper0} 0%, ${P.paper1} 55%, ${P.paper2} 100%)` }}>
      <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.06 }}>
        <filter id="ms-paper"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" /></filter>
        <rect width="100%" height="100%" filter="url(#ms-paper)" />
      </svg>
      {/* soft ground shadow under the "stage" */}
      <div style={{ position: 'absolute', left: '50%', bottom: 110, transform: 'translateX(-50%)', width: 1200, height: 60, borderRadius: '50%', background: 'radial-gradient(ellipse, rgba(90,64,32,0.16), transparent 70%)' }} />
      <div style={{ position: 'absolute', inset: 0, boxShadow: `inset 0 0 ${HEIGHT * 0.5}px ${HEIGHT * 0.16}px rgba(120,86,40,0.22)` }} />
    </div>
  );
}

// ── a paper guardian (SVG, sways gently) holding a key, with a wax seal state ────
function Guardian({ robe, tone, sway = 0, sealed = false, sealAppear = 0, stepForward = 0 }: { robe: string; tone: string; sway?: number; sealed?: boolean; sealAppear?: number; stepForward?: number }) {
  const frame = useCurrentFrame();
  const s = Math.sin(frame / 30 + sway) * 1.6; // gentle paper sway (SVG only)
  return (
    <div style={{ transform: `translateY(${-stepForward * 26}px)` }}>
      <svg width="180" height="240" viewBox="0 0 180 240" style={{ overflow: 'visible', transform: `rotate(${s}deg)`, filter: `drop-shadow(4px 8px 6px ${P.shadow})` }}>
        {/* robe */}
        <path d="M90 60 C120 60 132 92 138 140 L150 214 C150 222 144 226 136 226 L44 226 C36 226 30 222 30 214 L42 140 C48 92 60 60 90 60 Z" fill={robe} stroke={P.ink} strokeWidth="2.5" strokeOpacity="0.35" />
        {/* trim */}
        <path d="M64 150 L116 150 L120 214 L60 214 Z" fill={tone} opacity="0.5" />
        {/* head */}
        <circle cx="90" cy="42" r="26" fill="#e9c9a0" stroke={P.ink} strokeWidth="2.5" strokeOpacity="0.35" />
        {/* hood */}
        <path d="M62 40 a28 30 0 0 1 56 0 C112 28 96 20 90 20 C84 20 68 28 62 40 Z" fill={robe} />
        {/* eyes */}
        <circle cx="82" cy="44" r="2.6" fill={P.ink} />
        <circle cx="98" cy="44" r="2.6" fill={P.ink} />
        {/* arm holding a key */}
        <path d="M132 138 q28 6 34 34" fill="none" stroke={robe} strokeWidth="12" strokeLinecap="round" />
        <g transform="translate(150 168)">
          <circle cx="10" cy="10" r="9" fill="none" stroke={P.gold} strokeWidth="4" />
          <rect x="17" y="8" width="22" height="4.5" rx="2" fill={P.gold} />
          <rect x="33" y="12" width="4.5" height="8" rx="2" fill={P.gold} />
        </g>
        {/* wax seal appears on the robe when this guardian signs */}
        {sealed && (
          <g transform="translate(90 156)" opacity={sealAppear} style={{ transform: `translate(90px,156px) scale(${easeOutBack(clamp01(sealAppear))})`, transformOrigin: '90px 156px' }}>
            <circle cx="0" cy="0" r="20" fill={P.red} stroke={P.goldDeep} strokeWidth="2" />
            <path d="M0 -10 L3 -3 L11 -3 L5 2 L7 10 L0 5 L-7 10 L-5 2 L-11 -3 L-3 -3 Z" fill={P.paper0} />
          </g>
        )}
      </svg>
    </div>
  );
}

// ── a paper treasure chest that can open (lid rotates up) and glow ──────────────
function Chest({ open = 0, size = 300 }: { open?: number; size?: number }) {
  const frame = useCurrentFrame();
  const lidAngle = -open * 105;
  const glow = open;
  return (
    <svg width={size} height={size * 0.86} viewBox="0 0 300 258" style={{ overflow: 'visible', filter: `drop-shadow(6px 12px 8px ${P.shadow})` }}>
      {/* golden light spilling out */}
      {glow > 0.05 && <ellipse cx="150" cy="150" rx={120 * glow} ry={90 * glow} fill={P.gold} opacity={0.35 * glow} style={{ filter: 'blur(14px)' }} />}
      {/* base */}
      <rect x="40" y="128" width="220" height="112" rx="16" fill={P.brown} stroke={P.ink} strokeWidth="3" strokeOpacity="0.4" />
      <rect x="40" y="128" width="220" height="112" rx="16" fill="none" stroke={P.gold} strokeWidth="4" strokeOpacity="0.5" />
      {/* bands */}
      <rect x="86" y="128" width="16" height="112" fill={P.goldDeep} opacity="0.5" />
      <rect x="198" y="128" width="16" height="112" fill={P.goldDeep} opacity="0.5" />
      {/* lock plate */}
      <rect x="134" y="168" width="32" height="34" rx="5" fill={P.gold} stroke={P.ink} strokeWidth="2" strokeOpacity="0.4" />
      <circle cx="150" cy="182" r="5" fill={P.ink} />
      {/* lid (rotates open around its hinge) */}
      <g style={{ transform: `rotate(${lidAngle}deg)`, transformOrigin: '150px 128px' }}>
        <path d="M40 128 C40 74 90 52 150 52 C210 52 260 74 260 128 Z" fill={P.brown} stroke={P.gold} strokeWidth="4" strokeOpacity="0.6" />
        <rect x="86" y="70" width="16" height="58" fill={P.goldDeep} opacity="0.5" />
        <rect x="198" y="70" width="16" height="58" fill={P.goldDeep} opacity="0.5" />
      </g>
    </svg>
  );
}

// ── shared storybook text ─────────────────────────────────────────────────────────
function Narrator({ children, size = 40, delay = 4, color = P.ink, style }: { children: ReactNode; size?: number; delay?: number; color?: string; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  const a = appearAt(frame, delay, 16);
  return <p style={{ opacity: a, transform: `translateY(${(1 - a) * 16}px)`, fontFamily: BOOK, fontSize: size, lineHeight: 1.5, color, margin: 0, maxWidth: 1200, ...style }}>{children}</p>;
}
function Eyebrow({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const frame = useCurrentFrame();
  const a = appearAt(frame, delay, 12);
  return <div style={{ opacity: a, fontFamily: HAND, fontStyle: 'italic', fontSize: 22, letterSpacing: 3, color: P.teal, marginBottom: 16 }}>{children}</div>;
}
function Flourish({ appear = 1 }: { appear?: number }) {
  return (
    <svg width="260" height="24" viewBox="0 0 260 24" style={{ opacity: appear, margin: '14px 0' }}>
      <path d="M10 12 H100 M160 12 H250" stroke={P.gold} strokeWidth="2" />
      <path d="M110 12 q10 -10 20 0 q10 10 20 0" fill="none" stroke={P.gold} strokeWidth="2" />
      <circle cx="130" cy="12" r="3" fill={P.red} />
    </svg>
  );
}
function SceneFrame({ dur, padding = 90, children }: { dur: number; padding?: number; children: ReactNode }) {
  const frame = useCurrentFrame();
  const opacity = fadeInOut(frame, 0, 14, dur - 14, dur);
  return <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding, opacity }}>{children}</div>;
}

// ════════════ 1 — ONCE UPON A TIME ══════════════════════════════════════════════
function Open() {
  const frame = useCurrentFrame();
  const chest = easeOutBack(clamp01((frame - 10) / 30));
  return (
    <SceneFrame dur={S.open}>
      <Eyebrow delay={8}>a Bitcoin fable · OP_CHECKMULTISIG · module 08</Eyebrow>
      <div style={{ transform: `translateY(${(1 - chest) * 20}px)`, opacity: chest, marginBottom: 6 }}>
        <Chest open={0} size={260} />
      </div>
      <h1 style={{ ...(() => { const a = appearAt(frame, 40, 18); return { opacity: a, transform: `translateY(${(1 - a) * 18}px)` }; })(), fontFamily: BOOK, fontWeight: 700, fontSize: 82, color: P.ink, margin: '6px 0 0', letterSpacing: 0.5 }}>
        The Vault of Many Keys
      </h1>
      <Flourish appear={appearAt(frame, 66, 14)} />
      <Narrator delay={78} size={32} color={P.brown} style={{ fontStyle: 'italic' }}>Once upon a chain, some treasure was too important for a single key…</Narrator>
    </SceneFrame>
  );
}

// ════════════ 2 — THE COUNCIL OF N ══════════════════════════════════════════════
function Council() {
  const frame = useCurrentFrame();
  const guards = [
    { robe: P.teal, tone: '#1d4f4f', name: 'Guardian I', d: 20 },
    { robe: P.red, tone: '#8a3b2b', name: 'Guardian II', d: 34 },
    { robe: P.sage, tone: '#586634', name: 'Guardian III', d: 48 },
  ];
  return (
    <SceneFrame dur={S.council} padding={70}>
      <Narrator delay={4} size={40} color={P.ink} style={{ maxWidth: 1300 }}>
        So the vault was sworn to a <span style={{ color: P.teal, fontWeight: 700 }}>council of three</span>, each holding one key.
      </Narrator>
      <div style={{ display: 'flex', gap: 90, marginTop: 40, alignItems: 'flex-end' }}>
        {guards.map((g, i) => {
          const a = appearAt(frame, g.d, 16);
          return (
            <div key={i} style={{ opacity: a, transform: `translateY(${(1 - a) * 40}px)`, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
              <Guardian robe={g.robe} tone={g.tone} sway={i * 2} />
              <div style={{ fontFamily: BOOK, fontSize: 24, color: P.ink }}>{g.name}</div>
              <div style={{ fontFamily: HAND, fontStyle: 'italic', fontSize: 18, color: P.brown }}>public key #{i + 1}</div>
            </div>
          );
        })}
      </div>
      <Narrator delay={92} size={28} color={P.brown} style={{ marginTop: 34, fontStyle: 'italic' }}>
        Three keys — the letter N in the old scripts.
      </Narrator>
    </SceneFrame>
  );
}

// ════════════ 3 — THE THRESHOLD (M of N) ════════════════════════════════════════
function Threshold() {
  const frame = useCurrentFrame();
  const scroll = appearAt(frame, 20, 18);
  const pairs = [['I', 'II'], ['I', 'III'], ['II', 'III']];
  return (
    <SceneFrame dur={S.threshold} padding={80}>
      <Narrator delay={4} size={40} color={P.ink}>But the vault would not wait for all three.</Narrator>
      {/* a paper scroll unfurls with the rule */}
      <div style={{ opacity: scroll, transform: `translateY(${(1 - scroll) * 18}px)`, marginTop: 34, position: 'relative', background: `linear-gradient(180deg, ${P.paper0}, ${P.paper1})`, border: `2px solid ${P.gold}`, borderRadius: 14, padding: '30px 60px', boxShadow: `0 10px 26px ${P.shadow}` }}>
        <div style={{ position: 'absolute', left: -14, top: 0, bottom: 0, width: 28, borderRadius: 14, background: P.brown }} />
        <div style={{ position: 'absolute', right: -14, top: 0, bottom: 0, width: 28, borderRadius: 14, background: P.brown }} />
        <div style={{ fontFamily: BOOK, fontSize: 54, color: P.ink, fontWeight: 700 }}>
          Any <span style={{ color: P.red }}>two</span> may open it.
        </div>
        <div style={{ fontFamily: HAND, fontStyle: 'italic', fontSize: 26, color: P.teal, marginTop: 8 }}>“ M of N ” — here, 2 of 3</div>
      </div>
      {/* the three winning pairs, as paper tokens */}
      <div style={{ display: 'flex', gap: 26, marginTop: 40 }}>
        {pairs.map((p, i) => {
          const a = appearAt(frame, 90 + i * 12, 12);
          return (
            <div key={i} style={{ opacity: a, transform: `translateY(${(1 - a) * 16}px) rotate(${(i - 1) * 2}deg)`, fontFamily: BOOK, fontSize: 26, color: P.ink, background: P.paper0, border: `2px solid ${P.sage}`, borderRadius: 10, padding: '12px 22px', boxShadow: `0 6px 16px ${P.shadow}` }}>
              {p[0]} <span style={{ color: P.brown }}>+</span> {p[1]} <span style={{ color: P.sage }}>✓</span>
            </div>
          );
        })}
      </div>
    </SceneFrame>
  );
}

// ════════════ 4 — THE UNLOCKING ═════════════════════════════════════════════════
function Unlock() {
  const frame = useCurrentFrame();
  // two guardians step forward and stamp their seals; then the chest opens.
  const seal1 = appearAt(frame, 40, 14);
  const seal2 = appearAt(frame, 78, 14);
  const check = appearAt(frame, 120, 20);
  const open = interpolate(frame, [150, 200], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeInOutCubic });
  const step1 = appearAt(frame, 30, 16);
  const step2 = appearAt(frame, 68, 16);
  return (
    <SceneFrame dur={S.unlock} padding={60}>
      <Narrator delay={2} size={34} color={P.ink} style={{ marginBottom: 20 }}>
        Two guardians press their <span style={{ color: P.red, fontWeight: 700 }}>wax seals</span> — their signatures.
      </Narrator>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 40 }}>
        <div style={{ transform: 'scale(0.8)' }}><Guardian robe={P.teal} tone="#1d4f4f" sealed sealAppear={seal1} stepForward={step1} /></div>
        <div style={{ margin: '0 10px' }}><Chest open={open} size={330} /></div>
        <div style={{ transform: 'scale(0.8)' }}><Guardian robe={P.red} tone="#8a3b2b" sealed sealAppear={seal2} stepForward={step2} /></div>
      </div>
      {/* the lock checking each seal against each key, in order */}
      <div style={{ display: 'flex', gap: 16, marginTop: 18, opacity: check }}>
        <span style={{ fontFamily: HAND, fontStyle: 'italic', fontSize: 24, color: P.teal }}>seal ✓ key</span>
        <span style={{ fontFamily: HAND, fontStyle: 'italic', fontSize: 24, color: P.brown }}>· in order ·</span>
        <span style={{ fontFamily: HAND, fontStyle: 'italic', fontSize: 24, color: P.red }}>seal ✓ key</span>
      </div>
      <Narrator delay={196} size={38} color={P.goldDeep} style={{ marginTop: 20, fontWeight: 700 }}>
        {open > 0.6 ? 'Two seals suffice. The vault opens.' : '…'}
      </Narrator>
    </SceneFrame>
  );
}

// ════════════ 5 — THE QUIRK OF HISTORY (the dummy OP_0) ═════════════════════════
function Quirk() {
  const frame = useCurrentFrame();
  const hand = interpolate(frame, [56, 92], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeInOutCubic });
  const tokenGone = clamp01((frame - 92) / 14);
  return (
    <SceneFrame dur={S.quirk} padding={80}>
      <Eyebrow delay={4}>…but every old tale hides a twist</Eyebrow>
      <Narrator delay={14} size={40} color={P.ink} style={{ maxWidth: 1250 }}>
        The ancient lock always grabs <span style={{ color: P.red, fontWeight: 700 }}>one token too many</span>.
      </Narrator>
      {/* a table with tokens; a paper hand sweeps a BLANK one off first */}
      <div style={{ position: 'relative', width: 900, height: 200, marginTop: 40 }}>
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 40, height: 4, background: P.brown, borderRadius: 2, opacity: 0.5 }} />
        {/* the blank dummy token being swept away */}
        <div style={{ position: 'absolute', left: interpolate(hand, [0, 1], [40, -60]), bottom: 54, opacity: 1 - tokenGone, transform: `rotate(${hand * -30}deg)`, fontFamily: BOOK, fontSize: 24, color: P.brown, background: P.paper0, border: `2px dashed ${P.brown}`, borderRadius: 10, padding: '14px 20px' }}>
          blank ( OP_0 )
        </div>
        {/* the real seals, safe */}
        <div style={{ position: 'absolute', left: 360, bottom: 54, display: 'flex', gap: 20 }}>
          {['seal', 'seal'].map((s, i) => (
            <div key={i} style={{ opacity: appearAt(frame, 20 + i * 10, 12), width: 70, height: 70, borderRadius: '50%', background: P.red, border: `3px solid ${P.goldDeep}`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: P.paper0, fontSize: 28 }}>★</div>
          ))}
        </div>
        {/* a little paper hand */}
        <div style={{ position: 'absolute', left: interpolate(hand, [0, 1], [120, 10]), bottom: 96, fontSize: 46, opacity: hand > 0 ? 1 : 0, transform: 'scaleX(-1)' }}>🤚</div>
      </div>
      <Narrator delay={120} size={30} color={P.brown} style={{ marginTop: 20, fontStyle: 'italic', maxWidth: 1250 }}>
        An off-by-one bug from the earliest days. So spenders leave a <span style={{ color: P.ink }}>blank token</span> for it to swallow — and <span style={{ color: P.teal }}>BIP&nbsp;147</span> made sure it must be truly empty.
      </Narrator>
    </SceneFrame>
  );
}

// ════════════ 6 — THE MORAL ═════════════════════════════════════════════════════
function Moral() {
  const frame = useCurrentFrame();
  const url = appearAt(frame, 40, 14);
  const btn = appearAt(frame, 54, 14);
  return (
    <SceneFrame dur={S.moral} padding={90}>
      <Flourish appear={appearAt(frame, 4, 14)} />
      <h2 style={{ ...(() => { const a = appearAt(frame, 10, 16); return { opacity: a, transform: `translateY(${(1 - a) * 16}px)` }; })(), fontFamily: BOOK, fontWeight: 700, fontSize: 56, color: P.ink, margin: 0, maxWidth: 1300, lineHeight: 1.2 }}>
        Many keys. A threshold.<br />And a quirk we never fixed.
      </h2>
      <Flourish appear={appearAt(frame, 30, 14)} />
      <div style={{ opacity: url, marginTop: 10, fontFamily: HAND, fontStyle: 'italic', fontSize: 26, color: P.teal }}>
        bitcoinmachine.cc<span style={{ color: P.brown }}> / module 08 · multisig</span>
      </div>
      <div style={{ opacity: btn, transform: `translateY(${(1 - btn) * 14}px)`, marginTop: 30, fontFamily: BOOK, fontWeight: 700, fontSize: 26, color: P.paper0, background: P.red, borderRadius: 10, padding: '16px 34px', boxShadow: `0 8px 22px ${P.shadow}` }}>
        Open the vault yourself →
      </div>
    </SceneFrame>
  );
}

function FadeBookends() {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 16, TOTAL - 20, TOTAL - 1], [1, 0, 0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', inset: 0, background: '#2a1e10', opacity, pointerEvents: 'none' }} />;
}

function MultisigFable() {
  let from = 0;
  const at = (dur: number): number => { const f = from; from += dur; return f; };
  return (
    <div style={{ position: 'absolute', inset: 0, background: P.paper1 }}>
      <Backdrop />
      <Sequence from={at(S.open)} durationInFrames={S.open}><Open /></Sequence>
      <Sequence from={at(S.council)} durationInFrames={S.council}><Council /></Sequence>
      <Sequence from={at(S.threshold)} durationInFrames={S.threshold}><Threshold /></Sequence>
      <Sequence from={at(S.unlock)} durationInFrames={S.unlock}><Unlock /></Sequence>
      <Sequence from={at(S.quirk)} durationInFrames={S.quirk}><Quirk /></Sequence>
      <Sequence from={at(S.moral)} durationInFrames={S.moral}><Moral /></Sequence>
      <FadeBookends />
    </div>
  );
}

registerComposition({ id: 'multisig', component: MultisigFable, durationInFrames: TOTAL, fps: FPS, width: WIDTH, height: HEIGHT });
