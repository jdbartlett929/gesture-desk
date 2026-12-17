import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  use: {
    baseURL: 'http://127.0.0.1:4175',
    viewport: { width: 1440, height: 1030 },
    launchOptions: {
      ...(process.env.GESTURE_CHROME ? { executablePath: process.env.GESTURE_CHROME } : {}),
      args: ['--use-fake-device-for-media-stream'],
    },
  },
  webServer: { command: 'npm run preview -- --port 4175 --strictPort', url: 'http://127.0.0.1:4175', reuseExistingServer: false },
});
