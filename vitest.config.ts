import { defineConfig } from 'vitest/config';

/* Frontend unit tests. JS-DOM is intentionally NOT enabled — we keep these
 * tests pure-function so they run in milliseconds. Anything that needs the
 * DOM goes into e2e/ as a Playwright spec. */
export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'src/**/*.test.ts',
      'src/**/*.test.tsx',
      // Pure-function tests for the sim harness + AWS report (issue #57
      // TC-3/TC-5). The Playwright runner under e2e/tests/ stays excluded.
      'e2e/sim/*.test.mjs',
      'e2e/reports/*.test.mjs',
    ],
    exclude: ['e2e/tests/**', 'node_modules/**', 'dist/**'],
    reporters: process.env.CI ? ['default', 'github-actions'] : ['default'],
  },
});
