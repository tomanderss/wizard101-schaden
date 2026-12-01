import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';

// Lokal (Cloud-Container) liegt ein vorinstalliertes Chromium unter /opt; im CI
// bringt der offizielle Playwright-Container seinen eigenen Browser mit.
const localChromium = !process.env.CI && existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {};

export default defineConfig({
  testDir: './test/e2e',
  fullyParallel: true,
  workers: process.env.CI ? 4 : undefined,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:8099',
    // Zielgerät ist das iPhone — WebKit-Emulation per Gerätemaß, Engine Chromium
    // (im CI-Container vorhanden, schnell, deckt Layout + Logik ab).
    ...devices['iPhone 13'],
    browserName: 'chromium',
    locale: 'de-DE',
    launchOptions: localChromium,
  },
  webServer: {
    command: 'node scripts/serve.mjs 8099',
    url: 'http://127.0.0.1:8099',
    reuseExistingServer: !process.env.CI,
  },
});
