/** v0.3 tracker Thói quen: H-01 chọn tracker, H-02 thói quen, H-03 Hôm nay, H-04 chuỗi, H-05 lịch, H-06 thống kê, H-07 gợi ý trên máy. */
import type { Page } from '@playwright/test';
import { expect, fab, finishOnboarding, openTab, openTrackerSheet, record, test } from './fixtures';

const VH = 812;
const TOP = 50 + 44;

async function switchTracker(page: Page, name: 'Thói quen' | 'Tài chính') {
  await openTrackerSheet(page);
  const sheet = page.getByRole('dialog', { name: 'Chọn tracker' });
  await sheet.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expect(sheet).toHaveCount(0);
}

async function addHabit(page: Page, name: string, perWeek?: number) {
  await page.getByTestId('fab-habit').click();
  const sheet = page.getByRole('dialog', { name: 'Thói quen mới' });
  await sheet.getByLabel('Tên thói quen').fill(name);
  if (perWeek) {
    await sheet.getByRole('radio', { name: 'Mỗi tuần' }).click();
    await sheet.getByRole('button', { name: `${perWeek} ngày mỗi tuần` }).click();
  }
  await sheet.getByTestId('habit-save').click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText(`Đã thêm "${name}"`);
}

const habitNav = (page: Page) => page.getByRole('navigation', { name: 'Điều hướng chính' });
const row = (page: Page, name: string) => page.getByTestId('habit-row').filter({ hasText: name });

test('H-01: chọn tracker Thói quen, nhớ khi mở lại app, quay lại Tài chính; dữ liệu hai tracker độc lập', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '45', 'Ăn uống');
  await openTrackerSheet(page);
  const sheet = page.getByRole('dialog', { name: 'Chọn tracker' });
  await expect(sheet.getByRole('button', { name: /^Thói quen/ })).toContainText('Đang dùng được');
  await expect(sheet.getByRole('button', { name: /^Tài chính/ })).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-chon-tracker-v03.png' });
  await sheet.getByRole('button', { name: /^Thói quen/ }).click();

  await expect(page.getByTestId('habit-today-count')).toHaveText('0/0');
  await expect(page.getByRole('heading', { name: 'Chưa có thói quen' })).toBeVisible();
  await expect(fab(page)).toHaveCount(0);
  const top = (await page.getByRole('button', { name: /^Đổi tracker, đang chọn Thói quen/ }).boundingBox())!;
  expect(top.y).toBeGreaterThanOrEqual(TOP);
  // D-63: thanh tab kính nổi cao 56, đáy cách đáy màn 22.
  const nav = (await habitNav(page).getByTestId('tab-bar').boundingBox())!;
  expect(Math.round(nav.height)).toBe(56);
  expect(Math.round(nav.y + nav.height)).toBe(VH - 22);

  // Mở lại app: vào thẳng Thói quen, không vẽ màn Tài chính trước (theo dõi DOM từ lúc trang bắt đầu tải).
  await page.addInitScript(() => {
    const w = window as unknown as { sawFinance: boolean };
    w.sawFinance = false;
    new MutationObserver(() => {
      if (document.querySelector('[data-testid="fab-add"]')) w.sawFinance = true;
    }).observe(document, { childList: true, subtree: true });
  });
  await page.reload();
  await expect(page.getByTestId('habit-today-count')).toHaveText('0/0');
  expect(await page.evaluate(() => (window as unknown as { sawFinance: boolean }).sawFinance)).toBe(false);
  await switchTracker(page, 'Tài chính');
  await expect(fab(page)).toBeVisible();
  await openTab(page, 'Giao dịch');
  await expect(page.getByTestId('tx-row')).toHaveCount(1);

  // D-61: Cài đặt không liệt kê các tracker "Sắp có". D-64: chỉ một dòng Tracker (dải Tổng quan không còn nút đổi tracker).
  await page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name: /^Tổng quan/ }).click();
  await expect(page.getByTestId('overview-scroll').getByRole('button', { name: /^Đổi tracker/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Tài khoản và cài đặt' }).click();
  await expect(page.getByTestId('profile-row')).toBeVisible();
  await expect(page.getByText('Sắp có')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Đổi tracker, đang chọn Tài chính' })).toContainText('Tài chính');
});

test('H-02 + H-03 + H-04: thêm thói quen, check-in, hoàn tác, check-in bù hôm qua, chuỗi ngày', async ({ app: page }) => {
  await finishOnboarding(page);
  await switchTracker(page, 'Thói quen');
  await addHabit(page, 'Đọc sách');
  await addHabit(page, 'Tập gym', 3);
  await expect(page.getByTestId('habit-today-count')).toHaveText('0/2');
  await expect(page.getByTestId('habit-row')).toHaveText([/^Đọc sách/, /^Tập gym/]); // thứ tự theo lúc tạo
  await expect(row(page, 'Tập gym')).toContainText('3 ngày mỗi tuần');

  const read = row(page, 'Đọc sách').getByTestId('habit-check');
  await expect(read).toHaveAttribute('aria-checked', 'false');
  const circle = (await read.boundingBox())!;
  expect(Math.round(circle.width)).toBe(44);
  await read.click();
  await expect(read).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('habit-today-count')).toHaveText('1/2');
  await expect(page.getByTestId('toast')).toContainText('Đã xong "Đọc sách"');
  await page.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(page.getByTestId('habit-today-count')).toHaveText('0/2');
  await read.click();
  await expect(row(page, 'Đọc sách').getByTestId('habit-streak')).toHaveText('Chuỗi 1 ngày');

  // Check-in bù hôm qua: thói quen tạo hôm nay, ngày bắt đầu lùi về hôm qua, chuỗi thành 2.
  await page.getByRole('radio', { name: 'Hôm qua' }).click();
  await expect(page.getByTestId('habit-today-count')).toHaveText('0/2');
  await row(page, 'Đọc sách').getByTestId('habit-check').click();
  await expect(page.getByTestId('habit-today-count')).toHaveText('1/2');
  await page.getByRole('radio', { name: 'Hôm nay' }).click();
  await expect(page.getByRole('radio', { name: 'Hôm nay' })).toHaveAttribute('aria-checked', 'true');
  await expect(row(page, 'Đọc sách').getByTestId('habit-streak')).toHaveText('Chuỗi 2 ngày');
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-thoi-quen-hom-nay.png' });

  // Chạm lại để bỏ.
  await row(page, 'Đọc sách').getByTestId('habit-check').click();
  await expect(page.getByTestId('habit-today-count')).toHaveText('0/2');
  await expect(page.getByTestId('toast')).toContainText('Đã bỏ đánh dấu "Đọc sách"');
  await page.getByRole('radio', { name: 'Hôm qua' }).click();
  await expect(page.getByTestId('habit-today-count')).toHaveText('1/2'); // chỉ bỏ check-in hôm nay, hôm qua còn
});

test('H-05 + H-06 + H-07: lịch theo tỷ lệ, sửa check-in ngày cũ; thống kê tháng; gợi ý trên máy', async ({ app: page }) => {
  await finishOnboarding(page);
  await switchTracker(page, 'Thói quen');
  await addHabit(page, 'Đọc sách');
  await addHabit(page, 'Đi bộ');
  await expect(page.getByTestId('habit-row')).toHaveText([/^Đọc sách/, /^Đi bộ/]); // theo lúc tạo, không theo tên

  await habitNav(page).getByRole('button', { name: /^Lịch/ }).click();
  const cal = page.getByTestId('habit-calendar');
  // Có thói quen mà chưa làm: viền liền; chưa có thói quen: viền đứt.
  await expect(cal.locator('[data-date="2026-12-01"]')).toHaveAttribute('data-level', '0');
  await expect(cal.locator('[data-date="2026-12-01"]')).toHaveCSS('border-top-style', 'solid');
  await habitNav(page).getByRole('button', { name: /^Hôm nay/ }).click();
  await row(page, 'Đọc sách').getByTestId('habit-check').click();
  await habitNav(page).getByRole('button', { name: /^Lịch/ }).click();
  await expect(cal.locator('[data-date="2026-12-01"]')).toHaveAttribute('data-level', '2'); // 1/2 thói quen
  await expect(cal.locator('[data-date="2026-12-01"]')).toHaveAttribute('aria-label', '1/12: xong 1/2');
  await expect(cal.locator('[data-date="2026-12-02"]')).toBeDisabled();

  // Tháng 11: chưa có thói quen (viền đứt); chạm 30/11 rồi check-in bù.
  await page.getByRole('button', { name: /^Chọn tháng/ }).click();
  await page.getByRole('dialog', { name: 'Chọn tháng' }).getByRole('button', { name: /^Tháng 11/ }).click();
  await expect(cal.locator('[data-date="2026-11-30"]')).toHaveAttribute('aria-label', '30/11: chưa có thói quen');
  await expect(cal.locator('[data-date="2026-11-30"]')).toHaveCSS('border-top-style', 'dashed');
  await cal.locator('[data-date="2026-11-30"]').click();
  const list = page.getByTestId('habit-day-list');
  await expect(list.getByTestId('habit-row')).toHaveText([/^Đọc sách/, /^Đi bộ/]);
  await list.getByTestId('habit-row').filter({ hasText: 'Đi bộ' }).getByTestId('habit-check').click();
  await expect(cal.locator('[data-date="2026-11-30"]')).toHaveAttribute('data-level', '4'); // Đi bộ bắt đầu 30/11, Đọc sách chưa
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-thoi-quen-lich.png' });

  await habitNav(page).getByRole('button', { name: /^Thống kê/ }).click();
  await page.getByRole('button', { name: /^Chọn tháng/ }).click();
  await page.getByRole('dialog', { name: 'Chọn tháng' }).getByRole('button', { name: /^Tháng 12/ }).click();
  await expect(page.getByTestId('habit-stat')).toHaveCount(2);
  await expect(page.getByTestId('habit-stat').filter({ hasText: 'Đọc sách' })).toContainText('1/1 lần · 100%');
  await expect(page.getByTestId('habit-stat').filter({ hasText: 'Đi bộ' })).toContainText('0/1 lần · 0%');
  await expect(page.getByTestId('habit-perfect')).toContainText('0');
  await expect(page.getByTestId('habit-tips').locator('li')).not.toHaveCount(0);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-thoi-quen-thong-ke.png' });
});

test('H-02: sửa tên và mục tiêu, ẩn có hoàn tác, hiện lại', async ({ app: page }) => {
  await finishOnboarding(page);
  await switchTracker(page, 'Thói quen');
  await addHabit(page, 'Thiền');
  await habitNav(page).getByRole('button', { name: /^Thói quen/ }).click();
  await page.getByRole('button', { name: /^Thiền/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Sửa thói quen' });
  await expect(sheet.getByTestId('habit-goal-note')).toHaveCount(0);
  await sheet.getByLabel('Tên thói quen').fill('Thiền 10 phút');
  await sheet.getByRole('radio', { name: 'Mỗi tuần' }).click();
  await sheet.getByRole('button', { name: '5 ngày mỗi tuần' }).click();
  await expect(sheet.getByTestId('habit-goal-note')).toContainText('tính lại theo mục tiêu mới'); // D-31
  await sheet.getByTestId('habit-save').click();
  await expect(page.getByRole('button', { name: /^Thiền 10 phút/ })).toContainText('5 ngày mỗi tuần');
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-thoi-quen-danh-sach.png' });

  await page.getByRole('button', { name: /^Thiền 10 phút/ }).click();
  await page.getByRole('dialog', { name: 'Sửa thói quen' }).getByRole('button', { name: 'Ẩn thói quen này' }).click();
  await expect(page.getByTestId('toast')).toContainText('Đã ẩn "Thiền 10 phút"');
  await expect(page.getByRole('button', { name: 'Hiện lại Thiền 10 phút' })).toBeVisible();
  await page.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(page.getByRole('button', { name: 'Hiện lại Thiền 10 phút' })).toHaveCount(0);

  await page.getByRole('button', { name: /^Thiền 10 phút/ }).click();
  await page.getByRole('dialog', { name: 'Sửa thói quen' }).getByRole('button', { name: 'Ẩn thói quen này' }).click();
  await habitNav(page).getByRole('button', { name: /^Hôm nay/ }).click();
  await expect(page.getByTestId('habit-today-count')).toHaveText('0/0');
  await habitNav(page).getByRole('button', { name: /^Thói quen/ }).click();
  await page.getByRole('button', { name: 'Hiện lại Thiền 10 phút' }).click();
  await habitNav(page).getByRole('button', { name: /^Hôm nay/ }).click();
  await expect(page.getByTestId('habit-today-count')).toHaveText('0/1');
});

test('D-30: tuần đã đủ thì ngày nghỉ tính là xong; ẩn thói quen không đổi lịch các ngày trước; tháng Thói quen tách khỏi Tài chính', async ({ app: page }) => {
  await finishOnboarding(page);
  await switchTracker(page, 'Thói quen');
  await addHabit(page, 'Tập gym', 1);
  await addHabit(page, 'Đọc sách');
  // Thói quen 1 lần/tuần: check-in hôm qua (thứ Hai 30/11, cùng tuần) là đủ tuần, hôm nay nghỉ vẫn tính là xong.
  await page.getByRole('radio', { name: 'Hôm qua' }).click();
  await row(page, 'Tập gym').getByTestId('habit-check').click();
  await row(page, 'Đọc sách').getByTestId('habit-check').click();
  await page.getByRole('radio', { name: 'Hôm nay' }).click();
  await expect(page.getByTestId('habit-today-count')).toHaveText('1/2');
  await expect(row(page, 'Tập gym').getByTestId('habit-week-met')).toHaveText('Đủ tuần');
  await expect(row(page, 'Tập gym').getByTestId('habit-check')).toHaveAttribute('aria-checked', 'false');

  // Thống kê: tuần đầu chưa hết thì chưa tính, không kéo tỷ lệ chung xuống.
  await habitNav(page).getByRole('button', { name: /^Thống kê/ }).click();
  await expect(page.getByTestId('habit-stat').filter({ hasText: 'Đọc sách' })).toContainText('0/1 lần · 0%');

  // Ẩn Đọc sách hôm nay: ô 30/11 vẫn 2/2, danh sách ngày đó vẫn có Đọc sách.
  await habitNav(page).getByRole('button', { name: /^Thói quen/ }).click();
  await page.getByRole('button', { name: /^Đọc sách/ }).click();
  await page.getByRole('dialog', { name: 'Sửa thói quen' }).getByRole('button', { name: 'Ẩn thói quen này' }).click();
  await habitNav(page).getByRole('button', { name: /^Lịch/ }).click();
  const cal = page.getByTestId('habit-calendar');
  await page.getByRole('button', { name: /^Chọn tháng/ }).click();
  const months = page.getByRole('dialog', { name: 'Chọn tháng' });
  await expect(months.getByRole('button', { name: /^Tháng 1\/2027/ })).toHaveCount(0); // Thói quen không có tháng sau
  await months.getByRole('button', { name: /^Tháng 11/ }).click();
  await expect(cal.locator('[data-date="2026-11-30"]')).toHaveAttribute('aria-label', '30/11: xong 2/2');
  await cal.locator('[data-date="2026-11-30"]').click();
  await expect(page.getByTestId('habit-day-list').getByTestId('habit-row')).toHaveText([/^Tập gym/, /^Đọc sách/]);

  // Tháng của Thói quen không làm đổi tháng của Tài chính.
  await habitNav(page).getByRole('button', { name: /^Hôm nay/ }).click();
  await switchTracker(page, 'Tài chính');
  await expect(page.getByRole('button', { name: 'Tháng 12', exact: true })).toBeVisible(); // tên tháng ở đầu Tổng quan (D-70)
});
