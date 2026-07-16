/**
 * postMessage protocol between the editor shell and the preview iframe
 * (SPEC-EDITOR §4.1). Same-origin only; every handler checks e.origin.
 */

export interface CompMeta {
  id: string;
  fps: number;
  width: number;
  height: number;
  durationInFrames: number;
}

import type { ElementTarget, OverrideEntry, OverridePatch } from './overrides';

/** Shell → preview. */
export type ToPreview =
  | { type: 'mc:frame'; frame: number }
  | { type: 'mc:show'; id: string }
  | { type: 'mc:overrides'; overrides: OverrideEntry[] }
  | { type: 'mc:nudge'; dx: number; dy: number }
  | { type: 'mc:clear-selection' };

/** Info the probe reports about the selected element (SPEC-EDITOR §D2). */
export interface SelectedElementInfo {
  target: ElementTarget;
  tag: string;
  isText: boolean;
  text: string | null;
  /** Current staged patch for this target (empty object when none). */
  patch: OverridePatch;
}

/** Preview → shell. */
export type ToShell =
  | { type: 'mc:ready'; comps: CompMeta[] }
  | { type: 'mc:meta'; comp: CompMeta }
  | { type: 'mc:selected'; info: SelectedElementInfo | null }
  | { type: 'mc:override-commit'; target: ElementTarget; patch: OverridePatch }
  | {
      type: 'mc:key';
      key: string;
      shiftKey: boolean;
      ctrlKey: boolean;
      metaKey: boolean;
      altKey: boolean;
    };

/* ── editor protocol (WS /__mc/ws, SPEC-EDITOR §5) ─────────────────────────── */

export type TimelineOp =
  | { kind: 'reorder'; from: number; to: number }
  | { kind: 'trim'; index: number; durationInFrames: number }
  | { kind: 'duplicate'; index: number }
  | { kind: 'delete'; index: number }
  /** Undo-only inverse of delete: re-insert the exact removed element text. */
  | { kind: 'insertRaw'; index: number; raw: string }
  | {
      kind: 'setTransition';
      index: number;
      transition: { type: string; durationInFrames: number } | null;
    };

export interface SceneWire {
  id: string;
  title: string;
  componentName: string;
  /** Component's defining file relative to the project root — the AI edit boundary. */
  file: string | null;
  durationInFrames: number;
  transition: { type: string; durationInFrames: number } | null;
}

export interface ManifestWire {
  /** Normalized absolute path of the manifest file. */
  file: string;
  /** Content hash — ops carry it as baseRev; a mismatch means the file drifted. */
  rev: string;
  compositionId: string | null;
  mode: 'convention' | 'view-only';
  reason?: string;
  scenes: SceneWire[];
}

/* ── agent (SPEC-EDITOR §F) ────────────────────────────────────────────────── */

export interface AgentEventWire {
  type: 'agent.event';
  runId: string;
  kind: 'init' | 'text' | 'tool_use' | 'tool_result' | 'error';
  text?: string;
  tool?: string;
}

export interface AgentResultWire {
  type: 'agent.result';
  runId: string;
  ok: boolean;
  error?: string;
  costUsd?: number;
  numTurns?: number;
  durationMs?: number;
  checkpointId: string;
  /** Per-file before/after for the diff card (only files that changed). */
  diff: Array<{ file: string; before: string; after: string }>;
  /** Post-run gate: files that no longer parse (agent left the build broken). */
  parseErrors: string[];
}

/* ── render jobs (SPEC-EDITOR §G4) ─────────────────────────────────────────── */

export interface RenderJobWire {
  id: string;
  compositionId: string;
  out: string;
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
  progress: { frame: number; total: number } | null;
  error?: string;
  startedAt: string;
}

export type WsClientMsg =
  | { id: number; type: 'manifest.get' }
  | { id: number; type: 'timeline.op'; file: string; baseRev: string; op: TimelineOp }
  | { id: number; type: 'override.get' }
  | { id: number; type: 'override.set'; target: ElementTarget; patch: OverridePatch }
  | { id: number; type: 'override.clear'; target: ElementTarget }
  | { id: number; type: 'bake.run'; file?: string }
  | { id: number; type: 'agent.prompt'; compId: string; scope: 'scene' | 'video'; sceneId?: string; prompt: string }
  | { id: number; type: 'agent.interrupt'; runId: string }
  | { id: number; type: 'agent.revert'; checkpointId: string }
  | { id: number; type: 'job.start'; compId: string }
  | { id: number; type: 'job.cancel'; jobId: string }
  | { id: number; type: 'job.retry'; jobId: string }
  | { id: number; type: 'job.reveal'; jobId: string }
  | { id: number; type: 'job.get' }
  | { id: number; type: 'still.check'; compId: string; frame: number }
  | { type: 'ping'; t?: number };

export type WsServerMsg =
  | { type: 'hello'; protocol: number; entry: string; projectRoot: string }
  | { type: 'pong'; t?: number }
  | { id?: number; type: 'manifest.state'; manifests: ManifestWire[] }
  | { id?: number; type: 'override.state'; overrides: OverrideEntry[] }
  | {
      id: number;
      type: 'bake.result';
      ok: boolean;
      files?: Array<{ file: string; baked: number }>;
      error?: string;
    }
  | {
      id: number;
      type: 'op.result';
      ok: boolean;
      inverse?: TimelineOp;
      rev?: string;
      error?: string;
    }
  | { id: number; type: 'agent.started'; ok: boolean; runId?: string; error?: string }
  | AgentEventWire
  | AgentResultWire
  | { id?: number; type: 'job.state'; jobs: RenderJobWire[] }
  | { id: number; type: 'still.result'; ok: boolean; url?: string; error?: string };
