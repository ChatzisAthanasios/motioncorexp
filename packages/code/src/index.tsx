// @motioncore/code — animated code (SPEC-EDITORIAL §B.5). <Code> reveals code
// line-by-line or character-by-character (typewriter + block cursor); <CodeDiff>
// morphs a before→after diff at token granularity — matched tokens slide from their
// old (row, column) to their new one, the shiki-magic-move look — with whole-line
// crossfade as an escape hatch. Both support `focus` line-range dimming. Premium
// dark theme by default.
//
// Determinism: Shiki tokenization is pure (code+lang+theme → tokens). The highlighter
// load is async, so it is gated behind delayRender with the layout-effect-arm /
// passive-effect-release pattern (a fresh render context can't capture unhighlighted
// frames). All motion is translate/opacity/color only — never scale() on text (§11).
// Token x-positions are computed arithmetically (column × 1ch — monospace flow, no DOM
// measurement, no getBoundingClientRect), so any chunk can evaluate any frame. Tabs are
// normalized to two spaces and ligatures are disabled so 1 char = 1 cell holds. The
// cursor blink is derived from the frame number. Uses Shiki's JS regex engine so there
// is no wasm to fetch in the headless render, and it degrades to plain monospace if
// highlighting fails (never hangs the render).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useCurrentFrame, delayRender, continueRender, isRendering } from '@motioncore/core';
import { createHighlighter, type Highlighter } from 'shiki';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';

export type ThemedLine = Array<{ content: string; color?: string }>;

/** 1-based inclusive line range(s): `[2, 4]` or `[[1, 1], [5, 8]]`. */
export type CodeFocus = [number, number] | Array<[number, number]>;

const DEFAULT_THEME = 'vitesse-dark';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';
const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
const easeOut = (t: number): number => 1 - Math.pow(1 - t, 3);

/** Half-period of the post-typing cursor blink, in frames. */
const CURSOR_BLINK_FRAMES = 15;
/** Frames the cursor lingers (blinking) after the last character, before vanishing. */
const CURSOR_LINGER_FRAMES = 30;

interface HLEntry {
  hl?: Highlighter;
  promise: Promise<Highlighter>;
}
function hlCache(): Map<string, HLEntry> {
  const g = globalThis as Record<string, unknown>;
  const k = '__motioncore_shiki__';
  if (!g[k]) g[k] = new Map<string, HLEntry>();
  return g[k] as Map<string, HLEntry>;
}

function getHighlighter(lang: string, theme: string): HLEntry {
  const key = `${lang}|${theme}`;
  const cache = hlCache();
  const hit = cache.get(key);
  if (hit) return hit;
  const promise = createHighlighter({ themes: [theme], langs: [lang], engine: createJavaScriptRegexEngine() });
  const entry: HLEntry = { promise };
  promise.then((hl) => (entry.hl = hl)).catch(() => undefined);
  cache.set(key, entry);
  return entry;
}

/** Tokenize code into themed lines, gated behind delayRender until the highlighter loads. */
function useThemedLines(code: string, lang: string, theme: string): { lines: ThemedLine[]; bg: string } | null {
  const [ready, setReady] = useState(false);
  const handleRef = useRef<number | undefined>(undefined);

  useLayoutEffect(() => {
    const entry = getHighlighter(lang, theme);
    if (entry.hl) {
      setReady(true);
      return;
    }
    if (isRendering()) handleRef.current = delayRender(`shiki: ${lang}/${theme}`, { timeoutInMilliseconds: 30_000 });
    let cancelled = false;
    entry.promise.then(() => !cancelled && setReady(true)).catch(() => !cancelled && setReady(true));
    return () => {
      cancelled = true;
    };
  }, [lang, theme]);

  useEffect(() => {
    if (ready && handleRef.current !== undefined) {
      continueRender(handleRef.current);
      handleRef.current = undefined;
    }
  });

  return useMemo(() => {
    const entry = hlCache().get(`${lang}|${theme}`);
    if (!ready || !entry?.hl) {
      // Degrade: plain monospace lines, no colors.
      return { lines: code.split('\n').map((l) => [{ content: l }]), bg: '#0b0f17' };
    }
    try {
      // tokenizeTimeLimit: 0 disables vscode-textmate's 500ms wall-clock cutoff (shiki's
      // default), which on a cold first tokenization can emit coarser tokens than a warmed
      // context — the token stream must be a pure function of (code, lang, theme), or token
      // geometry/colors would differ across chunk boundaries (SPEC §3.5).
      const res = entry.hl.codeToTokens(code, { lang: lang as never, theme: theme as never, tokenizeTimeLimit: 0 });
      const lines: ThemedLine[] = res.tokens.map((line) => line.map((t) => ({ content: t.content, color: t.color })));
      return { lines, bg: res.bg ?? '#0b0f17' };
    } catch {
      return { lines: code.split('\n').map((l) => [{ content: l }]), bg: '#0b0f17' };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, lang, theme, ready]);
}

/**
 * Slice a themed line to its first `count` characters, preserving token colors.
 * Pure string slicing — powers `revealBy="char"` without per-character spans.
 */
export function sliceThemedLine(line: ThemedLine, count: number): ThemedLine {
  if (count <= 0) return [];
  const out: ThemedLine = [];
  let used = 0;
  for (const t of line) {
    if (used >= count) break;
    const take = Math.min(t.content.length, count - used);
    out.push(take === t.content.length ? t : { ...t, content: t.content.slice(0, take) });
    used += take;
  }
  return out;
}

function renderLine(line: ThemedLine, key: number | string, style: CSSProperties, trailing?: ReactNode): JSX.Element {
  return (
    <div key={key} style={{ whiteSpace: 'pre', minHeight: '1.5em', ...style }}>
      {line.length === 0 && trailing === undefined
        ? ' '
        : line.map((tok, i) => <span key={i} style={{ color: tok.color }}>{tok.content}</span>)}
      {trailing}
    </div>
  );
}

const containerStyle = (bg: string, fontSize: number): CSSProperties => ({
  fontFamily: MONO,
  fontSize,
  lineHeight: 1.5,
  // A ligating font would merge glyph cells and break the column × 1ch token math.
  fontVariantLigatures: 'none',
  background: bg,
  color: '#e6e6e6',
  padding: '28px 32px',
  borderRadius: 16,
  boxShadow: '0 24px 60px rgba(0,0,0,0.4)',
  overflow: 'hidden',
});

/** `undefined`/empty → null (no focus); single range → wrapped; range list passed through. */
function normalizeFocus(f: CodeFocus | undefined): Array<[number, number]> | null {
  if (!f || f.length === 0) return null;
  return Array.isArray(f[0]) ? (f as Array<[number, number]>) : [f as [number, number]];
}

/** Opacity multiplier for a 1-based line number under the focus ramp (1 = no dim). */
function focusDim(lineNo: number, ranges: Array<[number, number]> | null, ramp: number, dimOpacity: number): number {
  if (!ranges || ranges.some(([s, e]) => lineNo >= s && lineNo <= e)) return 1;
  return 1 - (1 - dimOpacity) * ramp;
}

export interface CodeProps {
  children?: string;
  code?: string;
  lang?: string;
  theme?: string;
  /** Frame the reveal starts. Default 0. */
  at?: number;
  /** Frames between successive line reveals (`revealBy="line"` only). Default 3. */
  stagger?: number;
  /** Frames each line takes to settle (`revealBy="line"` only). Default 8. */
  revealInFrames?: number;
  /** 'line' reveals line-by-line, 'char' types character-by-character, 'none' shows all at once. Default 'line'. */
  revealBy?: 'line' | 'char' | 'none';
  /** Characters typed per frame for `revealBy="char"` (newlines count as one character). Default 1.5. */
  charsPerFrame?: number;
  /** Block cursor for `revealBy="char"`: solid while typing, blinks after the last character, vanishes ~30 frames later. Default true. */
  cursor?: boolean;
  /** 1-based inclusive line range(s) kept at full opacity; every other line dims to `dimOpacity`. */
  focus?: CodeFocus;
  /** Frame the focus dim ramps in. Default = `at`. */
  focusAt?: number;
  /** Frames the focus dim takes to settle. Default 8. */
  focusInFrames?: number;
  /** Opacity non-focused lines settle at. Default 0.3. */
  dimOpacity?: number;
  /** Font size in px. Default 26. */
  fontSize?: number;
  style?: CSSProperties;
}

/**
 * Syntax-highlighted code that reveals line-by-line or types on character-by-character
 * (SPEC-EDITORIAL §B.5), with optional focus line-range dimming. All motion is
 * opacity + translate + string slicing — frame-pure and chunk-safe.
 *
 * Tabs are normalized to two spaces (monospace column math assumes 1 char = 1 cell;
 * CJK/emoji double-width glyphs are unsupported).
 *
 * @example <Code lang="tsx" at={cue('step-1')}>{step1}</Code>
 * @example <Code lang="ts" revealBy="char" charsPerFrame={2}>{snippet}</Code>
 * @example <Code focus={[2, 4]} focusAt={cue('zoom')}>{step1}</Code>
 */
export function Code({
  children,
  code,
  lang = 'tsx',
  theme = DEFAULT_THEME,
  at = 0,
  stagger = 3,
  revealInFrames = 8,
  revealBy = 'line',
  charsPerFrame = 1.5,
  cursor = true,
  focus,
  focusAt = at,
  focusInFrames = 8,
  dimOpacity = 0.3,
  fontSize = 26,
  style,
}: CodeProps) {
  if (dimOpacity < 0 || dimOpacity > 1) throw new Error('Code: `dimOpacity` must be within [0, 1].');
  if (revealBy === 'char' && charsPerFrame <= 0) throw new Error('Code: `charsPerFrame` must be > 0.');
  const frame = useCurrentFrame();
  const src = (code ?? children ?? '').replace(/\n$/, '').replace(/\t/g, '  ');
  const data = useThemedLines(src, lang, theme);
  const lines = data?.lines ?? [];

  const ranges = normalizeFocus(focus);
  const dimRamp = ranges ? easeOut(clamp01((frame - focusAt) / Math.max(1, focusInFrames))) : 0;

  let body: JSX.Element[];
  if (revealBy === 'char') {
    // Global typed-character head over the concatenated source; newlines count as 1.
    const lens = lines.map((l) => l.reduce((n, t) => n + t.content.length, 0));
    const offsets: number[] = [];
    let acc = 0;
    for (const len of lens) {
      offsets.push(acc);
      acc += len + 1;
    }
    const totalChars = Math.max(0, acc - 1);
    const head = Math.max(0, Math.floor((frame - at) * charsPerFrame));
    const doneAt = at + Math.ceil(totalChars / charsPerFrame);
    let cursorIdx = 0;
    for (let i = 0; i < offsets.length; i++) if (head >= offsets[i]!) cursorIdx = i;
    const typing = head < totalChars;
    const showCursor = cursor && frame >= at && frame < doneAt + CURSOR_LINGER_FRAMES;
    const blinkOn = typing || Math.floor(Math.max(0, frame - doneAt) / CURSOR_BLINK_FRAMES) % 2 === 0;
    body = lines.map((line, i) => {
      const visible = Math.min(lens[i]!, Math.max(0, head - offsets[i]!));
      const sliced = visible >= lens[i]! ? line : sliceThemedLine(line, visible);
      const trailing =
        showCursor && i === cursorIdx ? (
          <span
            aria-hidden
            style={{
              display: 'inline-block',
              width: '1ch',
              height: '1.2em',
              verticalAlign: 'text-bottom',
              background: '#e6e6e6',
              opacity: blinkOn ? 1 : 0,
            }}
          />
        ) : undefined;
      return renderLine(sliced, i, { opacity: focusDim(i + 1, ranges, dimRamp, dimOpacity) }, trailing);
    });
  } else {
    body = lines.map((line, i) => {
      const p = revealBy === 'none' ? 1 : easeOut(clamp01((frame - at - i * stagger) / revealInFrames));
      return renderLine(line, i, {
        opacity: p * focusDim(i + 1, ranges, dimRamp, dimOpacity),
        transform: `translateY(${((1 - p) * 10).toFixed(2)}px)`,
      });
    });
  }

  return <div style={{ ...containerStyle(data?.bg ?? '#0b0f17', fontSize), ...style }}>{body}</div>;
}

interface LcsOp {
  type: 'same' | 'add' | 'del';
  ai?: number;
  bi?: number;
}

/** Longest-common-subsequence alignment of two arrays under a custom equality. */
function lcsOps<T>(a: readonly T[], b: readonly T[], eq: (x: T, y: T) => boolean): LcsOp[] {
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i]![j] = eq(a[i]!, b[j]!) ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  const ops: LcsOp[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (eq(a[i]!, b[j]!)) {
      ops.push({ type: 'same', ai: i, bi: j });
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      ops.push({ type: 'del', ai: i });
      i++;
    } else {
      ops.push({ type: 'add', bi: j });
      j++;
    }
  }
  while (i < n) ops.push({ type: 'del', ai: i++ });
  while (j < m) ops.push({ type: 'add', bi: j++ });
  return ops;
}

interface DiffLineItem {
  kind: 'line';
  key: string;
  line: ThemedLine;
  type: 'same' | 'add' | 'del';
  fromRow: number;
  toRow: number;
  afterLineNo: number;
}
interface DiffTokenItem {
  kind: 'token';
  key: string;
  content: string;
  color?: string;
  type: 'same' | 'add' | 'del';
  fromRow: number;
  toRow: number;
  fromCol: number;
  toCol: number;
  afterLineNo: number;
}
type DiffItem = DiffLineItem | DiffTokenItem;

/**
 * Two-pass diff model. Pass 1: line-level LCS gives every line a before-layout row
 * (`fromRow`) and after-layout row (`toRow`) — unchanged lines slide between them.
 * Pass 2 (`granularity="token"`): each maximal run of changed lines is re-diffed as a
 * flattened token stream (equality on token text; the *after* theme color wins for
 * matched tokens), producing per-token (row, col) → (row, col) moves. Columns are
 * prefix sums of token lengths — arithmetic only, no DOM measurement (x = column × 1ch).
 * `afterLineNo` is the 1-based after-side line number used by `focus`; deleted content
 * adopts the adjacent after-side line.
 */
function buildDiffModel(
  beforeLines: ThemedLine[],
  afterLines: ThemedLine[],
  granularity: 'token' | 'line',
): { items: DiffItem[]; rows: number } {
  const aText = beforeLines.map((l) => l.map((t) => t.content).join(''));
  const bText = afterLines.map((l) => l.map((t) => t.content).join(''));
  const ops = lcsOps(aText, bText, (x, y) => x === y);

  let beforeRow = 0;
  let afterRow = 0;
  const placed = ops.map((op, idx) => {
    const fromRow = op.type === 'add' ? afterRow : beforeRow;
    const toRow = op.type === 'del' ? beforeRow : afterRow;
    const afterLineNo = afterRow + 1; // for 'del' this is the adjacent after-side line
    if (op.type !== 'add') beforeRow++;
    if (op.type !== 'del') afterRow++;
    return { type: op.type, ai: op.ai, bi: op.bi, idx, fromRow, toRow, afterLineNo };
  });
  const rows = Math.max(beforeRow, afterRow);

  const items: DiffItem[] = [];
  const pushLine = (op: (typeof placed)[number]): void => {
    const line = op.type === 'add' ? afterLines[op.bi!]! : beforeLines[op.ai!]!;
    items.push({ kind: 'line', key: `l${op.idx}`, line, type: op.type, fromRow: op.fromRow, toRow: op.toRow, afterLineNo: op.afterLineNo });
  };

  if (granularity === 'line') {
    for (const op of placed) pushLine(op);
    return { items, rows };
  }

  interface Tok {
    content: string;
    color?: string;
    row: number;
    col: number;
    afterLineNo: number;
  }
  const tokensOf = (line: ThemedLine, row: number, afterLineNo: number): Tok[] => {
    const out: Tok[] = [];
    let col = 0;
    for (const t of line) {
      if (t.content.length > 0) out.push({ content: t.content, color: t.color, row, col, afterLineNo });
      col += t.content.length;
    }
    return out;
  };

  let k = 0;
  let blockIdx = 0;
  while (k < placed.length) {
    const op = placed[k]!;
    if (op.type === 'same') {
      // Unchanged lines keep the cheap whole-line slide — bounds the span count.
      pushLine(op);
      k++;
      continue;
    }
    // Maximal changed block: consecutive del/add lines, token-diffed as one stream.
    const block: typeof placed = [];
    while (k < placed.length && placed[k]!.type !== 'same') block.push(placed[k++]!);
    const beforeToks = block.flatMap((o) => (o.type === 'del' ? tokensOf(beforeLines[o.ai!]!, o.fromRow, o.afterLineNo) : []));
    const afterToks = block.flatMap((o) => (o.type === 'add' ? tokensOf(afterLines[o.bi!]!, o.toRow, o.afterLineNo) : []));
    const tokOps = lcsOps(beforeToks, afterToks, (x, y) => x.content === y.content);
    tokOps.forEach((t, ti) => {
      const key = `b${blockIdx}t${ti}`;
      if (t.type === 'same') {
        const from = beforeToks[t.ai!]!;
        const to = afterToks[t.bi!]!;
        items.push({ kind: 'token', key, content: to.content, color: to.color, type: 'same', fromRow: from.row, toRow: to.row, fromCol: from.col, toCol: to.col, afterLineNo: to.afterLineNo });
      } else if (t.type === 'del') {
        const from = beforeToks[t.ai!]!;
        items.push({ kind: 'token', key, content: from.content, color: from.color, type: 'del', fromRow: from.row, toRow: from.row, fromCol: from.col, toCol: from.col, afterLineNo: from.afterLineNo });
      } else {
        const to = afterToks[t.bi!]!;
        items.push({ kind: 'token', key, content: to.content, color: to.color, type: 'add', fromRow: to.row, toRow: to.row, fromCol: to.col, toCol: to.col, afterLineNo: to.afterLineNo });
      }
    });
    blockIdx++;
  }
  return { items, rows };
}

export interface CodeDiffProps {
  before: string;
  after: string;
  lang?: string;
  theme?: string;
  /** Frame the morph starts. Default 0. */
  at?: number;
  /** Frames the morph takes. Default 24. */
  durationInFrames?: number;
  /** 'token' slides matched tokens within changed lines (magic-move); 'line' crossfades whole lines. Default 'token'. */
  granularity?: 'token' | 'line';
  /** 1-based inclusive AFTER-side line range(s) kept at full opacity; other lines dim to `dimOpacity`. Deleted lines adopt the adjacent after-side line. */
  focus?: CodeFocus;
  /** Frame the focus dim ramps in. Default = `at`. */
  focusAt?: number;
  /** Frames the focus dim takes to settle. Default 8. */
  focusInFrames?: number;
  /** Opacity non-focused lines settle at. Default 0.3. */
  dimOpacity?: number;
  /** Font size in px. Default 26. */
  fontSize?: number;
  style?: CSSProperties;
}

/**
 * Morph a before→after code change (SPEC-EDITORIAL §B.5): a deterministic, frame-driven
 * "magic move" with Shiki token colors. At the default `granularity="token"`, tokens
 * that survive the edit slide from their old (row, column) to their new one — even
 * across intra-line edits — while removed tokens fade out in place and added tokens
 * fade in; unchanged lines slide as whole lines. Token x-positions are pure column
 * arithmetic in `ch` units (monospace; no DOM measurement). `granularity="line"` keeps
 * the classic whole-line crossfade.
 *
 * Tabs are normalized to two spaces (column math assumes 1 char = 1 cell; CJK/emoji
 * double-width glyphs are unsupported).
 *
 * @example <CodeDiff lang="tsx" before={step1} after={step2} at={cue('change')} />
 * @example <CodeDiff before={a} after={b} focus={[2, 3]} focusAt={cue('zoom')} />
 */
export function CodeDiff({
  before,
  after,
  lang = 'tsx',
  theme = DEFAULT_THEME,
  at = 0,
  durationInFrames = 24,
  granularity = 'token',
  focus,
  focusAt = at,
  focusInFrames = 8,
  dimOpacity = 0.3,
  fontSize = 26,
  style,
}: CodeDiffProps) {
  if (dimOpacity < 0 || dimOpacity > 1) throw new Error('CodeDiff: `dimOpacity` must be within [0, 1].');
  const frame = useCurrentFrame();
  const beforeData = useThemedLines(before.replace(/\n$/, '').replace(/\t/g, '  '), lang, theme);
  const afterData = useThemedLines(after.replace(/\n$/, '').replace(/\t/g, '  '), lang, theme);
  const p = easeOut(clamp01((frame - at) / Math.max(1, durationInFrames)));

  const beforeLines = beforeData?.lines ?? [];
  const afterLines = afterData?.lines ?? [];
  // Keyed on the themed-line data identity (changes exactly when code/lang/theme/ready
  // change) so token colors refresh once the highlighter resolves.
  const model = useMemo(
    () => buildDiffModel(beforeLines, afterLines, granularity),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [beforeData, afterData, granularity],
  );

  const ranges = normalizeFocus(focus);
  const dimRamp = ranges ? easeOut(clamp01((frame - focusAt) / Math.max(1, focusInFrames))) : 0;

  const lineH = fontSize * 1.5;
  return (
    <div style={{ ...containerStyle(afterData?.bg ?? '#0b0f17', fontSize), position: 'relative', height: model.rows * lineH + 56, ...style }}>
      <div style={{ position: 'relative' }}>
        {model.items.map((it) => {
          const fade = it.type === 'del' ? 1 - p : it.type === 'add' ? p : 1;
          const opacity = fade * focusDim(it.afterLineNo, ranges, dimRamp, dimOpacity);
          const y = (it.fromRow + (it.toRow - it.fromRow) * p) * lineH;
          if (it.kind === 'line') {
            return renderLine(it.line, it.key, {
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              transform: `translateY(${y.toFixed(2)}px)`,
              opacity,
            });
          }
          // Token span: x in ch resolves against the inherited monospace font — the
          // "x = column × ch" idiom; translate/opacity/color only (chunk-safe on text).
          const x = it.fromCol + (it.toCol - it.fromCol) * p;
          return (
            <span
              key={it.key}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                whiteSpace: 'pre',
                color: it.color,
                opacity,
                transform: `translate(${x.toFixed(3)}ch, ${y.toFixed(2)}px)`,
              }}
            >
              {it.content}
            </span>
          );
        })}
      </div>
    </div>
  );
}
