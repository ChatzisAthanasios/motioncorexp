import path from 'node:path';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { Connect } from 'vite';
import { createServer, searchForWorkspaceRoot, type Plugin, type ViteDevServer } from 'vite';
import { attachEditorWs, type EditorWsHub } from './ws';
import { ScenesService } from './node/scenes/service';
import { ThumbService } from './node/thumbs';
import { OverrideStore } from './node/overrides';
import { AgentService } from './node/agent';
import { RenderJobService } from './node/jobs';
import { taggingPlugin } from './node/tagging';
import { makeWsHandler } from './node/router';

export interface EditorOptions {
  /** Path to the composition entry (the module whose import side-effects registerComposition). */
  entryPoint: string;
  /** Project public/ dir, served at the site root so staticFile() URLs resolve. */
  publicDir?: string;
  /** Port for the editor server. Default 5280 (SPEC-EDITOR §B4). */
  port?: number;
  host?: string;
  /** Session token; generated when omitted. The printed URL carries it once (?t=…). */
  token?: string;
}

export interface EditorServer {
  /** Tokened URL — open THIS; requests without the token/cookie are refused. */
  url: string;
  token: string;
  close: () => Promise<void>;
}

const VIRTUAL_ENTRY = 'virtual:motioncore-user-entry';
const RESOLVED_VIRTUAL_ENTRY = '\0' + VIRTUAL_ENTRY;

/** Vite normalizes paths to forward slashes; our roots come from path.resolve. */
const norm = (p: string): string => p.replace(/\\/g, '/');

/**
 * Injects the user's composition module into the preview page bundle — the same
 * virtual-entry pattern Studio uses (SPEC §10), so the preview iframe enumerates the
 * SAME registry the render bundler would.
 */
function userEntryPlugin(entryAbsPath: string): Plugin {
  return {
    name: 'motioncore-editor:user-entry',
    enforce: 'pre',
    resolveId(id) {
      if (id === VIRTUAL_ENTRY) return RESOLVED_VIRTUAL_ENTRY;
      return undefined;
    },
    load(id) {
      if (id === RESOLVED_VIRTUAL_ENTRY) {
        return `import ${JSON.stringify(norm(entryAbsPath))};\nexport {};\n`;
      }
      return undefined;
    },
  };
}

/**
 * User-source edits reload ONLY the preview iframe (SPEC-EDITOR §G2): the shell keeps
 * its state (selection, playhead, undo) because it is a separate page whose modules
 * did not change. The preview page subscribes to this custom event and reloads itself;
 * the registry indirection defeats Fast Refresh, so a scoped full reload is correct —
 * same reasoning as Studio's reloadOnUserSourcePlugin.
 */
function previewReloadPlugin(projectRoot: string, webRoot: string, pkgSrcRoot: string): Plugin {
  const proj = norm(projectRoot);
  const web = norm(webRoot);
  const pkg = norm(pkgSrcRoot);
  return {
    name: 'motioncore-editor:preview-reload',
    handleHotUpdate(ctx) {
      const file = norm(ctx.file);
      if (file.includes('node_modules')) return undefined;
      if (file.startsWith(web) || file.startsWith(pkg)) return undefined; // shell HMRs itself
      if (!file.startsWith(proj)) return undefined;
      ctx.server.ws.send({ type: 'custom', event: 'mc:user-source-changed', data: { file } });
      return []; // suppress default propagation — the preview page owns the reload
    },
  };
}

/**
 * Loopback token gate (SPEC-EDITOR §B4): the editor serves project source files, so a
 * random per-session token blocks drive-by localhost requests from other origins. The
 * first request carrying ?t=<token> mints a cookie; everything after rides the cookie
 * (including the preview iframe and the /__mc/ws upgrade).
 */
function tokenGatePlugin(token: string): Plugin {
  const gate: Connect.NextHandleFunction = (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const cookie = req.headers.cookie ?? '';
    if (cookie.split(/;\s*/).includes(`mc_token=${token}`)) {
      next();
      return;
    }
    if (url.searchParams.get('t') === token) {
      res.setHeader('Set-Cookie', `mc_token=${token}; Path=/; HttpOnly; SameSite=Strict`);
      next();
      return;
    }
    res.statusCode = 403;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Motioncore Editor: missing session token. Open the exact URL printed in the terminal.');
  };
  return {
    name: 'motioncore-editor:token-gate',
    configureServer(server) {
      server.middlewares.use(gate);
    },
  };
}

/**
 * Editor REST routes (SPEC-EDITOR §4.1) — binary/large responses that don't belong on
 * the WS. M1: /__mc/thumb?comp=<id>&frame=<n> serves a pipeline-true scene thumbnail
 * (404 while unavailable; the timeline degrades to label-only clips).
 */
function editorRoutesPlugin(thumbs: ThumbService, projectRoot: string): Plugin {
  const stillsDir = path.join(projectRoot, '.motioncore', 'editor', 'cache', 'stills');
  const route: Connect.NextHandleFunction = (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://localhost');

    if (url.pathname === '/__mc/still') {
      // Serves ONLY basenames out of the stills cache dir (no traversal).
      const name = path.basename(url.searchParams.get('name') ?? '');
      const file = path.join(stillsDir, name);
      readFile(file)
        .then((buf) => {
          res.setHeader('Content-Type', 'image/png');
          res.setHeader('Cache-Control', 'max-age=31536000, immutable');
          res.end(buf);
        })
        .catch(() => {
          res.statusCode = 404;
          res.end('still not found');
        });
      return;
    }

    if (url.pathname !== '/__mc/thumb') {
      next();
      return;
    }
    const comp = url.searchParams.get('comp');
    const frame = Number(url.searchParams.get('frame') ?? '0');
    if (!comp || !Number.isFinite(frame)) {
      res.statusCode = 400;
      res.end('comp + frame required');
      return;
    }
    thumbs
      .get(comp, frame)
      .then(async (file) => {
        if (!file) {
          res.statusCode = 404;
          res.end('thumbnail unavailable');
          return;
        }
        const buf = await readFile(file);
        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Cache-Control', 'max-age=31536000, immutable');
        res.end(buf);
      })
      .catch(() => {
        res.statusCode = 500;
        res.end('thumbnail failed');
      });
  };
  return {
    name: 'motioncore-editor:routes',
    configureServer(server) {
      server.middlewares.use(route);
    },
  };
}

/**
 * Start the Motioncore Editor (SPEC-EDITOR §4.1): one Vite dev server in MPA mode
 * serving the editor shell at / and the preview iframe app at /preview/, plus the
 * editor WebSocket protocol at /__mc/ws. Consumes only public motioncore exports —
 * no existing package is imported privately or modified (INV-1).
 */
export async function startEditor(opts: EditorOptions): Promise<EditorServer> {
  const entry = path.resolve(opts.entryPoint);
  if (!existsSync(entry)) {
    throw new Error(`Editor: composition entry not found: ${entry}`);
  }

  // Works whether this module runs from dist/ (built) or src/ (tsx): '../src/web'
  // resolves to packages/editor/src/web from either location.
  const here = path.dirname(fileURLToPath(import.meta.url));
  const webRoot = path.resolve(here, '../src/web');
  if (!existsSync(path.join(webRoot, 'index.html'))) {
    throw new Error(`Editor: web shell not found at ${webRoot}. Is the package install complete?`);
  }
  const pkgSrcRoot = path.resolve(webRoot, '..');

  const entryDir = path.dirname(entry);
  const projectRoot = path.basename(entryDir) === 'src' ? path.resolve(entryDir, '..') : entryDir;
  const publicDir = opts.publicDir && existsSync(opts.publicDir) ? path.resolve(opts.publicDir) : false;
  const token = opts.token ?? randomBytes(16).toString('hex');

  const allow = Array.from(
    new Set([webRoot, pkgSrcRoot, projectRoot, entryDir, searchForWorkspaceRoot(process.cwd())]),
  );

  const scenes = new ScenesService(projectRoot);
  scenes.scanAll();
  const thumbs = new ThumbService(entry, publicDir === false ? undefined : publicDir, projectRoot);
  const overrides = new OverrideStore(projectRoot);
  // Late-bound broadcast: the WS hub exists only after listen(); agent/jobs events
  // fired before that would just drop (nothing is connected yet anyway).
  let hubRef: EditorWsHub | null = null;
  const lateBroadcast = (m: unknown): void => hubRef?.broadcast(m);
  const agent = new AgentService({
    projectRoot,
    manifests: () => scenes.list(),
    still: (compId, frame, scale) => thumbs.still(compId, frame, scale),
    overrides,
    broadcast: lateBroadcast,
  });
  const jobs = new RenderJobService(projectRoot, entry, lateBroadcast);

  const server: ViteDevServer = await createServer({
    configFile: false,
    root: webRoot,
    publicDir,
    // MPA: /preview/ must resolve to its own index.html, never SPA-fallback to the shell.
    appType: 'mpa',
    // One React instance across shell, preview, and the user's modules (same rationale
    // as Studio: two copies trip invalid-hook / mismatched-context errors).
    resolve: { dedupe: ['react', 'react-dom'] },
    define: { 'process.env.NODE_ENV': '"development"' },
    server: {
      port: opts.port ?? 5280,
      host: opts.host ?? '127.0.0.1',
      open: false,
      fs: { allow },
    },
    plugins: [
      tokenGatePlugin(token),
      editorRoutesPlugin(thumbs, projectRoot),
      userEntryPlugin(entry),
      taggingPlugin(projectRoot),
      previewReloadPlugin(projectRoot, webRoot, pkgSrcRoot),
    ],
    logLevel: 'warn',
    clearScreen: false,
  });

  await server.listen();

  const hub: EditorWsHub = attachEditorWs(
    server,
    token,
    { entry: norm(entry), projectRoot: norm(projectRoot) },
    makeWsHandler({ scenes, overrides, agent, jobs, thumbs, projectRoot }),
  );
  hubRef = hub;

  // Project-source changes (user's IDE, an agent, our own codemods): re-scan
  // manifests, drop stale thumbnails/bundles, and push fresh state to all clients.
  // Vite already watches every file in the preview's module graph.
  const proj = norm(projectRoot);
  let rescanTimer: ReturnType<typeof setTimeout> | null = null;
  const onFsEvent = (file: string): void => {
    const f = norm(file);
    if (!f.startsWith(proj)) return;
    if (f.includes('/.motioncore/') || f.includes('node_modules')) return;
    if (!/\.(tsx|ts|jsx|js)$/.test(f)) return;
    if (rescanTimer) clearTimeout(rescanTimer);
    rescanTimer = setTimeout(() => {
      rescanTimer = null;
      scenes.scanAll();
      thumbs.invalidate();
      hub.broadcast({ type: 'manifest.state', manifests: scenes.list() });
    }, 120);
  };
  server.watcher.on('change', onFsEvent);
  server.watcher.on('add', onFsEvent);
  server.watcher.on('unlink', onFsEvent);

  const base =
    server.resolvedUrls?.local?.[0] ?? `http://${opts.host ?? '127.0.0.1'}:${opts.port ?? 5280}/`;
  return {
    url: `${base}?t=${token}`,
    token,
    close: async () => {
      hub.close();
      jobs.close();
      await thumbs.close();
      await server.close();
    },
  };
}
