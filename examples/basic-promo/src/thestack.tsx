import type { CSSProperties, ReactNode } from 'react';
import { registerComposition, Sequence, useCurrentFrame, interpolate } from '@motioncore/core';

/**
 * `stack` — a ~36-second explainer for the foundational glossary term from
 * bitcoinmachine.cc: **the Stack** and **LIFO** (glossary module 1). Bitcoin
 * Script has no variables, no registers, no heap — just one last-in/first-out
 * pile. Every opcode pushes onto it or pops off it.
 *
 * ── Inspired by: the classic FRIENDLY STARTUP EXPLAINER (Dropbox / Airbnb) ────
 * The 2D explainer style credited with launching products (Dropbox's simple
 * animated "magic pocket" video drove ~10M signups). Its language, studied for
 * this piece: warm pastel flat 2D, a cozy rounded CHARACTER, an everyday
 * METAPHOR (here: a stack of plates), soft shadows, gentle BOUNCY motion, a
 * problem→solution beat, and a plain-spoken, approachable tone — the opposite
 * of cosmic or editorial. Cozy and human.
 *
 * Determinism: plates "bounce" via translateY overshoot only (never scale), so
 * the numbers on them never re-raster; the character is SVG.
 */

const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 30;

const S = { hook: 150, plates: 210, lifo: 210, money: 240, secret: 150, signoff: 120 };
const TOTAL = Object.values(S).reduce((a, b) => a + b, 0); // 1080 = 36s

// ── friendly pastel palette ──────────────────────────────────────────────────────
const F = {
  cream: '#fff7ef',
  cream2: '#ffeede',
  ink: '#41394a',
  soft: '#8a8296',
  coral: '#ff8a65',
  mint: '#4dd0a7',
  sky: '#56b4e8',
  butter: '#ffcf5c',
  grape: '#b79ce8',
  orange: '#f7931a', // Bitcoin nod
} as const;

const ROUND = '"Segoe UI", "Trebuchet MS", "Verdana", system-ui, sans-serif';
const MONO = 'Consolas, "Cascadia Mono", "JetBrains Mono", monospace';

const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);
const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutBack = (t: number): number => { const c1 = 2.2, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const appearAt = (frame: number, start: number, len = 12): number => easeOutCubic(clamp01((frame - start) / len));
const bounceIn = (frame: number, start: number, len = 20): number => easeOutBack(clamp01((frame - start) / len));
const rise = (frame: number, delay = 0, travel = 22, len = 15): CSSProperties => {
  const p = appearAt(frame, delay, len);
  return { opacity: p, transform: `translateY(${(1 - p) * travel}px)` };
};
const fadeInOut = (frame: number, a: number, b: number, c: number, d: number): number =>
  interpolate(frame, [a, b, c, d], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeInOutCubic });

// ── warm cozy backdrop with soft floating blobs ─────────────────────────────────
function Backdrop() {
  const frame = useCurrentFrame();
  const t = frame / 80;
  return (
    <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse 120% 90% at 50% 20%, ${F.cream} 0%, ${F.cream2} 100%)` }}>
      <div style={{ position: 'absolute', width: 380, height: 380, borderRadius: '50%', left: `${8 + Math.sin(t) * 2}%`, top: '18%', background: 'rgba(255,207,92,0.16)', filter: 'blur(8px)' }} />
      <div style={{ position: 'absolute', width: 320, height: 320, borderRadius: '50%', right: `${10 + Math.cos(t * 0.8) * 2}%`, top: '52%', background: 'rgba(86,180,232,0.14)', filter: 'blur(8px)' }} />
      <div style={{ position: 'absolute', width: 240, height: 240, borderRadius: '50%', left: '70%', top: '10%', background: 'rgba(255,138,101,0.12)', filter: 'blur(8px)' }} />
      <div style={{ position: 'absolute', inset: 0, boxShadow: `inset 0 0 ${HEIGHT * 0.45}px ${HEIGHT * 0.14}px rgba(180,150,110,0.10)` }} />
    </div>
  );
}

// ── a cozy rounded character (SVG) that can wave and blink ──────────────────────
function Buddy({ size = 220, wave = false, look = 'happy' }: { size?: number; wave?: boolean; look?: 'happy' | 'wow' }) {
  const frame = useCurrentFrame();
  const blink = frame % 100 < 6;
  const eyeH = blink ? 1.5 : 8;
  const armAngle = wave ? Math.sin(frame / 5) * 18 - 10 : 6;
  const bob = Math.sin(frame / 20) * 4;
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" style={{ overflow: 'visible', transform: `translateY(${bob}px)` }}>
      <ellipse cx="100" cy="188" rx="56" ry="12" fill="rgba(180,150,110,0.16)" />
      {/* body */}
      <path d="M64 120 q-6 60 36 60 q42 0 36 -60 Z" fill={F.coral} />
      {/* head */}
      <circle cx="100" cy="86" r="46" fill={F.butter} stroke="#f2b93e" strokeWidth="2" />
      {/* cheeks */}
      <circle cx="74" cy="96" r="7" fill="#ff9e7a" opacity="0.6" />
      <circle cx="126" cy="96" r="7" fill="#ff9e7a" opacity="0.6" />
      {/* eyes */}
      <rect x="80" y={82 - eyeH / 2} width="8" height={eyeH} rx="4" fill={F.ink} />
      <rect x="112" y={82 - eyeH / 2} width="8" height={eyeH} rx="4" fill={F.ink} />
      {/* mouth */}
      {look === 'wow'
        ? <ellipse cx="100" cy="104" rx="9" ry="12" fill={F.ink} />
        : <path d="M86 100 q14 16 28 0" fill="none" stroke={F.ink} strokeWidth="4" strokeLinecap="round" />}
      {/* waving arm */}
      <g style={{ transform: `rotate(${armAngle}deg)`, transformOrigin: '150px 132px' }}>
        <path d="M138 130 q26 -6 30 -30" fill="none" stroke={F.coral} strokeWidth="14" strokeLinecap="round" />
        <circle cx="168" cy="98" r="11" fill={F.butter} stroke="#f2b93e" strokeWidth="2" />
      </g>
    </svg>
  );
}

// ── a friendly plate. Bounces in via translateY overshoot (never scales text). ──
function Plate({ color, label, w = 300, appear = 1, bob = 0, lift = 0, top = false }: { color: string; label?: string; w?: number; appear?: number; bob?: number; lift?: number; top?: boolean }) {
  const drop = (1 - appear) * -120; // enters from above
  return (
    <div style={{ position: 'relative', width: w, height: 62, transform: `translateY(${drop + bob - lift}px)`, opacity: clamp01(appear + 0.001) }}>
      {/* plate body (a soft rounded disc seen at a slight angle) */}
      <div style={{ position: 'absolute', inset: 0, borderRadius: 34, background: `linear-gradient(180deg, ${color}, ${color}dd)`, boxShadow: `0 8px 0 rgba(0,0,0,0.06), 0 14px 24px rgba(120,90,60,0.18)`, border: `3px solid rgba(255,255,255,0.55)` }} />
      <div style={{ position: 'absolute', left: 22, right: 22, top: 12, height: 12, borderRadius: 8, background: 'rgba(255,255,255,0.35)' }} />
      {label && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: MONO, fontWeight: 800, fontSize: 30, color: '#fff', textShadow: '0 1px 2px rgba(0,0,0,0.25)' }}>{label}</div>}
      {top && <div style={{ position: 'absolute', right: -128, top: 12, fontFamily: ROUND, fontSize: 20, fontWeight: 700, color: F.soft }}>← the top</div>}
    </div>
  );
}

function PlateStack({ plates, showTop = false }: { plates: { color: string; label?: string; appear?: number; lift?: number }[]; showTop?: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column-reverse', alignItems: 'center', gap: 10 }}>
      {plates.map((p, i) => (
        <Plate key={i} color={p.color} label={p.label} appear={p.appear ?? 1} lift={p.lift ?? 0} top={showTop && i === plates.length - 1} />
      ))}
      {/* the table the stack sits on */}
      <div style={{ width: 380, height: 16, borderRadius: 8, background: '#e7d3bd', boxShadow: '0 10px 20px rgba(120,90,60,0.16)', marginTop: 6 }} />
    </div>
  );
}

// ── shared friendly text ───────────────────────────────────────────────────────
function Tag({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const frame = useCurrentFrame();
  return <div style={{ ...rise(frame, delay, 12), display: 'inline-block', fontFamily: ROUND, fontWeight: 800, fontSize: 19, letterSpacing: 2, textTransform: 'uppercase', color: F.orange, background: 'rgba(247,147,26,0.12)', padding: '8px 16px', borderRadius: 999 }}>{children}</div>;
}
function Head({ children, size = 66, delay = 4, color = F.ink, style }: { children: ReactNode; size?: number; delay?: number; color?: string; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  return <div style={{ ...rise(frame, delay, 22), fontFamily: ROUND, fontWeight: 800, fontSize: size, lineHeight: 1.12, letterSpacing: -0.5, color, ...style }}>{children}</div>;
}
function Say({ children, size = 32, delay = 12, color = F.soft, style }: { children: ReactNode; size?: number; delay?: number; color?: string; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  return <div style={{ ...rise(frame, delay, 16), fontFamily: ROUND, fontWeight: 500, fontSize: size, lineHeight: 1.45, color, ...style }}>{children}</div>;
}
function SceneFrame({ dur, padding = 90, children }: { dur: number; padding?: number; children: ReactNode }) {
  const frame = useCurrentFrame();
  const opacity = fadeInOut(frame, 0, 12, dur - 12, dur);
  return <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding, opacity }}>{children}</div>;
}

// ════════════ 1 — FRIENDLY HOOK ═════════════════════════════════════════════════
function Hook() {
  const frame = useCurrentFrame();
  const plates = [
    { color: F.sky, appear: bounceIn(frame, 40, 18) },
    { color: F.mint, appear: bounceIn(frame, 52, 18) },
    { color: F.coral, appear: bounceIn(frame, 64, 18) },
  ];
  return (
    <SceneFrame dur={S.hook}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 70 }}>
        <div><Buddy size={230} wave /></div>
        <div style={{ marginTop: 30 }}><PlateStack plates={plates} /></div>
      </div>
      <div style={{ marginTop: 30 }}><Tag delay={6}>The Stack · Module 01</Tag></div>
      <Head delay={14} size={64} style={{ marginTop: 18 }}>No variables. No memory.<br />Just <span style={{ color: F.orange }}>a stack.</span></Head>
    </SceneFrame>
  );
}

// ════════════ 2 — LIKE A STACK OF PLATES ════════════════════════════════════════
function Plates() {
  const frame = useCurrentFrame();
  // plates drop on one at a time (push)
  const plates = [
    { color: F.sky, appear: bounceIn(frame, 30, 18) },
    { color: F.mint, appear: bounceIn(frame, 58, 18) },
    { color: F.butter, appear: bounceIn(frame, 86, 18) },
    { color: F.coral, appear: bounceIn(frame, 114, 18) },
  ];
  return (
    <SceneFrame dur={S.plates} padding={80}>
      <Head delay={2} size={60}>Think of a <span style={{ color: F.orange }}>stack of plates.</span></Head>
      <div style={{ marginTop: 40 }}><PlateStack plates={plates} showTop={frame > 130} /></div>
      <Say delay={140} size={32} style={{ marginTop: 30 }}>
        You add them one at a time — and you can only ever touch <span style={{ color: F.ink, fontWeight: 700 }}>the top one.</span>
      </Say>
    </SceneFrame>
  );
}

// ════════════ 3 — LAST IN, FIRST OUT ════════════════════════════════════════════
function Lifo() {
  const frame = useCurrentFrame();
  // start full, then the top plate lifts off (pop)
  const pop = interpolate(frame, [50, 78], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeInOutCubic });
  const plates = [
    { color: F.sky },
    { color: F.mint },
    { color: F.butter },
    { color: F.coral, appear: 1 - pop, lift: pop * 90 },
  ];
  const letters = ['L', 'I', 'F', 'O'];
  const words = ['Last', 'In,', 'First', 'Out'];
  return (
    <SceneFrame dur={S.lifo} padding={80}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 90 }}>
        <div><PlateStack plates={plates} /></div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
          {letters.map((L, i) => {
            const a = appearAt(frame, 12 + i * 12, 12);
            return (
              <div key={i} style={{ opacity: a, transform: `translateX(${(1 - a) * -24}px)`, display: 'flex', alignItems: 'baseline', gap: 14 }}>
                <span style={{ fontFamily: ROUND, fontWeight: 800, fontSize: 60, color: [F.sky, F.mint, F.butter, F.coral][i] }}>{L}</span>
                <span style={{ fontFamily: ROUND, fontWeight: 700, fontSize: 40, color: F.ink }}>{words[i]}</span>
              </div>
            );
          })}
        </div>
      </div>
      <Say delay={92} size={32} style={{ marginTop: 34 }}>
        The <span style={{ color: F.coral, fontWeight: 700 }}>last</span> plate on is the <span style={{ color: F.coral, fontWeight: 700 }}>first</span> one off. No reaching into the middle!
      </Say>
    </SceneFrame>
  );
}

// ════════════ 4 — PUSH & POP = THE WHOLE LANGUAGE (friendly money shot) ═════════
function Money() {
  const frame = useCurrentFrame();
  // OP_2 pushes 2, OP_3 pushes 3, OP_ADD pops both and pushes 5.
  let plates: { color: string; label?: string; appear?: number; lift?: number }[] = [];
  let cap = 'Every instruction just adds or removes a plate.';
  const two = bounceIn(frame, 30, 16);
  const three = bounceIn(frame, 74, 16);
  const combine = interpolate(frame, [126, 150], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeInOutCubic });
  const five = bounceIn(frame, 158, 18);

  if (frame < 74) { plates = [{ color: F.sky, label: '2', appear: two }]; cap = 'OP_2 — drop a “2” on the stack.'; }
  else if (frame < 126) { plates = [{ color: F.sky, label: '2' }, { color: F.mint, label: '3', appear: three }]; cap = 'OP_3 — drop a “3” on top.'; }
  else if (frame < 158) { plates = [{ color: F.sky, label: '2', appear: 1 - combine, lift: combine * 30 }, { color: F.mint, label: '3', appear: 1 - combine, lift: combine * 60 }]; cap = 'OP_ADD — take the top two…'; }
  else { plates = [{ color: F.orange, label: '5', appear: five }]; cap = '…and drop back their sum. ✓'; }

  const chips = [
    { m: 'OP_2', at: 30 },
    { m: 'OP_3', at: 74 },
    { m: 'OP_ADD', at: 126 },
  ];
  const activeIdx = frame < 74 ? 0 : frame < 126 ? 1 : 2;

  return (
    <SceneFrame dur={S.money} padding={70}>
      <div style={{ display: 'flex', gap: 12, marginBottom: 30 }}>
        {chips.map((c, i) => {
          const a = appearAt(frame, c.at - 6, 8);
          const active = i === activeIdx;
          return (
            <div key={i} style={{ opacity: a, fontFamily: MONO, fontSize: 26, fontWeight: 700, color: active ? '#fff' : F.soft, background: active ? F.orange : 'rgba(0,0,0,0.05)', border: `2px solid ${active ? F.orange : 'rgba(0,0,0,0.08)'}`, borderRadius: 10, padding: '10px 18px', boxShadow: active ? `0 0 22px ${F.orange}55` : 'none' }}>{c.m}</div>
          );
        })}
      </div>
      <div style={{ minHeight: 300, display: 'flex', alignItems: 'flex-end' }}><PlateStack plates={plates} /></div>
      <div style={{ marginTop: 26, minHeight: 44, fontFamily: ROUND, fontWeight: 600, fontSize: 30, color: frame >= 158 ? F.mint : F.ink }}>{cap}</div>
    </SceneFrame>
  );
}

// ════════════ 5 — THAT'S THE SECRET ═════════════════════════════════════════════
function Secret() {
  const frame = useCurrentFrame();
  return (
    <SceneFrame dur={S.secret} padding={90}>
      <div style={{ marginBottom: 8 }}><Buddy size={200} look="wow" /></div>
      <Head delay={6} size={60}>No registers. No heap.</Head>
      <Head delay={20} size={72} style={{ marginTop: 8 }}>The stack <span style={{ color: F.orange }}>is</span> the computer.</Head>
      <Say delay={44} size={30} style={{ marginTop: 26 }}>Get this one idea, and all of Bitcoin Script starts to click.</Say>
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
      <Head delay={4} size={58}>Master the stack, and<br />Bitcoin Script clicks into place.</Head>
      <div style={{ opacity: url, marginTop: 26, fontFamily: MONO, fontSize: 25, letterSpacing: 2, color: F.sky }}>
        bitcoinmachine.cc<span style={{ color: F.soft }}> / module 01 · the stack</span>
      </div>
      <div style={{ opacity: btn, transform: `translateY(${(1 - btn) * 14}px)`, marginTop: 30, fontFamily: ROUND, fontWeight: 800, fontSize: 25, color: '#fff', background: F.orange, borderRadius: 999, padding: '16px 34px', boxShadow: `0 10px 26px ${F.orange}55` }}>
        Push your first plate →
      </div>
    </SceneFrame>
  );
}

function FadeBookends() {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 14, TOTAL - 18, TOTAL - 1], [1, 0, 0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', inset: 0, background: F.cream, opacity, pointerEvents: 'none' }} />;
}

function StackExplainer() {
  let from = 0;
  const at = (dur: number): number => { const f = from; from += dur; return f; };
  return (
    <div style={{ position: 'absolute', inset: 0, background: F.cream }}>
      <Backdrop />
      <Sequence from={at(S.hook)} durationInFrames={S.hook}><Hook /></Sequence>
      <Sequence from={at(S.plates)} durationInFrames={S.plates}><Plates /></Sequence>
      <Sequence from={at(S.lifo)} durationInFrames={S.lifo}><Lifo /></Sequence>
      <Sequence from={at(S.money)} durationInFrames={S.money}><Money /></Sequence>
      <Sequence from={at(S.secret)} durationInFrames={S.secret}><Secret /></Sequence>
      <Sequence from={at(S.signoff)} durationInFrames={S.signoff}><Signoff /></Sequence>
      <FadeBookends />
    </div>
  );
}

registerComposition({ id: 'stack', component: StackExplainer, durationInFrames: TOTAL, fps: FPS, width: WIDTH, height: HEIGHT });
