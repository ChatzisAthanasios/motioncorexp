import { delayRender, continueRender, isRendering } from '@motioncore/core';

export interface LoadFontOptions {
  /** font-family name the composition's CSS will reference. */
  family: string;
  /** A CSS `src` value — use a data: URI or a staticFile() URL; never a Google Fonts URL (SPEC §13.2). */
  source: string;
  weight?: string | number;
  style?: string;
}

/**
 * Register and load a self-hosted web font, gating frame capture on it (SPEC §13.2).
 *
 * In rendering mode this takes a delayRender() handle so the renderer's per-frame
 * barrier waits until the font is actually loaded — preventing the classic
 * preview-vs-render text drift where the first frames paint in a fallback face.
 * In Studio/preview it just loads the font without blocking.
 *
 * Embed fonts as data: URIs or serve them from public/ via staticFile(). Do NOT
 * fetch Google Fonts at render time — headless Chrome can be served a degraded
 * subset.
 *
 * @example
 *   await loadFont({ family: 'Inter', source: `url(${staticFile('fonts/inter.woff2')})`, weight: 700 });
 */
export async function loadFont(opts: LoadFontOptions): Promise<void> {
  if (typeof document === 'undefined' || typeof FontFace === 'undefined') return;

  const face = new FontFace(opts.family, opts.source, {
    weight: String(opts.weight ?? '400'),
    style: opts.style ?? 'normal',
  });
  (document as unknown as { fonts: FontFaceSet }).fonts.add(face);

  if (!isRendering()) {
    await face.load().catch(() => undefined);
    return;
  }

  const handle = delayRender(`loadFont: ${opts.family} ${opts.weight ?? 400} ${opts.style ?? 'normal'}`);
  try {
    await face.load();
    await (document as unknown as { fonts: FontFaceSet }).fonts.ready;
  } catch {
    /* fall through — release the barrier even if the font failed, so we don't hang */
  } finally {
    continueRender(handle);
  }
}
