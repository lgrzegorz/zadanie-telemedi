import base from '../playwright.config';
import { defineConfig } from '@playwright/test';

// Uruchamia tylko ścieżkę główną z każdego mutanta (test dodatkowy nie jest celem mutacji).
export default defineConfig({
  ...base,
  testDir: '.',
  grep: /operatora płatności/,
  reporter: [['list']],
});
