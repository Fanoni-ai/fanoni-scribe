// Flat config (ESLint 9 + typescript-eslint 8) for the frontend package.
// The api package has its own apps/api/eslint.config.js (separate node_modules).
// Adoption strategy: start from the recommended rule sets and gate CI on errors.
// A few rules that the existing codebase trips in bulk are set to `warn` so the
// gate is green today while remaining visible; ratchet them to `error` over time.
import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    // Build output, vendored designer export, and the untyped proto seam
    // (the proto seam is tracked separately in #80 and intentionally loose today).
    ignores: [
      'dist',
      'dev-dist',
      'coverage',
      'node_modules',
      'apps',
      'public/design',
      'public/sw.js',
      'src/v2/proto',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Browser app code: enable the classic React Hooks rules. (The plugin's
    // newer React-Compiler ruleset is intentionally deferred to its own PR.)
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    languageOptions: { globals: { ...globals.browser } },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    // Node-run scripts: e2e + Playwright specs, eval harness, root config files.
    // e2e files run page.evaluate() callbacks that reference browser globals.
    files: ['e2e/**/*.{ts,mjs,js}', 'eval/**/*.{mjs,js}', '*.{js,mjs,ts}'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    // Playwright's `async ({}) => {}` fixture signature is idiomatic when a test
    // takes no fixtures; don't flag the empty destructure.
    files: ['e2e/**/*.spec.ts'],
    rules: { 'no-empty-pattern': 'off' },
  },
  {
    // Pragmatic ratchet: keep these visible (warn) instead of blocking the gate
    // on day-one adoption. Tighten to `error` in follow-up cleanup PRs.
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
);
