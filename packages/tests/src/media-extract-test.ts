/**
 * Node-only gate for the video-extraction seam (item 5.10, SPEC-EDITORIAL §3.8):
 *
 *   a. VP9-alpha regression — extracting fixtures/assets/alpha.webm yields a PNG
 *      that actually carries transparency. ffmpeg's NATIVE vp9 decoder silently
 *      drops the alpha side stream (the confirmed alpha-drop bug); the encoder's
 *      fixed libvpx-vp9 → libvpx → default retry ladder is the fix under test.
 *   b. Cache-key completeness — two extractions with different chromaKey specs
 *      produce different bytes AND different cache paths through the bundler's
 *      /__motioncore_frame endpoint (both dedupe layers key off the canonical
 *      `ck` string), while a repeated identical request is a byte-identical
 *      cache hit that adds no new file.
 *   c. The unkeyed default path still works — a plain mp4 extracts to an opaque
 *      RGB PNG with no decoder/filter args (no regression for existing sources).
 *
 * No Chrome needed — pure node + ffmpeg. Alpha values are read back by asking
 * the same pinned ffmpeg to decode the PNG to raw RGBA bytes (dependency-free,
 * immune to PNG filter/compression details).
 *
 * Run: pnpm --filter @motioncore/tests media
 */
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle } from '@motioncore/bundler';
import { extractVideoFrame } from '@motioncore/encoder';
import { canonicalChroma } from '@motioncore/media';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.join(__dirname, 'fixtures', 'assets');
const ALPHA_WEBM = path.join(ASSETS, 'alpha.webm');
const ENTRY = path.join(__dirname, 'fixtures', 'media-extract-entry.ts');

// ffmpeg-static is a dependency of @motioncore/encoder, not of the tests package.
const requireFromEncoder = createRequire(new URL('../../encoder/package.json', import.meta.url));
const ffmpeg = process.env.FFMPEG_BIN ?? (requireFromEncoder('ffmpeg-static') as string);

const W = 320;
const H = 180;

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) process.stdout.write(`  ✓ ${name}\n`);
  else {
    failures++;
    process.stdout.write(`  ✗ ${name}${detail ? ` — ${detail}` : ''}\n`);
  }
}

const isPng = (buf: Buffer): boolean =>
  buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;

/** PNG IHDR color type: byte 25 (8 sig + 8 chunk header + 9 into IHDR data). 6 = RGBA, 2 = RGB. */
const pngColorType = (buf: Buffer): number => buf[25] ?? -1;

/** Decode a PNG to raw RGBA bytes via the pinned ffmpeg. */
function decodeRgba(pngPath: string): Buffer {
  const res = spawnSync(ffmpeg, ['-v', 'error', '-i', pngPath, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], {
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.status !== 0) throw new Error(`ffmpeg png→rgba decode failed: ${String(res.stderr)}`);
  return res.stdout;
}

function alphaStats(rgba: Buffer): { transparent: number; opaque: number; partial: number; total: number } {
  let transparent = 0;
  let opaque = 0;
  let partial = 0;
  for (let i = 3; i < rgba.length; i += 4) {
    const a = rgba[i]!;
    if (a === 255) opaque++;
    else if (a === 0) transparent++;
    else partial++;
  }
  return { transparent, opaque, partial, total: rgba.length / 4 };
}

async function main(): Promise<void> {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'motioncore-media-extract-'));
  let bundleHandle: Awaited<ReturnType<typeof bundle>> | undefined;
  try {
    // ── canonicalChroma: the cache-key contract ─────────────────────────────
    process.stdout.write('▶ canonicalChroma\n');
    check(
      'defaults filled, fixed order, toFixed(6)',
      canonicalChroma({ color: '#00FF00' }) === '#00ff00:0.100000:0.050000:green:1.000000',
      canonicalChroma({ color: '#00FF00' }),
    );
    check(
      'sparse and fully-specified default specs share one key',
      canonicalChroma({ color: '#00ff00', similarity: 0.1, blend: 0.05, despill: true }) ===
        canonicalChroma({ color: '#00FF00' }),
    );
    check(
      'shorthand #0f0 + despill:false normalizes',
      canonicalChroma({ color: '#0f0', despill: false }) === '#00ff00:0.100000:0.050000:none',
      canonicalChroma({ color: '#0f0', despill: false }),
    );
    check(
      'different specs fork the key',
      canonicalChroma({ color: '#00ff00' }) !== canonicalChroma({ color: '#00ff00', similarity: 0.2 }),
    );

    // ── (a) VP9-alpha regression: transparency must survive extraction ─────
    process.stdout.write('▶ VP9-alpha extraction (decoder retry ladder)\n');
    const alphaPng = path.join(tmp, 'alpha.png');
    await extractVideoFrame({ src: ALPHA_WEBM, timeSeconds: 0.5, outPath: alphaPng, transparent: true });
    const alphaBytes = await readFile(alphaPng);
    check('alpha.webm extracts to a PNG', isPng(alphaBytes));
    check('PNG color type is 6 (RGBA)', pngColorType(alphaBytes) === 6, `got ${pngColorType(alphaBytes)}`);
    const rgba = decodeRgba(alphaPng);
    check('raw RGBA size is 320x180x4', rgba.length === W * H * 4, `got ${rgba.length}`);
    const st = alphaStats(rgba);
    check(
      'left half transparent — non-255 alpha survives (the alpha-drop regression)',
      st.transparent + st.partial > 0.3 * st.total,
      `transparent=${st.transparent} partial=${st.partial} of ${st.total}`,
    );
    check('right half stays opaque', st.opaque > 0.3 * st.total, `opaque=${st.opaque} of ${st.total}`);

    // Unkeyed webm extraction still succeeds through the ladder.
    const plainWebmPng = path.join(tmp, 'plain-webm.png');
    await extractVideoFrame({ src: ALPHA_WEBM, timeSeconds: 0.5, outPath: plainWebmPng });
    check('unkeyed webm extraction still works', isPng(await readFile(plainWebmPng)));

    // ── (c) unkeyed default path: a plain mp4, no decoder/filter args ───────
    process.stdout.write('▶ unkeyed mp4 (default path)\n');
    const mp4 = path.join(tmp, 'plain.mp4');
    const gen = spawnSync(
      ffmpeg,
      ['-y', '-f', 'lavfi', '-i', `testsrc2=size=${W}x${H}:rate=30`, '-t', '1', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', mp4],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
    if (gen.status !== 0) throw new Error(`mp4 fixture generation failed: ${String(gen.stderr)}`);
    const mp4Png = path.join(tmp, 'mp4-plain.png');
    await extractVideoFrame({ src: mp4, timeSeconds: 0.5, outPath: mp4Png });
    const mp4Bytes = await readFile(mp4Png);
    check('unkeyed mp4 extraction works', isPng(mp4Bytes));
    check('unkeyed mp4 stays opaque RGB (color type 2 — no rgba forced on the default path)', pngColorType(mp4Bytes) === 2, `got ${pngColorType(mp4Bytes)}`);

    // ── (b) chromaKey forks bytes ───────────────────────────────────────────
    process.stdout.write('▶ chromaKey extraction\n');
    // similarity 0.01 keys (almost) nothing; 0.9 keys (almost) everything — the
    // difference is guaranteed regardless of the test pattern's exact colors.
    const narrowPng = path.join(tmp, 'ck-narrow.png');
    const widePng = path.join(tmp, 'ck-wide.png');
    await extractVideoFrame({
      src: mp4, timeSeconds: 0.5, outPath: narrowPng,
      chromaKey: { color: '#00ff00', similarity: 0.01, blend: 0, despill: false },
    });
    await extractVideoFrame({
      src: mp4, timeSeconds: 0.5, outPath: widePng,
      chromaKey: { color: '#00ff00', similarity: 0.9, blend: 0, despill: false },
    });
    const narrowBytes = await readFile(narrowPng);
    const wideBytes = await readFile(widePng);
    check('keyed output is RGBA (color type 6)', pngColorType(narrowBytes) === 6 && pngColorType(wideBytes) === 6);
    check('different chromaKey specs → different bytes', !narrowBytes.equals(wideBytes));
    check('keyed bytes differ from unkeyed', !narrowBytes.equals(mp4Bytes));
    const stNarrow = alphaStats(decodeRgba(narrowPng));
    const stWide = alphaStats(decodeRgba(widePng));
    check(
      'wider similarity keys out more pixels',
      stWide.transparent > stNarrow.transparent,
      `narrow=${stNarrow.transparent} wide=${stWide.transparent}`,
    );

    // ── (b) bundler endpoint: ck threads through BOTH dedupe layers ────────
    process.stdout.write('▶ bundler /__motioncore_frame (ck wire + cache paths)\n');
    bundleHandle = await bundle({ entryPoint: ENTRY, publicDir: ASSETS });
    const fetchFrame = async (ck?: string): Promise<Buffer> => {
      const q = `src=${encodeURIComponent('/alpha.webm')}&t=${(0.5).toFixed(6)}${ck ? `&ck=${encodeURIComponent(ck)}` : ''}`;
      const res = await fetch(`${bundleHandle!.serveUrl}/__motioncore_frame?${q}`);
      if (res.status !== 200) throw new Error(`frame endpoint ${res.status}: ${await res.text()} (ck=${ck ?? ''})`);
      return Buffer.from(await res.arrayBuffer());
    };
    const ckA = canonicalChroma({ color: '#00ff00', similarity: 0.01, blend: 0, despill: false });
    const ckB = canonicalChroma({ color: '#00ff00', similarity: 0.9, blend: 0, despill: false });
    const bufPlain = await fetchFrame();
    const bufAlpha = await fetchFrame('alpha');
    const bufA = await fetchFrame(ckA);
    const bufB = await fetchFrame(ckB);
    check('endpoint serves PNGs for all four ck variants', [bufPlain, bufAlpha, bufA, bufB].every(isPng));
    const servedPng = path.join(tmp, 'served-alpha.png');
    await writeFile(servedPng, bufAlpha);
    const stServed = alphaStats(decodeRgba(servedPng));
    check('ck=alpha frame carries transparency end-to-end', stServed.transparent + stServed.partial > 0.3 * stServed.total);
    check('different ck specs → different served bytes', !bufA.equals(bufB));
    const framesDir = path.join(bundleHandle.outDir, '__frames__');
    const cached = (await readdir(framesDir)).filter((f) => f.endsWith('.png')).sort();
    check('four ck variants → four distinct cache paths', cached.length === 4, `got [${cached.join(', ')}]`);
    const bufA2 = await fetchFrame(ckA);
    const cachedAfter = (await readdir(framesDir)).filter((f) => f.endsWith('.png'));
    check('repeat request is a byte-identical cache hit', bufA2.equals(bufA) && cachedAfter.length === 4);
  } finally {
    if (bundleHandle) {
      await bundleHandle.close();
      await rm(bundleHandle.outDir, { recursive: true, force: true });
    }
    await rm(tmp, { recursive: true, force: true });
  }

  if (failures === 0) process.stdout.write('\n✔ PASS — media extraction seam (alpha / chromaKey / cache keys)\n');
  else {
    process.stdout.write(`\n✖ FAIL — ${failures} assertion(s)\n`);
    process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`\n✖ ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
  process.exit(1);
});
