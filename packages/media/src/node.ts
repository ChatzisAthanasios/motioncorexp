// @motioncore/media/node — Node-only stock/AI b-roll connectors (SPEC-EDITORIAL §A.5).
//
// These fetch pre-generated assets to the project's public/ dir so they resolve via
// staticFile() and get extracted deterministically by <OffthreadVideo>. Per O7 we are
// CONNECTOR-ONLY: we download clips you point us at (or that a provider's search API
// returns); we never implicitly call paid generation APIs. Pixabay forbids hotlinking,
// so we always download-to-local.
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/** Stream a remote URL to a local file (creating parent dirs). Returns the path written. */
export async function downloadToPublic(
  url: string,
  destPath: string,
  opts: { headers?: Record<string, string> } = {},
): Promise<string> {
  await mkdir(path.dirname(destPath), { recursive: true });
  const res = await fetch(url, { headers: opts.headers });
  if (!res.ok || !res.body) throw new Error(`download ${url} → ${res.status} ${res.statusText}`);
  await pipeline(Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(destPath));
  return destPath;
}

export type StockOrientation = 'landscape' | 'portrait' | 'square';

export interface FetchStockOptions {
  /** Search term. */
  query: string;
  /** Provider API key (Pexels / Pixabay). Pass via .env — never hard-code. */
  apiKey: string;
  /** Absolute destination path under the project's public/ dir. */
  dest: string;
  /** Preferred orientation. Default 'landscape'. */
  orientation?: StockOrientation;
  /** Which search result to take (0 = best match). Default 0. */
  index?: number;
}

interface PexelsVideoFile {
  link: string;
  width: number;
  height: number;
  quality: string;
}
interface PexelsVideo {
  video_files: PexelsVideoFile[];
}

/** Search Pexels for a video and download the highest-resolution file. */
export async function fetchPexelsVideo(opts: FetchStockOptions): Promise<string> {
  const orientation = opts.orientation ?? 'landscape';
  const url = `https://api.pexels.com/videos/search?query=${encodeURIComponent(opts.query)}&orientation=${orientation}&per_page=${(opts.index ?? 0) + 1}`;
  const res = await fetch(url, { headers: { Authorization: opts.apiKey } });
  if (!res.ok) throw new Error(`Pexels search → ${res.status}`);
  const data = (await res.json()) as { videos?: PexelsVideo[] };
  const video = data.videos?.[opts.index ?? 0];
  if (!video) throw new Error(`Pexels: no video for "${opts.query}"`);
  const best = [...video.video_files].sort((a, b) => b.width * b.height - a.width * a.height)[0];
  if (!best) throw new Error('Pexels: video had no downloadable files');
  return downloadToPublic(best.link, opts.dest);
}

interface PixabayHit {
  videos: Record<string, { url: string; width: number; height: number }>;
}

/** Search Pixabay for a video and download the largest variant (hotlinking is forbidden). */
export async function fetchPixabayVideo(opts: FetchStockOptions): Promise<string> {
  const url = `https://pixabay.com/api/videos/?key=${encodeURIComponent(opts.apiKey)}&q=${encodeURIComponent(opts.query)}&per_page=${Math.max(3, (opts.index ?? 0) + 1)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Pixabay search → ${res.status}`);
  const data = (await res.json()) as { hits?: PixabayHit[] };
  const hit = data.hits?.[opts.index ?? 0];
  if (!hit) throw new Error(`Pixabay: no video for "${opts.query}"`);
  const best = Object.values(hit.videos).sort((a, b) => b.width * b.height - a.width * a.height)[0];
  if (!best) throw new Error('Pixabay: hit had no video variants');
  return downloadToPublic(best.url, opts.dest);
}

export interface FetchStockProviderOptions extends FetchStockOptions {
  provider: 'pexels' | 'pixabay';
}

/** Dispatch to a stock provider's search + download. */
export function fetchStockVideo(opts: FetchStockProviderOptions): Promise<string> {
  switch (opts.provider) {
    case 'pexels':
      return fetchPexelsVideo(opts);
    case 'pixabay':
      return fetchPixabayVideo(opts);
    default:
      throw new Error(`Unknown stock provider: ${(opts as { provider: string }).provider}`);
  }
}

/**
 * Fetch a pre-generated AI clip (Runway/Veo/HeyGen) by URL to public/. Connector-only
 * (O7): you generate the clip in the provider's own tool/API and pass its URL here; we
 * do not call paid generation endpoints for you.
 */
export function fetchAIClip(url: string, dest: string, headers?: Record<string, string>): Promise<string> {
  return downloadToPublic(url, dest, { headers });
}
