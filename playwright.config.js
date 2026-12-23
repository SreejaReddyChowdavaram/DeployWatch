import { defineConfig } from '@playwright/test';

// Everything runs against a disposable local database, never the one in server/.env.
export const E2E_DATABASE_URI = `${process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017'}/deploywatch_e2e`;

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/results',
  globalTeardown: './e2e/teardown.js',
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173',
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node src/server.js',
      cwd: './server',
      url: 'http://127.0.0.1:5000/api/health/ready',
      reuseExistingServer: false,
      env: {
        NODE_ENV: 'development',
        PORT: '5000',
        MONGODB_URI: E2E_DATABASE_URI,
        JWT_SECRET: 'e2e-only-secret-not-used-outside-the-test-suite',
        RUN_EMBEDDED_WORKER: 'false',
        LOG_LEVEL: 'error',
        SMTP_HOST: '',
      },
    },
    {
      command: 'npm run preview -- --port 4173 --strictPort',
      cwd: './client',
      url: 'http://localhost:4173',
      reuseExistingServer: false,
    },
  ],
});
