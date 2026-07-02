import type { CSSProperties, ReactNode } from 'react';
import { registerComposition, Sequence, useCurrentFrame, interpolate } from '@motioncore/core';

/**
 * `cscriptnum` — a ~39-second explainer for one glossary term from
 * bitcoinmachine.cc: **CScriptNum**, Bitcoin's variable-length signed integer
 * encoding (glossary module 2).
 *
 * ── Inspired by: 3BLUE1BROWN (Grant Sanderson / Manim) ───────────────────────
 * The definitive math-explainer channel. Animation language studied for this
 * piece: a near-black canvas, precise thin GLOWING strokes, a persistent
 * NUMBER LINE, equations/values that "write" on and then TRANSFORM (morph) into
 * a new form, single-element highlights that carry the whole idea, a restrained
 * BLUE + GOLD palette (the "3 blue, 1 brown" of the name), and a small
 * pi-creature that reacts. Manim renders frames in Python; here we reproduce the
 * *look* — watch a decimal number morph into the bytes Bitcoin actually stores.
 *
 * Determinism: the "write-on" is a per-character opacity stagger (never scale or
 * clip on glyphs); morphs are crossfade + translate; nothing scales text.
 */

const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 30;

const S = { hook: 150, morph: 285, sign: 240, zero: 165, ceiling: 210, signoff: 120 };
const TOTAL = Object.values(S).reduce((a, b) => a + b, 0); // 1170 = 39s

// ── 3b1b palette: dark canvas, blue + gold, warning red ─────────────────────────
const M = {
  bg0: '#0c0e13',
  bg1: '#12151d',
  ink: '#eef2f8',
  dim: '#8b97ad',
  blue: '#5ea9e5',
  blueSoft: '#3f6fa8',
  gold: '#e0a458',
  green: '#83c167',
  red: '#e06767',
  grid: 'rgba(120,150,200,0.08)',
} as const;

const SERIF = '"Cambria Math", "Latin Modern Roman", Cambria, Georgia, "Times New Roman", serif';
const SANS = '"Segoe UI", Helvetica, Arial, sans-serif';
const MONO = 'Consolas, "Cascadia Mono", "JetBrains Mono", monospace';

const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);
const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const appearAt = (frame: number, start: number, len = 12): number => easeOutCubic(clamp01((frame - start) / len));
const fadeInOut = (frame: number, a: number, b: number, c: number, d: number): number =>
  interpolate(frame, [a, b, c, d], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeInOutCubic });

// ── faint math grid backdrop ─────────────────────────────────────────────────────
function Backdrop() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 120% 90% at 50% 50%, ${M.bg1} 0%, ${M.bg0} 100%)` }}>
      <div style={{ position: 'absolute', inset: 0, backgroundImage: `linear-gradient(${M.grid} 1px, transparent 1px), linear-gradient(90deg, ${M.grid} 1px, transparent 1px)`, backgroundSize: '64px 64px', maskImage: 'radial-gradient(ellipse 80% 80% at 50% 50%, black 30%, transparent 88%)', WebkitMaskImage: 'radial-gradient(ellipse 80% 80% at 50% 50%, black 30%, transparent 88%)' }} />
      <div style={{ position: 'absolute', inset: 0, boxShadow: `inset 0 0 ${HEIGHT * 0.45}px ${HEIGHT * 0.2}px rgba(6,8,14,0.7)` }} />
    </div>
  );
}

// ── a small pi-creature (3b1b mascot homage) that blinks and tilts ──────────────
function PiCreature({ size = 90, color = M.blue, mood = 'idle' }: { size?: number; color?: string; mood?: 'idle' | 'think' | 'happy' }) {
  const frame = useCurrentFrame();
  const blink = frame % 96 < 5;
  const eyeH = blink ? 1.5 : 9;
  const look = mood === 'think' ? 3 : 0;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" style={{ overflow: 'visible' }}>
      <ellipse cx="50" cy="55" rx="34" ry="38" fill={color} />
      {/* legs */}
      <path d="M38 88 q-4 8 -10 9 M62 88 q4 8 10 9" stroke={color} strokeWidth="7" fill="none" strokeLinecap="round" />
      {/* eyes (white sclera + pupils) */}
      <circle cx={40 + look} cy="46" r="11" fill="#fff" />
      <circle cx={60 + look} cy="46" r="11" fill="#fff" />
      <rect x={36 + look} y={46 - eyeH / 2} width="8" height={eyeH} rx="4" fill="#0c0e13" />
      <rect x={56 + look} y={46 - eyeH / 2} width="8" height={eyeH} rx="4" fill="#0c0e13" />
      {mood === 'happy' && <path d="M40 66 q10 8 20 0" stroke="#0c0e13" strokeWidth="3" fill="none" strokeLinecap="round" />}
    </svg>
  );
}

// ── "write-on" text: characters fade in left→right (Manim's Write, determinism-safe) ─
function WriteOn({ text, start, cps = 1.4, style }: { text: string; start: number; cps?: number; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  return (
    <span style={style}>
      {text.split('').map((ch, i) => (
        <span key={i} style={{ opacity: appearAt(frame, start + i * cps, 6) }}>{ch === ' ' ? ' ' : ch}</span>
      ))}
    </span>
  );
}

// ── a glowing number line ────────────────────────────────────────────────────────
function NumberLine({ ticks, width = 1400, appear = 1, markers = [], label }: { ticks: { at: number; label: string }[]; width?: number; appear?: number; markers?: { at: number; color: string; label?: string }[]; label?: string }) {
  // `at` values are 0..1 across the line
  return (
    <div style={{ position: 'relative', width, height: 120, opacity: appear }}>
      <svg width={width} height={120} style={{ overflow: 'visible' }}>
        <defs>
          <linearGradient id="nl-glow" x1="0" x2="1"><stop offset="0" stopColor={M.blueSoft} stopOpacity="0.2" /><stop offset="0.5" stopColor={M.blue} /><stop offset="1" stopColor={M.blueSoft} stopOpacity="0.2" /></linearGradient>
        </defs>
        <line x1="20" y1="60" x2={width - 20} y2="60" stroke="url(#nl-glow)" strokeWidth="3" />
        <path d={`M${width - 34} 52 L${width - 18} 60 L${width - 34} 68`} fill="none" stroke={M.blue} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        {ticks.map((t, i) => {
          const x = 20 + t.at * (width - 40);
          return (
            <g key={i}>
              <line x1={x} y1="52" x2={x} y2="68" stroke={M.dim} strokeWidth="2" />
              <text x={x} y="92" fill={M.dim} fontSize="20" fontFamily={SERIF} textAnchor="middle">{t.label}</text>
            </g>
          );
        })}
        {markers.map((m, i) => {
          const x = 20 + m.at * (width - 40);
          return (
            <g key={`m-${i}`}>
              <circle cx={x} cy="60" r="9" fill={m.color} stroke="#0c0e13" strokeWidth="2" style={{ filter: `drop-shadow(0 0 8px ${m.color})` }} />
              {m.label && <text x={x} y="34" fill={m.color} fontSize="22" fontFamily={SERIF} textAnchor="middle">{m.label}</text>}
            </g>
          );
        })}
      </svg>
      {label && <div style={{ position: 'absolute', left: 0, top: 100, fontFamily: SANS, fontSize: 15, letterSpacing: 2, color: M.dim, textTransform: 'uppercase' }}>{label}</div>}
    </div>
  );
}

// ── a byte cell (hex over 8 bits), with an optional highlighted sign bit ─────────
function ByteCell({ hex, bits, appear = 1, signBit = false, active = false, w = 150 }: { hex: string; bits?: string; appear?: number; signBit?: boolean; active?: boolean; w?: number }) {
  return (
    <div style={{ opacity: appear, transform: `translateY(${(1 - appear) * 18}px)`, width: w, borderRadius: 12, background: M.bg1, border: `2px solid ${active ? M.gold : M.blueSoft}`, boxShadow: active ? `0 0 26px ${M.gold}55` : `0 0 16px rgba(94,169,229,0.15)`, padding: '14px 8px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
      <div style={{ fontFamily: MONO, fontSize: 30, fontWeight: 700, color: active ? M.gold : M.blue, letterSpacing: 1 }}>{hex}</div>
      {bits && (
        <div style={{ display: 'flex', gap: 3 }}>
          {bits.split('').map((b, i) => (
            <span key={i} style={{ fontFamily: MONO, fontSize: 15, width: 15, height: 20, lineHeight: '20px', textAlign: 'center', borderRadius: 3, color: signBit && i === 0 ? '#0c0e13' : M.dim, background: signBit && i === 0 ? M.red : 'rgba(120,150,200,0.08)', fontWeight: signBit && i === 0 ? 700 : 400 }}>{b}</span>
          ))}
        </div>
      )}
    </div>
  );
}

function Eyebrow({ children, delay = 0, color = M.gold }: { children: ReactNode; delay?: number; color?: string }) {
  const frame = useCurrentFrame();
  const a = appearAt(frame, delay, 12);
  return <div style={{ opacity: a, transform: `translateY(${(1 - a) * 10}px)`, fontFamily: SANS, fontWeight: 600, fontSize: 20, letterSpacing: 6, textTransform: 'uppercase', color, marginBottom: 18 }}>{children}</div>;
}
function Line({ children, size = 46, delay = 4, color = M.ink, style }: { children: ReactNode; size?: number; delay?: number; color?: string; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  const a = appearAt(frame, delay, 14);
  return <div style={{ opacity: a, transform: `translateY(${(1 - a) * 16}px)`, fontFamily: SERIF, fontSize: size, lineHeight: 1.3, color, ...style }}>{children}</div>;
}
function SceneFrame({ dur, padding = 90, children }: { dur: number; padding?: number; children: ReactNode }) {
  const frame = useCurrentFrame();
  const opacity = fadeInOut(frame, 0, 12, dur - 12, dur);
  return <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding, opacity }}>{children}</div>;
}

// ════════════ 1 — HOOK ═══════════════════════════════════════════════════════════
function Hook() {
  const frame = useCurrentFrame();
  return (
    <SceneFrame dur={S.hook}>
      <Eyebrow delay={4}>CScriptNum · module 02</Eyebrow>
      <div style={{ fontFamily: SERIF, fontSize: 150, fontWeight: 500, color: M.blue, letterSpacing: 2, textShadow: `0 0 40px ${M.blue}44`, marginBottom: 10 }}>
        <WriteOn text="1,000,000" start={16} cps={3} />
      </div>
      <Line delay={54} size={40} color={M.ink}>Bitcoin Script has no <span style={{ color: M.gold }}>int64</span>.</Line>
      <Line delay={70} size={40} color={M.dim} style={{ fontFamily: SANS }}>So how does it actually store a number?</Line>
    </SceneFrame>
  );
}

// ════════════ 2 — DECIMAL → LITTLE-ENDIAN BYTES (the morph) ═════════════════════
function Morph() {
  const frame = useCurrentFrame();
  // beats: show decimal, then hex, then split into bytes, then reorder to little-endian
  const hexA = appearAt(frame, 44, 12);
  const splitA = appearAt(frame, 96, 12);
  // reorder animation: bytes travel from big-endian [0F,42,40] to little-endian [40,42,0F]
  const reorder = interpolate(frame, [150, 186], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeInOutCubic });
  const cellW = 174;
  // big-endian order positions vs little-endian order positions (index in row)
  const bytes = [
    { hex: '0x0F', from: 0, to: 2 },
    { hex: '0x42', from: 1, to: 1 },
    { hex: '0x40', from: 2, to: 0 },
  ];
  return (
    <SceneFrame dur={S.morph} padding={70}>
      <Eyebrow delay={2}>watch the transform</Eyebrow>
      <div style={{ display: 'flex', alignItems: 'center', gap: 30, marginBottom: 26 }}>
        <div style={{ fontFamily: SERIF, fontSize: 58, color: M.blue }}>1,000,000</div>
        <div style={{ fontFamily: SANS, fontSize: 30, color: M.dim, opacity: hexA }}>=</div>
        <div style={{ fontFamily: MONO, fontSize: 52, color: M.gold, opacity: hexA }}>0x0F4240</div>
      </div>
      {/* the three bytes, animating from big-endian to little-endian order */}
      <div style={{ position: 'relative', width: cellW * 3 + 40, height: 150, marginTop: 6 }}>
        {bytes.map((b, i) => {
          const x = interpolate(reorder, [0, 1], [b.from * (cellW + 8), b.to * (cellW + 8)]);
          return (
            <div key={i} style={{ position: 'absolute', left: x, top: 0 }}>
              <ByteCell hex={b.hex} bits={parseInt(b.hex, 16).toString(2).padStart(8, '0')} appear={splitA} active={reorder > 0.5 && b.to === 0} w={cellW} />
            </div>
          );
        })}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 22, opacity: appearAt(frame, 196, 14) }}>
        <div style={{ fontFamily: SANS, fontSize: 22, color: M.gold }}>◀ least-significant byte first</div>
        <div style={{ fontFamily: SANS, fontSize: 22, color: M.dim }}>· little-endian</div>
      </div>
      <Line delay={214} size={30} color={M.dim} style={{ fontFamily: SANS, marginTop: 18 }}>
        Same number — just the order the machine keeps its bytes in.
      </Line>
    </SceneFrame>
  );
}

// ════════════ 3 — THE SIGN BIT ══════════════════════════════════════════════════
function Sign() {
  const frame = useCurrentFrame();
  return (
    <SceneFrame dur={S.sign} padding={80}>
      <Eyebrow delay={2} color={M.red}>where's the minus sign?</Eyebrow>
      <Line delay={6} size={44} color={M.ink}>There's no separate sign. <span style={{ color: M.red }}>One bit</span> carries it.</Line>
      <div style={{ display: 'flex', gap: 60, marginTop: 44, alignItems: 'flex-start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
          <div style={{ fontFamily: SERIF, fontSize: 46, color: M.green }}>+1</div>
          <ByteCell hex="0x01" bits="00000001" appear={appearAt(frame, 24, 12)} signBit w={200} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: 150 }}>
          <PiCreature size={80} mood="think" />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
          <div style={{ fontFamily: SERIF, fontSize: 46, color: M.red }}>−1</div>
          <ByteCell hex="0x81" bits="10000001" appear={appearAt(frame, 44, 12)} signBit w={200} />
        </div>
      </div>
      <div style={{ marginTop: 40, opacity: appearAt(frame, 78, 14) }}>
        <NumberLine
          width={1200}
          ticks={[{ at: 0, label: '−' }, { at: 0.5, label: '0' }, { at: 1, label: '+' }]}
          markers={[{ at: 0.34, color: M.red, label: '−1' }, { at: 0.66, color: M.green, label: '+1' }]}
        />
      </div>
      <Line delay={120} size={28} color={M.dim} style={{ fontFamily: SANS, marginTop: 8 }}>
        Flip the top bit of the last byte, and the magnitude flips its sign. That's <span style={{ color: M.gold }}>sign-and-magnitude</span>.
      </Line>
    </SceneFrame>
  );
}

// ════════════ 4 — ZERO IS EMPTY ═════════════════════════════════════════════════
function Zero() {
  const frame = useCurrentFrame();
  const boxA = appearAt(frame, 20, 14);
  const cross = appearAt(frame, 60, 12);
  return (
    <SceneFrame dur={S.zero} padding={90}>
      <Eyebrow delay={2}>and zero?</Eyebrow>
      <Line delay={6} size={48} color={M.ink}>Zero is not a byte of zeros.</Line>
      <div style={{ display: 'flex', alignItems: 'center', gap: 50, marginTop: 40 }}>
        {/* the wrong idea, crossed out */}
        <div style={{ position: 'relative', opacity: 1 }}>
          <ByteCell hex="0x00" bits="00000000" appear={boxA} w={190} />
          <svg width="230" height="140" style={{ position: 'absolute', left: -20, top: -0, pointerEvents: 'none' }}>
            <line x1="10" y1="20" x2={10 + cross * 210} y2={20 + cross * 100} stroke={M.red} strokeWidth="5" strokeLinecap="round" />
          </svg>
        </div>
        <div style={{ fontFamily: SANS, fontSize: 40, color: M.dim, opacity: cross }}>→</div>
        {/* the empty array */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, opacity: appearAt(frame, 78, 14) }}>
          <div style={{ width: 190, height: 96, borderRadius: 12, border: `2px dashed ${M.green}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: MONO, fontSize: 40, color: M.green, background: 'rgba(131,193,103,0.06)' }}>[ ]</div>
          <div style={{ fontFamily: SANS, fontSize: 18, color: M.green, letterSpacing: 1 }}>the empty array</div>
        </div>
      </div>
      <Line delay={104} size={30} color={M.dim} style={{ fontFamily: SANS, marginTop: 34 }}>
        Zero is <span style={{ color: M.green }}>nothing at all</span> — an array with no bytes.
      </Line>
    </SceneFrame>
  );
}

// ════════════ 5 — THE 4-BYTE CEILING ═══════════════════════════════════════════
function Ceiling() {
  const frame = useCurrentFrame();
  const seg = interpolate(frame, [30, 70], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeInOutCubic });
  return (
    <SceneFrame dur={S.ceiling} padding={80}>
      <Eyebrow delay={2}>the ceiling</Eyebrow>
      <Line delay={6} size={46} color={M.ink}>Arithmetic caps at <span style={{ color: M.gold }}>4 bytes</span>.</Line>
      <div style={{ marginTop: 46, position: 'relative', width: 1300, height: 140 }}>
        <svg width={1300} height={140} style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
          <line x1="20" y1="70" x2="1280" y2="70" stroke={M.blueSoft} strokeWidth="3" />
          {/* the valid arithmetic range as a glowing gold segment */}
          <line x1={110} y1="70" x2={110 + seg * 1080} y2="70" stroke={M.gold} strokeWidth="7" strokeLinecap="round" style={{ filter: `drop-shadow(0 0 10px ${M.gold})` }} />
          <line x1="110" y1="58" x2="110" y2="82" stroke={M.gold} strokeWidth="3" />
          <line x1="1190" y1="58" x2="1190" y2="82" stroke={M.gold} strokeWidth="3" />
          <text x="110" y="112" fill={M.gold} fontSize="24" fontFamily={MONO} textAnchor="middle">−2,147,483,647</text>
          <text x="1190" y="112" fill={M.gold} fontSize="24" fontFamily={MONO} textAnchor="middle">+2,147,483,647</text>
          <text x="650" y="44" fill={M.dim} fontSize="22" fontFamily={SANS} textAnchor="middle" opacity={seg}>±2³¹ − 1  ·  the whole playground for math</text>
        </svg>
      </div>
      <Line delay={96} size={30} color={M.dim} style={{ fontFamily: SANS, marginTop: 24 }}>
        Go bigger and the arithmetic opcodes simply refuse. Four bytes, no more.
      </Line>
    </SceneFrame>
  );
}

// ════════════ 6 — SIGN-OFF ══════════════════════════════════════════════════════
function Signoff() {
  const frame = useCurrentFrame();
  const url = appearAt(frame, 34, 12);
  const btn = appearAt(frame, 48, 12);
  return (
    <SceneFrame dur={S.signoff} padding={80}>
      <div style={{ marginBottom: 18 }}><PiCreature size={110} mood="happy" /></div>
      <Line delay={2} size={46} color={M.ink} style={{ maxWidth: 1300 }}>
        <span style={{ color: M.gold }}>CScriptNum</span> — little-endian, sign-and-magnitude,<br />and zero is simply empty.
      </Line>
      <div style={{ opacity: url, marginTop: 26, fontFamily: MONO, fontSize: 25, letterSpacing: 3, color: M.blue }}>
        bitcoinmachine.cc<span style={{ color: M.dim }}> / module 02 · arithmetic</span>
      </div>
      <div style={{ opacity: btn, transform: `translateY(${(1 - btn) * 14}px)`, marginTop: 32, fontFamily: SANS, fontWeight: 700, fontSize: 24, color: '#0c0e13', background: M.gold, borderRadius: 10, padding: '16px 34px', boxShadow: `0 0 40px ${M.gold}55` }}>
        Encode a number yourself →
      </div>
    </SceneFrame>
  );
}

function FadeBookends() {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 16, TOTAL - 20, TOTAL - 1], [1, 0, 0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', inset: 0, background: '#07080c', opacity, pointerEvents: 'none' }} />;
}

function CScriptNumExplainer() {
  let from = 0;
  const at = (dur: number): number => { const f = from; from += dur; return f; };
  return (
    <div style={{ position: 'absolute', inset: 0, background: M.bg0 }}>
      <Backdrop />
      <Sequence from={at(S.hook)} durationInFrames={S.hook}><Hook /></Sequence>
      <Sequence from={at(S.morph)} durationInFrames={S.morph}><Morph /></Sequence>
      <Sequence from={at(S.sign)} durationInFrames={S.sign}><Sign /></Sequence>
      <Sequence from={at(S.zero)} durationInFrames={S.zero}><Zero /></Sequence>
      <Sequence from={at(S.ceiling)} durationInFrames={S.ceiling}><Ceiling /></Sequence>
      <Sequence from={at(S.signoff)} durationInFrames={S.signoff}><Signoff /></Sequence>
      <FadeBookends />
    </div>
  );
}

registerComposition({ id: 'cscriptnum', component: CScriptNumExplainer, durationInFrames: TOTAL, fps: FPS, width: WIDTH, height: HEIGHT });
