/**
 * Phase E render-API acceptance (SPEC-EDITORIAL §E.5 / §11): start the server, POST a
 * render, poll to completion, fetch the mp4, and assert it's a real MP4. Proves the
 * same render is reproducible via `POST /render`.
 *
 * Run: pnpm --filter @motioncore/tests server   (with MOTIONCORE_CHROME set)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startRenderServer } from '@motioncore/server';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');
const ENTRY = path.join(REPO_ROOT, 'examples', 'basic-promo', 'src', 'index.tsx');
const PUBLIC_DIR = path.join(REPO_ROOT, 'examples', 'basic-promo', 'public');

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  process.stdout.write('▶ starting render server …\n');
  const server = await startRenderServer({ entryPoint: ENTRY, publicDir: PUBLIC_DIR, port: 4788 });
  try {
    const post = await fetch(`${server.url}/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'tiny', inputProps: { label: 'API', color: '#22aa55' }, aspect: '9:16' }),
    });
    const { jobId } = (await post.json()) as { jobId: string };
    process.stdout.write(`  queued job ${jobId}\n`);

    let status = 'queued';
    let url: string | undefined;
    for (let i = 0; i < 120 && status !== 'done' && status !== 'error'; i++) {
      await sleep(1000);
      const res = await fetch(`${server.url}/render/${jobId}`);
      const job = (await res.json()) as { status: string; url?: string; error?: string };
      status = job.status;
      url = job.url;
      if (job.error) throw new Error(`job error: ${job.error}`);
    }
    if (status !== 'done' || !url) throw new Error(`job did not complete (status=${status})`);

    const mp4 = await fetch(`${server.url}${url}`);
    const buf = Buffer.from(await mp4.arrayBuffer());
    // MP4 files have an 'ftyp' box near the start.
    const isMp4 = buf.includes(Buffer.from('ftyp'));
    if (buf.byteLength > 1000 && isMp4) {
      process.stdout.write(`\n✔ PASS — POST /render produced ${(buf.byteLength / 1024).toFixed(0)}KB mp4 at ${url}\n`);
    } else {
      process.stdout.write(`\n✖ FAIL — output is not a valid mp4 (${buf.byteLength}B)\n`);
      process.exitCode = 1;
    }
  } finally {
    await server.close();
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`\n✖ ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
  process.exit(1);
});
