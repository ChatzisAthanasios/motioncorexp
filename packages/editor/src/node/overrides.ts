import path from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parse } from '@babel/parser';
import type * as t from '@babel/types';
import {
  isEmptyPatch,
  mergePatch,
  targetKey,
  type ElementTarget,
  type OverrideEntry,
  type OverridePatch,
} from '../web/shared/overrides';

/**
 * Override sidecar + the Tier-1 bake engine (SPEC-EDITOR §D5/§D6/§10).
 *
 * Bake is span-anchored string surgery, exactly like the timeline codemods: parse the
 * ORIGINAL file, find the JSX element at the recorded (line, col), merge the staged
 * patch into its `style` prop (creating one if absent) and/or replace its single text
 * child. Only touched bytes change. Complex style expressions (spreads, conditionals,
 * identifiers) are REFUSED — that's the honest Tier-1/Tier-2 boundary; the agent path
 * (M3) picks those up. INV-4: this engine cannot emit `scale` — text size arrives as
 * fontSize from the probe.
 */

export class BakeError extends Error {}

/* ── sidecar store ─────────────────────────────────────────────────────────── */

export class OverrideStore {
  private entries = new Map<string, OverrideEntry>();
  private readonly filePath: string;

  constructor(private projectRoot: string) {
    this.filePath = path.join(projectRoot, '.motioncore', 'editor', 'overrides.json');
    this.load();
  }

  private load(): void {
    if (!existsSync(this.filePath)) return;
    try {
      const data = JSON.parse(readFileSync(this.filePath, 'utf8')) as {
        overrides?: OverrideEntry[];
      };
      for (const e of data.overrides ?? []) this.entries.set(targetKey(e.target), e);
    } catch {
      /* corrupt sidecar = start clean; it is staging only (INV-3) */
    }
  }

  private save(): void {
    mkdirSync(path.dirname(this.filePath), { recursive: true });
    writeFileSync(
      this.filePath,
      JSON.stringify({ version: 1, overrides: this.list() }, null, 2),
      'utf8',
    );
  }

  list(): OverrideEntry[] {
    return [...this.entries.values()];
  }

  set(target: ElementTarget, patch: OverridePatch): void {
    const key = targetKey(target);
    const existing = this.entries.get(key);
    const merged = mergePatch(existing?.patch ?? {}, patch);
    if (isEmptyPatch(merged)) this.entries.delete(key);
    else this.entries.set(key, { target, patch: merged, updatedAt: new Date().toISOString() });
    this.save();
  }

  clear(target: ElementTarget): void {
    this.entries.delete(targetKey(target));
    this.save();
  }

  removeMany(keys: string[]): void {
    for (const k of keys) this.entries.delete(k);
    this.save();
  }

  byFile(): Map<string, OverrideEntry[]> {
    const map = new Map<string, OverrideEntry[]>();
    for (const e of this.entries.values()) {
      const list = map.get(e.target.file) ?? [];
      list.push(e);
      map.set(e.target.file, list);
    }
    return map;
  }
}

/* ── Tier-1 bake ───────────────────────────────────────────────────────────── */

interface Edit {
  start: number;
  end: number;
  text: string;
}

function findElements(source: string): Map<string, t.JSXOpeningElement> {
  const ast = parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'] });
  const map = new Map<string, t.JSXOpeningElement>();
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
      if (el.loc) map.set(`${el.loc.start.line}:${el.loc.start.column}`, el);
    }
    for (const key of Object.keys(n)) {
      if (key === 'loc' || key === 'leadingComments' || key === 'trailingComments') continue;
      visit(n[key]);
    }
  };
  visit(ast.program);
  return map;
}

/** CSS-in-JS property text for each patch field (INV-4: no scale exists here). */
function stylePropsFor(patch: OverridePatch): Array<[string, string]> {
  const props: Array<[string, string]> = [];
  if (patch.translate) {
    const [x, y] = patch.translate;
    props.push(['translate', `'${Math.round(x)}px ${Math.round(y)}px'`]);
  }
  if (patch.rotate != null) props.push(['rotate', `'${Math.round(patch.rotate * 10) / 10}deg'`]);
  if (patch.width != null) props.push(['width', String(Math.round(patch.width))]);
  if (patch.height != null) props.push(['height', String(Math.round(patch.height))]);
  if (patch.fontSize != null) props.push(['fontSize', String(Math.round(patch.fontSize))]);
  if (patch.opacity != null) props.push(['opacity', String(Math.round(patch.opacity * 100) / 100)]);
  return props;
}

function styleAttrOf(el: t.JSXOpeningElement): t.JSXAttribute | undefined {
  for (const a of el.attributes) {
    if (a.type === 'JSXAttribute' && a.name.type === 'JSXIdentifier' && a.name.name === 'style') {
      return a;
    }
  }
  return undefined;
}

function propOf(obj: t.ObjectExpression, name: string): t.ObjectProperty | undefined {
  for (const p of obj.properties) {
    if (p.type !== 'ObjectProperty' || p.computed) continue;
    if (p.key.type === 'Identifier' && p.key.name === name) return p;
    if (p.key.type === 'StringLiteral' && p.key.value === name) return p;
  }
  return undefined;
}

function mergeIntoStyle(
  source: string,
  el: t.JSXOpeningElement,
  props: Array<[string, string]>,
): Edit[] {
  const edits: Edit[] = [];
  const attr = styleAttrOf(el);

  if (!attr) {
    // No style prop: insert one right after the tag name (before other attributes).
    const name = el.name;
    if (name.end == null) throw new BakeError('missing positions');
    const body = props.map(([k, v]) => `${k}: ${v}`).join(', ');
    edits.push({ start: name.end, end: name.end, text: ` style={{ ${body} }}` });
    return edits;
  }

  const v = attr.value;
  if (!v || v.type !== 'JSXExpressionContainer' || v.expression.type !== 'ObjectExpression') {
    throw new BakeError(
      'style is not a plain object literal — needs the agent bake (Tier 2, arrives in M3)',
    );
  }
  const obj = v.expression;
  for (const p of obj.properties) {
    if (p.type === 'SpreadElement') {
      throw new BakeError('style object uses a spread — needs the agent bake (Tier 2, M3)');
    }
  }

  const pending: Array<[string, string]> = [];
  for (const [key, text] of props) {
    const existing = propOf(obj, key);
    if (existing) {
      const val = existing.value;
      if (val.start == null || val.end == null) throw new BakeError('missing positions');
      edits.push({ start: val.start, end: val.end, text });
    } else {
      pending.push([key, text]);
    }
  }

  if (pending.length > 0) {
    if (obj.end == null) throw new BakeError('missing positions');
    const closeIdx = obj.end - 1; // the '}'
    let k = closeIdx - 1;
    while (k >= 0 && /\s/.test(source[k] ?? '')) k--;
    const body = pending.map(([key, text]) => `${key}: ${text}`).join(', ');
    const isEmptyObj = source[k] === '{';
    const insertion = isEmptyObj ? ` ${body} ` : source[k] === ',' ? ` ${body}` : `, ${body}`;
    edits.push({ start: k + 1, end: k + 1, text: insertion });
  }
  return edits;
}

function replaceTextChild(source: string, el: t.JSXOpeningElement, text: string): Edit {
  // The opening element's parent JSXElement holds the children; find it by re-walk.
  // Cheaper: scan from el.end to the matching close — instead we require the caller
  // to pass the element map and we search children via a second parse walk. To keep
  // this simple and safe: locate the enclosing JSXElement by parsing again.
  const ast = parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'] });
  let found: t.JSXElement | null = null;
  const seen = new Set<t.Node>();
  const visit = (node: unknown): void => {
    if (!node || typeof node !== 'object' || found) return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    const n = node as t.Node & Record<string, unknown>;
    if (typeof n.type !== 'string' || seen.has(n)) return;
    seen.add(n);
    if (n.type === 'JSXElement') {
      const je = n as t.JSXElement;
      if (je.openingElement.start === el.start) {
        found = je;
        return;
      }
    }
    for (const key of Object.keys(n)) {
      if (key === 'loc') continue;
      visit(n[key]);
    }
  };
  visit(ast.program);

  const je = found as t.JSXElement | null;
  if (!je) throw new BakeError('text edit: element not found (self-closing?)');
  // Meaningful children = everything except whitespace-only JSXText.
  const meaningful = je.children.filter(
    (c) => c.type !== 'JSXText' || c.value.trim().length > 0,
  );
  const only = meaningful[0];
  if (meaningful.length !== 1 || !only || only.type !== 'JSXText') {
    throw new BakeError('text edit: element must have exactly one text child (Tier 2 otherwise)');
  }
  const child = only;
  if (child.start == null || child.end == null) throw new BakeError('missing positions');
  // Safe for any content: emit as a JSX expression string literal.
  return { start: child.start, end: child.end, text: `{${JSON.stringify(text)}}` };
}

export interface BakeTargetResult {
  key: string;
  baked: boolean;
  reason?: string;
}

/**
 * Bake all overrides for one file. Applies what Tier 1 can, reports per-target
 * results; refused targets stay staged. Throws only on unreadable/unparsable files.
 */
export function bakeFile(
  absFile: string,
  entries: OverrideEntry[],
): { source: string; results: BakeTargetResult[]; bakedKeys: string[] } {
  const original = readFileSync(absFile, 'utf8');
  let working = original;
  const results: BakeTargetResult[] = [];
  const bakedKeys: string[] = [];

  // One target at a time, re-parsing between targets — positions stay valid and a
  // refused target cannot poison the others.
  for (const entry of entries) {
    const key = targetKey(entry.target);
    try {
      const elements = findElements(working);
      const el = elements.get(`${entry.target.line}:${entry.target.col}`);
      if (!el) {
        throw new BakeError(
          'element not found at recorded position — the file changed; re-select and retry',
        );
      }
      if (
        entry.target.tag &&
        el.name.type === 'JSXIdentifier' &&
        el.name.name.toLowerCase() !== entry.target.tag.toLowerCase()
      ) {
        throw new BakeError(
          `stale position: expected <${entry.target.tag}> but found <${el.name.name}> — re-select and retry`,
        );
      }
      const edits: Edit[] = [];
      const styleProps = stylePropsFor(entry.patch);
      if (styleProps.length > 0) edits.push(...mergeIntoStyle(working, el, styleProps));
      if (entry.patch.text != null) edits.push(replaceTextChild(working, el, entry.patch.text));
      if (edits.length === 0) {
        results.push({ key, baked: true });
        bakedKeys.push(key);
        continue;
      }
      edits.sort((a, b) => b.start - a.start);
      let next = working;
      for (const e of edits) next = next.slice(0, e.start) + e.text + next.slice(e.end);
      // Validate: must still parse.
      parse(next, { sourceType: 'module', plugins: ['typescript', 'jsx'] });
      working = next;
      results.push({ key, baked: true });
      bakedKeys.push(key);
    } catch (err) {
      results.push({
        key,
        baked: false,
        reason: err instanceof BakeError ? err.message : String(err),
      });
    }
  }

  return { source: working, results, bakedKeys };
}
