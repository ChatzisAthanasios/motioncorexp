#!/usr/bin/env node
import path from 'node:path';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { Command } from 'commander';
import { startEditor } from './index';

/** Same entry auto-resolution order as the render bundler / studio. */
function resolveEntry(explicit: string | undefined): string {
  if (explicit) {
    const p = path.resolve(explicit);
    if (!existsSync(p)) throw new Error(`Entry not found: ${p}`);
    return p;
  }
  const candidates = ['src/index.tsx', 'src/index.ts', 'src/Root.tsx', 'src/Root.ts'];
  for (const c of candidates) {
    const p = path.resolve(process.cwd(), c);
    if (existsSync(p)) return p;
  }
  throw new Error(
    `No composition entry found (looked for ${candidates.join(', ')}). Pass --entry <file>.`,
  );
}

/** Open the tokened URL with the platform opener (Vite's `open` would drop the token). */
function openInBrowser(url: string): void {
  if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  }
}

const program = new Command()
  .name('motioncore-editor')
  .description('Motioncore Editor: localhost visual editor for motioncore projects (SPEC-EDITOR).')
  .option('--entry <file>', 'composition entry (auto: src/index.tsx|.ts, src/Root.tsx|.ts)')
  .option('--port <n>', 'server port', '5280')
  .option('--host <host>', 'server host', '127.0.0.1')
  .option('--public-dir <dir>', 'static assets dir (auto: <project>/public)')
  .option('--open', 'open the editor in the default browser')
  .action(async (opts: { entry?: string; port: string; host: string; publicDir?: string; open?: boolean }) => {
    const entry = resolveEntry(opts.entry);
    const entryDir = path.dirname(entry);
    const projectRoot = path.basename(entryDir) === 'src' ? path.resolve(entryDir, '..') : entryDir;
    const publicDir = opts.publicDir
      ? path.resolve(opts.publicDir)
      : path.join(projectRoot, 'public');

    const editor = await startEditor({
      entryPoint: entry,
      publicDir: existsSync(publicDir) ? publicDir : undefined,
      port: Number(opts.port),
      host: opts.host,
    });

    process.stdout.write(`\n  Motioncore Editor\n  ${editor.url}\n\n`);
    if (opts.open) openInBrowser(editor.url);

    const shutdown = (): void => {
      void editor.close().finally(() => process.exit(0));
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  });

program.parseAsync().catch((err: unknown) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
