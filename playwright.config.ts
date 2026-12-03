import { availableParallelism } from 'node:os';
import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

/** Test giao diện trên bản build thật (có service worker), WebKit giả lập iPhone 12 mini ở chế độ app đã cài. */
export default defineConfig({
  testDir: 'e2e',
  timeout: 45_000,
  expect: { timeout: 7_000 },
  fullyParallel: true,
  // D-65: máy chạy test nửa số nhân (tối đa 8; máy 16 nhân: 3,3 → 2,5 phút một lượt). Máy CI 4 nhân: 3 luồng, chừa một nhân cho máy chủ xem thử.
  workers: process.env.CI ? 3 : Math.min(8, Math.max(2, Math.floor(availableParallelism() / 2))),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://localhost:${PORT}/orbit/`,
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `pnpm preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/orbit/`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
  projects: [
    {
      // Máy của người dùng duy nhất. Ở chế độ app đã cài, trang chiếm toàn màn hình 375×812;
      // tai thỏ (50px) và thanh Home (34px) được giả lập trong fixtures.ts.
      name: 'iphone-12-mini',
      use: { ...devices['iPhone 12 Mini'], viewport: { width: 375, height: 812 } },
    },
  ],
});
