import { defineConfig, devices } from '@playwright/test';
import { env } from './config/env';

export default defineConfig({
  testDir: './tests',
  globalSetup: require.resolve('./config/check-env'),
  // Wspólne konto: testy w pliku lecą sekwencyjnie, żeby nie mnożyć sesji i rezerwacji.
  fullyParallel: false,
  workers: 1,
  // Bez retry: migotanie ma być widoczne, a nie maskowane. Dodatkowo nie powtarzamy logowania na wspólnym koncie.
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'on-failure' }]],
  use: {
    baseURL: env.baseURL,
    locale: 'pl-PL',
    timezoneId: 'Europe/Warsaw',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
