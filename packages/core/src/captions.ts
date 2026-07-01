/**
 * Caption interchange type + pure helpers (SPEC-EDITORIAL §3.3). `core` owns the
 * browser-safe interchange format and the pure transforms; the `@motioncore/captions`
 * package owns the animated components and the Node-only Whisper transcribe step.
 *
 * The shape mirrors the de-facto Whisper/Remotion caption token: per-token start/end
 * in milliseconds, an optional single timestamp (word-level DTW anchor), and an
 * optional confidence — so kinetic text and callouts can sync to speech word-by-word.
 */

export interface Caption {
  /** The token text. Leading whitespace is significant and preserved (see below). */
  text: string;
  /** Token start, in milliseconds from the audio start. */
  startMs: number;
  /** Token end, in milliseconds. */
  endMs: number;
  /** Word-level DTW anchor timestamp (ms), or null if only the span is known. */
  timestampMs: number | null;
  /** Model confidence in [0,1], or null if unknown. */
  confidence: number | null;
}

export interface TikTokToken {
  text: string;
  fromMs: number;
  toMs: number;
}

export interface TikTokPage {
  /** The concatenated text of the page's tokens (whitespace preserved). */
  text: string;
  /** Page start, in milliseconds. */
  startMs: number;
  /** Page duration, in milliseconds. */
  durationMs: number;
  /** The word tokens on this page, each with its own [fromMs,toMs] for active-word styling. */
  tokens: TikTokToken[];
}

export interface CreateTikTokStyleCaptionsOptions {
  captions: Caption[];
  /** Consecutive tokens closer than this (ms) are combined onto one page. */
  combineTokensWithinMilliseconds: number;
}

/**
 * Group word-level captions into "pages" (the TikTok/karaoke unit shown together),
 * combining tokens whose gap is under `combineTokensWithinMilliseconds`. A low value
 * (200–500) yields word-by-word; a high value (1200–2000) yields phrases.
 *
 * Whitespace note (research gotcha): Whisper emits tokens with a *leading* space
 * (" world"). We keep that whitespace on the token so the animated component can
 * render it with `white-space: pre` and words don't jam together — but a page never
 * *starts* with leading whitespace, so the first token of each page is left-trimmed.
 */
export function createTikTokStyleCaptions({
  captions,
  combineTokensWithinMilliseconds,
}: CreateTikTokStyleCaptionsOptions): { pages: TikTokPage[] } {
  const pages: TikTokPage[] = [];
  let current: TikTokToken[] = [];
  let pageStart = 0;
  let lastEnd = 0;

  const flush = (): void => {
    if (current.length === 0) return;
    // Left-trim only the first token so a page never begins with a space.
    const tokens = current.map((t, i) => (i === 0 ? { ...t, text: t.text.replace(/^\s+/, '') } : t));
    const text = tokens.map((t) => t.text).join('');
    const start = tokens[0]!.fromMs;
    const end = tokens[tokens.length - 1]!.toMs;
    pages.push({ text, startMs: start, durationMs: Math.max(0, end - start), tokens });
    current = [];
  };

  for (const c of captions) {
    const token: TikTokToken = { text: c.text, fromMs: c.startMs, toMs: c.endMs };
    if (current.length === 0) {
      pageStart = c.startMs;
      current.push(token);
    } else if (c.startMs - lastEnd <= combineTokensWithinMilliseconds) {
      current.push(token);
    } else {
      flush();
      pageStart = c.startMs;
      current.push(token);
    }
    lastEnd = c.endMs;
    void pageStart;
  }
  flush();

  return { pages };
}

const SRT_TIME = /(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/;

function parseSrtTimestamp(s: string): number | null {
  const m = SRT_TIME.exec(s.trim());
  if (!m) return null;
  const [, hh, mm, ss, ms] = m;
  return Number(hh) * 3_600_000 + Number(mm) * 60_000 + Number(ss) * 1000 + Number(ms);
}

function formatSrtTimestamp(totalMs: number): string {
  const ms = Math.max(0, Math.round(totalMs));
  const hh = Math.floor(ms / 3_600_000);
  const mm = Math.floor((ms % 3_600_000) / 60_000);
  const ss = Math.floor((ms % 60_000) / 1000);
  const rem = ms % 1000;
  const p = (n: number, w = 2): string => String(n).padStart(w, '0');
  return `${p(hh)}:${p(mm)}:${p(ss)},${p(rem, 3)}`;
}

/** Parse SubRip (.srt) text into Caption[]. Cue index lines are ignored. */
export function parseSrt(srt: string): Caption[] {
  const blocks = srt.replace(/\r\n/g, '\n').trim().split(/\n{2,}/);
  const captions: Caption[] = [];
  for (const block of blocks) {
    const lines = block.split('\n');
    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx === -1) continue;
    const [startRaw, endRaw] = lines[timeLineIdx]!.split('-->');
    const startMs = parseSrtTimestamp(startRaw ?? '');
    const endMs = parseSrtTimestamp(endRaw ?? '');
    if (startMs === null || endMs === null) continue;
    const text = lines.slice(timeLineIdx + 1).join('\n').trim();
    if (!text) continue;
    captions.push({ text, startMs, endMs, timestampMs: null, confidence: null });
  }
  return captions;
}

/** Serialize Caption[] to SubRip (.srt) text. */
export function serializeSrt(captions: Caption[]): string {
  return captions
    .map((c, i) => `${i + 1}\n${formatSrtTimestamp(c.startMs)} --> ${formatSrtTimestamp(c.endMs)}\n${c.text}`)
    .join('\n\n')
    .concat('\n');
}
