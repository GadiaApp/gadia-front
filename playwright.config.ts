import { defineConfig, devices } from '@playwright/test';

/** The mailbox uses the port before it, and the solver of the tests the one before */
const PORT = Number(process.env['E2E_PORT'] ?? 3399);
const URL = `http://127.0.0.1:${PORT}`;
const phone = { viewport: { width: 360, height: 740 }, hasTouch: true };

/**
 * Time zone of the browser, of the tests and of the API: around midnight, they would
 * otherwise not be on the same day.
 */
const TIME_ZONE = 'Europe/Paris';
process.env['TZ'] = TIME_ZONE;

/**
 * Without the service worker, that only the tests without a network need: it would hide the
 * requests of the pages.
 *
 * Chromium on the computer of a developer. The CI adds the two others, with E2E_ALL=1.
 */
export default defineConfig({
  testDir: 'e2e',
  outputDir: '.e2e/results',
  workers: 1,
  forbidOnly: Boolean(process.env['CI']),
  reporter: 'list',
  use: {
    baseURL: URL,
    locale: 'fr-FR',
    timezoneId: TIME_ZONE,
    trace: 'retain-on-failure',
    serviceWorkers: 'block',
  },
  projects: [
    {
      name: 'computer',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
      },
    },
    { name: 'phone', use: { ...devices['Desktop Chrome'], ...phone } },
    ...(process.env['E2E_ALL']
      ? [
          { name: 'firefox', use: devices['Desktop Firefox'] },
          { name: 'webkit', use: { ...devices['Desktop Safari'], ...phone } },
        ]
      : []),
  ],
  webServer: {
    command: 'bash e2e/start-server.sh',
    url: `${URL}/api/health/ready`,
    timeout: 300_000,
    reuseExistingServer: false,
  },
});
