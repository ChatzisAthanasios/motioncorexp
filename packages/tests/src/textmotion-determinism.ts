/** Determinism probe for animated text (see fixtures/textmotion.tsx). */
import { readFile, mkdtemp, rm, readdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { bundle } from '@motioncore/bundler';
import { renderComposition } from '@motioncore/renderer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, 'fixtures', 'textmotion.tsx');

async function renderAt(serveUrl: string, concurrency: number): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), `motioncore-tm-c${concurrency}-`));
  await renderComposition({ serveUrl, compositionId: 'textmotion', outputDir: dir, imageFormat: 'png', concurrency });
  return dir;
}

async function main(): Promise<void> {
  const b = await bundle({ entryPoint: FIXTURE });
  const dirA = await renderAt(b.serveUrl, 1);
  const dirB = await renderAt(b.serveUrl, 8);
  const frames = (await readdir(dirA)).filter((f) => f.endsWith('.png')).sort();
  let diff = 0;
  for (const n of frames) {
    const [a, c] = await Promise.all([readFile(path.join(dirA, n)), readFile(path.join(dirB, n))]);
    if (!a.equals(c)) diff++;
  }
  process.stdout.write(`RESULT: ${diff}/${frames.length} frames differ\n`);
  await b.close();
  await Promise.all([rm(dirA, { recursive: true, force: true }), rm(dirB, { recursive: true, force: true })]);
}
main().catch((e) => {
  process.stderr.write(String(e instanceof Error ? e.stack : e) + '\n');
  process.exit(1);
});
