import { availableParallelism } from 'node:os';
import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 4173);

/** Test giao diện trên bản build thật (có service worker): WebKit giả lập iPhone 12 mini, Chromium giả lập Galaxy S9+ (D-75), ở chế độ app đã cài. */
export default defineConfig({
  testDir: 'e2e',
  // 04/12/2026: đủ 8 luồng, nhiều ca dài chạy 33–46 giây ngay ở bản 0.9.0 (đo bằng cùng máy), sát hạn 45 giây cũ.
  timeout: 90_000,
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
      testIgnore: [/android\.spec\.ts/, /perf\.spec\.ts/],
      use: { ...devices['iPhone 12 Mini'], viewport: { width: 375, height: 812 } },
    },
    {
      // D-75: máy thứ hai, Galaxy S9+ chạy Chrome. Khổ 412 × 846, app đã cài còn 412 × 774 sau thanh trạng thái (24)
      // và ba nút Android (48). Chỉ chạy e2e/android.spec.ts (bố cục và nút Quay lại) và e2e/a11y.spec.ts (tiêu điểm,
      // vùng chạm, lời theo máy; D-108) để cổng không dài gấp đôi.
      name: 'galaxy-s9plus',
      testMatch: /(android|a11y)\.spec\.ts/,
      use: {
        browserName: 'chromium',
        viewport: { width: 412, height: 774 },
        deviceScaleFactor: 3.5,
        isMobile: true,
        hasTouch: true,
        userAgent: 'Mozilla/5.0 (Linux; Android 10; SM-G965F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      },
    },
    {
      // v0.15: cổng hiệu năng (SPEC-v0.14 mục 2): số dòng đọc từ transactions lúc mở và lúc lưu không tăng theo lịch sử,
      // tỉ số thời gian 20.000 / 2.000 khoản. Chromium khổ Galaxy S9+ (cần CDP để giả lập CPU chậm), chặn service worker
      // để mọi lần mở đều chạy mã thật. Các ca trong file chạy nối tiếp (xem e2e/perf.spec.ts).
      name: 'perf',
      testMatch: /perf\.spec\.ts/,
      fullyParallel: false,
      use: {
        browserName: 'chromium',
        viewport: { width: 412, height: 774 },
        deviceScaleFactor: 3.5,
        isMobile: true,
        hasTouch: true,
        userAgent: 'Mozilla/5.0 (Linux; Android 10; SM-G965F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
        serviceWorkers: 'block',
      },
    },
  ],
});
