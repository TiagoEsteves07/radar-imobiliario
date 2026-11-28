import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests',
  testMatch: '*.spec.ts',
  fullyParallel: true,
  use: {
    baseURL: 'http://127.0.0.1:3210',
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    },
  },
  webServer: {
    command: 'npm run start -- -H 127.0.0.1 -p 3210',
    url: 'http://127.0.0.1:3210/demo',
    env: { RADAR_DEMO: '1' },
    reuseExistingServer: false,
  },
});
