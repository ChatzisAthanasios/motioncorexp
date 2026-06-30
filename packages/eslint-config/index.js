/**
 * @motioncore/eslint-config — flat-config preset enforcing the determinism
 * contract (SPEC §4.5). Spread into a project's eslint.config.js:
 *
 *   import motioncore from '@motioncore/eslint-config';
 *   export default [
 *     ...motioncore,
 *     // ...your own config
 *   ];
 *
 * Scope it to composition sources if you keep build scripts in the same project:
 *
 *   import { determinismRules } from '@motioncore/eslint-config/determinism';
 *   export default [{ files: ['src/**'], ...determinismRules }];
 */
import { determinismRules } from './determinism.js';

/** @type {import('eslint').Linter.Config[]} */
export default [determinismRules];
