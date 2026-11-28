import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests',
  outputDir: 'test-results/live',
  testMatch: '*.live.ts',
  workers: 1,
  timeout: 90_000,
  use: {
    baseURL: 'http://127.0.0.1:3211',
    actionTimeout: 10000,
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    },
  },
  webServer: {
    command: 'npm run start -- -H 127.0.0.1 -p 3211',
    url: 'http://127.0.0.1:3211/',
    reuseExistingServer: false,
  },
});
