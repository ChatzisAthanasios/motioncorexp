import path from 'node:path';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import type { ManifestWire, TimelineOp } from '../../web/shared/messages';
import { contentRev, parseScenesFile, type ParsedManifest } from './parse';
import { applyOpChecked, CodemodError } from './codemod';

const norm = (p: string): string => p.replace(/\\/g, '/');

/**
 * Scene-manifest service (SPEC-EDITOR §4.1): scans the project for defineScenes
 * files, holds parsed manifests, and applies timeline ops. All code writes in the
 * editor flow through here, serialized by the caller's single-threaded WS handler,
 * so the user + agent + codemods can never interleave a write (risk #7). Ops carry
 * the client's baseRev; a mismatch means the file changed underneath (external
 * editor, agent) and the op is refused rather than guessed (H4).
 */
export class ScenesService {
  private manifests = new Map<string, ParsedManifest>();

  constructor(private projectRoot: string) {}

  scanAll(): ManifestWire[] {
    this.manifests.clear();
    const srcDir = path.join(this.projectRoot, 'src');
    if (existsSync(srcDir)) {
      let entries: string[] = [];
      try {
        entries = readdirSync(srcDir, { recursive: true }) as string[];
      } catch {
        entries = [];
      }
      for (const rel of entries) {
        if (!/\.(tsx|ts)$/.test(rel)) continue;
        const abs = path.join(srcDir, rel);
        this.scanFile(abs);
      }
    }
    return this.list();
  }

  private scanFile(abs: string): void {
    let text: string;
    try {
      text = readFileSync(abs, 'utf8');
    } catch {
      this.manifests.delete(norm(abs));
      return;
    }
    if (!text.includes('defineScenes(')) {
      this.manifests.delete(norm(abs));
      return;
    }
    const m = parseScenesFile(norm(abs), text, this.projectRoot);
    if (m) this.manifests.set(norm(abs), m);
  }

  list(): ManifestWire[] {
    return [...this.manifests.values()].map((m) => ({
      file: m.file,
      rev: m.rev,
      compositionId: m.compositionId,
      mode: m.mode,
      reason: m.reason,
      scenes: m.scenes.map((s) => ({
        id: s.id,
        title: s.title,
        componentName: s.componentName,
        file: s.sceneFile,
        durationInFrames: s.durationInFrames,
        transition: s.transition,
      })),
    }));
  }

  apply(
    file: string,
    baseRev: string,
    op: TimelineOp,
  ): { ok: true; inverse: TimelineOp; rev: string } | { ok: false; error: string } {
    const abs = norm(file);
    if (!this.manifests.has(abs)) return { ok: false, error: `no manifest for ${abs}` };

    // Always work from the file on disk — the in-memory manifest may lag a watcher tick.
    let source: string;
    try {
      source = readFileSync(abs, 'utf8');
    } catch (err) {
      return { ok: false, error: `read failed: ${err instanceof Error ? err.message : String(err)}` };
    }
    if (contentRev(source) !== baseRev) {
      return { ok: false, error: 'file changed since the editor last saw it — refreshed; retry' };
    }
    const fresh = parseScenesFile(abs, source, this.projectRoot);
    if (!fresh || fresh.mode !== 'convention') {
      return { ok: false, error: fresh?.reason ?? 'not a convention manifest' };
    }

    try {
      const { source: next, inverse, manifest } = applyOpChecked(source, fresh, op);
      writeFileSync(abs, next, 'utf8');
      this.manifests.set(abs, manifest);
      return { ok: true, inverse, rev: manifest.rev };
    } catch (err) {
      if (err instanceof CodemodError) return { ok: false, error: err.message };
      throw err;
    }
  }
}
