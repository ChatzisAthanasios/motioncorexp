// @motioncore/math — the 3Blue1Brown layer: TeX typeset as inline SVG path
// geometry (MathJax tex-svg, fontCache 'none', fully synchronous), Manim-style
// matched-glyph morphs, warped number planes, and RK4 streamline fields.
// Everything renders inline SVG; every frame is a pure function of
// useCurrentFrame() (SPEC §3.5): no DOM measurement, no ids in emitted markup,
// all numbers through stable 2–3-decimal rounders. Text (tick labels) is
// positioned but never scaled (GUIDE §8).

export { Tex, TexTransform } from './tex';
export type { TexProps, TexTransformProps } from './tex';

export { texToSvg, extractGlyphs, matchGlyphs } from './mathjax';
export type { TexSvg, TexGlyph, GlyphMatch, GlyphMatrix } from './mathjax';

export { Axes, NumberPlane, usePlane } from './plane';
export type { AxesProps, NumberPlaneProps, PlaneMapping, Mat2, MatrixKeyframe } from './plane';

export { VectorField } from './vector-field';
export type { VectorFieldProps } from './vector-field';
