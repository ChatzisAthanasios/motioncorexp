import type { CSSProperties, ReactNode } from 'react';
import {
  registerComposition,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
  interpolate,
} from '@motioncore/core';
import { KenBurnsImage, FadeIn, PostProcessLayer } from '@motioncore/motion-kernel';

/**
 * `lanari` — a ~36-second cinematic introduction to the Lanari Guesthouse
 * (lanari.gr): a traditional, stone-built mountain guesthouse in the Vlach
 * village of Livadi, on the slopes of Mt Titaros with Olympus to the east.
 *
 * Built with only motion-kernel components (KenBurnsImage, FadeIn,
 * PostProcessLayer) plus two interpolate()-driven fade-to-black bookends — no
 * other raw frame math. Six slow Ken Burns scenes, a documentary lower-third,
 * and grain + vignette on top.
 *
 * Voice is deliberately concrete and clipped — name the altitude, the year, the
 * cheese. Lanari is *traditional, not luxury*: stone, fireplace, tsipouro,
 * filoxenia — never "boutique", "discover", or "hidden gem". The house is kept
 * by the Hatzis family (NOT a "Lanari family"). Photography: lanari.gr.
 */

const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 30;
const SCENE = 180; // 6s per scene
const SCENE_COUNT = 6;
const TOTAL = SCENE * SCENE_COUNT; // 1080 frames = 36s

// Earthy brand palette — warm stone, limewash, and brass/copper firelight.
// Deliberately overrides the kernel's default tech-purple accent, which is
// wrong for a stone mountain guesthouse.
const brand = {
  paper: '#f4ece0', // warm limewash off-white
  brass: '#d2a153', // copper / brass / firelight accent
  serifStack: 'Georgia, "Times New Roman", "Iowan Old Style", serif',
  sansStack: '"Segoe UI", Helvetica, Arial, sans-serif',
} as const;

// Bottom-up scrim so the lower-third text stays legible over any photo.
const scrim: CSSProperties = {
  position: 'absolute',
  inset: 0,
  background:
    'linear-gradient(0deg, rgba(0,0,0,0.80) 0%, rgba(0,0,0,0.45) 26%, rgba(0,0,0,0.10) 52%, rgba(0,0,0,0) 76%)',
};

const lowerThird: CSSProperties = {
  position: 'absolute',
  left: 0,
  right: 0,
  bottom: 0,
  padding: '0 72px 66px',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 14,
};

const eyebrowStyle: CSSProperties = {
  fontFamily: brand.sansStack,
  fontSize: 15,
  fontWeight: 600,
  letterSpacing: 5,
  textTransform: 'uppercase',
  color: brand.brass,
  textShadow: '0 1px 12px rgba(0,0,0,0.6)',
};

const subStyle: CSSProperties = {
  margin: 0,
  fontFamily: brand.sansStack,
  fontSize: 22,
  fontWeight: 400,
  lineHeight: 1.42,
  color: brand.paper,
  opacity: 0.86,
  maxWidth: 760,
  textShadow: '0 1px 14px rgba(0,0,0,0.7)',
};

function titleStyle(size: number): CSSProperties {
  return {
    margin: 0,
    fontFamily: brand.serifStack,
    fontSize: size,
    fontWeight: 600,
    lineHeight: 1.04,
    letterSpacing: -0.5,
    color: brand.paper,
    maxWidth: 940,
    textShadow: '0 2px 22px rgba(0,0,0,0.55)',
  };
}

interface SceneProps {
  src: string;
  focal?: { x: number; y: number };
  startScale?: number;
  endScale?: number;
  children: ReactNode;
}

/** One Ken Burns photo + scrim + a staggered lower-third text block. */
function Scene({ src, focal, startScale = 1.05, endScale = 1.19, children }: SceneProps) {
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <KenBurnsImage src={src} durationInFrames={SCENE} focalPoint={focal} startScale={startScale} endScale={endScale} />
      <div style={scrim} />
      <div style={lowerThird}>{children}</div>
    </div>
  );
}

/** Eyebrow → title → subtitle, each rising in on its own beat. */
function Caption({
  eyebrow,
  title,
  sub,
  titleSize = 60,
}: {
  eyebrow: string;
  title: ReactNode;
  sub: ReactNode;
  titleSize?: number;
}) {
  return (
    <>
      <FadeIn delayInFrames={10} y={18}>
        <div style={eyebrowStyle}>{eyebrow}</div>
      </FadeIn>
      <FadeIn delayInFrames={20} y={26}>
        <h2 style={titleStyle(titleSize)}>{title}</h2>
      </FadeIn>
      <FadeIn delayInFrames={34} y={22}>
        <p style={subStyle}>{sub}</p>
      </FadeIn>
    </>
  );
}

/** Fade up from black on entry and down to black at the very end. */
function FadeBookends() {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const opacity = interpolate(
    frame,
    [0, 18, durationInFrames - 26, durationInFrames - 1],
    [1, 0, 0, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
  );
  return <div style={{ position: 'absolute', inset: 0, background: '#000', opacity, pointerEvents: 'none' }} />;
}

function Lanari() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#0c0a07' }}>
      <PostProcessLayer grain vignette vignetteStrength={0.6}>
        {/* 1 — Arrival: the mountain and the altitude */}
        <Sequence from={0} durationInFrames={SCENE}>
          <Scene src={staticFile('lanari/01-olympus.webp')} focal={{ x: 0.5, y: 0.38 }} startScale={1.06} endScale={1.2}>
            <Caption
              eyebrow="Λιβάδι · Livadi"
              title={<>1,160 metres up.</>}
              sub="On the slopes of Mt Titaros — Olympus to the east, snow on the peaks into spring."
              titleSize={66}
            />
          </Scene>
        </Sequence>

        {/* 2 — The village: old, and still here */}
        <Sequence from={SCENE} durationInFrames={SCENE}>
          <Scene src={staticFile('lanari/02-village.webp')} focal={{ x: 0.5, y: 0.46 }}>
            <Caption
              eyebrow="A Vlach village"
              title={<>Here for centuries.</>}
              sub="Stone houses, slate roofs, cobbled lanes. First recorded in 1521."
            />
          </Scene>
        </Sequence>

        {/* 3 — The square and the plane tree */}
        <Sequence from={SCENE * 2} durationInFrames={SCENE}>
          <Scene src={staticFile('lanari/03-platanos.webp')} focal={{ x: 0.46, y: 0.5 }} startScale={1.06} endScale={1.18}>
            <Caption
              eyebrow="The square"
              title={<>Under the plane tree.</>}
              sub="Where the village has gathered for as long as anyone remembers."
            />
          </Scene>
        </Sequence>

        {/* 4 — The house itself */}
        <Sequence from={SCENE * 3} durationInFrames={SCENE}>
          <Scene src={staticFile('lanari/04-petrino.webp')} focal={{ x: 0.5, y: 0.46 }} startScale={1.05} endScale={1.17}>
            <Caption
              eyebrow="Lanari"
              title={<>A house that grew here.</>}
              sub="Once a lanaristíri — a wool-carding mill. Now seven rooms, each with a fireplace."
            />
          </Scene>
        </Sequence>

        {/* 5 — Hospitality and the table */}
        <Sequence from={SCENE * 4} durationInFrames={SCENE}>
          <Scene src={staticFile('lanari/05-coffee.webp')} focal={{ x: 0.5, y: 0.52 }} startScale={1.06} endScale={1.16}>
            <Caption
              eyebrow="Φιλοξενία · Filoxenia"
              title={<>Simple things, done properly.</>}
              sub="Tsipourómelo by the fire. Feta Livadioú and wild honey from the slopes."
            />
          </Scene>
        </Sequence>

        {/* 6 — Sign-off */}
        <Sequence from={SCENE * 5} durationInFrames={SCENE}>
          <Scene src={staticFile('lanari/06-sunset.webp')} focal={{ x: 0.52, y: 0.5 }} startScale={1.05} endScale={1.18}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 12 }}>
              <FadeIn delayInFrames={10} y={24}>
                <div style={{ ...titleStyle(92), letterSpacing: -1 }}>Lanari</div>
              </FadeIn>
              <FadeIn delayInFrames={24} y={20}>
                <p style={{ ...subStyle, opacity: 0.9 }}>A traditional stone guesthouse — Livadi, Olympus.</p>
              </FadeIn>
              <FadeIn delayInFrames={38} y={18}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 20, marginTop: 6 }}>
                  <span
                    style={{
                      fontFamily: brand.sansStack,
                      fontSize: 30,
                      fontWeight: 600,
                      letterSpacing: 1,
                      color: brand.brass,
                      textShadow: '0 1px 14px rgba(0,0,0,0.7)',
                    }}
                  >
                    lanari.gr
                  </span>
                  <span
                    style={{
                      fontFamily: brand.sansStack,
                      fontSize: 14,
                      letterSpacing: 1.5,
                      textTransform: 'uppercase',
                      color: brand.paper,
                      opacity: 0.62,
                    }}
                  >
                    Kept by the Hatzis family
                  </span>
                </div>
              </FadeIn>
            </div>
          </Scene>
        </Sequence>
      </PostProcessLayer>

      {/* Cinematic fade in / out, above the grain so black is truly black. */}
      <FadeBookends />
    </div>
  );
}

registerComposition({
  id: 'lanari',
  component: Lanari,
  durationInFrames: TOTAL,
  fps: FPS,
  width: WIDTH,
  height: HEIGHT,
});
