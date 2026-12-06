/**
 * Bộ thử v0.17 (nhánh feat/v0.17-phep-thu): trang chính sách quyền riêng tư tự đứng được, và màn Phép thử máy trên bản
 * web (bật bằng localStorage['orbit.lab'] = '1'; trong APK màn này luôn hiện). Phần native (plugin, khởi động nguội) kiểm
 * trên máy ảo Android, xem docs/PHEP-THU-v0.17.md.
 */
import { expect, finishOnboarding, openSettings, record, test } from './fixtures';

test('M-15: privacy.html không có script, không tải gì từ nơi khác, có tiếng Việt và tiếng Anh, liên hệ qua Issues', async ({ page }) => {
  const res = await page.request.get('./privacy.html');
  expect(res.ok()).toBe(true);
  const html = await res.text();
  expect(html).not.toMatch(/<script/i);
  // Mọi src/href ra ngoài chỉ là link Issues của repo.
  const external = [...html.matchAll(/(?:src|href)="(https?:[^"]+)"/g)].map((m) => m[1]);
  expect(external.every((u) => u!.startsWith('https://github.com/') && u!.endsWith('/orbit/issues'))).toBe(true);
  expect(html).toContain('Chính sách quyền riêng tư của Orbit');
  expect(html).toContain('Orbit privacy policy');
  expect(html).toContain('api.openai.com');
});

test('Cài đặt có link chính sách quyền riêng tư; Phép thử máy ẩn khi chưa bật', async ({ app: page }) => {
  await finishOnboarding(page);
  await openSettings(page);
  const popup = page.waitForEvent('popup');
  await page.getByTestId('privacy-row').click();
  await expect(await popup).toHaveURL(/\/orbit\/privacy\.html$/);
  await page.getByRole('button', { name: 'Kiểm tra thiết bị' }).click();
  await expect(page.getByTestId('diag-viewport')).toBeVisible();
  await expect(page.getByTestId('lab-open')).toHaveCount(0);
});

test('Phép thử máy (web): có dữ liệu thật thì nhắc sao lưu và bắt gõ DELETE; nạp 2.000 khoản rồi đo cuộn', async ({ app: page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => localStorage.setItem('orbit.lab', '1'));
  await finishOnboarding(page);
  await record(page, '35', 'Ăn uống');
  await openSettings(page);
  await page.getByRole('button', { name: 'Kiểm tra thiết bị' }).click();
  await page.getByTestId('lab-open').click();
  await expect(page.getByTestId('lab-page')).toBeVisible();
  await expect(page.getByTestId('lab-real-data')).toContainText('dữ liệu thật: 1 khoản');
  // Lần Lưu ở trên xảy ra trước khi mở màn này (đầu đo chưa cài) nên chưa có số.
  await expect(page.getByTestId('lab-save')).toContainText('Trung vị 0 lần');

  await page.getByTestId('lab-seed-2000').click();
  const confirm = page.getByTestId('lab-confirm');
  await expect(confirm).toBeDisabled();
  await page.getByLabel('Gõ DELETE để xác nhận').fill('DELETE');
  await expect(confirm).toBeEnabled();
  await confirm.click();
  // Nạp xong app tải lại (các trang chồng biến mất), vào thẳng Tổng quan với dữ liệu thử.
  await expect(page.getByTestId('lab-page')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId('overview-left')).toBeVisible();
  const txCount = () =>
    page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const r = indexedDB.open('orbit');
          r.onsuccess = () => {
            const c = r.result.transaction('transactions').objectStore('transactions').count();
            c.onsuccess = () => resolve(c.result);
          };
        }),
    );
  await expect.poll(txCount).toBeGreaterThan(1900);
  const count = await txCount();

  await openSettings(page);
  await page.getByRole('button', { name: 'Kiểm tra thiết bị' }).click();
  await page.getByTestId('lab-open').click();
  await expect(page.getByTestId('lab-real-data')).toHaveCount(0);
  await expect(page.getByTestId('lab-page')).toContainText('khoản thử (2000)');
  // Dữ liệu thử vẫn phải gõ DELETE mới xóa được.
  await page.getByTestId('lab-wipe').click();
  await expect(page.getByTestId('lab-confirm')).toBeDisabled();
  await page.getByRole('button', { name: 'Đóng' }).last().click();
  await page.getByTestId('lab-scroll').click();
  // Đo 1 s chu kỳ màn hình + 5 s cuộn, rồi tự mở lại màn này.
  await expect(page.getByTestId('lab-scroll-runs').locator('li')).toHaveCount(1, { timeout: 30_000 });
  await expect(page.getByTestId('lab-scroll-runs')).toContainText(`${count} khoản`);
});
