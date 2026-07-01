import { registerComposition, useCurrentFrame, useVideoConfig, interpolate, SafeArea, useAspect } from '@motioncore/core';

/**
 * A tiny data-driven composition for the Phase E batch/matrix acceptance: reads
 * `label`/`color` from inputProps (one per CSV row), adapts to the render aspect via
 * useAspect()/<SafeArea>, and is short so a full N×M matrix renders fast.
 */
function Tiny({ label = 'row', color = '#6f4cff' }: { label?: string; color?: string }) {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const { isPortrait } = useAspect();
  const o = interpolate(frame, [0, 6], [0, 1], { extrapolateRight: 'clamp' });
  const y = interpolate(frame, [0, 10], [16, 0], { extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', inset: 0, background: color, fontFamily: 'Inter, sans-serif' }}>
      <SafeArea>
        <div style={{ opacity: o, transform: `translateY(${y}px)`, color: '#fff', textAlign: 'center' }}>
          <div style={{ fontSize: isPortrait ? 64 : 48, fontWeight: 800 }}>{label}</div>
          <div style={{ fontSize: 20, opacity: 0.8, marginTop: 8 }}>{isPortrait ? '9:16' : 'wide'} · {frame}/{durationInFrames}</div>
        </div>
      </SafeArea>
    </div>
  );
}

registerComposition({
  id: 'tiny',
  component: Tiny,
  fps: 30,
  width: 640,
  height: 360,
  durationInFrames: 15,
  defaultProps: { label: 'default', color: '#6f4cff' },
});
