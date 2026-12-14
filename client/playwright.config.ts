import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env['E2E_BASE_URL'] ?? 'http://localhost:3000';

/**
 * Playwright E2E against a running client (+ server/Atlas for authenticated journeys).
 * Public-page and accessibility specs need only the client; see client/README.md.
 * TC-020 (docs/07-security-testing.md) is the source of this gate.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env['CI']),
  // No retries: AGENTS.md §11 requires flaky tests to be fixed, not masked.
  retries: 0,
  reporter: process.env['CI'] ? 'github' : 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev',
    url: baseURL,
    reuseExistingServer: !process.env['CI'],
    timeout: 120_000,
  },
});
