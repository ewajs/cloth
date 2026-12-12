import { defineConfig } from '@playwright/test';

/** Port of the production preview the tests run against (served under /cloth/, as on Pages). */
const PORT = 4417;

/**
 * Browser tests, run locally only: CI has no GPU (see CLAUDE.md, "Browser tests").
 *
 * - `webgpu`: real Chrome, headed, on a machine with a GPU. Strict: if Chrome gets no WebGPU adapter
 *   the tests fail, because falling back to Jolt is not what this project checks.
 * - `no-webgpu`: the same Chrome with WebGPU removed from the page, as in browsers without it; the
 *   demo must start on Jolt.
 */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  // One GPU, one browser at a time: parallel WebGPU pages slow each other down and skew fps checks.
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 20_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORT}/cloth/`,
    channel: 'chrome',
    viewport: { width: 1400, height: 900 },
    // The UI follows the browser language; tests read English labels unless they set another.
    locale: 'en-US',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'webgpu',
      testIgnore: '**/fallback.e2e.ts',
      use: { headless: false },
    },
    {
      name: 'no-webgpu',
      testMatch: '**/fallback.e2e.ts',
      use: { headless: false },
    },
  ],
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/cloth/`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
