// Root ESLint flat config. The determinism preset (SPEC §4.5) is applied ONLY to
// composition sources — code that runs in the browser at render time and must be a
// pure function of the frame. Framework packages (core's clock shim, the Node-side
// renderer/encoder/cli) legitimately use the very APIs the preset forbids, so they
// are intentionally out of scope here.
import tseslint from 'typescript-eslint';
import { determinismRules } from './packages/eslint-config/determinism.js';

export default [
  { ignores: ['**/dist/**', '**/node_modules/**'] },
  {
    files: ['examples/**/src/**/*.{ts,tsx}', 'packages/tests/src/fixtures/**/*.{ts,tsx}'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
      },
    },
    rules: determinismRules.rules,
  },
];
