/**
 * Cấu hình của `pnpm perf` (đo cục bộ, không chạy trong CI): Chromium khổ Galaxy S9+, chặn service worker, một luồng.
 * Cổng xem thử đổi bằng PERF_PORT (mặc định 4199).
 */
import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.PERF_PORT ?? 4199);

export default defineConfig({
  testDir: '.',
  testMatch: /perf\.bench\.ts/,
  timeout: 15 * 60_000,
  workers: 1,
  reporter: [['line']],
  use: {
    baseURL: `http://localhost:${PORT}/orbit/`,
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    browserName: 'chromium',
    viewport: { width: 412, height: 774 },
    deviceScaleFactor: 3.5,
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 10; SM-G965F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    serviceWorkers: 'block',
  },
  webServer: {
    command: `pnpm preview --port ${PORT} --strictPort`,
    cwd: '../..',
    url: `http://localhost:${PORT}/orbit/`,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
