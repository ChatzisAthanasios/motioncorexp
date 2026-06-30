/**
 * Motioncore determinism rules (SPEC §4.5), expressed entirely with ESLint's
 * built-in rules so the preset needs no custom-rule code (and no build step).
 *
 * Every frame must be a pure function of the frame number (SPEC §4). These rules
 * flag the APIs that break that contract in compositions:
 *   - Math.random()   → use random(seed) from @motioncore/core
 *   - Date.now() / new Date() (no-arg) / performance.now() → read the frame, not the clock
 *   - setTimeout / setInterval / requestAnimationFrame to drive animation → use useSeekedTimeline
 *
 * Apply to composition source only (the determinism contract is about what runs
 * in the browser at render time, not your build scripts/tooling).
 */

const USE_RANDOM = 'Math.random() is non-deterministic across parallel render chunks. Use random(seed) from @motioncore/core.';
const USE_FRAME = 'Reading the wall clock breaks frame purity (SPEC §4). Derive timing from useCurrentFrame() instead.';
const USE_TIMELINE = 'Timer/rAF-driven animation is not frame-pure. Use useSeekedTimeline from @motioncore/motion-kernel.';

/** @type {import('eslint').Linter.Config} */
export const determinismRules = {
  name: 'motioncore/determinism',
  rules: {
    'no-restricted-properties': [
      'error',
      { object: 'Math', property: 'random', message: USE_RANDOM },
      { object: 'Date', property: 'now', message: USE_FRAME },
      { object: 'performance', property: 'now', message: USE_FRAME },
      { object: 'window', property: 'requestAnimationFrame', message: USE_TIMELINE },
    ],
    'no-restricted-globals': [
      'error',
      { name: 'requestAnimationFrame', message: USE_TIMELINE },
      { name: 'setInterval', message: USE_TIMELINE },
      { name: 'setTimeout', message: USE_TIMELINE },
    ],
    'no-restricted-syntax': [
      'error',
      { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: USE_FRAME },
    ],
  },
};

export default determinismRules;
