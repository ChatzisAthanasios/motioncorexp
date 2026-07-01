import * as esbuild from 'esbuild';
import { createServer, type Server } from 'node:http';
import { readFile, writeFile, mkdtemp, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { extractVideoFrame } from '@motioncore/encoder';

export interface BundleOptions {
  entryPoint: string;
  publicDir?: string;
  outDir?: string;
  onProgress?: (percent: number) => void;
}

export interface BundleResult {
  serveUrl: string;
  outDir: string;
  close: () => Promise<void>;
}

/**
 * Compiles the user's composition entry into a self-contained, byte-stable
 * browser bundle (esbuild), writes a deterministic entry HTML, and serves the
 * folder over a local HTTP server. See SPEC §7.
 */
export async function bundle(opts: BundleOptions): Promise<BundleResult> {
  const entry = path.resolve(opts.entryPoint);
  if (!existsSync(entry)) throw new Error(`Entry point not found: ${entry}`);
  const entryDir = path.dirname(entry);

  const out = opts.outDir ?? (await mkdtemp(path.join(tmpdir(), 'motioncore-bundle-')));
  await mkdir(out, { recursive: true });

  // Force a single React/React-DOM instance: resolve them from the user
  // project's perspective and alias every variant to those exact files, so the
  // renderer bootstrap and the user code never load two Reacts (invalid-hook bug).
  const req = createRequire(path.join(entryDir, '__motioncore_resolve__.js'));
  const alias: Record<string, string> = {};
  for (const spec of ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom/client']) {
    try {
      alias[spec] = req.resolve(spec);
    } catch {
      /* not installed for this variant; skip */
    }
  }

  // Wrapper: (1) import the clock shim FIRST — ES modules evaluate imported
  // modules in source order, so this installs the deterministic clock (SPEC §3.2)
  // before any user/third-party code runs; (2) import the user entry for its
  // registerComposition() side effects; (3) install the render bootstrap. The
  // entry is imported relative to resolveDir (its own directory) to avoid
  // esbuild's absolute-Windows-path quirks.
  const entryName = `./${path.basename(entry)}`;
  const wrapper = [
    `import '@motioncore/core/shim';`,
    `import ${JSON.stringify(entryName)};`,
    `import { bootstrap } from '@motioncore/core/internal';`,
    `bootstrap({ publicBase: '/' });`,
  ].join('\n');

  opts.onProgress?.(10);
  await esbuild.build({
    stdin: { contents: wrapper, resolveDir: entryDir, loader: 'tsx', sourcefile: 'motioncore-entry.tsx' },
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'chrome120',
    jsx: 'automatic',
    alias,
    loader: {
      '.ts': 'ts', '.tsx': 'tsx', '.js': 'js', '.jsx': 'jsx',
      '.png': 'dataurl', '.jpg': 'dataurl', '.jpeg': 'dataurl', '.gif': 'dataurl',
      '.svg': 'dataurl', '.webp': 'dataurl', '.woff': 'dataurl', '.woff2': 'dataurl',
    },
    define: { 'process.env.NODE_ENV': '"production"' },
    outfile: path.join(out, 'bundle.js'),
    sourcemap: false,
    legalComments: 'none',
    logLevel: 'silent',
  });
  opts.onProgress?.(80);

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>html,body{margin:0;padding:0;background:#ffffff}#root{position:relative}</style>
</head>
<body>
<div id="root"></div>
<script type="module" src="/bundle.js"></script>
</body>
</html>`;
  await writeFile(path.join(out, 'index.html'), html, 'utf8');

  const publicDir = opts.publicDir && existsSync(opts.publicDir) ? opts.publicDir : undefined;

  // Frame-extraction cache (SPEC-EDITORIAL §3.8): <OffthreadVideo> requests an exact
  // source frame as an <img>; we extract it out-of-process via ffmpeg and cache the
  // PNG by (src, t) so parallel chunks requesting the same frame get byte-identical
  // bytes and re-extraction is skipped. The promise cache also collapses concurrent
  // identical requests into one ffmpeg run.
  const framesDir = path.join(out, '__frames__');
  const framePromises = new Map<string, Promise<string>>();

  const extractOnce = (relSrc: string, t: number): Promise<string> => {
    const key = `${relSrc}@${t.toFixed(6)}`;
    const hit = framePromises.get(key);
    if (hit) return hit;
    const p = (async (): Promise<string> => {
      if (!publicDir) throw new Error('No public dir configured for video extraction.');
      const source = path.join(publicDir, relSrc.replace(/^\/+/, ''));
      if (!existsSync(source)) throw new Error(`Video source not found: ${relSrc}`);
      await mkdir(framesDir, { recursive: true });
      const hash = crypto.createHash('sha1').update(key).digest('hex').slice(0, 16);
      const outPath = path.join(framesDir, `${hash}.png`);
      if (!existsSync(outPath)) {
        await extractVideoFrame({ src: source, timeSeconds: t, outPath });
      }
      return outPath;
    })();
    framePromises.set(key, p);
    p.catch(() => framePromises.delete(key));
    return p;
  };

  const server: Server = createServer(async (request, res) => {
    try {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1');
      const urlPath = decodeURIComponent(url.pathname);

      if (urlPath === '/__motioncore_frame') {
        const src = url.searchParams.get('src');
        const t = Number(url.searchParams.get('t') ?? '0');
        if (!src) {
          res.statusCode = 400;
          res.end('missing src');
          return;
        }
        try {
          const outPath = await extractOnce(src, Number.isFinite(t) ? t : 0);
          const data = await readFile(outPath);
          res.setHeader('Content-Type', 'image/png');
          res.setHeader('Cache-Control', 'no-store');
          res.end(data);
        } catch (err) {
          res.statusCode = 500;
          res.end(`frame extract failed: ${String(err)}`);
        }
        return;
      }

      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      let file = path.join(out, rel);
      if (!existsSync(file) && publicDir) file = path.join(publicDir, rel);
      if (!existsSync(file)) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      const data = await readFile(file);
      res.setHeader('Content-Type', contentType(file));
      res.end(data);
    } catch (err) {
      res.statusCode = 500;
      res.end(String(err));
    }
  });

  const port = await new Promise<number>((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve(addr && typeof addr === 'object' ? addr.port : 0);
    });
  });
  opts.onProgress?.(100);

  return {
    serveUrl: `http://127.0.0.1:${port}`,
    outDir: out,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

function contentType(file: string): string {
  const ext = path.extname(file).toLowerCase();
  switch (ext) {
    case '.html': return 'text/html; charset=utf-8';
    case '.js': return 'text/javascript; charset=utf-8';
    case '.css': return 'text/css; charset=utf-8';
    case '.json': return 'application/json; charset=utf-8';
    case '.png': return 'image/png';
    case '.jpg':
    case '.jpeg': return 'image/jpeg';
    case '.svg': return 'image/svg+xml';
    case '.webp': return 'image/webp';
    case '.woff2': return 'font/woff2';
    case '.woff': return 'font/woff';
    case '.mp3': return 'audio/mpeg';
    case '.wav': return 'audio/wav';
    case '.m4a':
    case '.aac': return 'audio/aac';
    case '.ogg': return 'audio/ogg';
    case '.flac': return 'audio/flac';
    case '.mp4':
    case '.m4v': return 'video/mp4';
    case '.webm': return 'video/webm';
    case '.mov': return 'video/quicktime';
    default: return 'application/octet-stream';
  }
}
