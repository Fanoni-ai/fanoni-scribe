import { defineConfig } from 'vitest/config';

/* Node-side tests for apps/api.
 *
 * Tests are colocated next to the file they cover (`*.test.ts`). Live deps
 * (db / Redis / Vertex AI / FHIR Store) are NOT touched here — those are
 * exercised by the Playwright suite + the staging deploy. Vitest only runs
 * pure-function + handler-shape tests that need no network. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Populate the env shim BEFORE any test module imports env.ts.
    setupFiles: ['./vitest.setup.ts'],
    reporters: process.env.CI ? ['default', 'github-actions'] : ['default'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/db/migrations/**'],
    },
  },
});
