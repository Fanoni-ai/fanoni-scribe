import { defineConfig, devices } from '@playwright/test';

/* End-to-end smoke tests.
 *
 * Targets the local docker-compose stack on http://localhost:8088 (Cloud Run
 * scribe + nginx + api + postgres + redis). The CI workflow boots the stack
 * with `docker compose up -d --wait` before invoking `npm run e2e`.
 *
 * Specs only assert "the user can complete a critical path" — login, multi-
 * party setup, transcript view. They do NOT exercise Gemini/Vertex AI; long
 * pipeline runs belong in a staging environment, not on every PR.
 */
const EHR_AUTH_FILE = './e2e/.auth/ehr-session.json';

export default defineConfig({
  testDir: './e2e/tests',
  outputDir: './e2e/.artifacts',
  globalSetup: './e2e/global-setup.ts',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI
    ? [['github'], ['html', { outputFolder: 'e2e/.report', open: 'never' }]]
    : [['list'], ['html', { outputFolder: 'e2e/.report', open: 'never' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8088',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop-chrome',
      use: {
        ...devices['Desktop Chrome'],
        // Reuse the EHR session captured in global setup so tests never
        // hit the Medplum /auth/login rate-limit during a test run.
        storageState: EHR_AUTH_FILE,
      },
    },
    {
      name: 'mobile-safari',
      use: { ...devices['iPhone 13'] },
      // WebKit on GitHub Actions runners is dramatically slower than the
      // local mobile-safari run. The post-login route transition alone
      // can exceed the 30s default TEST timeout (test dies before
      // waitForURL even finishes). Local same-suite runs in <10s. Bump
      // test timeout to 90s for THIS PROJECT ONLY — desktop-chrome stays
      // at 30s so a real auth regression still fails fast there.
      timeout: 90_000,
    },
  ],
});
