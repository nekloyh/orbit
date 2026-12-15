/** v0.17 tracker Sức khỏe (D-120): chọn tracker, Hôm nay (trống, dữ liệu mẫu, sẵn sàng, đau), Ghi nhanh cân nặng. */
import type { Page } from '@playwright/test';
import { expect, fab, finishOnboarding, openHealth, openTrackerSheet, switchTracker, test } from './fixtures';

const targets = (page: Page) => page.getByTestId('health-target');
const chips = (page: Page) => page.getByRole('group', { name: 'Hôm nay thấy thế nào?' });

test('chọn Sức khỏe từ Cài đặt: màu riêng, trống thì mời tạo lịch, nhớ khi mở lại, quay về Tài chính', async ({ app: page }) => {
  await finishOnboarding(page);
  const sheet = await openTrackerSheet(page);
  await expect(sheet.getByRole('button', { name: /^Sức khỏe/ })).toContainText('Lịch tập, cân nặng · bản thử');
  await sheet.getByRole('button', { name: /^Sức khỏe/ }).click();
  await expect(sheet).toHaveCount(0);

  await expect(page.getByTestId('health-shell')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Chưa có lịch tập' })).toBeVisible();
  await expect(fab(page)).toHaveCount(0);
  await expect(page.getByTestId('fab-health')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Bắt đầu buổi' })).toHaveCount(0);
  // D-120: không dùng vàng; thanh trạng thái theo mép trên của khối Cực quang.
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#e3f4ec');
  await expect(page.getByTestId('tab-band')).toHaveClass(/hero-suc-khoe/);

  await page.getByRole('button', { name: 'Tạo lịch với Claude' }).click();
  await expect(page.getByRole('heading', { name: 'Chưa có lịch tập' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name: 'Kế hoạch' })).toHaveAttribute('aria-current', 'page');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Chưa có lịch tập' })).toBeVisible();
  await page.getByRole('button', { name: 'Tài khoản và cài đặt' }).click();
  await expect(page.getByRole('button', { name: 'Đổi tracker, đang chọn Sức khỏe' })).toContainText('Sức khỏe');
  await page.getByRole('button', { name: 'Quay lại' }).click();

  await switchTracker(page, 'Tài chính');
  await expect(fab(page)).toBeVisible();
  await expect(page.getByTestId('health-shell')).toHaveCount(0);
  // Màu thông báo Cực quang chỉ ở Sức khỏe: về Tài chính thì thông báo lại màu Trăng, Nắng như cũ.
  expect(await page.evaluate(() => document.documentElement.dataset.tracker)).toBeUndefined();
});

test('Hôm nay với dữ liệu mẫu: buổi 5/18, lý do giữ mức (bước lớn), Hơi mệt bớt hiệp, Đau gối bỏ bài, bắt đầu rồi tiếp tục', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await expect(page.getByTestId('health-today-line')).toContainText('buổi 5/18');
  await expect(page.getByTestId('health-summary')).toHaveText(/^6 bài · khoảng \d+ phút$/);
  await expect(targets(page)).toHaveCount(6);
  const first = targets(page).first();
  await expect(first).toContainText('Đá đùi máy');
  await expect(first).toContainText('3 × 12–15 · 30 kg · tựa lưng 4, đệm đùi 2');
  await expect(first.getByTestId('health-reason')).toHaveText('Giữ 30 kg: bước 5 kg là bước lớn, cần đủ đỉnh hai buổi liền');
  // Hình của bài là <img> có alt rỗng (tên đã ở cạnh), không phải SVG chèn vào trang.
  await expect(first.locator('img')).toHaveAttribute('alt', '');
  await expect(first.locator('img')).toHaveAttribute('src', /^data:image\/svg\+xml/);
  await expect(chips(page).getByRole('button', { name: 'Khỏe' })).toHaveAttribute('aria-pressed', 'true');

  await chips(page).getByRole('button', { name: 'Hơi mệt' }).click();
  await expect(chips(page).getByRole('button', { name: 'Hơi mệt' })).toHaveAttribute('aria-pressed', 'true');
  await expect(first).toContainText('2 × 12–15 · 30 kg');
  await expect(first.getByTestId('health-reason')).toHaveText('Bớt 1 hiệp: hôm nay hơi mệt');

  await chips(page).getByRole('button', { name: 'Đau…' }).click();
  const regions = page.getByRole('dialog', { name: 'Đau chỗ nào?' });
  await expect(regions.getByTestId('region-done')).toBeDisabled();
  await regions.getByRole('button', { name: 'Gối' }).click();
  await regions.getByTestId('region-done').click();
  await expect(regions).toHaveCount(0);
  await expect(chips(page).getByRole('button', { name: 'Đau gối' })).toHaveAttribute('aria-pressed', 'true');
  await expect(targets(page)).toHaveCount(4);
  await expect(page.getByTestId('health-dropped')).toContainText('Bỏ "Đá đùi máy": đang đau gối, không có bài thay thế hợp');
  await expect(page.getByTestId('health-dropped')).toContainText('Bỏ "Móc đùi máy ngồi"');

  await page.getByTestId('health-start').click();
  const session = page.getByRole('region', { name: 'Đang tập' });
  await expect(session).toBeVisible();
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await expect(session).toHaveCount(0);
  await expect(page.getByTestId('health-start')).toHaveText('Tiếp tục buổi');
  // Buổi dở giữ câu trả lời lúc bắt đầu; mở lại app vẫn còn buổi dở.
  await expect(chips(page).getByRole('button', { name: 'Đau gối' })).toBeDisabled();
  await page.reload();
  await expect(page.getByTestId('health-start')).toHaveText('Tiếp tục buổi');
});

test('Ghi nhanh cân nặng: kiểm 20–300 kg, nhận dấu phẩy, danh sách gần đây, xóa có hoàn tác', async ({ app: page }) => {
  await openHealth(page);
  await page.getByTestId('fab-health').click();
  const sheet = page.getByRole('dialog', { name: 'Ghi nhanh' });
  await expect(sheet.getByLabel('Ngày')).toHaveValue('2026-12-01');
  await sheet.getByLabel('Cân nặng (kg)').fill('12');
  await sheet.getByTestId('health-kg-save').click();
  await expect(sheet).toContainText('Cân nặng từ 20 đến 300 kg.');
  await sheet.getByLabel('Cân nặng (kg)').fill('72,5');
  await sheet.getByTestId('health-kg-save').click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã ghi 72,5 kg');
  // D-120: không vàng ở tracker này: chữ thông báo và "Hoàn tác" màu Cực quang (#DDF2E8, #7ED3B2), không phải Trăng, Nắng.
  await expect(page.getByTestId('toast').locator('span').first()).toHaveCSS('color', 'rgb(221, 242, 232)');
  await expect(page.getByTestId('toast').getByRole('button', { name: 'Hoàn tác' })).toHaveCSS('color', 'rgb(126, 211, 178)');

  await page.getByTestId('fab-health').click();
  const rows = page.getByRole('dialog', { name: 'Ghi nhanh' }).getByTestId('health-kg-row');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Hôm nay');
  await expect(rows.first()).toContainText('72,5 kg');
  await rows.first().getByRole('button', { name: /^Xóa 72,5 kg/ }).click();
  await expect(rows).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã xóa 72,5 kg');
  await page.getByTestId('toast').getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(rows).toHaveCount(1);
});
