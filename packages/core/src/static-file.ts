/**
 * Resolves an asset path (relative to the project's public/ directory) to a URL
 * the running page can fetch. In render mode the bundler's static server serves
 * public/ at the site root; in Studio, Vite does. See SPEC §13.3.
 */
export function staticFile(filePath: string): string {
  const g = globalThis as { __motioncore?: { publicBase?: string } };
  const base = g.__motioncore?.publicBase ?? '/';
  const clean = filePath.replace(/^[./]+/, '');
  return `${base.replace(/\/+$/, '')}/${clean}`;
}
