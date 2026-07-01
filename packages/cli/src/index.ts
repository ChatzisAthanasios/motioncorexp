#!/usr/bin/env node
import { Command } from 'commander';
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, readFile, writeFile, rm, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { bundle } from '@motioncore/bundler';
import { renderComposition, renderStill, resolveCompositionMetadata, getCompositions, type AudioAssetWire } from '@motioncore/renderer';
import { encode, type AudioTrackInput } from '@motioncore/encoder';
import { aspectDimensions } from '@motioncore/core';
import { createLogger, type LogLevel } from '@motioncore/logger';

/**
 * Resolve the renderer's collected audio manifest into encoder AudioTrackInput[]:
 * map each declaration's URL/data src to a local file, and carry the per-frame
 * volume envelope + timing (SPEC-EDITORIAL §3.5).
 */
async function resolveAudioTracks(
  assets: AudioAssetWire[],
  publicDir: string,
  fps: number,
  tmpDir: string,
): Promise<AudioTrackInput[]> {
  const tracks: AudioTrackInput[] = [];
  let dataIdx = 0;
  for (const a of assets) {
    if (a.muted || a.volume.length === 0) continue;
    let file: string;
    if (a.src.startsWith('data:')) {
      const comma = a.src.indexOf(',');
      const b64 = a.src.slice(comma + 1);
      file = path.join(tmpDir, `audio-data-${dataIdx++}.bin`);
      await writeFile(file, Buffer.from(b64, 'base64'));
    } else {
      const rel = a.src.replace(/^https?:\/\/[^/]+/, '').replace(/^\/+/, '');
      file = path.join(publicDir, rel);
    }
    if (!existsSync(file)) {
      process.stderr.write(`  ⚠ audio source not found, skipping: ${a.src}\n`);
      continue;
    }
    tracks.push({
      file,
      startInVideoSeconds: a.startInVideoFrame / fps,
      startFromSeconds: a.startFromSeconds,
      endAtSeconds: a.endAtSeconds,
      playbackRate: a.playbackRate,
      loop: a.loop,
      volume: a.volume,
      fps,
    });
  }
  return tracks;
}

const program = new Command();
program
  .name('motioncore')
  .description('Programmatic video framework: bundle a React composition, capture frames, encode to video.')
  .version('0.0.0');

function resolveEntry(entry?: string): string {
  const candidates = entry ? [entry] : ['src/index.tsx', 'src/index.ts', 'src/Root.tsx', 'src/Root.ts'];
  for (const c of candidates) {
    const p = path.resolve(process.cwd(), c);
    if (existsSync(p)) return p;
  }
  throw new Error(
    `Could not find a composition entry point (tried: ${candidates.join(', ')}). Pass --entry <file>.`,
  );
}

async function readProps(value?: string): Promise<Record<string, unknown>> {
  if (!value) return {};
  const trimmed = value.trim();
  if (trimmed.startsWith('{')) return JSON.parse(trimmed) as Record<string, unknown>;
  const file = path.resolve(process.cwd(), value);
  return JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>;
}

interface RenderCommonOpts {
  imageFormat: 'png' | 'jpeg';
  scale: number;
  concurrency?: number;
  timeout: number;
  captureRetries?: number;
  crf: number;
  verbose: boolean;
}

/** Render + encode ONE output (one row × one aspect). Reuses the shared bundle server. */
async function renderOne(
  serveUrl: string,
  compositionId: string,
  props: Record<string, unknown>,
  resolvedMeta: { fps: number; durationInFrames: number; width: number; height: number; props: Record<string, unknown> } | undefined,
  out: string,
  o: RenderCommonOpts,
  publicDir: string,
  logger: ReturnType<typeof createLogger>,
): Promise<{ width: number; height: number; durationInFrames: number; fps: number; audio: number }> {
  const frameDir = await mkdtemp(path.join(os.tmpdir(), 'motioncore-frames-'));
  try {
    const r = await renderComposition({
      serveUrl,
      compositionId,
      inputProps: props,
      outputDir: frameDir,
      imageFormat: o.imageFormat,
      scale: o.scale,
      concurrency: o.concurrency,
      timeoutInMilliseconds: o.timeout,
      captureRetries: o.captureRetries,
      resolvedMeta,
      logger,
      onProgress: (done, total) => {
        process.stdout.write(`\r  ${path.basename(out)}: frame ${done}/${total}`);
        if (done === total) process.stdout.write('\n');
      },
    });
    const audioTracks = existsSync(publicDir) ? await resolveAudioTracks(r.assets, publicDir, r.fps, frameDir) : [];
    await encode({ frameDir, fps: r.fps, outputPath: out, imageFormat: o.imageFormat, crf: o.crf, audioTracks, verbose: o.verbose, logger });
    return { width: r.width, height: r.height, durationInFrames: r.durationInFrames, fps: r.fps, audio: audioTracks.length };
  } finally {
    await rm(frameDir, { recursive: true, force: true }).catch(() => {});
  }
}

function rowKey(row: Record<string, unknown>, i: number): string {
  const id = row.id ?? row.slug ?? row.name;
  return String(id ?? i).replace(/[^a-z0-9_-]+/gi, '-').slice(0, 40);
}

program
  .command('render')
  .argument('<compositionId>', 'id passed to registerComposition()')
  .argument('[outputPath]', 'output video path (default: <compositionId>.mp4)')
  .option('--entry <file>', 'composition entry point')
  .option('--props <json|file>', 'input props as a JSON string or a path to a .json file')
  .option('--matrix <source>', 'render one output per data row (.csv/.json/sheet:/airtable:)')
  .option('--data <source>', 'alias for --matrix')
  .option('--aspect <list>', 'comma-separated aspect ratios, e.g. 16:9,9:16,1:1')
  .option('--out-dir <dir>', 'output directory for batch/matrix renders', '.')
  .option('--image-format <fmt>', 'png | jpeg', 'png')
  .option('--scale <n>', 'device scale factor (2 = retina)', '1')
  .option('--concurrency <n>', 'parallel render contexts (default: CPU count)')
  .option('--timeout <ms>', 'delayRender barrier timeout per frame', '28000')
  .option('--capture-retries <n>', 'retries for transient capture failures (recycles context)', '2')
  .option('--public-dir <dir>', 'static assets directory')
  .option('--crf <n>', 'h264 CRF (lower = higher quality)', '18')
  .option('--log <level>', 'log level: error | warn | info | debug')
  .option('--verbose', 'verbose diagnostics (sets --log debug)', false)
  .action(async (compositionId: string, outputPath: string | undefined, opts: Record<string, string | boolean>) => {
    const entry = resolveEntry(opts.entry as string | undefined);
    const publicDir = opts.publicDir
      ? path.resolve(process.cwd(), opts.publicDir as string)
      : path.resolve(path.dirname(entry), '..', 'public');
    const inputProps = await readProps(opts.props as string | undefined);
    const logger = createLogger({ name: 'motioncore', level: opts.verbose ? 'debug' : (opts.log as LogLevel | undefined) });
    const common: RenderCommonOpts = {
      imageFormat: opts.imageFormat === 'jpeg' ? 'jpeg' : 'png',
      scale: Number(opts.scale) || 1,
      concurrency: opts.concurrency ? Number(opts.concurrency) : undefined,
      timeout: Number(opts.timeout) || 28000,
      captureRetries: opts.captureRetries !== undefined ? Number(opts.captureRetries) : undefined,
      crf: Number(opts.crf) || 18,
      verbose: Boolean(opts.verbose),
    };

    const matrixSrc = (opts.matrix as string) ?? (opts.data as string) ?? undefined;
    const aspects = opts.aspect ? String(opts.aspect).split(',').map((s) => s.trim()).filter(Boolean) : [];
    const isBatch = !!matrixSrc || aspects.length > 0;

    console.log(`▶ bundling ${path.relative(process.cwd(), entry)} …`);
    const b = await bundle({ entryPoint: entry, publicDir: existsSync(publicDir) ? publicDir : undefined });

    try {
      if (!isBatch) {
        const out = path.resolve(process.cwd(), outputPath ?? `${compositionId}.mp4`);
        console.log(`▶ rendering "${compositionId}" …`);
        const r = await renderOne(b.serveUrl, compositionId, inputProps, undefined, out, common, publicDir, logger);
        console.log(`✔ done: ${out}`);
        console.log(`  ${r.width}×${r.height}, ${r.durationInFrames} frames @ ${r.fps}fps${r.audio ? ` · ${r.audio} audio track(s)` : ''}`);
        return;
      }

      // Batch/matrix (SPEC-EDITORIAL §E.1): one output per data row × aspect ratio.
      const { loadRows } = await import('@motioncore/data');
      const rows = matrixSrc ? await loadRows(matrixSrc) : [{}];
      const outDir = path.resolve(process.cwd(), (opts.outDir as string) ?? '.');
      await mkdir(outDir, { recursive: true });
      const aspectList: (string | null)[] = aspects.length > 0 ? aspects : [null];
      console.log(`▶ batch: ${rows.length} row(s) × ${aspectList.length} aspect(s) = ${rows.length * aspectList.length} output(s)`);

      let n = 0;
      for (let i = 0; i < rows.length; i++) {
        const props = { ...inputProps, ...rows[i] };
        const resolved = await resolveCompositionMetadata(b.serveUrl, compositionId, props);
        for (const aspect of aspectList) {
          const dims = aspect ? aspectDimensions(aspect, resolved.width, resolved.height) : { width: resolved.width, height: resolved.height };
          const meta = { fps: resolved.fps, durationInFrames: resolved.durationInFrames, ...dims, props: resolved.props };
          const parts = [compositionId];
          if (matrixSrc) parts.push(rowKey(rows[i]!, i));
          if (aspect) parts.push(aspect.replace(':', 'x'));
          const out = path.join(outDir, `${parts.join('-')}.mp4`);
          const r = await renderOne(b.serveUrl, compositionId, props, meta, out, common, publicDir, logger);
          n++;
          console.log(`  ✔ [${n}/${rows.length * aspectList.length}] ${path.relative(process.cwd(), out)} (${r.width}×${r.height})`);
        }
      }
      console.log(`✔ batch complete: ${n} output(s) in ${path.relative(process.cwd(), outDir) || '.'}`);
    } finally {
      await b.close();
    }
  });

program
  .command('still')
  .description('render a single frame to an image (OG/social cards, thumbnails)')
  .argument('<compositionId>', 'id passed to registerComposition()')
  .argument('[outputPath]', 'output image path (default: <compositionId>.png)')
  .option('--entry <file>', 'composition entry point')
  .option('--frame <n>', 'frame to capture', '0')
  .option('--props <json|file>', 'input props as a JSON string or a path to a .json file')
  .option('--aspect <ratio>', 'aspect ratio, e.g. 9:16')
  .option('--scale <n>', 'device scale factor', '1')
  .option('--public-dir <dir>', 'static assets directory')
  .action(async (compositionId: string, outputPath: string | undefined, opts: Record<string, string>) => {
    const entry = resolveEntry(opts.entry);
    const publicDir = opts.publicDir ? path.resolve(process.cwd(), opts.publicDir) : path.resolve(path.dirname(entry), '..', 'public');
    const inputProps = await readProps(opts.props);
    const out = path.resolve(process.cwd(), outputPath ?? `${compositionId}.png`);
    const imageFormat = out.endsWith('.jpg') || out.endsWith('.jpeg') ? 'jpeg' : 'png';
    const logger = createLogger({ name: 'motioncore' });

    const b = await bundle({ entryPoint: entry, publicDir: existsSync(publicDir) ? publicDir : undefined });
    try {
      let resolvedMeta;
      if (opts.aspect) {
        const resolved = await resolveCompositionMetadata(b.serveUrl, compositionId, inputProps);
        const dims = aspectDimensions(opts.aspect, resolved.width, resolved.height);
        resolvedMeta = { fps: resolved.fps, durationInFrames: resolved.durationInFrames, ...dims, props: resolved.props };
      }
      console.log(`▶ still "${compositionId}" @ frame ${opts.frame} …`);
      const r = await renderStill({ serveUrl: b.serveUrl, compositionId, inputProps, frame: Number(opts.frame) || 0, outputPath: out, imageFormat, scale: Number(opts.scale) || 1, resolvedMeta, logger });
      console.log(`✔ ${path.relative(process.cwd(), out)} (${r.width}×${r.height})`);
    } finally {
      await b.close();
    }
  });

program
  .command('list')
  .description('list compositions registered in the entry point')
  .option('--entry <file>', 'composition entry point')
  .action(async (opts: Record<string, string>) => {
    const entry = resolveEntry(opts.entry);
    const b = await bundle({ entryPoint: entry });
    try {
      const comps = await getCompositions(b.serveUrl);
      if (comps.length === 0) {
        console.log('No compositions registered.');
        return;
      }
      for (const c of comps) {
        console.log(`• ${c.id}  ${c.width}×${c.height}  ${c.durationInFrames}f @ ${c.fps}fps`);
      }
    } finally {
      await b.close();
    }
  });

program
  .command('studio')
  .description('start the dev Studio: a real-time Player preview with scrubber + HMR')
  .option('--entry <file>', 'composition entry point')
  .option('--port <n>', 'dev server port', '5273')
  .option('--public-dir <dir>', 'static assets directory')
  .option('--host <host>', 'dev server host', '127.0.0.1')
  .option('--open', 'open a browser on start', false)
  .action(async (opts: Record<string, string | boolean>) => {
    // Lazy-import so `render`/`list` don't pay Vite's load cost.
    const { startStudio } = await import('@motioncore/studio');
    const entry = resolveEntry(opts.entry as string | undefined);
    const publicDir = opts.publicDir
      ? path.resolve(process.cwd(), opts.publicDir as string)
      : path.resolve(path.dirname(entry), '..', 'public');

    const studio = await startStudio({
      entryPoint: entry,
      publicDir: existsSync(publicDir) ? publicDir : undefined,
      port: Number(opts.port) || 5273,
      host: opts.host as string | undefined,
      open: Boolean(opts.open),
    });

    console.log(`\n  ▸ Motioncore Studio running`);
    console.log(`  ▸ ${studio.url}`);
    console.log(`  ▸ editing a composition source hot-reloads the preview`);
    console.log(`  (press Ctrl-C to stop)\n`);

    const shutdown = (): void => {
      void studio.close().finally(() => process.exit(0));
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  });

program
  .command('transcribe')
  .description('transcribe an audio file to a word-level Caption[] JSON (Whisper.cpp / OpenAI)')
  .argument('<input>', 'audio file to transcribe')
  .argument('[output]', 'output JSON path (default: <input>.captions.json)')
  .option('--model <name>', 'whisper model (e.g. base.en, small)', 'base.en')
  .option('--adapter <name>', 'whisper.cpp | openai', 'whisper.cpp')
  .option('--no-words', 'phrase-level instead of word-level timing')
  .option('--language <lang>', 'language hint (e.g. en)')
  .option('--openai-key <key>', 'OpenAI API key (or OPENAI_API_KEY)')
  .action(async (input: string, output: string | undefined, opts: Record<string, string | boolean>) => {
    const { transcribeToFile } = await import('@motioncore/captions/transcribe');
    const inPath = path.resolve(process.cwd(), input);
    if (!existsSync(inPath)) throw new Error(`Audio file not found: ${inPath}`);
    const out = output
      ? path.resolve(process.cwd(), output)
      : inPath.replace(/\.[^.]+$/, '') + '.captions.json';
    console.log(`▶ transcribing ${path.relative(process.cwd(), inPath)} (${opts.adapter}, ${opts.model}) …`);
    const { captions } = await transcribeToFile({
      input: inPath,
      output: out,
      model: opts.model as string,
      words: opts.words !== false,
      adapter: (opts.adapter as 'whisper.cpp' | 'openai') ?? 'whisper.cpp',
      language: opts.language as string | undefined,
      openaiApiKey: opts.openaiKey as string | undefined,
      onLog: (s) => process.env.MOTIONCORE_VERBOSE && process.stderr.write(s),
    });
    console.log(`✔ ${captions.length} caption tokens → ${path.relative(process.cwd(), out)}`);
  });

program
  .command('doctor')
  .description('check the environment: Node, Chrome, ffmpeg, proxy CA')
  .action(async () => {
    const ok = (b: boolean): string => (b ? '✔' : '✖');
    const nodeOk = Number(process.versions.node.split('.')[0]) >= 20;
    console.log(`${ok(nodeOk)} Node ${process.versions.node} ${nodeOk ? '' : '(need ≥ 20)'}`);

    const chrome = process.env.MOTIONCORE_CHROME ?? process.env.PUPPETEER_EXECUTABLE_PATH;
    if (chrome && existsSync(chrome)) console.log(`✔ Chrome: ${chrome}`);
    else console.log(`… Chrome: not pinned — set MOTIONCORE_CHROME to a Chrome/chrome-headless-shell path, or it downloads on first render`);

    try {
      const ffmpeg = (process.env.FFMPEG_BIN ?? (await import('ffmpeg-static')).default) as string | null;
      console.log(`${ok(!!ffmpeg && existsSync(ffmpeg))} ffmpeg: ${ffmpeg ?? '(none)'}`);
    } catch {
      console.log('✖ ffmpeg: ffmpeg-static not resolvable');
    }

    const proxy = process.env.HTTPS_PROXY ?? process.env.https_proxy;
    const ca = process.env.NODE_EXTRA_CA_CERTS;
    if (proxy) console.log(`… proxy: ${proxy}${ca ? ` (CA: ${ca})` : ' — if binary downloads fail, set NODE_EXTRA_CA_CERTS'}`);
    else console.log('✔ no proxy configured');
  });

program
  .command('validate')
  .description('validate compositions: registered, resolvable metadata, even dimensions, positive duration')
  .argument('[compositionId]', 'validate one composition (default: all)')
  .option('--entry <file>', 'composition entry point')
  .option('--props <json|file>', 'input props for calculateMetadata')
  .option('--public-dir <dir>', 'static assets directory')
  .action(async (compositionId: string | undefined, opts: Record<string, string>) => {
    const entry = resolveEntry(opts.entry);
    const inputProps = await readProps(opts.props);
    const publicDir = opts.publicDir ? path.resolve(process.cwd(), opts.publicDir) : path.resolve(path.dirname(entry), '..', 'public');
    const b = await bundle({ entryPoint: entry, publicDir: existsSync(publicDir) ? publicDir : undefined });
    let failures = 0;
    try {
      const comps = await getCompositions(b.serveUrl);
      const targets = compositionId ? comps.filter((c) => c.id === compositionId) : comps;
      if (targets.length === 0) throw new Error(compositionId ? `Composition "${compositionId}" not registered.` : 'No compositions registered.');
      for (const c of targets) {
        const problems: string[] = [];
        if (c.width % 2 !== 0 || c.height % 2 !== 0) problems.push('odd dimensions (h.264 needs even)');
        if (c.fps <= 0) problems.push('fps must be > 0');
        let dur = c.durationInFrames;
        try {
          const m = await resolveCompositionMetadata(b.serveUrl, c.id, inputProps);
          dur = m.durationInFrames;
        } catch (e) {
          problems.push(`calculateMetadata threw: ${e instanceof Error ? e.message : String(e)}`);
        }
        if (dur <= 0) problems.push('durationInFrames must be > 0 (did calculateMetadata set it?)');
        if (problems.length === 0) console.log(`✔ ${c.id}  ${c.width}×${c.height} ${dur}f @ ${c.fps}fps`);
        else {
          failures++;
          console.log(`✖ ${c.id}: ${problems.join('; ')}`);
        }
      }
    } finally {
      await b.close();
    }
    if (failures > 0) process.exit(1);
  });

const FORBIDDEN: Array<{ re: RegExp; msg: string }> = [
  { re: /\bMath\.random\s*\(/, msg: 'Math.random() → use random(seed) from @motioncore/core' },
  { re: /\bDate\.now\s*\(/, msg: 'Date.now() → derive timing from useCurrentFrame()' },
  { re: /\bperformance\.now\s*\(/, msg: 'performance.now() → derive timing from useCurrentFrame()' },
  { re: /\bnew\s+Date\s*\(\s*\)/, msg: 'new Date() → non-deterministic; pass an explicit timestamp' },
  { re: /\b(setTimeout|setInterval|requestAnimationFrame)\s*\(/, msg: 'timer/rAF-driven animation → use useSeekedTimeline / the frame' },
  { re: /@keyframes|animation\s*:/, msg: 'CSS @keyframes/animation → not frame-exact; drive from the frame' },
  { re: /transform\s*:\s*[`'"][^`'"]*scale\(/, msg: 'transform: scale() on possibly-text — re-rasters glyphs non-deterministically (§11). Scale images, not text.' },
];

program
  .command('lint')
  .description('scan composition sources for determinism-breaking APIs (agent-safe, no eslint needed)')
  .argument('[dir]', 'source directory (default: src)')
  .action(async (dir: string | undefined) => {
    const { readdir } = await import('node:fs/promises');
    const root = path.resolve(process.cwd(), dir ?? 'src');
    if (!existsSync(root)) throw new Error(`Source directory not found: ${root}`);
    let findings = 0;
    const walk = async (d: string): Promise<void> => {
      for (const ent of await readdir(d, { withFileTypes: true })) {
        const p = path.join(d, ent.name);
        if (ent.isDirectory()) {
          if (ent.name !== 'node_modules') await walk(p);
        } else if (/\.(tsx?|jsx?)$/.test(ent.name)) {
          const lines = (await readFile(p, 'utf8')).split('\n');
          lines.forEach((line, i) => {
            if (/^\s*(\/\/|\*)/.test(line)) return;
            for (const rule of FORBIDDEN) {
              if (rule.re.test(line)) {
                findings++;
                console.log(`${path.relative(process.cwd(), p)}:${i + 1}  ${rule.msg}`);
              }
            }
          });
        }
      }
    };
    await walk(root);
    if (findings === 0) console.log('✔ no determinism issues found');
    else {
      console.log(`\n✖ ${findings} determinism issue(s) — every frame must be a pure function of the frame (SPEC §4).`);
      process.exit(1);
    }
  });

program.parseAsync().catch((err: unknown) => {
  console.error(`\n✖ ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
