import type { CSSProperties, ReactNode } from 'react';
import { registerComposition, Sequence, useCurrentFrame, interpolate, random } from '@motioncore/core';

/**
 * `sha256` — a ~40-second explainer for one glossary term from bitcoinmachine.cc:
 * **SHA-256**, the one-way hash function at the heart of Bitcoin (glossary
 * module 5, "Hash function" / "SHA-256").
 *
 * ── Inspired by: KURZGESAGT – In a Nutshell ──────────────────────────────────
 * The most-watched animated-explainer channel on YouTube. Its animation
 * language, studied for this piece: flat vivid vector shapes on a deep-space
 * background, layered PARALLAX depth, a cute rounded MASCOT that idles and
 * reacts, cosmic SCALE gags (feed it a letter, then the whole internet — same
 * output), soft glowing halos, saturated accent pops, and a playful "isn't the
 * universe wild" tone. Kurzgesagt animates in After Effects at 60fps; here we
 * reproduce the *look* — the friendly one-way MACHINE — deterministically.
 *
 * The metaphor maps perfectly to SHA-256: a magical machine you can pour
 * anything into, that always spits out exactly 256 bits, and that can never,
 * ever run backwards.
 *
 * Determinism (see repo memory): scale/rotate/blur only ever touch SHAPES and
 * SVG — never text. Text entrances are opacity + translateY + color only. The
 * starfield is seeded with core `random()`, never Math.random().
 */

const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 30;

const S = { hook: 165, feed: 285, avalanche: 225, oneway: 240, everywhere: 165, signoff: 120 };
const TOTAL = Object.values(S).reduce((a, b) => a + b, 0); // 1200 = 40s

// ── Kurzgesagt-ish palette: deep space + saturated pops ─────────────────────────
const K = {
  space0: '#0a1230', // deepest
  space1: '#122052',
  space2: '#1b2f78',
  ink: '#eaf0ff',
  dim: '#93a6dd',
  orange: '#f7931a', // Bitcoin (the hash brand colour)
  coral: '#ff6b6b',
  teal: '#22d3ee',
  yellow: '#ffd93d',
  mint: '#34d399',
  violet: '#a78bfa',
} as const;

const SANS = '"Century Gothic", "Futura", "Trebuchet MS", "Segoe UI", sans-serif';
const MONO = 'Consolas, "Cascadia Mono", "JetBrains Mono", monospace';

// ── easing (shapes may use these freely; text only via opacity/translateY) ──────
const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);
const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutBack = (t: number): number => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const appearAt = (frame: number, start: number, len = 12): number => easeOutCubic(clamp01((frame - start) / len));
const rise = (frame: number, delay = 0, travel = 24, len = 16): CSSProperties => {
  const p = appearAt(frame, delay, len);
  return { opacity: p, transform: `translateY(${(1 - p) * travel}px)` };
};
const fadeInOut = (frame: number, a: number, b: number, c: number, d: number): number =>
  interpolate(frame, [a, b, c, d], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeInOutCubic });

// ── deep-space backdrop with a drifting nebula + parallax starfield ─────────────
type Star = { x: number; y: number; r: number; layer: number; c: string; tw: number };
const STARS: Star[] = Array.from({ length: 90 }, (_, i) => {
  const layer = 1 + Math.floor(random(`layer-${i}`) * 3); // 1..3
  const palette = [K.ink, K.teal, K.yellow, K.violet, K.coral];
  return {
    x: random(`sx-${i}`) * 100,
    y: random(`sy-${i}`) * 100,
    r: (0.7 + random(`sr-${i}`) * 1.8) * layer,
    layer,
    c: palette[Math.floor(random(`sc-${i}`) * palette.length)] ?? K.ink,
    tw: random(`stw-${i}`) * Math.PI * 2,
  };
});

function Backdrop() {
  const frame = useCurrentFrame();
  const t = frame / 110;
  const g1x = 30 + Math.sin(t) * 10;
  const g2x = 74 + Math.cos(t * 0.8) * 8;
  return (
    <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 120% 90% at 50% 8%, ${K.space2} 0%, ${K.space1} 42%, ${K.space0} 100%)` }}>
      {/* soft nebula glows */}
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 46% 40% at ${g1x}% 26%, rgba(167,139,250,0.20), transparent 70%)` }} />
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 42% 38% at ${g2x}% 74%, rgba(34,211,238,0.14), transparent 70%)` }} />
      {/* parallax starfield — deeper layers drift slower */}
      {STARS.map((s, i) => {
        const drift = ((frame * 0.06 * s.layer + s.x) % 106) - 3; // wrap horizontally
        const twinkle = 0.55 + 0.45 * Math.sin(frame / 18 + s.tw);
        return (
          <div key={i} style={{ position: 'absolute', left: `${drift}%`, top: `${s.y}%`, width: s.r, height: s.r, borderRadius: '50%', background: s.c, opacity: twinkle * (0.35 + s.layer * 0.2), boxShadow: `0 0 ${s.r * 3}px ${s.c}` }} />
        );
      })}
      {/* vignette */}
      <div style={{ position: 'absolute', inset: 0, boxShadow: `inset 0 0 ${HEIGHT * 0.5}px ${HEIGHT * 0.22}px rgba(6,10,28,0.6)` }} />
    </div>
  );
}

// ── the star of the show: a friendly rounded hash MACHINE (all SVG → safe to scale) ─
function HashMachine({ size = 260, hue = K.orange, strain = 0, blink = false, shake = 0 }: { size?: number; hue?: string; strain?: number; blink?: boolean; shake?: number }) {
  const eyeH = blink ? 1 : 7;
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" style={{ transform: `translateX(${shake}px)`, overflow: 'visible' }}>
      {/* glow halo */}
      <ellipse cx="100" cy="120" rx="86" ry="80" fill={hue} opacity={0.16 + strain * 0.2} filter="url(#sha-soft)" />
      <defs>
        <filter id="sha-soft" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="10" /></filter>
        <linearGradient id="sha-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#263a86" />
          <stop offset="1" stopColor="#182a63" />
        </linearGradient>
      </defs>
      {/* hopper / funnel on top */}
      <path d="M64 44 L136 44 L118 74 L82 74 Z" fill="#1f2f6e" stroke={hue} strokeWidth="3" strokeLinejoin="round" />
      <rect x="60" y="38" width="80" height="9" rx="4.5" fill={hue} />
      {/* body */}
      <rect x="46" y="72" width="108" height="96" rx="24" fill="url(#sha-body)" stroke={hue} strokeWidth="3.5" />
      {/* face */}
      <rect x="70" y="104" width="10" height={eyeH} rx="5" fill={K.ink} />
      <rect x="120" y="104" width="10" height={eyeH} rx="5" fill={K.ink} />
      <path d={strain > 0.4 ? 'M84 132 Q100 122 116 132' : 'M84 128 Q100 140 116 128'} fill="none" stroke={K.ink} strokeWidth="4" strokeLinecap="round" />
      {/* power dot */}
      <circle cx="100" cy="156" r="6" fill={hue}>
      </circle>
      {/* output chute (right) */}
      <rect x="150" y="120" width="24" height="26" rx="6" fill="#1f2f6e" stroke={hue} strokeWidth="3" />
    </svg>
  );
}

// A fixed-width "digest" chip — always the same size no matter the input (the gag).
function DigestChip({ hex, appear = 1, glow = K.orange, label = '256-bit fingerprint' }: { hex: string; appear?: number; glow?: string; label?: string }) {
  return (
    <div style={{ opacity: appear, transform: `translateY(${(1 - appear) * 20}px)`, display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
      <div style={{ fontFamily: MONO, fontSize: 25, letterSpacing: 1.5, color: K.ink, background: 'rgba(10,18,48,0.72)', border: `2px solid ${glow}`, borderRadius: 14, padding: '16px 22px', boxShadow: `0 0 34px ${glow}55`, maxWidth: 760, wordBreak: 'break-all', lineHeight: 1.35 }}>{hex}</div>
      <div style={{ fontFamily: SANS, fontSize: 15, letterSpacing: 3, textTransform: 'uppercase', color: glow }}>{label}</div>
    </div>
  );
}

// A little pill for an input travelling into the funnel.
function InputPill({ children, color, appear = 1, x = 0, y = 0 }: { children: ReactNode; color: string; appear?: number; x?: number; y?: number }) {
  return (
    <div style={{ position: 'absolute', left: '50%', top: '50%', transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))`, opacity: appear, display: 'flex', alignItems: 'center', gap: 10, fontFamily: SANS, fontWeight: 700, fontSize: 26, color: '#0a1230', background: color, borderRadius: 999, padding: '12px 22px', boxShadow: `0 8px 24px ${color}66`, whiteSpace: 'nowrap' }}>{children}</div>
  );
}

// ── shared text primitives ──────────────────────────────────────────────────────
function Eyebrow({ children, delay = 0, color = K.teal }: { children: ReactNode; delay?: number; color?: string }) {
  const frame = useCurrentFrame();
  return <div style={{ ...rise(frame, delay, 14), fontFamily: SANS, fontWeight: 700, fontSize: 22, letterSpacing: 7, textTransform: 'uppercase', color, marginBottom: 20 }}>{children}</div>;
}
function Title({ children, size = 92, delay = 6, color = K.ink, style }: { children: ReactNode; size?: number; delay?: number; color?: string; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  return <h1 style={{ ...rise(frame, delay, 22), fontFamily: SANS, fontWeight: 800, fontSize: size, lineHeight: 1.05, color, margin: 0, letterSpacing: -1, maxWidth: 1500, ...style }}>{children}</h1>;
}
function Sub({ children, size = 34, delay = 16, color = K.dim, style }: { children: ReactNode; size?: number; delay?: number; color?: string; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  return <p style={{ ...rise(frame, delay, 16), fontFamily: SANS, fontWeight: 500, fontSize: size, lineHeight: 1.5, color, margin: '22px 0 0', maxWidth: 1180, ...style }}>{children}</p>;
}
function SceneFrame({ dur, padding = 90, children }: { dur: number; padding?: number; children: ReactNode }) {
  const frame = useCurrentFrame();
  const opacity = fadeInOut(frame, 0, 12, dur - 12, dur);
  return <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding, opacity }}>{children}</div>;
}

// ════════════ 1 — HOOK: meet the machine ════════════════════════════════════════
function Hook() {
  const frame = useCurrentFrame();
  const bob = Math.sin(frame / 16) * 8;
  const grow = easeOutBack(clamp01((frame - 4) / 26));
  const blink = frame % 92 < 5;
  return (
    <SceneFrame dur={S.hook}>
      <div style={{ transform: `translateY(${bob - (1 - grow) * 30}px) scale(${grow})`, marginBottom: 6 }}>
        <HashMachine size={300} blink={blink} />
      </div>
      <Eyebrow delay={20} color={K.orange}>SHA-256 · a one-way hash</Eyebrow>
      <Title delay={26} size={104}>The One-Way Machine</Title>
      <Sub delay={40} size={34}>Bitcoin runs this little machine <span style={{ color: K.ink }}>trillions</span> of times a second. Let's open it up.</Sub>
    </SceneFrame>
  );
}

// ════════════ 2 — FEED IT ANYTHING → always 256 bits ═══════════════════════════
function Feed() {
  const frame = useCurrentFrame();
  const bob = Math.sin(frame / 16) * 6;

  // three inputs get sucked into the funnel, one after another; each emits the
  // SAME-SIZE digest. Kurzgesagt scale gag: a word, a book, the whole internet.
  const inputs = [
    { label: '“hello”', color: K.teal, hex: '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824', t: 8 },
    { label: '📕 a whole book', color: K.yellow, hex: 'a1b9f57c…c0ffee42  →  9f2c7b0e5d4a13f8', t: 96 },
    { label: '🌐 the entire internet', color: K.coral, hex: '6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b', t: 184 },
  ];
  // which input is "in flight" now
  const idx = frame < 96 ? 0 : frame < 184 ? 1 : 2;
  const cur = inputs[idx]!;
  const local = frame - cur.t;
  const travel = clamp01(local / 26);
  const inFunnel = easeInOutCubic(travel);
  const emitted = appearAt(frame, cur.t + 30, 12);

  return (
    <SceneFrame dur={S.feed} padding={70}>
      <Eyebrow delay={2} color={K.teal}>step one · feed it anything</Eyebrow>
      <div style={{ position: 'relative', width: 1300, height: 340, marginTop: 8 }}>
        {/* machine on the left */}
        <div style={{ position: 'absolute', left: 40, top: 40, transform: `translateY(${bob}px)` }}>
          <HashMachine size={250} hue={cur.color} blink={frame % 84 < 5} />
        </div>
        {/* input flying in from far left into the funnel */}
        <InputPill color={cur.color} appear={1 - clamp01((local - 30) / 8)} x={interpolate(inFunnel, [0, 1], [-560, -170])} y={interpolate(inFunnel, [0, 1], [-40, -60])}>
          {cur.label}
        </InputPill>
        {/* the digest emerging from the chute on the right */}
        <div style={{ position: 'absolute', left: 360, top: 96, opacity: emitted }}>
          <DigestChip hex={cur.hex} appear={emitted} glow={cur.color} />
        </div>
      </div>
      <Sub delay={0} size={30} style={{ opacity: appearAt(frame, 40, 14), transform: 'none', color: K.dim }}>
        A single word or the whole internet — the answer is <span style={{ color: K.orange, fontWeight: 800 }}>always exactly 256 bits</span>.
      </Sub>
    </SceneFrame>
  );
}

// ════════════ 3 — CHANGE ONE THING → the avalanche ═════════════════════════════
function Avalanche() {
  const frame = useCurrentFrame();
  const rowA = { in: '“hello”', hex: '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824' };
  const rowB = { in: '“Hello”', hex: 'f7ff9e8b7bb2e09b70935a5d785e0cc5d9d0abf0f7f0e1a2b3c4d5e6f708192a' };
  const rowAppear = (d: number) => appearAt(frame, d, 12);
  return (
    <SceneFrame dur={S.avalanche} padding={80}>
      <Eyebrow delay={2} color={K.violet}>step two · the avalanche effect</Eyebrow>
      <Title delay={6} size={62}>Change one tiny thing…</Title>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 22, marginTop: 40 }}>
        {[rowA, rowB].map((r, i) => {
          const a = rowAppear(24 + i * 16);
          const changed = i === 1;
          return (
            <div key={i} style={{ opacity: a, transform: `translateY(${(1 - a) * 22}px)`, display: 'flex', alignItems: 'center', gap: 26 }}>
              <div style={{ fontFamily: SANS, fontWeight: 800, fontSize: 40, color: changed ? K.coral : K.teal, width: 190, textAlign: 'right' }}>
                {r.in}
              </div>
              <div style={{ fontFamily: SANS, fontSize: 30, color: K.dim }}>→</div>
              <div style={{ fontFamily: MONO, fontSize: 23, letterSpacing: 1, color: changed ? K.coral : K.ink, background: 'rgba(10,18,48,0.7)', border: `2px solid ${changed ? K.coral : K.teal}66`, borderRadius: 12, padding: '14px 18px', width: 880, wordBreak: 'break-all', lineHeight: 1.35, textAlign: 'left', boxShadow: changed && frame > 60 ? `0 0 30px ${K.coral}44` : 'none' }}>
                {r.hex}
              </div>
            </div>
          );
        })}
      </div>
      <Sub delay={72} size={32}>
        …and <span style={{ color: K.coral, fontWeight: 800 }}>everything</span> changes. One capital letter, a completely different fingerprint.
      </Sub>
    </SceneFrame>
  );
}

// ════════════ 4 — NO WAY BACK (one-way street) ═════════════════════════════════
function OneWay() {
  const frame = useCurrentFrame();
  // mascot tries to shove the hash back in; machine strains; a barrier slams down.
  const push = interpolate(frame, [20, 56], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeInOutCubic });
  const strain = interpolate(frame, [40, 62, 80], [0, 1, 0.5], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const shake = frame > 56 && frame < 96 ? Math.sin(frame * 1.4) * 5 * strain : 0;
  const barrier = easeOutBack(clamp01((frame - 96) / 20));
  return (
    <SceneFrame dur={S.oneway} padding={80}>
      <Eyebrow delay={2} color={K.coral}>step three · try to run it backwards</Eyebrow>
      <div style={{ position: 'relative', width: 1200, height: 320, marginTop: 6, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ transform: `translateY(${Math.sin(frame / 16) * 5}px)` }}>
          <HashMachine size={260} hue={K.coral} strain={strain} shake={shake} blink={frame % 70 < 4} />
        </div>
        {/* a digest being pushed back toward the chute from the right */}
        <div style={{ position: 'absolute', left: '50%', top: '38%', transform: `translateX(${interpolate(push, [0, 1], [420, 200])}px)`, opacity: 1 - clamp01((frame - 92) / 10) }}>
          <div style={{ fontFamily: MONO, fontSize: 22, color: K.ink, background: 'rgba(10,18,48,0.8)', border: `2px solid ${K.orange}`, borderRadius: 12, padding: '12px 16px' }}>6b86b273…75b4b</div>
        </div>
        {/* the ONE-WAY barrier */}
        <div style={{ position: 'absolute', left: '50%', top: '50%', transform: `translate(-50%,-50%) scale(${barrier})`, opacity: clamp01(barrier) }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontFamily: SANS, fontWeight: 800, fontSize: 40, color: '#0a1230', background: K.coral, borderRadius: 18, padding: '18px 30px', boxShadow: `0 0 50px ${K.coral}88`, border: '4px solid #fff' }}>
            <span style={{ fontSize: 44 }}>⛔</span> ONE-WAY ONLY
          </div>
        </div>
      </div>
      <Title delay={110} size={58}>Easy to compute. <span style={{ color: K.coral }}>Impossible</span> to reverse.</Title>
      <Sub delay={128} size={30}>Given a fingerprint, there is no path back to what made it. That asymmetry is the whole trick.</Sub>
    </SceneFrame>
  );
}

// ════════════ 5 — FINGERPRINTS EVERYWHERE ══════════════════════════════════════
const ORBIT = [
  { label: 'every block', color: K.orange, a: 0, r: 250 },
  { label: 'every transaction id', color: K.teal, a: 72, r: 300 },
  { label: 'every address', color: K.yellow, a: 144, r: 250 },
  { label: 'the merkle tree', color: K.violet, a: 216, r: 300 },
  { label: 'proof-of-work', color: K.mint, a: 288, r: 250 },
];
function Everywhere() {
  const frame = useCurrentFrame();
  const spin = frame * 0.28;
  return (
    <SceneFrame dur={S.everywhere} padding={60}>
      <div style={{ position: 'relative', width: 760, height: 520 }}>
        {/* central machine */}
        <div style={{ position: 'absolute', left: '50%', top: '50%', transform: `translate(-50%,-50%) translateY(${Math.sin(frame / 16) * 5}px)` }}>
          <HashMachine size={190} hue={K.orange} blink={frame % 80 < 4} />
        </div>
        {/* orbiting chips */}
        {ORBIT.map((o, i) => {
          const ang = ((o.a + spin) * Math.PI) / 180;
          const rx = (o.r) * Math.cos(ang);
          const ry = (o.r * 0.62) * Math.sin(ang);
          const a = appearAt(frame, 10 + i * 8, 14);
          return (
            <div key={i} style={{ position: 'absolute', left: '50%', top: '50%', transform: `translate(calc(-50% + ${rx}px), calc(-50% + ${ry}px))`, opacity: a }}>
              <div style={{ fontFamily: SANS, fontWeight: 700, fontSize: 22, color: '#0a1230', background: o.color, borderRadius: 999, padding: '10px 18px', boxShadow: `0 6px 20px ${o.color}66`, whiteSpace: 'nowrap' }}>{o.label}</div>
            </div>
          );
        })}
      </div>
      <Title delay={16} size={54} style={{ marginTop: -10 }}>It's how Bitcoin <span style={{ color: K.orange }}>fingerprints</span> everything.</Title>
    </SceneFrame>
  );
}

// ════════════ 6 — SIGN-OFF ══════════════════════════════════════════════════════
function Signoff() {
  const frame = useCurrentFrame();
  const bob = Math.sin(frame / 15) * 7;
  const url = appearAt(frame, 30, 12);
  const btn = appearAt(frame, 46, 12);
  return (
    <SceneFrame dur={S.signoff} padding={80}>
      <div style={{ transform: `translateY(${bob}px)`, marginBottom: 6 }}>
        <HashMachine size={190} hue={K.orange} blink={frame % 46 < 6} />
      </div>
      <Title delay={4} size={56}>SHA-256 — the one-way street<br />at the heart of Bitcoin.</Title>
      <div style={{ opacity: url, marginTop: 26, fontFamily: MONO, fontSize: 26, letterSpacing: 3, color: K.teal }}>
        bitcoinmachine.cc<span style={{ color: K.dim }}> / module 05 · hash functions</span>
      </div>
      <div style={{ opacity: btn, transform: `translateY(${(1 - btn) * 14}px)`, marginTop: 34, fontFamily: SANS, fontWeight: 800, fontSize: 26, color: '#0a1230', background: K.orange, borderRadius: 999, padding: '17px 36px', boxShadow: `0 0 42px ${K.orange}77` }}>
        Run it yourself →
      </div>
    </SceneFrame>
  );
}

function FadeBookends() {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 16, TOTAL - 20, TOTAL - 1], [1, 0, 0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', inset: 0, background: '#05081c', opacity, pointerEvents: 'none' }} />;
}

function Sha256Explainer() {
  let from = 0;
  const at = (dur: number): number => { const f = from; from += dur; return f; };
  return (
    <div style={{ position: 'absolute', inset: 0, background: K.space0 }}>
      <Backdrop />
      <Sequence from={at(S.hook)} durationInFrames={S.hook}><Hook /></Sequence>
      <Sequence from={at(S.feed)} durationInFrames={S.feed}><Feed /></Sequence>
      <Sequence from={at(S.avalanche)} durationInFrames={S.avalanche}><Avalanche /></Sequence>
      <Sequence from={at(S.oneway)} durationInFrames={S.oneway}><OneWay /></Sequence>
      <Sequence from={at(S.everywhere)} durationInFrames={S.everywhere}><Everywhere /></Sequence>
      <Sequence from={at(S.signoff)} durationInFrames={S.signoff}><Signoff /></Sequence>
      <FadeBookends />
    </div>
  );
}

registerComposition({ id: 'sha256', component: Sha256Explainer, durationInFrames: TOTAL, fps: FPS, width: WIDTH, height: HEIGHT });
