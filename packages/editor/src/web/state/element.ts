import type { SelectedElementInfo } from '../shared/messages';
import type { ElementTarget, OverrideEntry, OverridePatch } from '../shared/overrides';
import { on, request } from './wsClient';
import { toast } from './manifest';

/**
 * Element selection + override state on the shell side (SPEC-EDITOR §D5). The probe
 * owns 0 ms live application inside the iframe; this store owns persistence (WS →
 * sidecar), the inspector's view of the patch, and the un-baked badge count.
 */

type Listener = () => void;

let selected: SelectedElementInfo | null = null;
let overrides: OverrideEntry[] = [];
let onOverridesBroadcast: ((overrides: OverrideEntry[]) => void) | null = null;

const selSubs = new Set<Listener>();
const ovrSubs = new Set<Listener>();

function emit(subs: Set<Listener>): void {
  for (const fn of subs) fn();
}

export function initElementState(forward: (overrides: OverrideEntry[]) => void): void {
  onOverridesBroadcast = forward;
  on('override.state', (raw) => {
    overrides = (raw as { overrides: OverrideEntry[] }).overrides;
    emit(ovrSubs);
    onOverridesBroadcast?.(overrides);
  });
  on('hello', () => {
    void request<{ overrides: OverrideEntry[] }>({ type: 'override.get' })
      .then((r) => {
        overrides = r.overrides;
        emit(ovrSubs);
        onOverridesBroadcast?.(overrides);
      })
      .catch(() => undefined);
  });
}

export function setSelected(info: SelectedElementInfo | null): void {
  selected = info;
  emit(selSubs);
}

export async function commitOverride(target: ElementTarget, patch: OverridePatch): Promise<void> {
  if (selected && JSON.stringify(selected.target) === JSON.stringify(target)) {
    selected = { ...selected, patch: { ...selected.patch, ...patch } };
    emit(selSubs);
  }
  try {
    await request({ type: 'override.set', target, patch });
  } catch (err) {
    toast(err instanceof Error ? err.message : 'override failed');
  }
}

export async function clearOverride(target: ElementTarget): Promise<void> {
  if (selected && JSON.stringify(selected.target) === JSON.stringify(target)) {
    selected = { ...selected, patch: {} };
    emit(selSubs);
  }
  try {
    await request({ type: 'override.clear', target });
  } catch (err) {
    toast(err instanceof Error ? err.message : 'clear failed');
  }
}

export async function bake(file?: string): Promise<void> {
  try {
    const r = await request<{ ok: boolean; error?: string }>({ type: 'bake.run', file }, 30_000);
    if (!r.ok) toast(r.error ?? 'some overrides could not be baked');
  } catch (err) {
    toast(err instanceof Error ? err.message : 'bake failed');
  }
}

export const elementStore = {
  subscribe: (fn: Listener): (() => void) => {
    selSubs.add(fn);
    return () => selSubs.delete(fn);
  },
  get: (): SelectedElementInfo | null => selected,
};

export const overridesStore = {
  subscribe: (fn: Listener): (() => void) => {
    ovrSubs.add(fn);
    return () => ovrSubs.delete(fn);
  },
  get: (): OverrideEntry[] => overrides,
};
