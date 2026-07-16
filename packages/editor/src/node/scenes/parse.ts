import { createHash } from 'node:crypto';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { parse } from '@babel/parser';
import type * as t from '@babel/types';
import { TRANSITION_TYPES } from '../../web/shared/scene-layout';

/**
 * Static parser for the defineScenes convention (SPEC-EDITOR §C2/§6). Extracts the
 * literal scene array WITH SOURCE SPANS so the codemods can rewrite surgically:
 * reorder = move an element's text, trim = replace one numeric literal. Any deviation
 * from the literal contract demotes the manifest to view-only with a human-readable
 * reason — the editor never guesses (SPEC-EDITOR risk #2).
 */

export interface ParsedScene {
  id: string;
  title: string;
  componentName: string;
  /** Component's defining file, RELATIVE to the project root — the AI edit boundary (§F4). */
  sceneFile: string | null;
  durationInFrames: number;
  transition: { type: string; durationInFrames: number } | null;
  /** [start, end) of the scene's object literal in the source. */
  span: [number, number];
  /** Span of the id string literal (for duplicate's id rewrite). */
  idSpan: [number, number];
  /** Span of the durationInFrames numeric literal (for trim). */
  durationSpan: [number, number];
  /** Span of the whole `transition: {…}` property, when present. */
  transitionPropSpan: [number, number] | null;
}

export interface ParsedManifest {
  file: string;
  rev: string;
  compositionId: string | null;
  mode: 'convention' | 'view-only';
  reason?: string;
  scenes: ParsedScene[];
  /** [start, end) of the array INTERIOR (between the brackets). */
  arraySpan: [number, number];
}

export function contentRev(source: string): string {
  return createHash('sha1').update(source).digest('hex').slice(0, 12);
}

class Violation extends Error {}

function span(node: t.Node): [number, number] {
  if (node.start == null || node.end == null) throw new Violation('missing source positions');
  return [node.start, node.end];
}

function findCalls(root: t.Node, names: Set<string>): t.CallExpression[] {
  const found: t.CallExpression[] = [];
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
    if (
      n.type === 'CallExpression' &&
      (n as t.CallExpression).callee.type === 'Identifier' &&
      names.has(((n as t.CallExpression).callee as t.Identifier).name)
    ) {
      found.push(n as t.CallExpression);
    }
    for (const key of Object.keys(n)) {
      if (key === 'loc' || key === 'leadingComments' || key === 'trailingComments') continue;
      visit(n[key]);
    }
  };
  visit(root);
  return found;
}

function objProp(obj: t.ObjectExpression, name: string): t.ObjectProperty | undefined {
  for (const p of obj.properties) {
    if (p.type !== 'ObjectProperty' || p.computed) continue;
    if (p.key.type === 'Identifier' && p.key.name === name) return p;
    if (p.key.type === 'StringLiteral' && p.key.value === name) return p;
  }
  return undefined;
}

function strLit(node: t.Node, what: string): t.StringLiteral {
  if (node.type !== 'StringLiteral') throw new Violation(`${what} must be a string literal`);
  return node;
}

function numLit(node: t.Node, what: string): t.NumericLiteral {
  if (node.type !== 'NumericLiteral') throw new Violation(`${what} must be a numeric literal`);
  return node;
}

/** local import name → resolved scene file, relative to projectRoot (or null). */
function resolveImport(
  imports: Map<string, string>,
  name: string,
  manifestFileAbs: string,
  projectRoot: string | undefined,
): string | null {
  const source = imports.get(name);
  if (!source || !source.startsWith('.') || !projectRoot) return null;
  const base = path.resolve(path.dirname(manifestFileAbs), source);
  for (const cand of [`${base}.tsx`, `${base}.ts`, path.join(base, 'index.tsx')]) {
    if (existsSync(cand)) {
      return path.relative(projectRoot, cand).replace(/\\/g, '/');
    }
  }
  return null;
}

function parseScene(el: t.Node, index: number): ParsedScene {
  if (el.type !== 'ObjectExpression') {
    throw new Violation(`scene ${index} is not an object literal`);
  }
  for (const p of el.properties) {
    if (p.type === 'SpreadElement') throw new Violation(`scene ${index} uses a spread`);
  }

  const idProp = objProp(el, 'id');
  if (!idProp) throw new Violation(`scene ${index} has no id`);
  const id = strLit(idProp.value, `scene ${index} id`);

  const durProp = objProp(el, 'durationInFrames');
  if (!durProp) throw new Violation(`scene "${id.value}" has no durationInFrames`);
  const dur = numLit(durProp.value, `scene "${id.value}" durationInFrames`);

  const compProp = objProp(el, 'component');
  if (!compProp || compProp.value.type !== 'Identifier') {
    throw new Violation(`scene "${id.value}" component must be an imported identifier`);
  }

  const titleProp = objProp(el, 'title');
  const title =
    titleProp && titleProp.value.type === 'StringLiteral' ? titleProp.value.value : id.value;

  let transition: ParsedScene['transition'] = null;
  let transitionPropSpan: [number, number] | null = null;
  const trProp = objProp(el, 'transition');
  if (trProp) {
    if (trProp.value.type !== 'ObjectExpression') {
      throw new Violation(`scene "${id.value}" transition must be an object literal`);
    }
    const typeProp = objProp(trProp.value, 'type');
    const durationProp = objProp(trProp.value, 'durationInFrames');
    if (!typeProp || !durationProp) {
      throw new Violation(`scene "${id.value}" transition needs type + durationInFrames`);
    }
    const type = strLit(typeProp.value, `scene "${id.value}" transition type`).value;
    if (!(TRANSITION_TYPES as readonly string[]).includes(type)) {
      throw new Violation(`scene "${id.value}" transition type "${type}" is unknown`);
    }
    transition = {
      type,
      durationInFrames: numLit(durationProp.value, 'transition durationInFrames').value,
    };
    transitionPropSpan = span(trProp);
  }

  return {
    id: id.value,
    title,
    componentName: compProp.value.name,
    sceneFile: null, // filled by parseScenesFile from the import map
    durationInFrames: dur.value,
    transition,
    span: span(el),
    idSpan: span(id),
    durationSpan: span(dur),
    transitionPropSpan,
  };
}

/**
 * Parse a source file for the convention. Returns null when the file contains no
 * defineScenes call at all (caller pre-filters on the substring for speed).
 */
export function parseScenesFile(
  file: string,
  source: string,
  projectRoot?: string,
): ParsedManifest | null {
  const rev = contentRev(source);
  let ast: t.File;
  try {
    ast = parse(source, {
      sourceType: 'module',
      plugins: ['typescript', 'jsx'],
    });
  } catch (err) {
    return {
      file,
      rev,
      compositionId: null,
      mode: 'view-only',
      reason: `parse error: ${err instanceof Error ? err.message : String(err)}`,
      scenes: [],
      arraySpan: [0, 0],
    };
  }

  const defineCalls = findCalls(ast.program, new Set(['defineScenes']));
  if (defineCalls.length === 0) return null;

  const registerCalls = findCalls(ast.program, new Set(['registerComposition']));
  let compositionId: string | null = null;
  const firstRegisterArg = registerCalls[0]?.arguments[0];
  if (firstRegisterArg && firstRegisterArg.type === 'ObjectExpression') {
    const idProp = objProp(firstRegisterArg, 'id');
    if (idProp && idProp.value.type === 'StringLiteral') compositionId = idProp.value.value;
  }

  const call = defineCalls[0];
  const arg = call?.arguments[0];

  try {
    if (defineCalls.length > 1) throw new Violation('multiple defineScenes calls in one file');
    if (!arg || arg.type !== 'ArrayExpression') {
      throw new Violation('defineScenes argument must be an array literal');
    }
    const [arrStart, arrEnd] = span(arg);
    const arraySpan: [number, number] = [arrStart + 1, arrEnd - 1];
    const imports = new Map<string, string>();
    for (const stmt of ast.program.body) {
      if (stmt.type !== 'ImportDeclaration') continue;
      for (const spec of stmt.specifiers) {
        imports.set(spec.local.name, stmt.source.value);
      }
    }
    const scenes = arg.elements.map((el, i) => {
      if (!el) throw new Violation(`scene ${i} is a hole`);
      const scene = parseScene(el, i);
      scene.sceneFile = resolveImport(imports, scene.componentName, file, projectRoot);
      return scene;
    });
    const ids = new Set(scenes.map((s) => s.id));
    if (ids.size !== scenes.length) throw new Violation('duplicate scene ids');
    return { file, rev, compositionId, mode: 'convention', scenes, arraySpan };
  } catch (err) {
    if (err instanceof Violation) {
      return {
        file,
        rev,
        compositionId,
        mode: 'view-only',
        reason: err.message,
        scenes: [],
        arraySpan: [0, 0],
      };
    }
    throw err;
  }
}
