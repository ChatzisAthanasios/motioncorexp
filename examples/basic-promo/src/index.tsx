import { registerComposition, useCurrentFrame, useVideoConfig, interpolate } from '@motioncore/core';

/**
 * Phase 0 demo: a colored backdrop whose hue sweeps over the clip, plus a card
 * that slides across and fades in/out. Deliberately uses RAW interpolate() —
 * the motion kernel does not exist yet (that is Phase 1). This exists only to
 * prove the bundle → capture → encode pipeline produces a playable, color-
 * correct MP4 (SPEC Appendix D acceptance).
 */
function Demo() {
  const frame = useCurrentFrame();
  const { durationInFrames, width, height } = useVideoConfig();
  const last = durationInFrames - 1;

  const hue = interpolate(frame, [0, last], [210, 330]);
  const x = interpolate(frame, [0, last], [80, width - 80 - 360], { extrapolateRight: 'clamp' });
  const opacity = interpolate(
    frame,
    [0, 12, last - 12, last],
    [0, 1, 1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
  );
  const lift = interpolate(frame, [0, 18], [40, 0], { extrapolateRight: 'clamp' });

  return (
    <div
      style={{
        width,
        height,
        background: `linear-gradient(135deg, hsl(${hue} 70% 22%), hsl(${hue + 40} 65% 42%))`,
        position: 'relative',
        fontFamily: 'Segoe UI, Helvetica, Arial, sans-serif',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: height / 2 - 90,
          left: x,
          width: 360,
          height: 180,
          transform: `translateY(${lift}px)`,
          opacity,
          background: 'rgba(255,255,255,0.96)',
          borderRadius: 24,
          boxShadow: '0 30px 80px rgba(0,0,0,0.35)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#0b1220',
        }}
      >
        <div style={{ fontSize: 40, fontWeight: 700, letterSpacing: -0.5 }}>Motioncore</div>
        <div style={{ fontSize: 20, opacity: 0.6, marginTop: 8 }}>frame {frame}</div>
      </div>
    </div>
  );
}

registerComposition({
  id: 'demo',
  component: Demo,
  durationInFrames: 60,
  fps: 30,
  width: 1280,
  height: 720,
});
