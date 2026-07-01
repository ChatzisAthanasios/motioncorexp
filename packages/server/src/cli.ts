#!/usr/bin/env node
// motioncore-server — start the render HTTP API (SPEC-EDITORIAL §E.5).
//   motioncore-server --entry src/index.tsx --port 4747
import path from 'node:path';
import { existsSync } from 'node:fs';
import { startRenderServer } from './index.js';

function arg(name: string, dflt?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : dflt;
}

function resolveEntry(entry?: string): string {
  const candidates = entry ? [entry] : ['src/index.tsx', 'src/index.ts', 'src/Root.tsx'];
  for (const c of candidates) {
    const p = path.resolve(process.cwd(), c);
    if (existsSync(p)) return p;
  }
  throw new Error(`Could not find a composition entry (tried: ${candidates.join(', ')}). Pass --entry.`);
}

async function main(): Promise<void> {
  const entry = resolveEntry(arg('entry'));
  const publicDir = arg('public-dir') ? path.resolve(process.cwd(), arg('public-dir')!) : path.resolve(path.dirname(entry), '..', 'public');
  const server = await startRenderServer({
    entryPoint: entry,
    publicDir: existsSync(publicDir) ? publicDir : undefined,
    port: arg('port') ? Number(arg('port')) : 4747,
    host: arg('host'),
    outputDir: arg('out-dir') ? path.resolve(process.cwd(), arg('out-dir')!) : undefined,
    concurrency: arg('concurrency') ? Number(arg('concurrency')) : undefined,
  });
  console.log(`\n  ▸ Motioncore render API on ${server.url}`);
  console.log(`  ▸ POST ${server.url}/render  { "id": "<composition>", "inputProps": {…}, "aspect": "9:16" }`);
  console.log(`  ▸ GET  ${server.url}/render/:jobId   ·   GET ${server.url}/output/:file`);
  console.log(`  (Ctrl-C to stop)\n`);
  const shutdown = (): void => void server.close().finally(() => process.exit(0));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err: unknown) => {
  console.error(`\n✖ ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
