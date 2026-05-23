import { defineConfig } from 'vitest/config';

/* Frontend unit tests. JS-DOM is intentionally NOT enabled — we keep these
 * tests pure-function so they run in milliseconds. Anything that needs the
 * DOM goes into e2e/ as a Playwright spec. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    // Playwright lives under e2e/ and uses its own runner.
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
    reporters: process.env.CI ? ['default', 'github-actions'] : ['default'],
  },
});
