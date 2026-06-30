#!/usr/bin/env node
import { Command } from 'commander';
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { bundle } from '@motioncore/bundler';
import { renderComposition, getCompositions } from '@motioncore/renderer';
import { encode } from '@motioncore/encoder';
import { createLogger, type LogLevel } from '@motioncore/logger';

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

program
  .command('render')
  .argument('<compositionId>', 'id passed to registerComposition()')
  .argument('[outputPath]', 'output video path (default: <compositionId>.mp4)')
  .option('--entry <file>', 'composition entry point')
  .option('--props <json|file>', 'input props as a JSON string or a path to a .json file')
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
    const out = path.resolve(process.cwd(), (outputPath ?? `${compositionId}.mp4`));
    const publicDir = opts.publicDir
      ? path.resolve(process.cwd(), opts.publicDir as string)
      : path.resolve(path.dirname(entry), '..', 'public');
    const inputProps = await readProps(opts.props as string | undefined);
    const imageFormat = opts.imageFormat === 'jpeg' ? 'jpeg' : 'png';
    const logger = createLogger({
      name: 'motioncore',
      level: opts.verbose ? 'debug' : (opts.log as LogLevel | undefined),
    });

    console.log(`▶ bundling ${path.relative(process.cwd(), entry)} …`);
    const b = await bundle({ entryPoint: entry, publicDir: existsSync(publicDir) ? publicDir : undefined });
    const frameDir = await mkdtemp(path.join(os.tmpdir(), 'motioncore-frames-'));

    try {
      console.log(`▶ rendering "${compositionId}" …`);
      const r = await renderComposition({
        serveUrl: b.serveUrl,
        compositionId,
        inputProps,
        outputDir: frameDir,
        imageFormat,
        scale: Number(opts.scale) || 1,
        concurrency: opts.concurrency ? Number(opts.concurrency) : undefined,
        timeoutInMilliseconds: Number(opts.timeout) || 28000,
        captureRetries: opts.captureRetries !== undefined ? Number(opts.captureRetries) : undefined,
        logger,
        onProgress: (done, total) => {
          process.stdout.write(`\r  frame ${done}/${total}`);
          if (done === total) process.stdout.write('\n');
        },
      });

      console.log(`▶ encoding → ${path.relative(process.cwd(), out)} …`);
      await encode({
        frameDir,
        fps: r.fps,
        outputPath: out,
        imageFormat,
        crf: Number(opts.crf) || 18,
        verbose: Boolean(opts.verbose),
        logger,
      });

      console.log(`✔ done: ${out}`);
      console.log(`  ${r.width}×${r.height}, ${r.durationInFrames} frames @ ${r.fps}fps`);
    } finally {
      await b.close();
      await rm(frameDir, { recursive: true, force: true }).catch(() => {});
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

program.parseAsync().catch((err: unknown) => {
  console.error(`\n✖ ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
