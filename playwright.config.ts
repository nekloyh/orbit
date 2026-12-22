import { availableParallelism } from 'node:os';
import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 4173);

/**
 * Bộ so ảnh chụp (e2e/anh-chup.spec.ts, ảnh mẫu trong e2e/anh-mau/) chỉ chạy khi E2E_SCREENS=1, do `pnpm e2e:screens` đặt khi chạy
 * trong container Playwright chính thức (scripts/e2e-docker.sh). Máy dev khác font và cách khử răng cưa, ảnh lệch dù giao diện
 * không đổi, nên `pnpm e2e` thường không có các project này và bộ e2e thường không có mặt trong lượt so ảnh.
 */
const SCREENS = process.env.E2E_SCREENS === '1';

/** D-75: Galaxy S9+ chạy Chrome, app đã cài: 412 × 846 trừ thanh trạng thái (24) và ba nút Android (48) còn 412 × 774. */
const GALAXY_S9PLUS = {
  browserName: 'chromium',
  viewport: { width: 412, height: 774 },
  deviceScaleFactor: 3.5,
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 10; SM-G965F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
} as const;

/** Máy của người dùng duy nhất. Ở chế độ app đã cài, trang chiếm toàn màn hình 375×812; tai thỏ (50px) và thanh Home (34px) được giả lập trong fixtures.ts. */
const IPHONE_12_MINI = { ...devices['iPhone 12 Mini'], viewport: { width: 375, height: 812 } };

/** iPhone 15 Plus, app đã cài: toàn màn hình 430 × 932; vùng an toàn trên 59px (Dynamic Island), dưới 34px, giả lập trong fixtures.ts. */
const IPHONE_15_PLUS = { ...devices['iPhone 15 Plus'], viewport: { width: 430, height: 932 } };

/** Test giao diện trên bản build thật (có service worker): WebKit giả lập iPhone 12 mini và iPhone 15 Plus, Chromium giả lập Galaxy S9+ (D-75), ở chế độ app đã cài. */
export default defineConfig({
  testDir: 'e2e',
  // 04/12/2026: đủ 8 luồng, nhiều ca dài chạy 33–46 giây ngay ở bản 0.9.0 (đo bằng cùng máy), sát hạn 45 giây cũ.
  timeout: 90_000,
  expect: {
    timeout: 7_000,
    // Chỉ bộ so ảnh dùng: tắt hiệu ứng, ảnh theo điểm ảnh CSS (375 × 812) cho nhẹ. Đo 06/12/2026 trong container: chụp lại
    // không đổi điểm ảnh nào, trừ vệt chuyển màu nền của Chromium lệch tối đa 13/255 ở vài điểm. Một điểm ảnh tính là khác khi
    // lệch màu quá 0,04 (YIQ; mặc định 0,2 bỏ sót đổi màu Nắng #f2c94c → #e9bd3c); cho lệch tới 0,1% điểm ảnh (~300), vì
    // dòng chú thích cao thêm 2px chỉ dời 0,3% ảnh, mức 1% bỏ sót.
    toHaveScreenshot: { animations: 'disabled', caret: 'hide', scale: 'css', threshold: 0.04, maxDiffPixelRatio: 0.001 },
  },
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
  projects: SCREENS
    ? [
        {
          // Mười bảy màn trên iPhone 12 mini (WebKit).
          name: 'anh-chup-iphone-12-mini',
          testMatch: /anh-chup\.spec\.ts/,
          grep: /@iphone/,
          snapshotPathTemplate: '{testDir}/anh-mau/iphone-12-mini/{arg}{ext}',
          use: IPHONE_12_MINI,
        },
        {
          // Cùng các màn đó trên iPhone 15 Plus (WebKit).
          name: 'anh-chup-iphone-15-plus',
          testMatch: /anh-chup\.spec\.ts/,
          grep: /@iphone/,
          snapshotPathTemplate: '{testDir}/anh-mau/iphone-15-plus/{arg}{ext}',
          use: IPHONE_15_PLUS,
        },
        {
          // Ba màn trên Galaxy S9+ (Chromium): Tổng quan, Ghi, Ngân sách.
          name: 'anh-chup-galaxy-s9plus',
          testMatch: /anh-chup\.spec\.ts/,
          grep: /@galaxy/,
          snapshotPathTemplate: '{testDir}/anh-mau/galaxy-s9plus/{arg}{ext}',
          use: GALAXY_S9PLUS,
        },
      ]
    : [
        {
          name: 'iphone-12-mini',
          testIgnore: [/android\.spec\.ts/, /perf\.spec\.ts/, /anh-chup\.spec\.ts/],
          use: IPHONE_12_MINI,
        },
        {
          // iPhone 15 Plus: chỉ các file kiểm bố cục và vùng chạm, để cổng không dài gấp đôi; luồng nghiệp vụ đã chạy ở iPhone 12 mini.
          name: 'iphone-15-plus',
          testMatch: /(layout|a11y|hang-dau)\.spec\.ts/,
          use: IPHONE_15_PLUS,
        },
        {
          // D-75: máy thứ hai. Chỉ chạy e2e/android.spec.ts (bố cục và nút Quay lại) và e2e/a11y.spec.ts (tiêu điểm,
          // vùng chạm, lời theo máy; D-108) để cổng không dài gấp đôi. Thêm e2e/suc-khoe.spec.ts (D-120): máy phụ không chạy
          // được WebKit, nên tracker Sức khỏe cần một project Chromium để thử ngay trên máy. Thêm e2e/hang-dau.spec.ts (D-129):
          // hàng đầu chung, ba vòng nhỏ và chấm báo là phần người dùng Android chạm nhiều nhất.
          name: 'galaxy-s9plus',
          testMatch: /(android|a11y|hang-dau|suc-khoe[a-z-]*)\.spec\.ts/,
          use: GALAXY_S9PLUS,
        },
        {
          // v0.15: cổng hiệu năng (SPEC-v0.14 mục 2): số dòng đọc từ transactions lúc mở và lúc lưu không tăng theo lịch sử,
          // tỉ số thời gian 20.000 / 2.000 khoản. Chromium khổ Galaxy S9+ (cần CDP để giả lập CPU chậm), chặn service worker
          // để mọi lần mở đều chạy mã thật. Các ca trong file chạy nối tiếp (xem e2e/perf.spec.ts).
          name: 'perf',
          testMatch: /perf\.spec\.ts/,
          fullyParallel: false,
          use: { ...GALAXY_S9PLUS, serviceWorkers: 'block' },
        },
      ],
});
