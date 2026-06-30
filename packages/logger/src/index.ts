/**
 * A minimal leveled logger for Motioncore's Node-side packages (renderer, encoder,
 * cli) — structured diagnostics that production renders need (SPEC §15 Phase 4),
 * without pulling in a logging framework.
 *
 * - Levels: silent < error < warn < info < debug.
 * - Writes to stderr so it never corrupts piped stdout (e.g. the CLI's progress line).
 * - Pretty by default; set MOTIONCORE_LOG_JSON=1 for one JSON object per line (CI/ingest).
 * - Level resolves from an explicit option, else MOTIONCORE_LOG, else 'info'.
 * - `meta` is a structured bag appended to each line — prefer it over string-concat.
 */
export type LogLevel = 'silent' | 'error' | 'warn' | 'info' | 'debug';

const ORDER: Record<LogLevel, number> = { silent: 0, error: 1, warn: 2, info: 3, debug: 4 };
const LEVELS = Object.keys(ORDER) as LogLevel[];

export interface Logger {
  error(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  debug(message: string, meta?: Record<string, unknown>): void;
  /** A sub-logger that prefixes `name` (e.g. logger.child('renderer')). */
  child(name: string): Logger;
  readonly level: LogLevel;
}

export interface LoggerOptions {
  /** Explicit minimum level. Falls back to MOTIONCORE_LOG, then 'info'. */
  level?: LogLevel;
  /** Scope name shown on each line. */
  name?: string;
  /** Emit one JSON object per line. Falls back to MOTIONCORE_LOG_JSON=1. */
  json?: boolean;
  /** Sink for finished lines (newline-terminated). Default: process.stderr.write. */
  write?: (line: string) => void;
}

const isLogLevel = (v: string | undefined): v is LogLevel => !!v && (LEVELS as string[]).includes(v);

/** Resolve the effective level: explicit → MOTIONCORE_LOG → 'info'. */
export function resolveLevel(explicit?: LogLevel): LogLevel {
  if (explicit) return explicit;
  const env = typeof process !== 'undefined' ? process.env.MOTIONCORE_LOG : undefined;
  return isLogLevel(env) ? env : 'info';
}

const COLORS: Record<LogLevel, string> = { silent: '', error: '\x1b[31m', warn: '\x1b[33m', info: '\x1b[36m', debug: '\x1b[90m' };
const RESET = '\x1b[0m';

function useColor(): boolean {
  if (typeof process === 'undefined') return false;
  if (process.env.NO_COLOR) return false;
  return Boolean(process.stderr && process.stderr.isTTY);
}

export function createLogger(opts: LoggerOptions = {}): Logger {
  const level = resolveLevel(opts.level);
  const threshold = ORDER[level];
  const name = opts.name;
  const json = opts.json ?? (typeof process !== 'undefined' && process.env.MOTIONCORE_LOG_JSON === '1');
  const write = opts.write ?? ((line: string) => void process.stderr.write(line));
  const color = !json && useColor();

  const emit = (lvl: LogLevel, message: string, meta?: Record<string, unknown>): void => {
    if (ORDER[lvl] > threshold || threshold === 0) return;
    const time = new Date().toISOString();
    if (json) {
      write(JSON.stringify({ time, level: lvl, name, message, ...(meta ?? {}) }) + '\n');
      return;
    }
    const tag = color ? `${COLORS[lvl]}${lvl.toUpperCase()}${RESET}` : lvl.toUpperCase();
    const scope = name ? ` ${name}:` : '';
    const metaStr = meta && Object.keys(meta).length ? ` ${formatMeta(meta)}` : '';
    write(`${time} ${tag}${scope} ${message}${metaStr}\n`);
  };

  return {
    level,
    error: (m, meta) => emit('error', m, meta),
    warn: (m, meta) => emit('warn', m, meta),
    info: (m, meta) => emit('info', m, meta),
    debug: (m, meta) => emit('debug', m, meta),
    child: (childName) =>
      createLogger({ ...opts, level, name: name ? `${name}:${childName}` : childName }),
  };
}

function formatMeta(meta: Record<string, unknown>): string {
  return Object.entries(meta)
    .map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`)
    .join(' ');
}

/** A logger that drops everything — handy as a default when a caller passes none. */
export const silentLogger: Logger = createLogger({ level: 'silent', write: () => {} });
