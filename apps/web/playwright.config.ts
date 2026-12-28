import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const candidateBrowsers = [
  process.env.PLAYWRIGHT_EXECUTABLE_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome'
].filter((p): p is string => Boolean(p && existsSync(p)));

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_WEB_URL ?? 'http://127.0.0.1:3040',
    headless: true,
    launchOptions:
      candidateBrowsers.length > 0 ? { executablePath: candidateBrowsers[0] } : undefined
  }
});
