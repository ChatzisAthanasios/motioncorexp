// @motioncore/server — self-hosted render HTTP API (SPEC-EDITORIAL §E.5).
// POST /render { id, inputProps, aspect, webhookUrl } → queued job → mp4 URL + webhook.
// Bundles the project ONCE at startup and reuses the serve URL for every render.
import { createServer as createHttpServer, type IncomingMessage, type ServerResponse, type Server } from 'node:http';
import { mkdtemp, rm, readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { bundle, type BundleResult } from '@motioncore/bundler';
import { renderComposition, resolveCompositionMetadata, type AudioAssetWire } from '@motioncore/renderer';
import { encode, type AudioTrackInput } from '@motioncore/encoder';
import { aspectDimensions } from '@motioncore/core';
import { createLogger, type Logger } from '@motioncore/logger';

export interface RenderServerOptions {
  entryPoint: string;
  publicDir?: string;
  port?: number;
  host?: string;
  /** Directory mp4 outputs are written to and served from. Default: <tmp>/motioncore-server. */
  outputDir?: string;
  /** Max renders running at once. Default 1 (each render already parallelises internally). */
  concurrency?: number;
  logger?: Logger;
}

export type JobStatus = 'queued' | 'rendering' | 'done' | 'error';
export interface Job {
  id: string;
  compositionId: string;
  status: JobStatus;
  outputFile?: string;
  url?: string;
  error?: string;
  createdAt: number;
  webhookUrl?: string;
}

interface RenderRequest {
  id: string;
  inputProps?: Record<string, unknown>;
  aspect?: string;
  crf?: number;
  webhookUrl?: string;
}

async function resolveAudioTracks(assets: AudioAssetWire[], publicDir: string, fps: number, tmpDir: string): Promise<AudioTrackInput[]> {
  const tracks: AudioTrackInput[] = [];
  let di = 0;
  for (const a of assets) {
    if (a.muted || a.volume.length === 0) continue;
    let file: string;
    if (a.src.startsWith('data:')) {
      file = path.join(tmpDir, `audio-${di++}.bin`);
      await writeFile(file, Buffer.from(a.src.slice(a.src.indexOf(',') + 1), 'base64'));
    } else {
      file = path.join(publicDir, a.src.replace(/^https?:\/\/[^/]+/, '').replace(/^\/+/, ''));
    }
    if (!existsSync(file)) continue;
    tracks.push({ file, startInVideoSeconds: a.startInVideoFrame / fps, startFromSeconds: a.startFromSeconds, endAtSeconds: a.endAtSeconds, playbackRate: a.playbackRate, loop: a.loop, volume: a.volume, fps });
  }
  return tracks;
}

export interface RenderServer {
  url: string;
  close: () => Promise<void>;
}

/**
 * Start the render API. Non-JS callers (n8n/Zapier/any HTTP) can drive it without
 * touching React. Jobs run through a small in-memory queue; completion fires an
 * optional webhook. Self-hostable and MIT — no per-render fee.
 */
export async function startRenderServer(opts: RenderServerOptions): Promise<RenderServer> {
  const log = opts.logger ?? createLogger({ name: 'server' });
  const entry = path.resolve(opts.entryPoint);
  if (!existsSync(entry)) throw new Error(`server: entry not found: ${entry}`);
  const publicDir = opts.publicDir && existsSync(opts.publicDir) ? path.resolve(opts.publicDir) : undefined;
  const outputDir = opts.outputDir ?? path.join(os.tmpdir(), 'motioncore-server-out');
  await mkdir(outputDir, { recursive: true });
  const maxConcurrent = Math.max(1, opts.concurrency ?? 1);

  log.info('bundling project…', { entry });
  const b: BundleResult = await bundle({ entryPoint: entry, publicDir });

  const jobs = new Map<string, Job>();
  const queue: string[] = [];
  let running = 0;
  let counter = 0;

  const publicUrlBase = (host: string): string => `http://${host}`;

  async function runJob(job: Job, req: RenderRequest): Promise<void> {
    job.status = 'rendering';
    const frameDir = await mkdtemp(path.join(os.tmpdir(), 'motioncore-srv-'));
    try {
      let resolvedMeta;
      if (req.aspect) {
        const resolved = await resolveCompositionMetadata(b.serveUrl, req.id, req.inputProps ?? {});
        const dims = aspectDimensions(req.aspect, resolved.width, resolved.height);
        resolvedMeta = { fps: resolved.fps, durationInFrames: resolved.durationInFrames, ...dims, props: resolved.props };
      }
      const r = await renderComposition({ serveUrl: b.serveUrl, compositionId: req.id, inputProps: req.inputProps, outputDir: frameDir, imageFormat: 'png', resolvedMeta, logger: log });
      const audioTracks = publicDir ? await resolveAudioTracks(r.assets, publicDir, r.fps, frameDir) : [];
      const file = `${req.id}-${job.id}.mp4`;
      await encode({ frameDir, fps: r.fps, outputPath: path.join(outputDir, file), imageFormat: 'png', crf: req.crf ?? 18, audioTracks, logger: log });
      job.status = 'done';
      job.outputFile = file;
      job.url = `/output/${file}`;
      log.info('job done', { job: job.id, file });
    } catch (err) {
      job.status = 'error';
      job.error = err instanceof Error ? err.message : String(err);
      log.error('job failed', { job: job.id, error: job.error });
    } finally {
      await rm(frameDir, { recursive: true, force: true }).catch(() => {});
      if (job.webhookUrl) {
        fetch(job.webhookUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(job) }).catch(() => {});
      }
    }
  }

  function pump(): void {
    while (running < maxConcurrent && queue.length > 0) {
      const id = queue.shift()!;
      const job = jobs.get(id)!;
      const req = (job as Job & { _req: RenderRequest })._req;
      running++;
      void runJob(job, req).finally(() => {
        running--;
        pump();
      });
    }
  }

  const readBody = (r: IncomingMessage): Promise<string> =>
    new Promise((res) => {
      let s = '';
      r.on('data', (c) => (s += c));
      r.on('end', () => res(s));
    });

  const json = (res: ServerResponse, code: number, body: unknown): void => {
    res.statusCode = code;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(body));
  };

  const server: Server = createHttpServer(async (reqMsg, res) => {
    try {
      const url = new URL(reqMsg.url ?? '/', 'http://localhost');
      if (reqMsg.method === 'POST' && url.pathname === '/render') {
        const body = JSON.parse((await readBody(reqMsg)) || '{}') as RenderRequest;
        if (!body.id) return json(res, 400, { error: 'missing "id"' });
        const id = `job_${++counter}_${Math.abs(hash(body.id + counter))}`;
        const job: Job & { _req: RenderRequest } = { id, compositionId: body.id, status: 'queued', createdAt: Date.now(), webhookUrl: body.webhookUrl, _req: body };
        jobs.set(id, job);
        queue.push(id);
        pump();
        return json(res, 202, { jobId: id, status: job.status, poll: `/render/${id}` });
      }
      if (reqMsg.method === 'GET' && url.pathname.startsWith('/render/')) {
        const job = jobs.get(url.pathname.slice('/render/'.length));
        if (!job) return json(res, 404, { error: 'unknown job' });
        const { _req, ...pub } = job as Job & { _req?: unknown };
        void _req;
        return json(res, 200, pub);
      }
      if (reqMsg.method === 'GET' && url.pathname === '/jobs') {
        return json(res, 200, [...jobs.values()].map(({ ...j }) => ({ id: j.id, status: j.status, url: j.url })));
      }
      if (reqMsg.method === 'GET' && url.pathname.startsWith('/output/')) {
        const file = path.join(outputDir, path.basename(url.pathname.slice('/output/'.length)));
        if (!existsSync(file)) return json(res, 404, { error: 'not found' });
        res.setHeader('Content-Type', 'video/mp4');
        res.end(await readFile(file));
        return;
      }
      if (url.pathname === '/health') return json(res, 200, { ok: true, serveUrl: b.serveUrl });
      json(res, 404, { error: 'not found' });
    } catch (err) {
      json(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  const port = opts.port ?? 4747;
  const host = opts.host ?? '127.0.0.1';
  await new Promise<void>((resolve) => server.listen(port, host, resolve));
  const url = `${publicUrlBase(`${host}:${port}`)}`;
  log.info('render server listening', { url });

  return {
    url,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await b.close();
    },
  };
}

function hash(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (h * 33) ^ s.charCodeAt(i);
  return h | 0;
}
