import path from 'node:path';
import type { Plugin } from 'vite';
import { parse } from '@babel/parser';
import type * as t from '@babel/types';

/**
 * Source-tagging plugin (SPEC-EDITOR §D1/§9): injects
 * `data-mc-src="rel/path.tsx:line:col"` onto JSX elements in USER PROJECT files,
 * in the editor's Vite pipeline ONLY — the render esbuild bundler never sees it, so
 * rendered output stays byte-identical (INV-2).
 *
 * The embedded line:col are the element's position in the ORIGINAL file on disk
 * (the attribute insertion shifts served-code positions, but the values reference
 * disk coordinates — which is what the bake engine parses).
 *
 * Host elements (<div>, <h1>) carry the attribute straight to the DOM. Capitalized
 * components receive it as a prop — it reaches the DOM only where the component
 * spreads rest props; elsewhere the click walk-up simply lands on the nearest tagged
 * ancestor (§D2). Fiber-walk refinement is deferred.
 */
export function taggingPlugin(projectRoot: string): Plugin {
  const proj = projectRoot.replace(/\\/g, '/');
  return {
    name: 'motioncore-editor:tagging',
    enforce: 'pre',
    transform(code, id) {
      const file = id.replace(/\\/g, '/').split('?')[0] ?? '';
      if (!file.startsWith(proj)) return null;
      if (file.includes('node_modules')) return null;
      if (!/\.(tsx|jsx)$/.test(file)) return null;
      if (!code.includes('<')) return null;

      let ast: t.File;
      try {
        ast = parse(code, { sourceType: 'module', plugins: ['typescript', 'jsx'] });
      } catch {
        return null; // let Vite surface the real compile error
      }

      const rel = path.relative(projectRoot, file.replace(/\//g, path.sep)).replace(/\\/g, '/');
      const inserts: Array<{ at: number; text: string }> = [];
      const seen = new Set<t.Node>();

      const visit = (node: unknown): void => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          for (const item of node) visit(item);
          return;
        }
        const n = node as t.Node & Record<string, unknown>;
        if (typeof n.type !== 'string' || seen.has(n)) return;
        seen.add(n);
        if (n.type === 'JSXOpeningElement') {
          const el = n as t.JSXOpeningElement;
          const name = el.name;
          const hasTypeArgs = Boolean(
            (el as unknown as Record<string, unknown>).typeParameters ??
              (el as unknown as Record<string, unknown>).typeArguments,
          );
          if (name.type === 'JSXIdentifier' && el.loc && name.end != null && !hasTypeArgs) {
            const already = el.attributes.some(
              (a) => a.type === 'JSXAttribute' && a.name.name === 'data-mc-src',
            );
            if (!already) {
              const { line, column } = el.loc.start;
              inserts.push({
                at: name.end,
                text: ` data-mc-src="${rel}:${line}:${column}"`,
              });
            }
          }
        }
        for (const key of Object.keys(n)) {
          if (key === 'loc' || key === 'leadingComments' || key === 'trailingComments') continue;
          visit(n[key]);
        }
      };
      visit(ast.program);

      if (inserts.length === 0) return null;
      inserts.sort((a, b) => b.at - a.at);
      let out = code;
      for (const ins of inserts) {
        out = out.slice(0, ins.at) + ins.text + out.slice(ins.at);
      }
      return { code: out, map: null };
    },
  };
}
