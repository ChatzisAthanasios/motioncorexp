/** Timeline scene selection (SPEC-EDITOR §3.3). Element selection arrives in M2. */

export interface SceneSelection {
  file: string;
  index: number;
}

type Listener = () => void;

let selection: SceneSelection | null = null;
const subs = new Set<Listener>();

export function selectScene(next: SceneSelection | null): void {
  selection = next;
  for (const fn of subs) fn();
}

export const selectionStore = {
  subscribe: (fn: Listener): (() => void) => {
    subs.add(fn);
    return () => subs.delete(fn);
  },
  get: (): SceneSelection | null => selection,
};
