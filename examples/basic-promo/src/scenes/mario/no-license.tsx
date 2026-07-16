import { useCurrentFrame, staticFile, Audio } from '@motioncore/core';
import { WIDTH, HEIGHT, C, SANS, MONO, appearAt, clamp01, lerp, seeded, PixelArt, MARIO, MARIO_W, MARIO_H, JUMP_PAL, BARREL, BARREL_PAL, Stage, Eyebrow, Line, Caption, Header, Ape, type SceneProps } from '../../_mario-kit';

const DUR = 574; // = NoLicense's durationInFrames in src/mario.tsx

// the captured girl — a tiny pixel sprite (invented character, not a real IP)
const GIRL: string[] = ['.PPPP.', 'PkkkkP', 'PkeekP', 'PPPPPP', '.PPPP.', '.PPPP.', 'P.PP.P'];
const GIRL_PAL: Record<string, string> = { P: '#e57ab0', k: C.skin, e: '#26263a' };

// ── the jump physics (one shared parabola, sampled everywhere) ────────────────
const START_CX = 1520, START_FEET = 780;   // hero launches from the street, right
const LAND_CX = 900, LAND_FEET = 610;      // hero lands on the red girder, mid-left
const ARC = 300;                           // dramatic apex height (px)
const feetOf = (t: number): number => lerp(START_FEET, LAND_FEET, t) - ARC * 4 * t * (1 - t);
const xOf = (t: number): number => lerp(START_CX, LAND_CX, t);

const HCELL = 9;
const HERO_W = MARIO_W * HCELL;   // 135
const HERO_H = MARIO_H * HCELL;   // 171

// ════════════════════════════════════════════════════════════════════════════
//  NIGHT CITY — parallax skyline backdrop (deterministic: seeded LCG + sine only)
// ════════════════════════════════════════════════════════════════════════════
function CityLayer({ seed, roofY, minH, maxH, fill, winFill, speed }:
  { seed: number; roofY: number; minH: number; maxH: number; fill: string; winFill: string; speed: number }) {
  const frame = useCurrentFrame();
  const rnd = seeded(seed);
  const builds: { x: number; w: number; h: number; wins: { dx: number; dy: number }[] }[] = [];
  let x = -60;
  while (x < WIDTH + 60) {
    const w = 54 + Math.floor(rnd() * 96);
    const h = minH + Math.floor(rnd() * (maxH - minH));
    const wins: { dx: number; dy: number }[] = [];
    const cols = Math.max(1, Math.floor((w - 14) / 20));
    const rows = Math.max(1, Math.floor((h - 24) / 24));
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) if (rnd() > 0.5) wins.push({ dx: 8 + c * 20, dy: 16 + r * 24 });
    builds.push({ x, w, h, wins });
    x += w + 6 + Math.floor(rnd() * 10);
  }
  const tileW = x + 60;
  const off = -(((frame * speed) % tileW));
  const tile = (ox: number, key: string) => (
    <g key={key} transform={`translate(${ox} 0)`}>
      {builds.map((b, i) => (
        <g key={i}>
          <rect x={b.x} y={roofY - b.h} width={b.w} height={b.h} fill={fill} />
          {b.wins.map((wd, j) => {
            const op = 0.1 + 0.55 * (0.5 + 0.5 * Math.sin(frame * 0.05 + (b.x + wd.dx) * 0.9 + wd.dy * 0.4));
            return <rect key={j} x={b.x + wd.dx} y={roofY - b.h + wd.dy} width={7} height={10} fill={winFill} opacity={op} />;
          })}
        </g>
      ))}
    </g>
  );
  return <g>{tile(off, 'a')}{tile(off + tileW, 'b')}</g>;
}

function NightCity() {
  const frame = useCurrentFrame();
  const rnd = seeded(9173);
  const stars = Array.from({ length: 90 }, () => ({ x: Math.round(rnd() * WIDTH), y: Math.round(rnd() * 560), s: rnd() < 0.16 ? 2 : 1, ph: rnd() * 6.28 }));
  return (
    <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg,#05081c 0%,#0b1030 38%,#141b40 70%,#080b1f 100%)' }}>
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        {/* moon with soft halo + carved crescent */}
        <circle cx={1560} cy={206} r={120} fill="#f5f0d4" opacity={0.08} />
        <circle cx={1560} cy={206} r={90} fill="#f7f2dc" opacity={0.14} />
        <circle cx={1560} cy={206} r={64} fill="#faf6e6" />
        <circle cx={1596} cy={192} r={60} fill="#0a1030" opacity={0.92} />
        {/* stars */}
        {stars.map((s, i) => {
          const op = (s.s === 2 ? 0.5 + 0.5 * Math.sin(frame * 0.08 + s.ph) : 0.3 + 0.4 * Math.sin(frame * 0.05 + s.ph));
          return <rect key={i} x={s.x} y={s.y} width={s.s} height={s.s} fill="#dfe6ff" opacity={Math.max(0, op)} />;
        })}
        {/* three parallax building bands, back → front */}
        <CityLayer seed={31} roofY={780} minH={120} maxH={300} fill="#0c1230" winFill="#8fa0e0" speed={0.05} />
        <CityLayer seed={77} roofY={782} minH={180} maxH={420} fill="#0e1636" winFill="#ffd47a" speed={0.12} />
        <CityLayer seed={149} roofY={784} minH={90} maxH={260} fill="#131c46" winFill="#ffcf6a" speed={0.24} />
      </svg>
    </div>
  );
}

// small expanding dust burst (SVG rects) around a point, driven by a 0→1 progress
function Dust({ cx, cy, p, color }: { cx: number; cy: number; p: number; color: string }) {
  if (p <= 0 || p >= 1) return null;
  const rnd = seeded(Math.round(cx) * 13 + Math.round(cy));
  const bits = Array.from({ length: 9 }, () => ({ a: rnd() * Math.PI - Math.PI, d: 20 + rnd() * 46, sz: 3 + Math.floor(rnd() * 3) * 2 }));
  return (
    <g opacity={(1 - p) * 0.8}>
      {bits.map((b, i) => {
        const rad = b.d * p;
        const px = cx + Math.cos(b.a) * rad;
        const py = cy - Math.abs(Math.sin(b.a)) * rad * 0.7;
        return <rect key={i} x={Math.round(px)} y={Math.round(py)} width={b.sz} height={b.sz} fill={color} />;
      })}
    </g>
  );
}

function NoLicense({ dur }: SceneProps) {
  const frame = useCurrentFrame();
  const demo = appearAt(frame, 46, 26);       // stage fades in
  const cast = appearAt(frame, 78, 22);       // ape / girl / labels appear

  // ── jump cycle timeline ─────────────────────────────────────────────────────
  const JSTART = 74;
  const ANTIC = 22, AIR = 98, HOLD = 34, PERIOD = 172;
  const phase = frame < JSTART ? 0 : ((frame - JSTART) % PERIOD);
  const gapAt = ANTIC + AIR + HOLD;
  let seg: 'crouch' | 'air' | 'land' | 'gap';
  let t: number, crouch = 0;
  if (phase < ANTIC) { seg = 'crouch'; t = 0; crouch = Math.sin((phase / ANTIC) * Math.PI); }
  else if (phase < ANTIC + AIR) { seg = 'air'; t = (phase - ANTIC) / AIR; }
  else if (phase < gapAt) { seg = 'land'; t = 1; }
  else { seg = 'gap'; t = 1; }

  // squash & stretch — stretched when fast, squashed at crouch / impact
  let sx = 1, sy = 1;
  if (seg === 'crouch') { sy = 1 - 0.24 * crouch; sx = 1 + 0.17 * crouch; }
  else if (seg === 'air') { const v = Math.abs(1 - 2 * t); sy = 1 + 0.2 * v; sx = 1 - 0.1 * v; }
  else if (seg === 'land') { const lp = phase - (ANTIC + AIR); if (lp < 12) { const k = 1 - lp / 12; sy = 1 - 0.24 * k; sx = 1 + 0.17 * k; } }

  // fade hero out through the gap so the loop-reset teleport is never seen
  const heroFade = frame < JSTART ? 1 : seg === 'gap' ? clamp01(1 - (phase - gapAt) / (PERIOD - gapAt)) : clamp01(phase / 6);

  const cx = xOf(t), feet = feetOf(t);
  const heroTf = `translate(${cx} ${feet}) scale(${sx.toFixed(3)} ${sy.toFixed(3)}) translate(${-cx} ${-feet})`;

  // trajectory guide (feet path) + apex
  const pts = Array.from({ length: 21 }, (_, i) => `${xOf(i / 20).toFixed(1)},${feetOf(i / 20).toFixed(1)}`).join(' ');
  const apexX = xOf(0.5), apexY = feetOf(0.5);
  const guideOn = (seg === 'air' || seg === 'crouch') ? 1 : 0;

  // launch velocity arrow (points along the initial tangent, up-left)
  const dx0 = LAND_CX - START_CX, dy0 = (LAND_FEET - START_FEET) - 4 * ARC;
  const vlen = Math.hypot(dx0, dy0), ux = dx0 / vlen, uy = dy0 / vlen, aL = 150;
  const asx = START_CX, asy = START_FEET - HERO_H * 0.7, aex = asx + ux * aL, aey = asy + uy * aL;
  const arrowOp = seg === 'crouch' ? clamp01((phase - 6) / 10) : seg === 'air' && t < 0.14 ? clamp01(1 - t / 0.14) : 0;

  // launch / impact dust progress
  const launchP = seg === 'crouch' && phase > 10 ? (phase - 10) / 18 : seg === 'air' && t < 0.14 ? 0.4 + t * 4 : 0;
  const impactP = seg === 'land' ? clamp01((phase - (ANTIC + AIR)) / 20) : seg === 'air' && t > 0.9 ? (t - 0.9) * 3 : 0;

  // a barrel rolling across the street (obstacle for the arc)
  const bCell = 8, bW = 8 * bCell, bH = 7 * bCell, bFeet = 780;
  const barrelX = 1720 - (((frame - JSTART) * 4) % 1620 + 1620) % 1620;
  const barrelAng = -((frame - JSTART) * 4) / 34 * (180 / Math.PI);
  const bcx = barrelX + bW / 2, bcy = bFeet - bH / 2;

  return (
    <Stage dur={dur}>
      <NightCity />
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        {/* the street */}
        <rect x={0} y={780} width={WIDTH} height={HEIGHT - 780} fill="#04060f" />
        <rect x={0} y={780} width={WIDTH} height={2} fill="#1c2550" opacity={0.7} />
        {/* moon glimmer reflected on the wet street */}
        <rect x={1524} y={782} width={72} height={280} fill="#f7f2dc" opacity={0.05} />

        {/* ── the tower: ape + captured girl at the top ─────────────────────── */}
        <g opacity={demo}>
          <rect x={452} y={300} width={236} height={484} fill="#080d20" stroke="#1b2450" strokeWidth={2} />
          {Array.from({ length: 5 }, (_, r) => Array.from({ length: 3 }, (_, c) => {
            const op = 0.12 + 0.4 * (0.5 + 0.5 * Math.sin(frame * 0.04 + r * 2 + c * 1.3));
            return <rect key={`${r}-${c}`} x={478 + c * 66} y={340 + r * 88} width={40} height={54} fill="#ffcf6a" opacity={op} />;
          }))}
        </g>
        <g opacity={cast}>
          <Ape x={478} y={180} s={12} />
          <PixelArt art={GIRL} pal={GIRL_PAL} cell={11} x={618} y={223} />
          <text x={536} y={340} textAnchor="middle" fontFamily={MONO} fontSize={18} fill="#c79a5a">THE APE</text>
          <text x={700} y={276} textAnchor="start" fontFamily={MONO} fontSize={18} fill="#e57ab0">THE GIRL</text>
        </g>

        {/* ── the landing girder (DK red beam) ──────────────────────────────── */}
        <g opacity={demo}>
          <rect x={772} y={610} width={256} height={18} fill={C.red} />
          <rect x={772} y={628} width={256} height={5} fill={C.redDk} />
          {Array.from({ length: 6 }, (_, i) => <circle key={i} cx={792 + i * 44} cy={619} r={3.4} fill="#ffb0a8" opacity={0.85} />)}
          {[790, 990].map((gx, i) => <rect key={i} x={gx} y={628} width={14} height={152} fill={C.redDk} opacity={0.9} />)}
        </g>

        {/* ── rolling barrel obstacle ───────────────────────────────────────── */}
        <g opacity={demo} transform={`rotate(${barrelAng.toFixed(2)} ${bcx.toFixed(1)} ${bcy.toFixed(1)})`}>
          <PixelArt art={BARREL} pal={BARREL_PAL} cell={bCell} x={barrelX} y={bFeet - bH} />
        </g>

        {/* ── trajectory guide + apex marker ────────────────────────────────── */}
        <g opacity={guideOn * demo * 0.9}>
          <polyline points={pts} fill="none" stroke={C.gold} strokeWidth={2} strokeDasharray="2 11" strokeLinecap="round" opacity={0.55} />
          <path d={`M ${apexX - 9} ${apexY - 34} L ${apexX + 9} ${apexY - 34} L ${apexX} ${apexY - 20} Z`} fill={C.gold} opacity={0.9} />
          <text x={apexX} y={apexY - 42} textAnchor="middle" fontFamily={MONO} fontSize={15} fill={C.gold} letterSpacing={2}>APEX</text>
        </g>

        {/* ── launch velocity vector ─────────────────────────────────────────── */}
        {arrowOp > 0 && (
          <g opacity={arrowOp * demo} stroke={C.sky} strokeWidth={4} strokeLinecap="round" fill="none">
            <line x1={asx} y1={asy} x2={aex} y2={aey} />
            <path d={`M ${aex - ux * 20 - uy * 12} ${aey - uy * 20 + ux * 12} L ${aex} ${aey} L ${aex - ux * 20 + uy * 12} ${aey - uy * 20 - ux * 12}`} />
            <text x={aex + 14} y={aey} fontFamily={MONO} fontSize={15} fill={C.sky} stroke="none" letterSpacing={1}>v₀</text>
          </g>
        )}

        {/* ── dust ──────────────────────────────────────────────────────────── */}
        <g opacity={demo}>
          <Dust cx={START_CX} cy={START_FEET} p={launchP} color="#6a7096" />
          <Dust cx={LAND_CX} cy={LAND_FEET} p={impactP} color="#8a90b6" />
        </g>

        {/* ── motion-blur trail (airborne only) ─────────────────────────────── */}
        {seg === 'air' && [1, 2, 3].map((k) => {
          const tg = t - 0.05 * k;
          if (tg <= 0) return null;
          return <PixelArt key={k} art={MARIO} pal={JUMP_PAL} cell={HCELL} x={xOf(tg) - HERO_W / 2} y={feetOf(tg) - HERO_H} opacity={0.32 / k * demo} />;
        })}

        {/* ── the hero (squash & stretch around its feet) ───────────────────── */}
        <g opacity={heroFade * demo} transform={heroTf}>
          <PixelArt art={MARIO} pal={JUMP_PAL} cell={HCELL} x={cx - HERO_W / 2} y={feet - HERO_H} />
        </g>
        <text x={START_CX} y={834} textAnchor="middle" fontFamily={MONO} fontSize={18} fill={C.red} opacity={cast}>THE HERO</text>
      </svg>

      <Header><Eyebrow delay={4} color={C.red}>A lucky "no"</Eyebrow><Line delay={12} size={40} font={SANS} weight={700} style={{ marginTop: 4 }}>No license? Invent your own cast.</Line></Header>

      <div style={{ position: 'absolute', left: 0, right: 0, top: 812, textAlign: 'center', opacity: appearAt(frame, 140, 18) }}>
        <span style={{ fontFamily: MONO, fontSize: 40, fontWeight: 700, letterSpacing: 4, color: C.gold, textShadow: `0 0 18px ${C.gold}66` }}>DONKEY KONG</span>
        <span style={{ fontFamily: MONO, fontSize: 27, color: C.dim, marginLeft: 18 }}>· 1981</span>
      </div>
      <Caption top={872}><Line delay={170} size={26} color={C.dim} font={SANS}>An ape, a captured girlfriend, and a hero who climbs to the rescue.</Line></Caption>
    </Stage>
  );
}

export function NoLicenseScene() {
  return (
    <>
      <Audio src={staticFile('mario/vo/s05.wav')} />
      <NoLicense dur={DUR} />
    </>
  );
}
