import type { CSSProperties, ReactNode } from 'react';
import { registerComposition, Sequence, useCurrentFrame, interpolate } from '@motioncore/core';

/**
 * `p2pkh` — a ~60-second explainer for one glossary term from bitcoinmachine.cc:
 * **P2PKH (Pay-to-Public-Key-Hash)**, the script behind every Bitcoin address
 * that starts with "1".
 *
 * The goal is understanding, not decoration. It builds the idea in order:
 *   1. an address is a *hash* of your public key — not the key itself
 *   2. the coin is *locked* to that hash (scriptPubKey)
 *   3. to spend you reveal the key + a signature (scriptSig)
 *   4. the combined script runs on the stack, answering two questions:
 *        · does your key hash to the locked fingerprint?  (OP_EQUALVERIFY)
 *        · did its private key sign this transaction?      (OP_CHECKSIG)
 *   5. both true → you own it.
 *
 * Definitions/opcodes are taken verbatim from the site's glossary
 * (src/data/glossary.ts, module 7). Same brand theme as the intro.
 *
 * Determinism: no fractional transform:scale() on text (it breaks frame-identity
 * across parallel render chunks) — entrances use opacity + translateY, connectors
 * animate width, and the stack tiles never scale.
 */

const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 30;

const S = { hook: 165, chain: 270, lock: 240, key: 180, run: 480, payoff: 270, cta: 165 };
const TOTAL = Object.values(S).reduce((a, b) => a + b, 0); // 1770 = 59s

// Brand tokens — copied from the live site (globals.css / video/theme.ts).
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
  itemNumber: '#818cf8', // indigo
  itemBytes: '#38bdf8', // sky — byte arrays (keys, sigs, hashes)
  itemBool: '#a78bfa', // violet
} as const;
const CAT = { push: '#f7931a', stack: '#818cf8', arithmetic: '#34d399', comparison: '#38bdf8', flow: '#fbbf24', crypto: '#a78bfa', signatures: '#f87171' } as const;
type Cat = keyof typeof CAT;

const DISPLAY = 'Georgia, "Times New Roman", "Iowan Old Style", serif';
const MONO = 'Consolas, "Cascadia Mono", "JetBrains Mono", "Courier New", monospace';

// ── helpers (no scale-on-text) ─────────────────────────────────────────────────
const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);
const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const appearAt = (frame: number, start: number, len = 12): number => easeOutCubic(clamp01((frame - start) / len));
const rise = (frame: number, delay = 0, travel = 22, len = 16): CSSProperties => {
  const p = appearAt(frame, delay, len);
  return { opacity: p, transform: `translateY(${(1 - p) * travel}px)` };
};
const fadeInOut = (frame: number, a: number, b: number, c: number, d: number): number =>
  interpolate(frame, [a, b, c, d], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeInOutCubic });

// ── persistent backdrop ─────────────────────────────────────────────────────────
function Backdrop() {
  const frame = useCurrentFrame();
  const t = frame / 90;
  const gx = 42 + Math.sin(t) * 12;
  const gy = -4 + Math.cos(t * 0.7) * 8;
  return (
    <div style={{ position: 'absolute', inset: 0, background: C.bgBase }}>
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 80% 55% at ${gx}% ${gy}%, rgba(247,147,26,0.09) 0%, transparent 70%)` }} />
      <div style={{ position: 'absolute', inset: 0, backgroundImage: 'linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px)', backgroundSize: '88px 88px', maskImage: 'radial-gradient(ellipse 72% 72% at 50% 45%, black 0%, transparent 82%)', WebkitMaskImage: 'radial-gradient(ellipse 72% 72% at 50% 45%, black 0%, transparent 82%)', opacity: 0.55 }} />
      <div style={{ position: 'absolute', inset: 0, boxShadow: `inset 0 0 ${HEIGHT * 0.4}px ${HEIGHT * 0.18}px rgba(0,0,0,0.55)` }} />
    </div>
  );
}

function SceneFrame({ dur, padding = 90, children }: { dur: number; padding?: number; children: ReactNode }) {
  const frame = useCurrentFrame();
  const opacity = fadeInOut(frame, 0, 12, dur - 12, dur); // opacity-only (no scale on text)
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding, opacity }}>
      {children}
    </div>
  );
}

// ── primitives ──────────────────────────────────────────────────────────────────
function Eyebrow({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const frame = useCurrentFrame();
  return <div style={{ ...rise(frame, delay, 12), fontFamily: MONO, fontSize: 22, letterSpacing: 6, textTransform: 'uppercase', color: C.accent, marginBottom: 20 }}>{children}</div>;
}
function Headline({ children, size = 76, delay = 4, style }: { children: ReactNode; size?: number; delay?: number; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  return <h1 style={{ ...rise(frame, delay, 20), fontFamily: DISPLAY, fontWeight: 600, fontSize: size, lineHeight: 1.08, color: C.textPrimary, margin: 0, maxWidth: 1500, ...style }}>{children}</h1>;
}
function Body({ children, size = 34, delay = 12, style }: { children: ReactNode; size?: number; delay?: number; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  return <p style={{ ...rise(frame, delay, 14), fontFamily: DISPLAY, fontStyle: 'italic', fontSize: size, lineHeight: 1.5, color: C.textSecondary, margin: '22px 0 0', maxWidth: 1180, ...style }}>{children}</p>;
}
function Caption({ text, start, color }: { text: string; start: number; color?: string }) {
  const frame = useCurrentFrame();
  return <div style={{ minHeight: 44, marginTop: 30, fontFamily: MONO, fontSize: 28, opacity: appearAt(frame, start, 8), color: color ?? C.textSecondary }}>{text}</div>;
}
function Wordmark({ size = 88, delay = 2 }: { size?: number; delay?: number }) {
  const frame = useCurrentFrame();
  return (
    <div style={{ ...rise(frame, delay, 22), fontFamily: DISPLAY, fontWeight: 600, fontSize: size, letterSpacing: -1, lineHeight: 1 }}>
      <span style={{ color: C.textPrimary }}>Bitcoin</span>
      <span style={{ color: C.accent, textShadow: `0 0 36px ${C.accentGlow}` }}>Machine</span>
    </div>
  );
}
function OpcodeChip({ mnemonic, cat = 'push', active, appear = 1, size = 26, dim }: { mnemonic: string; cat?: Cat; active?: boolean; appear?: number; size?: number; dim?: boolean }) {
  const color = CAT[cat];
  return (
    <span style={{ fontFamily: MONO, fontSize: size, padding: `${size * 0.42}px ${size * 0.7}px`, borderRadius: 8, color, backgroundColor: active ? `${color}28` : `${color}14`, border: `1.5px solid ${active ? color : color + '44'}`, boxShadow: active ? `0 0 22px ${color}66` : 'none', opacity: appear * (dim ? 0.4 : 1), transform: `translateY(${(1 - appear) * 16}px)`, whiteSpace: 'nowrap' }}>{mnemonic}</span>
  );
}
// Stack tile — entrance via opacity + translateY only (no scale on text).
function StackTile({ value, color = C.itemBytes, label, w = 340, appear = 1, glow }: { value: string; color?: string; label?: string; w?: number; appear?: number; glow?: boolean }) {
  return (
    <div style={{ width: w, height: 84, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', backgroundColor: C.bgElevated, border: `1.5px solid ${color}`, boxShadow: glow ? `0 0 26px ${color}55` : '0 6px 20px rgba(0,0,0,0.45)', opacity: appear, transform: `translateY(${(1 - appear) * 34}px)` }}>
      {label && <span style={{ position: 'absolute', top: 7, left: 12, fontFamily: MONO, fontSize: 13, letterSpacing: 1, color, opacity: 0.8 }}>{label}</span>}
      <span style={{ fontFamily: MONO, fontSize: 30, fontWeight: 700, color: C.textPrimary }}>{value}</span>
    </div>
  );
}
type Tile = { value: string; color: string; label?: string; glow?: boolean; appear?: number };
function StackColumn({ items, width = 360 }: { items: Tile[]; width?: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column-reverse', gap: 12, alignItems: 'center', minHeight: 360, justifyContent: 'flex-start' }}>
      {items.map((it, i) => (
        <StackTile key={i} value={it.value} color={it.color} label={it.label} glow={it.glow} appear={it.appear ?? 1} w={width} />
      ))}
      <div style={{ fontFamily: MONO, fontSize: 14, color: C.textMuted, letterSpacing: 2 }}>STACK ↑</div>
    </div>
  );
}

// A node in a left-to-right flow (key → pubkey → hash → address).
function Node({ icon, label, value, color, appear }: { icon?: string; label: string; value: string; color: string; appear: number }) {
  return (
    <div style={{ opacity: appear, transform: `translateY(${(1 - appear) * 18}px)`, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, minWidth: 210 }}>
      <div style={{ width: 84, height: 84, borderRadius: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 38, backgroundColor: C.bgElevated, border: `1.5px solid ${color}`, boxShadow: `0 0 22px ${color}33`, color }}>{icon ?? ''}</div>
      <div style={{ fontFamily: MONO, fontSize: 15, letterSpacing: 1, color, textTransform: 'uppercase' }}>{label}</div>
      <div style={{ fontFamily: MONO, fontSize: 18, color: C.textPrimary, maxWidth: 230, wordBreak: 'break-all', lineHeight: 1.3 }}>{value}</div>
    </div>
  );
}
// A connector that "draws" via width, with a small caption above ("one-way").
function FlowArrow({ appear, note }: { appear: number; note: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, width: 150, marginTop: -30 }}>
      <div style={{ fontFamily: MONO, fontSize: 13, letterSpacing: 1, color: C.accent, opacity: appear }}>{note}</div>
      <div style={{ position: 'relative', height: 2, width: 130 }}>
        <div style={{ position: 'absolute', left: 0, top: 0, height: 2, width: `${appear * 100}%`, background: C.accent, boxShadow: `0 0 8px ${C.accentGlow}` }} />
        <div style={{ position: 'absolute', right: 0, top: -4, opacity: appear, color: C.accent, fontFamily: MONO, fontSize: 16, lineHeight: '10px' }}>▶</div>
      </div>
      <div style={{ fontFamily: MONO, fontSize: 11, letterSpacing: 1, color: C.textMuted, opacity: appear * 0.8 }}>one-way</div>
    </div>
  );
}
const Check = ({ color = C.success, size = 26 }: { color?: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><path d="M4 12.5 L10 18 L20 6" /></svg>
);

// The combined script (scriptSig + scriptPubKey), used in the run scene.
const COMBINED: { m: string; cat: Cat; data?: boolean }[] = [
  { m: '<sig>', cat: 'signatures', data: true },
  { m: '<pubKey>', cat: 'signatures', data: true },
  { m: 'OP_DUP', cat: 'stack' },
  { m: 'OP_HASH160', cat: 'crypto' },
  { m: '<pubKeyHash>', cat: 'comparison', data: true },
  { m: 'OP_EQUALVERIFY', cat: 'comparison' },
  { m: 'OP_CHECKSIG', cat: 'signatures' },
];

// ════════════ 1 — Hook ══════════════════════════════════════════════════════════
function Hook() {
  return (
    <SceneFrame dur={S.hook}>
      <Eyebrow delay={6}>Glossary · Module 07</Eyebrow>
      <Headline size={104} delay={12}>P2PKH</Headline>
      <Body size={38} delay={26} style={{ color: C.textSecondary, fontStyle: 'normal' }}>
        Pay-to-Public-Key-Hash — the script behind every address that starts with{' '}
        <span style={{ color: C.accent, fontFamily: MONO }}>1</span>.
      </Body>
      <Body size={30} delay={46}>What does it really mean to <span style={{ color: C.textPrimary }}>own</span> a bitcoin?</Body>
    </SceneFrame>
  );
}

// ════════════ 2 — An address is a HASH of your public key ═══════════════════════
function Chain() {
  const frame = useCurrentFrame();
  return (
    <SceneFrame dur={S.chain} padding={70}>
      <Eyebrow delay={2}>where an address comes from</Eyebrow>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'center', gap: 6, marginTop: 30, flexWrap: 'nowrap' }}>
        <Node icon="🔑" label="private key" value="k  (secret)" color={C.accent} appear={appearAt(frame, 8, 12)} />
        <FlowArrow appear={appearAt(frame, 26, 12)} note="derive" />
        <Node label="public key" value="04 a1b2…9f" color={C.itemBytes} appear={appearAt(frame, 40, 12)} />
        <FlowArrow appear={appearAt(frame, 58, 12)} note="HASH160" />
        <Node label="pubkey hash" value="14e8…c9f3  (20 bytes)" color={C.itemNumber} appear={appearAt(frame, 72, 12)} />
        <FlowArrow appear={appearAt(frame, 90, 12)} note="Base58Check" />
        <Node label="address" value="1A1zP1…DivfNa" color={C.accent} appear={appearAt(frame, 104, 12)} />
      </div>
      <Body size={32} delay={130} style={{ maxWidth: 1250 }}>
        Every arrow is <span style={{ color: C.accent }}>one-way</span>. Your address is a{' '}
        <span style={{ color: C.textPrimary }}>fingerprint</span> of your public key — never the key itself.
      </Body>
    </SceneFrame>
  );
}

// ════════════ 3 — The lock (scriptPubKey) ═══════════════════════════════════════
function Lock() {
  const frame = useCurrentFrame();
  return (
    <SceneFrame dur={S.lock} padding={80}>
      <Eyebrow delay={2}>the lock · scriptPubKey</Eyebrow>
      <Headline size={52} delay={6} style={{ maxWidth: 1300 }}>
        When someone pays you, the coin is locked to your fingerprint.
      </Headline>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center', marginTop: 46, alignItems: 'center' }}>
        <OpcodeChip mnemonic="OP_DUP" cat="stack" size={28} appear={appearAt(frame, 24, 8)} />
        <OpcodeChip mnemonic="OP_HASH160" cat="crypto" size={28} appear={appearAt(frame, 30, 8)} />
        <span style={{ transform: `translateY(${(1 - appearAt(frame, 36, 8)) * 16}px)`, opacity: appearAt(frame, 36, 8), fontFamily: MONO, fontSize: 28, padding: '11px 18px', borderRadius: 8, color: C.accent, background: 'rgba(247,147,26,0.14)', border: `1.5px solid ${C.accent}`, boxShadow: `0 0 22px ${C.accentGlow}` }}>&lt;pubKeyHash&gt;</span>
        <OpcodeChip mnemonic="OP_EQUALVERIFY" cat="comparison" size={28} appear={appearAt(frame, 42, 8)} />
        <OpcodeChip mnemonic="OP_CHECKSIG" cat="signatures" size={28} appear={appearAt(frame, 48, 8)} />
      </div>
      <Body size={30} delay={80} style={{ maxWidth: 1200 }}>
        The coin only knows the <span style={{ color: C.accent }}>hash</span> of your key — not the key.
        That hash sits on-chain, waiting.
      </Body>
    </SceneFrame>
  );
}

// ════════════ 4 — The key (scriptSig) ═══════════════════════════════════════════
function Key() {
  const frame = useCurrentFrame();
  return (
    <SceneFrame dur={S.key} padding={80}>
      <Eyebrow delay={2}>the key · scriptSig</Eyebrow>
      <Headline size={52} delay={6}>To spend, you reveal two things.</Headline>
      <div style={{ display: 'flex', gap: 26, justifyContent: 'center', marginTop: 46, flexWrap: 'wrap' }}>
        <StackTile value="signature" color={C.itemBytes} label="① proves the private key" w={420} appear={appearAt(frame, 22, 12)} glow={frame > 22 && frame < 60} />
        <StackTile value="public key" color={C.itemBytes} label="② now revealed" w={420} appear={appearAt(frame, 40, 12)} glow={frame > 40 && frame < 78} />
      </div>
      <Body size={30} delay={80} style={{ maxWidth: 1150 }}>
        A <span style={{ color: C.textPrimary }}>signature</span> only your private key could make — and the{' '}
        <span style={{ color: C.textPrimary }}>public key</span> it came from.
      </Body>
    </SceneFrame>
  );
}

// ════════════ 5 — Run it: the combined script on the stack ══════════════════════
function Run() {
  const frame = useCurrentFrame();
  const bytes = C.itemBytes;
  const t = (value: string, label: string, color = bytes, glow?: boolean, appear = 1): Tile => ({ value, label, color, glow, appear });

  let active = -1;
  let items: Tile[] = [];
  let cap = { text: 'Nodes run your unlock script, then the lock script — together.', start: 0, color: C.textSecondary as string };

  if (frame >= 40) { active = 0; items = [t('sig', 'signature', bytes, frame < 66, appearAt(frame, 40, 10))]; cap = { text: '① push your signature', start: 40, color: C.textSecondary }; }
  if (frame >= 78) { active = 1; items = [t('sig', 'signature'), t('pubKey', 'public key', bytes, frame < 104, appearAt(frame, 78, 10))]; cap = { text: '② push your public key', start: 78, color: C.textSecondary }; }
  if (frame >= 120) { active = 2; items = [t('sig', 'signature'), t('pubKey', 'public key'), t('pubKey', 'copy', bytes, frame < 146, appearAt(frame, 120, 10))]; cap = { text: 'OP_DUP — duplicate the public key', start: 120, color: C.textSecondary }; }
  if (frame >= 170) { active = 3; items = [t('sig', 'signature'), t('pubKey', 'public key'), t('hash(pubKey)', 'computed hash', C.itemNumber, frame < 196, appearAt(frame, 170, 10))]; cap = { text: 'OP_HASH160 — hash the copy', start: 170, color: C.textSecondary }; }
  if (frame >= 220) { active = 4; items = [t('sig', 'signature'), t('pubKey', 'public key'), t('hash(pubKey)', 'computed', C.itemNumber), t('pubKeyHash', 'locked hash', C.accent, frame < 246, appearAt(frame, 220, 10))]; cap = { text: 'push the hash locked into the coin', start: 220, color: C.textSecondary }; }
  if (frame >= 280) { active = 5; items = [t('sig', 'signature'), t('pubKey', 'public key')]; cap = { text: 'OP_EQUALVERIFY — same fingerprint?  ✓', start: 280, color: C.success }; }
  if (frame >= 350) { active = 6; items = [t('sig', 'signature'), t('pubKey', 'public key')]; cap = { text: 'OP_CHECKSIG — signed by the private key?  ✓', start: 350, color: C.success }; }
  const passed = frame >= 410;
  if (passed) { items = [t('1', 'TRUE — valid spend', C.success, true, appearAt(frame, 410, 12))]; cap = { text: 'both true  →  the coin moves.', start: 410, color: C.success }; }

  return (
    <SceneFrame dur={S.run} padding={54}>
      <Eyebrow delay={2}>watch it execute</Eyebrow>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', maxWidth: 1500 }}>
        {COMBINED.map((tk, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {i === 2 && <span style={{ fontFamily: MONO, fontSize: 15, color: C.textMuted, letterSpacing: 1, margin: '0 4px' }}>│ lock ▶</span>}
            <OpcodeChip mnemonic={tk.m} cat={tk.cat} active={i === active} size={22} appear={appearAt(frame, 4 + i * 3, 8)} dim={active >= 0 && i < active} />
          </div>
        ))}
      </div>
      <div style={{ fontFamily: MONO, fontSize: 14, color: C.textMuted, letterSpacing: 2, marginTop: 8, opacity: appearAt(frame, 4, 10) }}>◀ scriptSig (you provide)   ·   scriptPubKey (on the coin) ▶</div>
      <div style={{ marginTop: 30 }}>
        <StackColumn items={items} width={380} />
      </div>
      <Caption text={cap.text} start={cap.start} color={cap.color} />
    </SceneFrame>
  );
}

// ════════════ 6 — Payoff: the two questions ═════════════════════════════════════
function Payoff() {
  const frame = useCurrentFrame();
  const q = (delay: number, op: string, question: string) => {
    const a = appearAt(frame, delay, 14);
    return (
      <div style={{ opacity: a, transform: `translateY(${(1 - a) * 20}px)`, display: 'flex', alignItems: 'center', gap: 20, backgroundColor: C.bgSurface, border: '1px solid rgba(255,255,255,0.08)', borderLeft: `3px solid ${C.success}`, borderRadius: 12, padding: '22px 28px', maxWidth: 1100, textAlign: 'left' }}>
        <Check />
        <div>
          <div style={{ fontFamily: DISPLAY, fontSize: 30, color: C.textPrimary }}>{question}</div>
          <div style={{ fontFamily: MONO, fontSize: 20, color: C.success, marginTop: 4 }}>{op}</div>
        </div>
      </div>
    );
  };
  return (
    <SceneFrame dur={S.payoff} padding={80}>
      <Headline size={50} delay={2}>The script only asks two questions.</Headline>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 40, alignItems: 'stretch' }}>
        {q(22, 'OP_EQUALVERIFY', 'Does your key hash to the locked fingerprint?')}
        {q(40, 'OP_CHECKSIG', 'Did its private key sign this transaction?')}
      </div>
      <Body size={30} delay={78} style={{ maxWidth: 1200 }}>
        Both yes → you own it. And your public key stays <span style={{ color: C.textPrimary }}>hidden</span> until you spend.
      </Body>
    </SceneFrame>
  );
}

// ════════════ 7 — CTA ═══════════════════════════════════════════════════════════
function CTA() {
  const frame = useCurrentFrame();
  const url = appearAt(frame, 34, 12);
  const btn = appearAt(frame, 48, 12);
  return (
    <SceneFrame dur={S.cta} padding={80}>
      <div style={{ ...rise(frame, 2, 14), fontFamily: DISPLAY, fontStyle: 'italic', fontSize: 34, color: C.textSecondary, marginBottom: 28 }}>
        Don't take it on faith — <span style={{ color: C.accent }}>run it</span>.
      </div>
      <Wordmark size={92} delay={8} />
      <div style={{ opacity: url, marginTop: 24, fontFamily: MONO, fontSize: 26, letterSpacing: 2, color: C.accent }}>bitcoinmachine.cc<span style={{ color: C.textMuted }}> / module 07 · P2PKH</span></div>
      <div style={{ opacity: btn, transform: `translateY(${(1 - btn) * 14}px)`, marginTop: 38, fontFamily: MONO, fontWeight: 700, fontSize: 26, color: '#000', backgroundColor: C.accent, borderRadius: 10, padding: '17px 34px', boxShadow: `0 0 40px ${C.accentGlow}` }}>
        Open the Playground →
      </div>
    </SceneFrame>
  );
}

function FadeBookends() {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 16, TOTAL - 22, TOTAL - 1], [1, 0, 0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', inset: 0, background: '#000', opacity, pointerEvents: 'none' }} />;
}

function P2PKHExplainer() {
  let from = 0;
  const at = (dur: number): number => {
    const f = from;
    from += dur;
    return f;
  };
  return (
    <div style={{ position: 'absolute', inset: 0, background: C.bgBase }}>
      <Backdrop />
      <Sequence from={at(S.hook)} durationInFrames={S.hook}><Hook /></Sequence>
      <Sequence from={at(S.chain)} durationInFrames={S.chain}><Chain /></Sequence>
      <Sequence from={at(S.lock)} durationInFrames={S.lock}><Lock /></Sequence>
      <Sequence from={at(S.key)} durationInFrames={S.key}><Key /></Sequence>
      <Sequence from={at(S.run)} durationInFrames={S.run}><Run /></Sequence>
      <Sequence from={at(S.payoff)} durationInFrames={S.payoff}><Payoff /></Sequence>
      <Sequence from={at(S.cta)} durationInFrames={S.cta}><CTA /></Sequence>
      <FadeBookends />
    </div>
  );
}

registerComposition({ id: 'p2pkh', component: P2PKHExplainer, durationInFrames: TOTAL, fps: FPS, width: WIDTH, height: HEIGHT });
