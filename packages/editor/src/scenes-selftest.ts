/**
 * Parser + codemod self-test (SPEC-EDITOR M1): in-memory roundtrips over a fixture
 * mirroring examples/editor-demo. Asserts spans, every op, every inverse, and that
 * undo restores the source BYTE-IDENTICAL (the E6 invariant).
 *
 * Run: pnpm --filter @motioncore/editor selftest
 */
import { parseScenesFile } from './node/scenes/parse';
import { applyOpChecked } from './node/scenes/codemod';
import type { TimelineOp } from './web/shared/messages';
import { sceneLayout, totalDuration } from './web/shared/scene-layout';

const FIXTURE = `import { registerComposition } from '@motioncore/core';
import { defineScenes, SceneStack, totalDuration } from '@motioncore/editor/scenes';
import { Hook } from './scenes/hook';
import { Feature } from './scenes/feature';
import { Outro } from './scenes/outro';

// a comment that must survive every codemod
export const scenes = defineScenes([
  { id: 'hook', title: 'Cold open', component: Hook, durationInFrames: 90, transition: { type: 'fade', durationInFrames: 12 } },
  { id: 'feature', title: 'The number', component: Feature, durationInFrames: 120, transition: { type: 'wipe', durationInFrames: 12 } },
  { id: 'outro', title: 'Sign-off', component: Outro, durationInFrames: 90 },
]);

registerComposition({
  id: 'demo',
  component: () => <SceneStack scenes={scenes} />,
  durationInFrames: totalDuration(scenes),
  fps: 30,
  width: 1280,
  height: 720,
});
`;

let failures = 0;
function check(name: string, cond: boolean, detail?: string): void {
  if (cond) {
    process.stdout.write(`  ✔ ${name}\n`);
  } else {
    failures++;
    process.stderr.write(`  ✖ ${name}${detail ? ` — ${detail}` : ''}\n`);
  }
}

function mustParse(source: string) {
  const m = parseScenesFile('fixture.tsx', source);
  if (!m || m.mode !== 'convention') {
    throw new Error(`fixture failed to parse: ${m?.reason ?? 'no defineScenes found'}`);
  }
  return m;
}

function apply(source: string, op: TimelineOp): { source: string; inverse: TimelineOp } {
  const m = mustParse(source);
  const r = applyOpChecked(source, m, op);
  return { source: r.source, inverse: r.inverse };
}

function roundtrip(name: string, op: TimelineOp, assert: (after: string) => boolean): void {
  const fwd = apply(FIXTURE, op);
  check(`${name}: applies`, assert(fwd.source));
  const back = apply(fwd.source, fwd.inverse);
  check(`${name}: undo is byte-identical`, back.source === FIXTURE);
}

/* ── parse ── */
const m = mustParse(FIXTURE);
check('parses 3 scenes', m.scenes.length === 3);
check('compositionId', m.compositionId === 'demo');
check('ids in order', m.scenes.map((s) => s.id).join(',') === 'hook,feature,outro');
check('durations', m.scenes.map((s) => s.durationInFrames).join(',') === '90,120,90');
check('transition parsed', m.scenes[0]?.transition?.type === 'fade');
check('last has no transition', m.scenes[2]?.transition === null);

/* ── layout math ── */
const layout = sceneLayout(m.scenes);
check('layout overlap', layout.map((l) => `${l.start}-${l.end}`).join(' ') === '0-90 78-198 186-276');
check('totalDuration', totalDuration(m.scenes) === 276);

/* ── ops + inverses ── */
roundtrip('reorder 0→2', { kind: 'reorder', from: 0, to: 2 }, (s) => {
  const after = mustParse(s);
  return after.scenes.map((x) => x.id).join(',') === 'feature,outro,hook';
});

roundtrip('trim feature→150', { kind: 'trim', index: 1, durationInFrames: 150 }, (s) => {
  return mustParse(s).scenes[1]?.durationInFrames === 150 && s.includes('// a comment that must survive');
});

roundtrip('setTransition outro→slide', { kind: 'setTransition', index: 2, transition: { type: 'slide', durationInFrames: 10 } }, (s) => {
  return mustParse(s).scenes[2]?.transition?.type === 'slide';
});

roundtrip('setTransition hook→null', { kind: 'setTransition', index: 0, transition: null }, (s) => {
  return mustParse(s).scenes[0]?.transition === null;
});

/* duplicate's inverse is delete; delete's inverse is insertRaw — chain both ways */
{
  const dup = apply(FIXTURE, { kind: 'duplicate', index: 0 });
  const afterDup = mustParse(dup.source);
  check('duplicate: inserts copy with fresh id', afterDup.scenes.length === 4 && afterDup.scenes[1]?.id === 'hook-2');
  const undone = apply(dup.source, dup.inverse);
  check('duplicate: undo is byte-identical', undone.source === FIXTURE);

  const del = apply(FIXTURE, { kind: 'delete', index: 1 });
  const afterDel = mustParse(del.source);
  check('delete: removes scene', afterDel.scenes.map((x) => x.id).join(',') === 'hook,outro');
  const restored = apply(del.source, del.inverse);
  check('delete: undo (insertRaw) is byte-identical', restored.source === FIXTURE);
}

/* ── guardrails ── */
{
  const bad = parseScenesFile('bad.tsx', FIXTURE.replace("durationInFrames: 120", 'durationInFrames: DUR'));
  check('non-literal duration demotes to view-only', bad?.mode === 'view-only');
  let refused = false;
  try {
    apply(FIXTURE, { kind: 'setTransition', index: 0, transition: { type: 'not-a-real-one', durationInFrames: 12 } });
  } catch {
    refused = true;
  }
  check('unknown transition type refused', refused);
}

if (failures > 0) {
  process.stderr.write(`\n✖ SELFTEST FAIL — ${failures} assertion(s)\n`);
  process.exit(1);
}
process.stdout.write('\n✔ SELFTEST PASS — parser, codemods, inverses, guardrails\n');
