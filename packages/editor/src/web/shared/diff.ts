/** Naive single-region line diff for the AI diff cards (SPEC-EDITOR §F5). */

export interface DiffLine {
  kind: 'ctx' | 'add' | 'del';
  text: string;
}

export function lineDiff(before: string, after: string, context = 2): DiffLine[] {
  const a = before.split('\n');
  const b = after.split('\n');
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA--;
    endB--;
  }
  const lines: DiffLine[] = [];
  for (let i = Math.max(0, start - context); i < start; i++) lines.push({ kind: 'ctx', text: a[i] ?? '' });
  for (let i = start; i <= endA; i++) lines.push({ kind: 'del', text: a[i] ?? '' });
  for (let i = start; i <= endB; i++) lines.push({ kind: 'add', text: b[i] ?? '' });
  for (let i = endA + 1; i < Math.min(a.length, endA + 1 + context); i++) lines.push({ kind: 'ctx', text: a[i] ?? '' });
  return lines;
}

export function changedLineCount(before: string, after: string): number {
  return lineDiff(before, after, 0).filter((l) => l.kind !== 'ctx').length;
}
