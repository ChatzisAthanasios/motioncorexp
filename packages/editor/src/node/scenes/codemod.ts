import { TRANSITION_TYPES } from '../../web/shared/scene-layout';
import type { TimelineOp } from '../../web/shared/messages';
import { parseScenesFile, type ParsedManifest } from './parse';

/**
 * Timeline codemods (SPEC-EDITOR §E2/§10): span-anchored string surgery on the
 * defineScenes array. Only touched bytes change — formatting and comments elsewhere
 * are preserved, so a drag-reorder lands as one clean hunk (M1 acceptance). Every op
 * returns its INVERSE for the unified undo stack, and the result is re-parsed before
 * anyone writes it: an op that would break the convention is refused, never written.
 */

export class CodemodError extends Error {}

export interface CodemodResult {
  source: string;
  inverse: TimelineOp;
}

function sceneTexts(source: string, m: ParsedManifest): string[] {
  return m.scenes.map((s) => source.slice(s.span[0], s.span[1]));
}

function detectSeparator(source: string, m: ParsedManifest): string {
  const a = m.scenes[0];
  const b = m.scenes[1];
  if (a && b) return source.slice(a.span[1], b.span[0]);
  return ',\n  ';
}

/** Rebuild the array interior from element texts, preserving lead/trail trivia. */
function rebuildArray(source: string, m: ParsedManifest, texts: string[]): string {
  const [arrStart, arrEnd] = m.arraySpan;
  const first = m.scenes[0];
  const last = m.scenes[m.scenes.length - 1];
  const leading = first ? source.slice(arrStart, first.span[0]) : '';
  const trailing = last ? source.slice(last.span[1], arrEnd) : '';
  const sep = detectSeparator(source, m);
  const interior =
    texts.length === 0 ? '' : leading + texts.join(sep) + trailing;
  return source.slice(0, arrStart) + interior + source.slice(arrEnd);
}

function requireIndex(m: ParsedManifest, index: number): void {
  if (index < 0 || index >= m.scenes.length) {
    throw new CodemodError(`scene index ${index} out of range (${m.scenes.length} scenes)`);
  }
}

function uniqueId(base: string, taken: Set<string>): string {
  let n = 2;
  let id = `${base}-${n}`;
  while (taken.has(id)) id = `${base}-${++n}`;
  return id;
}

const lastNonWs = (s: string, from: number): number => {
  let i = from;
  while (i >= 0 && /\s/.test(s[i] ?? '')) i--;
  return i;
};

const nextNonWs = (s: string, from: number): number => {
  let i = from;
  while (i < s.length && /\s/.test(s[i] ?? '')) i++;
  return i;
};

function transitionText(tr: { type: string; durationInFrames: number }): string {
  if (!(TRANSITION_TYPES as readonly string[]).includes(tr.type)) {
    throw new CodemodError(`unknown transition type "${tr.type}"`);
  }
  const d = Math.max(1, Math.round(tr.durationInFrames));
  return `transition: { type: '${tr.type}', durationInFrames: ${d} }`;
}

export function applyOp(source: string, m: ParsedManifest, op: TimelineOp): CodemodResult {
  if (m.mode !== 'convention') {
    throw new CodemodError(`manifest is view-only${m.reason ? ` (${m.reason})` : ''}`);
  }

  switch (op.kind) {
    case 'reorder': {
      requireIndex(m, op.from);
      requireIndex(m, op.to);
      const texts = sceneTexts(source, m);
      const [moved] = texts.splice(op.from, 1);
      texts.splice(op.to, 0, moved as string);
      return {
        source: rebuildArray(source, m, texts),
        inverse: { kind: 'reorder', from: op.to, to: op.from },
      };
    }

    case 'trim': {
      requireIndex(m, op.index);
      const scene = m.scenes[op.index]!;
      const next = Math.max(1, Math.round(op.durationInFrames));
      return {
        source:
          source.slice(0, scene.durationSpan[0]) + String(next) + source.slice(scene.durationSpan[1]),
        inverse: { kind: 'trim', index: op.index, durationInFrames: scene.durationInFrames },
      };
    }

    case 'duplicate': {
      requireIndex(m, op.index);
      const scene = m.scenes[op.index]!;
      const text = source.slice(scene.span[0], scene.span[1]);
      const relId: [number, number] = [
        scene.idSpan[0] - scene.span[0],
        scene.idSpan[1] - scene.span[0],
      ];
      const newId = uniqueId(scene.id, new Set(m.scenes.map((s) => s.id)));
      if (/['\\]/.test(newId)) throw new CodemodError(`cannot derive a safe id from "${scene.id}"`);
      const copy = text.slice(0, relId[0]) + `'${newId}'` + text.slice(relId[1]);
      const texts = sceneTexts(source, m);
      texts.splice(op.index + 1, 0, copy);
      return {
        source: rebuildArray(source, m, texts),
        inverse: { kind: 'delete', index: op.index + 1 },
      };
    }

    case 'delete': {
      requireIndex(m, op.index);
      if (m.scenes.length === 1) {
        throw new CodemodError('refusing to delete the last remaining scene');
      }
      const texts = sceneTexts(source, m);
      const [removed] = texts.splice(op.index, 1);
      return {
        source: rebuildArray(source, m, texts),
        inverse: { kind: 'insertRaw', index: op.index, raw: removed as string },
      };
    }

    case 'insertRaw': {
      if (op.index < 0 || op.index > m.scenes.length) {
        throw new CodemodError(`insert index ${op.index} out of range`);
      }
      const texts = sceneTexts(source, m);
      texts.splice(op.index, 0, op.raw);
      return {
        source: rebuildArray(source, m, texts),
        inverse: { kind: 'delete', index: op.index },
      };
    }

    case 'setTransition': {
      requireIndex(m, op.index);
      const scene = m.scenes[op.index]!;
      const inverse: TimelineOp = {
        kind: 'setTransition',
        index: op.index,
        transition: scene.transition,
      };

      if (op.transition === null) {
        if (!scene.transitionPropSpan) return { source, inverse }; // no-op
        let [from, to] = scene.transitionPropSpan;
        const beforeIdx = lastNonWs(source, from - 1);
        if (source[beforeIdx] === ',') {
          from = beforeIdx; // strip the comma that separated this property
        } else {
          const afterIdx = nextNonWs(source, to);
          if (source[afterIdx] === ',') to = afterIdx + 1;
        }
        return { source: source.slice(0, from) + source.slice(to), inverse };
      }

      const txt = transitionText(op.transition);
      if (scene.transitionPropSpan) {
        const [from, to] = scene.transitionPropSpan;
        return { source: source.slice(0, from) + txt + source.slice(to), inverse };
      }
      // Insert before the element's closing brace, respecting a possible trailing comma.
      const closeIdx = scene.span[1] - 1; // the '}'
      const k = lastNonWs(source, closeIdx - 1);
      const insertAt = k + 1;
      const insertion = source[k] === ',' ? ` ${txt}` : `, ${txt}`;
      return {
        source: source.slice(0, insertAt) + insertion + source.slice(insertAt),
        inverse,
      };
    }

    default: {
      const never: never = op;
      throw new CodemodError(`unknown op ${(never as { kind?: string }).kind ?? '?'}`);
    }
  }
}

/**
 * Apply + validate: the mutated source must re-parse as a convention manifest with a
 * sane scene count, or the op is refused (nothing gets written).
 */
export function applyOpChecked(
  source: string,
  m: ParsedManifest,
  op: TimelineOp,
): CodemodResult & { manifest: ParsedManifest } {
  const result = applyOp(source, m, op);
  const reparsed = parseScenesFile(m.file, result.source);
  if (!reparsed || reparsed.mode !== 'convention') {
    throw new CodemodError(
      `op would break the convention${reparsed?.reason ? `: ${reparsed.reason}` : ''}`,
    );
  }
  const expectedDelta = op.kind === 'duplicate' || op.kind === 'insertRaw' ? 1 : op.kind === 'delete' ? -1 : 0;
  if (reparsed.scenes.length !== m.scenes.length + expectedDelta) {
    throw new CodemodError('op produced an unexpected scene count — refused');
  }
  return { ...result, manifest: reparsed };
}
