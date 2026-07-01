import type { CSSProperties, ReactNode } from 'react';
import { registerComposition, Sequence, useCurrentFrame, interpolate } from '@motioncore/core';

/**
 * `bitcoinmachine` — a ~40-second motioncore intro for bitcoinmachine.cc, the
 * open-source "learn Bitcoin Script by running it, live" playground by Chatzis
 * Athanasios.
 *
 * This is a condensed port of the site's own 15-scene brand video (originally
 * Remotion) into motioncore: same theme tokens (copied from the live site's
 * globals.css via video/theme.ts), same AIDA beats, and the same money shot —
 * the STK interpreter executing `OP_2 OP_3 OP_ADD OP_5 OP_EQUAL` to TRUE, stack
 * tiles colour-coded by type exactly like the real machine.
 *
 * Fonts: the site uses Fraunces + JetBrains Mono (Google Fonts). Those don't load
 * reliably in the local headless render behind the proxy, so we fall back to a
 * high-contrast system serif + Consolas mono — same serif/mono character.
 *
 * Scored with the site's own royalty-free ambient bed (music-bed.wav) muxed
 * through motioncore's <Audio> pipeline.
 */

const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 30;

// Scene lengths (frames @ 30fps).
const S = { attention: 150, interest: 150, machine: 270, modules: 165, playground: 165, philosophy: 120, signoff: 180 };
const TOTAL = Object.values(S).reduce((a, b) => a + b, 0); // 1200 = 40s

// Brand tokens — copied verbatim from the live site (video/theme.ts ← globals.css).
const C = {
  bgBase: '#080b14',
  bgSurface: '#0f1623',
  bgElevated: '#1a2235',
  textPrimary: '#e8eaf2',
  textSecondary: '#7b84a3',
  textMuted: '#4a5270',
  accent: '#f7931a', // Bitcoin orange
  accentGlow: 'rgba(247, 147, 26, 0.2)',
  success: '#34d399',
  itemNumber: '#818cf8', // indigo — CScriptNum integers
  itemBytes: '#38bdf8', // sky    — byte arrays
  itemBool: '#a78bfa', // violet  — booleans
  border: 'rgba(255,255,255,0.08)',
} as const;

// Opcode category palette — mirrors the Playground.
const CAT = {
  push: '#f7931a',
  stack: '#818cf8',
  arithmetic: '#34d399',
  comparison: '#38bdf8',
  flow: '#fbbf24',
  crypto: '#a78bfa',
  signatures: '#f87171',
} as const;
type Cat = keyof typeof CAT;

const DISPLAY = 'Georgia, "Times New Roman", "Iowan Old Style", serif';
const MONO = 'Consolas, "Cascadia Mono", "JetBrains Mono", "Courier New", monospace';

// ── easing / entrance helpers (mirror the Remotion anim.ts behaviour) ──────────
const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);
const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const appearAt = (frame: number, start: number, len = 12): number => easeOutCubic(clamp01((frame - start) / len));
const rise = (frame: number, delay = 0, travel = 24, len = 16): CSSProperties => {
  const p = appearAt(frame, delay, len);
  return { opacity: p, transform: `translateY(${(1 - p) * travel}px)` };
};
const fadeInOut = (frame: number, a: number, b: number, c: number, d: number): number =>
  interpolate(frame, [a, b, c, d], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeInOutCubic });

// ── persistent backdrop: dark canvas + drifting orange glow + grid + vignette ──
function Backdrop() {
  const frame = useCurrentFrame();
  const t = frame / 90;
  const gx = 42 + Math.sin(t) * 13;
  const gy = -4 + Math.cos(t * 0.7) * 8;
  return (
    <div style={{ position: 'absolute', inset: 0, background: C.bgBase }}>
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 80% 55% at ${gx}% ${gy}%, rgba(247,147,26,0.10) 0%, transparent 70%)` }} />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: 'linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px)',
          backgroundSize: '88px 88px',
          maskImage: 'radial-gradient(ellipse 70% 70% at 50% 45%, black 0%, transparent 80%)',
          WebkitMaskImage: 'radial-gradient(ellipse 70% 70% at 50% 45%, black 0%, transparent 80%)',
          opacity: 0.6,
        }}
      />
      <div style={{ position: 'absolute', inset: 0, boxShadow: `inset 0 0 ${HEIGHT * 0.4}px ${HEIGHT * 0.18}px rgba(0,0,0,0.55)` }} />
    </div>
  );
}

// ── scene frame: centers content, fades + settles within its window ────────────
function SceneFrame({ dur, padding = 100, children }: { dur: number; padding?: number; children: ReactNode }) {
  const frame = useCurrentFrame();
  const opacity = fadeInOut(frame, 0, 12, dur - 12, dur);
  const scale = interpolate(frame, [0, 14], [0.985, 1], { extrapolateRight: 'clamp', easing: easeOutCubic });
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding, opacity, transform: `scale(${scale})` }}>
      {children}
    </div>
  );
}

// ── primitives ─────────────────────────────────────────────────────────────────
function Eyebrow({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const frame = useCurrentFrame();
  return <div style={{ ...rise(frame, delay, 14), fontFamily: MONO, fontSize: 22, letterSpacing: 6, textTransform: 'uppercase', color: C.accent, marginBottom: 22 }}>{children}</div>;
}

function Headline({ children, size = 84, delay = 4, style }: { children: ReactNode; size?: number; delay?: number; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  return <h1 style={{ ...rise(frame, delay, 22), fontFamily: DISPLAY, fontWeight: 600, fontSize: size, lineHeight: 1.08, color: C.textPrimary, margin: 0, maxWidth: 1500, ...style }}>{children}</h1>;
}

function Body({ children, size = 36, delay = 12, style }: { children: ReactNode; size?: number; delay?: number; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  return <p style={{ ...rise(frame, delay, 16), fontFamily: DISPLAY, fontStyle: 'italic', fontSize: size, lineHeight: 1.5, color: C.textSecondary, margin: '24px 0 0', maxWidth: 1150, ...style }}>{children}</p>;
}

function Wordmark({ size = 96, delay = 2 }: { size?: number; delay?: number }) {
  const frame = useCurrentFrame();
  return (
    <div style={{ ...rise(frame, delay, 26), fontFamily: DISPLAY, fontWeight: 600, fontSize: size, letterSpacing: -1, lineHeight: 1 }}>
      <span style={{ color: C.textPrimary }}>Bitcoin</span>
      <span style={{ color: C.accent, textShadow: `0 0 36px ${C.accentGlow}` }}>Machine</span>
    </div>
  );
}

function Stat({ children, appear }: { children: ReactNode; appear: number }) {
  return (
    <div style={{ fontFamily: MONO, fontSize: 24, color: C.textSecondary, border: '1px solid rgba(255,255,255,0.12)', borderRadius: 999, padding: '12px 24px', backgroundColor: 'rgba(255,255,255,0.03)', opacity: appear, transform: `translateY(${(1 - appear) * 16}px)` }}>
      {children}
    </div>
  );
}

function OpcodeChip({ mnemonic, cat = 'push', active, appear = 1, size = 26 }: { mnemonic: string; cat?: Cat; active?: boolean; appear?: number; size?: number }) {
  const color = CAT[cat];
  return (
    <span
      style={{
        fontFamily: MONO,
        fontSize: size,
        padding: `${size * 0.42}px ${size * 0.7}px`,
        borderRadius: 8,
        color,
        backgroundColor: active ? `${color}28` : `${color}14`,
        border: `1.5px solid ${active ? color : color + '44'}`,
        boxShadow: active ? `0 0 22px ${color}66` : 'none',
        opacity: appear,
        transform: `translateY(${(1 - appear) * 18}px)`,
        whiteSpace: 'nowrap',
      }}
    >
      {mnemonic}
    </span>
  );
}

function StackTile({ value, color = C.itemNumber, label, w = 300, appear = 1, glow }: { value: string; color?: string; label?: string; w?: number; appear?: number; glow?: boolean }) {
  return (
    <div
      style={{
        width: w,
        height: 92,
        borderRadius: 12,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        backgroundColor: C.bgElevated,
        border: `1.5px solid ${color}`,
        boxShadow: glow ? `0 0 28px ${color}55` : '0 6px 20px rgba(0,0,0,0.45)',
        opacity: appear,
        transform: `translateY(${(1 - appear) * 40}px) scale(${0.9 + appear * 0.1})`,
      }}
    >
      {label && <span style={{ position: 'absolute', top: 8, left: 12, fontFamily: MONO, fontSize: 13, letterSpacing: 1, color, opacity: 0.75 }}>{label}</span>}
      <span style={{ fontFamily: MONO, fontSize: 40, fontWeight: 700, color: C.textPrimary }}>{value}</span>
    </div>
  );
}

type Tile = { value: string; color: string; glow?: boolean; label?: string; appear?: number };
function StackColumn({ items, width = 300 }: { items: Tile[]; width?: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column-reverse', gap: 14, alignItems: 'center', minHeight: 320, justifyContent: 'flex-start' }}>
      {items.map((it, i) => (
        <StackTile key={i} value={it.value} color={it.color} glow={it.glow} label={it.label} w={width} appear={it.appear ?? 1} />
      ))}
      <div style={{ fontFamily: MONO, fontSize: 14, color: C.textMuted, letterSpacing: 2 }}>STACK</div>
    </div>
  );
}

function ScriptStrip({ tokens, active, startFrame = 0, size = 30 }: { tokens: { m: string; cat: Cat }[]; active: number; startFrame?: number; size?: number }) {
  const frame = useCurrentFrame();
  return (
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
      {tokens.map((t, i) => (
        <OpcodeChip key={i} mnemonic={t.m} cat={t.cat} active={i === active} size={size} appear={appearAt(frame, startFrame + i * 4, 8)} />
      ))}
    </div>
  );
}

function ModuleCard({ n, title, appear = 1 }: { n: number; title: string; appear?: number }) {
  return (
    <div
      style={{
        backgroundColor: C.bgSurface,
        border: '1px solid rgba(255,255,255,0.07)',
        borderLeft: '3px solid rgba(255,255,255,0.07)',
        borderRadius: 10,
        padding: '22px 26px',
        display: 'flex',
        alignItems: 'center',
        gap: 18,
        opacity: appear,
        transform: `translateY(${(1 - appear) * 26}px)`,
        minWidth: 320,
      }}
    >
      <span style={{ fontFamily: MONO, fontSize: 22, color: C.textMuted }}>{String(n).padStart(2, '0')}</span>
      <span style={{ fontFamily: DISPLAY, fontSize: 32, color: C.textPrimary }}>{title}</span>
    </div>
  );
}

const SCRIPT: { m: string; cat: Cat }[] = [
  { m: 'OP_2', cat: 'push' },
  { m: 'OP_3', cat: 'push' },
  { m: 'OP_ADD', cat: 'arithmetic' },
  { m: 'OP_5', cat: 'push' },
  { m: 'OP_EQUAL', cat: 'comparison' },
];

const Card = ({ children }: { children: ReactNode }) => (
  <div style={{ backgroundColor: C.bgSurface, border: '1px solid rgba(255,255,255,0.08)', borderRadius: 16, padding: 40, width: 1040, boxShadow: '0 20px 60px rgba(0,0,0,0.5)' }}>{children}</div>
);

// ════════════ SCENE 1 — Attention: Bitcoin's code is a black box ════════════════
const CODE_WALL = [
  'OP_DUP OP_HASH160 89ab14e8…3f2a OP_EQUALVERIFY OP_CHECKSIG',
  '0x47 30440220 1f2e3d4c… 0121 03 9c8b7a…  [SIGHASH_ALL]',
  'OP_2 03a1b2c3… 02d4e5f6… 03a7b8c9… OP_3 OP_CHECKMULTISIG',
  '76a914 14e8b0c9f31d… 88ac        value 0.0431 BTC',
  'OP_IF OP_SHA256 <preimage> OP_EQUAL OP_ELSE <pk> OP_CHECKSIG OP_ENDIF',
  'bc1q… 0014 2b6f4d…ac3e        nLockTime 0x00000000',
  'OP_HASH160 a914 7f8e9d2c… 87   OP_CHECKSEQUENCEVERIFY OP_DROP',
];
function Attention() {
  const frame = useCurrentFrame();
  const enter = appearAt(frame, 4, 14);
  const pulse = 1 + 0.03 * Math.sin(frame / 7);
  const rows = Math.ceil(HEIGHT / 60) + 2;
  return (
    <SceneFrame dur={S.attention} padding={0}>
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
        {Array.from({ length: rows }).map((_, i) => {
          const line = CODE_WALL[i % CODE_WALL.length];
          const drift = ((frame * 0.15 + i * 17) % 48) - 24;
          return (
            <div key={i} style={{ position: 'absolute', top: i * 60 - 16, left: -60, right: -60, transform: `translateX(${drift}px)`, fontFamily: MONO, fontSize: 24, whiteSpace: 'nowrap', letterSpacing: 1, color: i % 5 === 0 ? 'rgba(248,113,113,0.14)' : 'rgba(123,132,163,0.13)' }}>
              {line + '        ' + line}
            </div>
          );
        })}
      </div>
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse 65% 60% at 50% 50%, rgba(8,11,20,0.88) 28%, rgba(8,11,20,0.55) 100%)' }} />
      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{ width: 116, height: 116, borderRadius: 26, marginBottom: 30, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(247,147,26,0.08)', border: '1.5px solid rgba(247,147,26,0.4)', boxShadow: '0 0 50px rgba(247,147,26,0.22)', opacity: enter, transform: `scale(${enter * pulse})` }}>
          <svg width={62} height={62} viewBox="0 0 24 24" fill="none" stroke={C.accent} strokeWidth={1.5} strokeLinecap="round">
            <rect x="3.5" y="10" width="17" height="11" rx="2.5" />
            <path d="M7.5 10 V7 a4.5 4.5 0 0 1 9 0 v3" />
            <circle cx="12" cy="14.5" r="1.4" fill={C.accent} stroke="none" />
            <path d="M12 15.6 v2.6" />
          </svg>
        </div>
        <Eyebrow delay={10}>the code behind every bitcoin</Eyebrow>
        <Headline size={104} delay={16}>
          It looks like a <span style={{ color: C.accent, textShadow: '0 0 50px rgba(247,147,26,0.5)' }}>black box.</span>
        </Headline>
      </div>
    </SceneFrame>
  );
}

// ════════════ SCENE 2 — Interest: meet BitcoinMachine ═══════════════════════════
function Interest() {
  const frame = useCurrentFrame();
  return (
    <SceneFrame dur={S.interest}>
      <Eyebrow delay={2}>so we cracked it open</Eyebrow>
      <Wordmark size={120} delay={8} />
      <Body size={44} delay={20} style={{ maxWidth: 1200 }}>
        An interactive course that teaches Bitcoin Script
        <br />
        by letting you <span style={{ color: C.textPrimary }}>run it — live.</span>
      </Body>
      <div style={{ display: 'flex', gap: 14, marginTop: 40, flexWrap: 'wrap', justifyContent: 'center' }}>
        <Stat appear={appearAt(frame, 44, 12)}>read it</Stat>
        <Stat appear={appearAt(frame, 50, 12)}>write it</Stat>
        <Stat appear={appearAt(frame, 56, 12)}>watch it execute</Stat>
      </div>
    </SceneFrame>
  );
}

// ════════════ SCENE 3 — The machine runs (the money shot) ═══════════════════════
function Machine() {
  const frame = useCurrentFrame();
  const n = (v: string, glow?: boolean, appear = 1): Tile => ({ value: v, color: C.itemNumber, glow, appear });

  // phase boundaries (scene-local frames)
  let active = -1;
  let items: Tile[] = [];
  let cap = { text: 'A real Script interpreter — one opcode at a time.', start: 0 };

  if (frame >= 30) { active = 0; items = [n('2', frame < 55, appearAt(frame, 30, 10))]; cap = { text: 'Push two.', start: 30 }; }
  if (frame >= 70) { active = 1; items = [n('2'), n('3', frame < 95, appearAt(frame, 70, 10))]; cap = { text: 'Push three.', start: 70 }; }
  if (frame >= 115) { active = 2; items = [n('5', frame < 145, appearAt(frame, 115, 12))]; cap = { text: 'OP_ADD — pop two, three; push their sum.', start: 115 }; }
  if (frame >= 160) { active = 3; items = [n('5'), n('5', frame < 188, appearAt(frame, 160, 10))]; cap = { text: 'Push five. Does it equal five?', start: 160 }; }
  if (frame >= 210) { active = 4; items = [n('5'), n('5')]; cap = { text: 'OP_EQUAL — compare the top two.', start: 210 }; }
  const passed = frame >= 240;
  if (passed) {
    items = [{ value: '1', color: C.success, glow: true, label: 'TRUE', appear: appearAt(frame, 240, 12) }];
    cap = { text: 'Five equals five — the script passes.', start: 240 };
  }

  return (
    <SceneFrame dur={S.machine} padding={60}>
      <Eyebrow delay={2}>a real interpreter</Eyebrow>
      <Card>
        <div style={{ marginBottom: 34 }}>
          <ScriptStrip tokens={SCRIPT} active={active} startFrame={4} size={30} />
        </div>
        <StackColumn items={items} width={300} />
      </Card>
      <div style={{ marginTop: 30, minHeight: 44, fontFamily: MONO, fontSize: 30, opacity: appearAt(frame, cap.start, 8), color: passed ? C.success : C.textSecondary }}>
        {cap.text}
      </div>
    </SceneFrame>
  );
}

// ════════════ SCENE 4 — Eight modules ══════════════════════════════════════════
const MODULES = ['The Stack', 'Arithmetic', 'Comparison', 'Branching', 'Crypto Primitives', 'Signatures', 'P2PKH', 'Multisig'];
function Modules() {
  const frame = useCurrentFrame();
  return (
    <SceneFrame dur={S.modules} padding={70}>
      <Headline size={64} delay={2}>
        Eight modules. <span style={{ color: C.accent }}>One machine.</span>
      </Headline>
      <div style={{ marginTop: 44, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18, width: '100%', maxWidth: 1000 }}>
        {MODULES.map((title, i) => (
          <ModuleCard key={i} n={i + 1} title={title} appear={appearAt(frame, 16 + i * 7, 12)} />
        ))}
      </div>
      <Body size={30} delay={78} style={{ color: C.textSecondary }}>
        From last-in, first-out to the scripts that secure real coins.
      </Body>
    </SceneFrame>
  );
}

// ════════════ SCENE 5 — Playground ═════════════════════════════════════════════
const PALETTE: { m: string; cat: Cat }[] = [
  { m: 'OP_DUP', cat: 'stack' },
  { m: 'OP_ADD', cat: 'arithmetic' },
  { m: 'OP_EQUAL', cat: 'comparison' },
  { m: 'OP_IF', cat: 'flow' },
  { m: 'OP_SHA256', cat: 'crypto' },
  { m: 'OP_CHECKSIG', cat: 'signatures' },
  { m: 'OP_HASH160', cat: 'crypto' },
  { m: 'OP_SWAP', cat: 'stack' },
  { m: 'OP_VERIFY', cat: 'flow' },
];
function Playground() {
  const frame = useCurrentFrame();
  const dragP = interpolate(frame, [46, 78], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeInOutCubic });
  return (
    <SceneFrame dur={S.playground} padding={70}>
      <Eyebrow delay={2}>free exploration</Eyebrow>
      <Headline size={58} delay={6}>
        Open the <span style={{ color: C.accent }}>Playground.</span>
      </Headline>
      <div style={{ marginTop: 40, width: '100%', maxWidth: 1100 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'center', padding: 22, borderRadius: 14, backgroundColor: C.bgSurface, border: '1px solid rgba(255,255,255,0.08)' }}>
          {PALETTE.map((t, i) => (
            <OpcodeChip key={i} mnemonic={t.m} cat={t.cat} size={24} appear={appearAt(frame, 16 + i * 4, 8)} />
          ))}
        </div>
        <div style={{ marginTop: 26, minHeight: 84, borderRadius: 14, border: `1.5px dashed rgba(247,147,26,${0.25 + dragP * 0.4})`, backgroundColor: 'rgba(247,147,26,0.04)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 18 }}>
          <OpcodeChip mnemonic="OP_2" cat="push" size={24} appear={appearAt(frame, 54, 6)} />
          <OpcodeChip mnemonic="OP_3" cat="push" size={24} appear={appearAt(frame, 60, 6)} />
          <div style={{ transform: `translateY(${(1 - dragP) * -120}px)`, opacity: dragP }}>
            <OpcodeChip mnemonic="OP_ADD" cat="arithmetic" size={24} active appear={1} />
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 16, marginTop: 40, flexWrap: 'wrap', justifyContent: 'center' }}>
        <Stat appear={appearAt(frame, 90, 10)}>40+ opcodes</Stat>
        <Stat appear={appearAt(frame, 100, 10)}>drag &amp; drop builder</Stat>
        <Stat appear={appearAt(frame, 110, 10)}>50 runnable examples</Stat>
      </div>
    </SceneFrame>
  );
}

// ════════════ SCENE 6 — Philosophy ═════════════════════════════════════════════
function Philosophy() {
  const frame = useCurrentFrame();
  const underline = interpolate(frame, [40, 82], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeInOutCubic });
  return (
    <SceneFrame dur={S.philosophy} padding={90}>
      <div style={{ fontFamily: MONO, fontSize: 30, color: C.textMuted, opacity: appearAt(frame, 4, 12), marginBottom: 26 }}>
        abstract <span style={{ color: C.accent }}>→</span> tangible
      </div>
      <Headline size={72} delay={6} style={{ maxWidth: 1300 }}>
        You learn a machine
        <br />
        by{' '}
        <span style={{ position: 'relative', color: C.accent }}>
          running it.
          <span style={{ position: 'absolute', left: 0, bottom: -8, height: 6, width: `${underline * 100}%`, backgroundColor: C.accent, borderRadius: 999, boxShadow: `0 0 18px ${C.accentGlow}` }} />
        </span>
      </Headline>
    </SceneFrame>
  );
}

// ════════════ SCENE 7 — Sign-off / CTA ═════════════════════════════════════════
function Signoff() {
  const frame = useCurrentFrame();
  const url = appearAt(frame, 34, 12);
  const btn = appearAt(frame, 50, 12);
  const credit = appearAt(frame, 70, 14);
  return (
    <SceneFrame dur={S.signoff} padding={80}>
      <div style={{ fontFamily: DISPLAY, fontStyle: 'italic', fontSize: 34, color: C.textSecondary, opacity: appearAt(frame, 2, 12), marginBottom: 30 }}>
        The <span style={{ color: C.accent }}>stack</span> is the computer.
      </div>
      <Wordmark size={104} delay={8} />
      <div style={{ opacity: url, marginTop: 26, fontFamily: MONO, fontSize: 28, letterSpacing: 3, color: C.accent }}>bitcoinmachine.cc</div>
      <div style={{ opacity: btn, transform: `translateY(${(1 - btn) * 16}px)`, marginTop: 40, fontFamily: MONO, fontWeight: 700, fontSize: 28, color: '#000', backgroundColor: C.accent, borderRadius: 10, padding: '18px 36px', boxShadow: `0 0 40px ${C.accentGlow}` }}>
        Start the course →
      </div>
      <div style={{ opacity: credit, marginTop: 34, fontFamily: MONO, fontSize: 18, letterSpacing: 1, color: C.textMuted }}>
        Built by Chatzis Athanasios · with Bitcoin since 2012
      </div>
    </SceneFrame>
  );
}

// ── fade in from / out to black over the whole composition ─────────────────────
function FadeBookends() {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 16, TOTAL - 22, TOTAL - 1], [1, 0, 0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', inset: 0, background: '#000', opacity, pointerEvents: 'none' }} />;
}

function BitcoinMachine() {
  let from = 0;
  const at = (dur: number): number => {
    const f = from;
    from += dur;
    return f;
  };
  return (
    <div style={{ position: 'absolute', inset: 0, background: C.bgBase }}>
      <Backdrop />
      <Sequence from={at(S.attention)} durationInFrames={S.attention}><Attention /></Sequence>
      <Sequence from={at(S.interest)} durationInFrames={S.interest}><Interest /></Sequence>
      <Sequence from={at(S.machine)} durationInFrames={S.machine}><Machine /></Sequence>
      <Sequence from={at(S.modules)} durationInFrames={S.modules}><Modules /></Sequence>
      <Sequence from={at(S.playground)} durationInFrames={S.playground}><Playground /></Sequence>
      <Sequence from={at(S.philosophy)} durationInFrames={S.philosophy}><Philosophy /></Sequence>
      <Sequence from={at(S.signoff)} durationInFrames={S.signoff}><Signoff /></Sequence>

      {/* Music is muxed in post (ffmpeg): the site's own royalty-free ambient bed,
          trimmed to length with fades. See the render script. */}
      <FadeBookends />
    </div>
  );
}

registerComposition({ id: 'bitcoinmachine', component: BitcoinMachine, durationInFrames: TOTAL, fps: FPS, width: WIDTH, height: HEIGHT });
