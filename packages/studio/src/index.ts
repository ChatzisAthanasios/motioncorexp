import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer, searchForWorkspaceRoot, type Plugin, type ViteDevServer } from 'vite';

export interface StudioOptions {
  /** Path to the composition entry (the module whose import side-effects registerComposition). */
  entryPoint: string;
  /** Project public/ dir, served at the site root so staticFile() URLs resolve (SPEC §13.3). */
  publicDir?: string;
  /** Port for the dev server. Default 5273. */
  port?: number;
  host?: string;
  /** Open a browser on start. Default false. */
  open?: boolean;
}

export interface StudioServer {
  url: string;
  close: () => Promise<void>;
}

const VIRTUAL_ENTRY = 'virtual:motioncore-user-entry';
const RESOLVED_VIRTUAL_ENTRY = '\0' + VIRTUAL_ENTRY;

/**
 * Injects the user's composition module into the Studio client bundle. The client
 * statically imports `virtual:motioncore-user-entry` for its registerComposition()
 * side effects, exactly like the render bundler's wrapper imports the user entry —
 * so Studio and render enumerate the SAME registry.
 */
function userEntryPlugin(entryAbsPath: string): Plugin {
  return {
    name: 'motioncore:user-entry',
    enforce: 'pre',
    resolveId(id) {
      if (id === VIRTUAL_ENTRY) return RESOLVED_VIRTUAL_ENTRY;
      return undefined;
    },
    load(id) {
      if (id === RESOLVED_VIRTUAL_ENTRY) {
        // Import for side effects only. The registry is read via @motioncore/core.
        return `import ${JSON.stringify(entryAbsPath)};\nexport {};\n`;
      }
      return undefined;
    },
  };
}

/**
 * Full-reload on composition-source edits. React Fast Refresh can't hot-swap a
 * component that lives behind the registry indirection (the registry holds the old
 * function reference), so a scoped full reload is the correct, predictable HMR here:
 * it re-runs the entry, re-registers, and remounts against the fresh source. The
 * Player persists the frame across reloads, so the view is restored instantly.
 */
function reloadOnUserSourcePlugin(projectRoot: string, clientRoot: string): Plugin {
  return {
    name: 'motioncore:reload-on-user-source',
    handleHotUpdate(ctx) {
      const file = ctx.file;
      if (file.includes('node_modules')) return undefined;
      if (file.startsWith(clientRoot)) return undefined; // client edits self-handle
      if (!file.startsWith(projectRoot)) return undefined;
      ctx.server.ws.send({ type: 'full-reload' });
      return [];
    },
  };
}

/**
 * Start the dev Studio (SPEC §10): a Vite server that serves the real-time <Player>
 * preview of the project's compositions. Vite (not the render esbuild bundler) powers
 * it for fast transforms + HMR; the preview reads the real clock (no determinism shim),
 * because real-time playback is the one place that is correct (SPEC §3.2/§13.1).
 */
export async function startStudio(opts: StudioOptions): Promise<StudioServer> {
  const entry = path.resolve(opts.entryPoint);
  if (!existsSync(entry)) {
    throw new Error(`Studio: composition entry not found: ${entry}`);
  }

  // Works whether this module runs from dist/ (built) or src/ (tsx): '../src/client'
  // resolves to packages/studio/src/client from either location.
  const here = path.dirname(fileURLToPath(import.meta.url));
  const clientRoot = path.resolve(here, '../src/client');
  if (!existsSync(path.join(clientRoot, 'index.html'))) {
    throw new Error(`Studio: client shell not found at ${clientRoot}. Is the package install complete?`);
  }

  const entryDir = path.dirname(entry);
  const projectRoot = path.basename(entryDir) === 'src' ? path.resolve(entryDir, '..') : entryDir;
  const publicDir = opts.publicDir && existsSync(opts.publicDir) ? path.resolve(opts.publicDir) : false;

  const allow = Array.from(
    new Set([clientRoot, projectRoot, entryDir, searchForWorkspaceRoot(process.cwd())]),
  );

  const server: ViteDevServer = await createServer({
    configFile: false,
    root: clientRoot,
    publicDir,
    // Force ONE React instance across the client and the user's modules — two copies
    // trip React's invalid-hook / mismatched-context errors. Only React needs this:
    // the @motioncore/* packages + gsap aren't Studio deps, so they must resolve from
    // the user entry's location (pnpm symlinks already make them single instances);
    // deduping them here would force resolution from the Studio root and fail.
    resolve: { dedupe: ['react', 'react-dom'] },
    define: { 'process.env.NODE_ENV': '"development"' },
    server: {
      port: opts.port ?? 5273,
      host: opts.host ?? '127.0.0.1',
      open: opts.open ?? false,
      fs: { allow },
    },
    plugins: [userEntryPlugin(entry), reloadOnUserSourcePlugin(projectRoot, clientRoot)],
    logLevel: 'warn',
    clearScreen: false,
  });

  await server.listen();
  const url = server.resolvedUrls?.local?.[0] ?? `http://${opts.host ?? '127.0.0.1'}:${opts.port ?? 5273}/`;

  return {
    url,
    close: async () => {
      await server.close();
    },
  };
}
