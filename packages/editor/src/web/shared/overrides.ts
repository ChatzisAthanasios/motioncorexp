/**
 * The override layer (SPEC-EDITOR §D5): staged canvas edits, keyed by the element's
 * ORIGINAL source position (the data-mc-src attribute minted by the tagging plugin)
 * plus an nth-instance index for elements rendered from loops.
 *
 * Live application uses CSS INDIVIDUAL transform properties (`translate`, `rotate`)
 * — they compose with any `transform` the kernel/GSAP owns instead of overwriting it
 * (the §D7 conflict policy). Determinism guardrail (INV-4): there is deliberately NO
 * scale field — resizing text emits fontSize, resizing boxes emits width/height.
 */

export interface ElementTarget {
  /** Project-relative source file, forward slashes (e.g. "src/scenes/hook.tsx"). */
  file: string;
  /** 1-based line / 0-based column of the JSX element's opening tag in the ORIGINAL file. */
  line: number;
  col: number;
  /** Index among DOM elements sharing this source position (elements from .map()). */
  nth: number;
  /** Tag name at mint time — the bake engine refuses a position whose tag no longer
   *  matches (cheap stale-span guard, SPEC-EDITOR risk #2). */
  tag?: string;
}

export interface OverridePatch {
  /** px offset, composed via the CSS `translate` property. */
  translate?: [number, number] | null;
  /** degrees, composed via the CSS `rotate` property. */
  rotate?: number | null;
  width?: number | null;
  height?: number | null;
  fontSize?: number | null;
  opacity?: number | null;
  /** Replacement text content (single-JSXText elements only). */
  text?: string | null;
}

export interface OverrideEntry {
  target: ElementTarget;
  patch: OverridePatch;
  updatedAt: string;
}

export function targetKey(t: ElementTarget): string {
  return `${t.file}:${t.line}:${t.col}:${t.nth}`;
}

export function srcAttr(t: ElementTarget): string {
  return `${t.file}:${t.line}:${t.col}`;
}

/** Parse a data-mc-src attribute value back into (file, line, col). */
export function parseSrcAttr(v: string): { file: string; line: number; col: number } | null {
  const m = /^(.*):(\d+):(\d+)$/.exec(v);
  if (!m) return null;
  return { file: m[1] as string, line: Number(m[2]), col: Number(m[3]) };
}

/** Merge b into a; null values in b DELETE the field (used by inspector clears). */
export function mergePatch(a: OverridePatch, b: OverridePatch): OverridePatch {
  const out: OverridePatch = { ...a };
  for (const [k, v] of Object.entries(b) as Array<[keyof OverridePatch, unknown]>) {
    if (v === null) delete out[k];
    else (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

export function isEmptyPatch(p: OverridePatch): boolean {
  return Object.keys(p).length === 0;
}
