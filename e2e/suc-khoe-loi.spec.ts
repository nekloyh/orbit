/**
 * v0.17.1 tracker Sức khỏe: ba chỗ chưa có test giao diện. Đồng hồ nghỉ chạy tới 0, báo lỗi kho lưu trữ (bộ nhớ đầy,
 * dữ liệu hỏng), "Xóa toàn bộ dữ liệu" dọn cả kho Sức khỏe lẫn cờ tracker.
 */
import { test as pwTest } from '@playwright/test';
import { NOW, expect, openHealth, test } from './fixtures';

// Đồng hồ nghỉ so Date.now với giờ kết thúc: fixture `app` (setFixedTime) giữ giờ đứng yên nên không bao giờ hết giờ.
// Ở đây dùng đồng hồ giả của Playwright (install) rồi tự chạy tới (runFor).
pwTest('đồng hồ nghỉ chạy tới 0: hiện "Hết giờ nghỉ", rồi tự ẩn sau 3 giây', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { get: () => true, configurable: true });
    const safeArea = () => {
      document.documentElement.style.setProperty('--sat', '50px');
      document.documentElement.style.setProperty('--sab', '34px');
    };
    if (document.documentElement) safeArea();
    document.addEventListener('DOMContentLoaded', safeArea);
  });
  await page.clock.install({ time: NOW });
  await openHealth(page, { demo: true });

  await page.getByTestId('health-start').click();
  await expect(page.getByRole('region', { name: 'Đang tập' })).toBeVisible();
  await page.getByTestId('set-tick-0').click();
  await expect(page.getByTestId('rest-pill')).toBeVisible();
  await expect(page.getByTestId('rest-over')).toHaveCount(0);

  // Dừng đồng hồ để từng bước chạy tay, không phụ thuộc máy nhanh hay chậm. Bài đầu của buổi B nghỉ 75 giây.
  const t = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(t + 1000);
  await page.clock.runFor(30_000);
  await expect(page.getByTestId('rest-time')).toHaveText(/^Nghỉ 0:4[0-9]$/);
  await expect(page.getByTestId('rest-over')).toHaveCount(0);

  // Tới giây 76: đã quá 75 giây nghỉ nhưng chưa tới lúc câu báo tự ẩn (giây 78). Chạy quá đà thì cả hai cùng xảy ra.
  await page.clock.runFor(45_000);
  await expect(page.getByTestId('rest-over')).toBeVisible();
  await expect(page.getByTestId('rest-over')).toHaveText('Hết giờ nghỉ');
  await expect(page.getByTestId('rest-pill')).toHaveCount(0);

  await page.clock.runFor(1_000);
  await expect(page.getByTestId('rest-over')).toBeVisible();
  await page.clock.runFor(2_500);
  await expect(page.getByTestId('rest-over')).toHaveCount(0);
  await expect(page.getByTestId('rest-pill')).toHaveCount(0);
});

test('bộ nhớ trình duyệt đầy: lần ghi hỏng và hiện lời báo "Bộ nhớ của trình duyệt đã đầy"', async ({ app: page }) => {
  await openHealth(page);
  await expect(page.getByTestId('health-storage-error')).toHaveCount(0);
  // Từ đây mọi lần ghi khóa orbit.health.* đều báo hết chỗ (QuotaExceededError), các khóa khác vẫn ghi được.
  await page.evaluate(() => {
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith('orbit.health.')) throw new DOMException('đầy', 'QuotaExceededError');
      return real.call(this, key, value);
    };
  });
  await page.getByTestId('fab-health').click();
  const sheet = page.getByRole('dialog', { name: 'Ghi nhanh' });
  await sheet.getByLabel('Cân nặng (kg)').fill('72,5');
  await sheet.getByTestId('health-kg-save').click();
  // Không có toast "Đã ghi": dữ liệu không được báo là đã lưu khi chưa lưu.
  await expect(page.getByTestId('toast')).not.toContainText('Đã ghi 72,5 kg');
  await expect(page.getByTestId('health-storage-error')).toContainText('Bộ nhớ của trình duyệt đã đầy');
  expect(await page.evaluate(() => localStorage.getItem('orbit.health.metrics') ?? '')).not.toContain('72.5');
});

test('dữ liệu hỏng trong localStorage: bỏ phần hỏng, báo lời, giữ bản gốc ở khóa .hong', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await expect(page.getByTestId('health-storage-error')).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem('orbit.health.sessions', '{không phải json'));
  await page.reload();
  await expect(page.getByTestId('health-day-name')).toBeVisible();
  const notice = page.getByTestId('health-storage-error');
  await expect(notice).toBeVisible();
  await expect(notice).toHaveText('Một phần dữ liệu Sức khỏe đọc không được nên đã bỏ qua.');
  // Bản gốc nằm ở khóa orbit.health.sessions.hong (có thể kèm hậu tố thời gian).
  const kept = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('orbit.health.sessions.hong')).map((k) => localStorage.getItem(k)));
  expect(kept).toContain('{không phải json');
});

test('"Xóa toàn bộ dữ liệu" xóa cả kho Sức khỏe và cờ tracker, app về màn chào', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  const keys = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('orbit.health.') || k === 'orbit.tracker.health'));
  expect(await keys()).toEqual(expect.arrayContaining(['orbit.health.plans', 'orbit.tracker.health']));

  await page.getByRole('button', { name: 'Tài khoản và cài đặt' }).click();
  await page.getByRole('button', { name: /Xóa toàn bộ dữ liệu/ }).click();
  await page.getByLabel('Gõ “xóa dữ liệu” để xác nhận').fill('xóa dữ liệu');
  await page.getByTestId('wipe-confirm').click();
  await expect(page.getByTestId('onboarding-step')).toBeVisible();

  expect(await keys()).toEqual([]);
  // Mở lại app: không còn Sức khỏe, vào Tài chính như người mới.
  await page.reload();
  await expect(page.getByTestId('onboarding-step')).toBeVisible();
  await expect(page.getByTestId('health-day-name')).toHaveCount(0);
});

