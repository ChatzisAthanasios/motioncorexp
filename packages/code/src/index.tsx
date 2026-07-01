// @motioncore/code — animated code (SPEC-EDITORIAL §B.5). <Code> reveals code
// line-by-line; <CodeDiff> morphs a before→after diff (Shiki token colors, frame-driven
// positions/fades). Premium dark theme by default.
//
// Determinism: Shiki tokenization is pure (code+lang+theme → tokens). The highlighter
// load is async, so it is gated behind delayRender with the layout-effect-arm /
// passive-effect-release pattern (a fresh render context can't capture unhighlighted
// frames). Reveal uses opacity + translateY only — never scale() on text (§11). Uses
// Shiki's JS regex engine so there is no wasm to fetch in the headless render, and it
// degrades to plain monospace if highlighting fails (never hangs the render).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useCurrentFrame, useVideoConfig, delayRender, continueRender, isRendering } from '@motioncore/core';
import { createHighlighter, type Highlighter } from 'shiki';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';

export type ThemedLine = Array<{ content: string; color?: string }>;

const DEFAULT_THEME = 'vitesse-dark';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';
const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
const easeOut = (t: number): number => 1 - Math.pow(1 - t, 3);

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
      const res = entry.hl.codeToTokens(code, { lang: lang as never, theme: theme as never });
      const lines: ThemedLine[] = res.tokens.map((line) => line.map((t) => ({ content: t.content, color: t.color })));
      return { lines, bg: res.bg ?? '#0b0f17' };
    } catch {
      return { lines: code.split('\n').map((l) => [{ content: l }]), bg: '#0b0f17' };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, lang, theme, ready]);
}

function renderLine(line: ThemedLine, key: number, style: CSSProperties): JSX.Element {
  return (
    <div key={key} style={{ whiteSpace: 'pre', minHeight: '1.5em', ...style }}>
      {line.length === 0 ? ' ' : line.map((tok, i) => <span key={i} style={{ color: tok.color }}>{tok.content}</span>)}
    </div>
  );
}

const containerStyle = (bg: string, fontSize: number): CSSProperties => ({
  fontFamily: MONO,
  fontSize,
  lineHeight: 1.5,
  background: bg,
  color: '#e6e6e6',
  padding: '28px 32px',
  borderRadius: 16,
  boxShadow: '0 24px 60px rgba(0,0,0,0.4)',
  overflow: 'hidden',
});

export interface CodeProps {
  children?: string;
  code?: string;
  lang?: string;
  theme?: string;
  /** Frame the reveal starts. Default 0. */
  at?: number;
  /** Frames between successive line reveals. Default 3. */
  stagger?: number;
  /** Frames each line takes to settle. Default 8. */
  revealInFrames?: number;
  /** 'line' reveals line-by-line; 'none' shows all at once. Default 'line'. */
  revealBy?: 'line' | 'none';
  fontSize?: number;
  style?: CSSProperties;
}

/**
 * Syntax-highlighted code that reveals line-by-line (SPEC-EDITORIAL §B.5). Each line
 * rises + fades in on the frame; premium dark theme by default.
 *
 * @example <Code lang="tsx" at={cue('step-1')}>{step1}</Code>
 */
export function Code({ children, code, lang = 'tsx', theme = DEFAULT_THEME, at = 0, stagger = 3, revealInFrames = 8, revealBy = 'line', fontSize = 26, style }: CodeProps) {
  const frame = useCurrentFrame();
  const src = (code ?? children ?? '').replace(/\n$/, '');
  const data = useThemedLines(src, lang, theme);
  const lines = data?.lines ?? [];

  return (
    <div style={{ ...containerStyle(data?.bg ?? '#0b0f17', fontSize), ...style }}>
      {lines.map((line, i) => {
        const p = revealBy === 'none' ? 1 : easeOut(clamp01((frame - at - i * stagger) / revealInFrames));
        return renderLine(line, i, { opacity: p, transform: `translateY(${((1 - p) * 10).toFixed(2)}px)` });
      })}
    </div>
  );
}

/** Longest-common-subsequence match of two line arrays → alignment ops. */
function diffLines(a: string[], b: string[]): Array<{ type: 'same' | 'add' | 'del'; ai?: number; bi?: number }> {
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i]![j] = a[i] === b[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  const ops: Array<{ type: 'same' | 'add' | 'del'; ai?: number; bi?: number }> = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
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

export interface CodeDiffProps {
  before: string;
  after: string;
  lang?: string;
  theme?: string;
  at?: number;
  /** Frames the morph takes. Default 24. */
  durationInFrames?: number;
  fontSize?: number;
  style?: CSSProperties;
}

/**
 * Morph a before→after code change (SPEC-EDITORIAL §B.5): removed lines fade out,
 * common lines slide to their new positions, and added lines fade in — a deterministic,
 * frame-driven "magic move" at line granularity, with Shiki token colors.
 *
 * @example <CodeDiff lang="tsx" before={step1} after={step2} at={cue('change')} />
 */
export function CodeDiff({ before, after, lang = 'tsx', theme = DEFAULT_THEME, at = 0, durationInFrames = 24, fontSize = 26, style }: CodeDiffProps) {
  const frame = useCurrentFrame();
  const beforeData = useThemedLines(before.replace(/\n$/, ''), lang, theme);
  const afterData = useThemedLines(after.replace(/\n$/, ''), lang, theme);
  const p = easeOut(clamp01((frame - at) / durationInFrames));

  const beforeLines = beforeData?.lines ?? [];
  const afterLines = afterData?.lines ?? [];
  const aText = beforeLines.map((l) => l.map((t) => t.content).join(''));
  const bText = afterLines.map((l) => l.map((t) => t.content).join(''));
  const ops = useMemo(() => diffLines(aText, bText), [aText.join('\n'), bText.join('\n')]);

  const lineH = fontSize * 1.5;
  // Assign each op a "from" row (before layout) and "to" row (after layout).
  let beforeRow = 0;
  let afterRow = 0;
  const items = ops.map((op, idx) => {
    const fromRow = op.type === 'add' ? afterRow : beforeRow;
    const toRow = op.type === 'del' ? beforeRow : afterRow;
    if (op.type !== 'add') beforeRow++;
    if (op.type !== 'del') afterRow++;
    const y = fromRow * lineH + (toRow - fromRow) * lineH * p;
    const opacity = op.type === 'del' ? 1 - p : op.type === 'add' ? p : 1;
    const line = op.type === 'add' ? afterLines[op.bi!]! : beforeLines[op.ai!]!;
    return { idx, y, opacity, line };
  });
  const rows = Math.max(beforeRow, afterRow);

  return (
    <div style={{ ...containerStyle(afterData?.bg ?? '#0b0f17', fontSize), position: 'relative', height: rows * lineH + 56, ...style }}>
      <div style={{ position: 'relative' }}>
        {items.map((it) =>
          renderLine(it.line, it.idx, { position: 'absolute', top: 0, left: 0, right: 0, transform: `translateY(${it.y.toFixed(2)}px)`, opacity: it.opacity }),
        )}
      </div>
    </div>
  );
}
