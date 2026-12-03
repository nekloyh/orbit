/**
 * Galaxy S9+ (D-75): Chromium khổ 412 × 774 (app đã cài, sau thanh trạng thái và ba nút Android), không tai thỏ.
 * Chạy trong project `galaxy-s9plus` của playwright.config.ts; project iPhone bỏ qua file này.
 */
import { test as base, expect, type Page } from '@playwright/test';
import { NOW, addScreen, onboardWithPlan, openAdd, openTab } from './fixtures';

const test = base.extend<{ app: Page }>({
  /** App đã cài trên Android: display-mode standalone (giả lập qua navigator.standalone), không vùng an toàn, giờ cố định. */
  app: async ({ page }, use) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true, configurable: true }));
    await page.clock.setFixedTime(NOW);
    await use(page);
  },
});

async function noSideScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

test('D-75: khổ 412 × 774 — bốn tab và màn Ghi không tràn ngang; thanh tab, số chính, ba núm Ngân sách nằm gọn', async ({ app: page }) => {
  await onboardWithPlan(page, { income: '6200', fixed: { name: 'Tiền nhà', amount: '2KK' } });
  await expect(page.getByTestId('overview-left')).toHaveText('4.200.000');
  const bar = (await page.getByTestId('tab-bar').boundingBox())!;
  expect(bar.y + bar.height).toBeLessThanOrEqual(774);
  expect(Math.round(bar.width)).toBe(412 - 32);
  await noSideScroll(page);
  await page.screenshot({ path: 'test-results/screens/galaxy-s9plus-tong-quan.png' });
  for (const [tab, shot] of [['Giao dịch', 'giao-dich'], ['Thống kê', 'thong-ke'], ['Ngân sách', 'ngan-sach']] as const) {
    await openTab(page, tab);
    await noSideScroll(page);
    await page.screenshot({ path: `test-results/screens/galaxy-s9plus-${shot}.png` });
  }
  const tiles = await page.locator('[data-testid^="tile-"]').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tiles).size).toBe(1); // ba núm một hàng
  const add = await openAdd(page);
  await expect(add.getByTestId('add-save')).toBeInViewport();
  await noSideScroll(page);
  await page.screenshot({ path: 'test-results/screens/galaxy-s9plus-ghi.png' });
});

test('D-75: nút Quay lại của Android đóng lớp trên cùng (thẻ chọn, màn Ghi, bảng, trang), ở tab khác thì về Tổng quan', async ({ app: page }) => {
  await onboardWithPlan(page, { income: '6200' });
  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
  const current = (name: string) => expect(nav.getByRole('button', { name: new RegExp(`^${name}`) })).toHaveAttribute('aria-current', 'page');

  // Màn Ghi có thẻ loại khoản đang mở: lần đầu đóng thẻ, lần sau đóng màn Ghi.
  const add = await openAdd(page);
  await add.getByTestId('add-type').click();
  await expect(add.getByTestId('type-menu')).toBeVisible();
  await page.goBack();
  await expect(add.getByTestId('type-menu')).toHaveCount(0);
  await expect(addScreen(page)).toBeVisible();
  await page.goBack();
  await expect(addScreen(page)).toHaveCount(0);
  await current('Tổng quan');

  // Tab Ngân sách → trang Ví → bảng Thêm ví: lùi từng lớp, rồi về Tổng quan.
  await openTab(page, 'Ngân sách');
  await page.getByTestId('tile-wallets').click();
  const wallets = page.getByRole('region', { name: 'Ví' });
  await page.getByTestId('wallet-add').click();
  const sheet = page.getByRole('dialog', { name: 'Thêm ví' });
  await expect(sheet).toBeVisible();
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(wallets).toBeVisible();
  await page.goBack();
  await expect(wallets).toHaveCount(0);
  await current('Ngân sách');
  await page.goBack();
  await current('Tổng quan');
  await expect(page).toHaveURL(/\/orbit\/$/);

  // Đóng bằng nút trong app thì lịch sử cũng lùi theo: không còn mục thừa, Quay lại tiếp theo là thoát app.
  await page.getByRole('button', { name: 'Tài khoản và cài đặt' }).click();
  await page.getByRole('button', { name: 'Kiểm tra thiết bị' }).click();
  await expect(page.getByTestId('diag-viewport')).toContainText('Khổ màn 412 × 774 điểm');
  await page.getByRole('button', { name: 'Quay lại' }).last().click();
  await page.getByRole('button', { name: 'Quay lại' }).last().click();
  await expect(page.getByRole('region', { name: 'Cài đặt' })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (history.state as { orbit?: number } | null)?.orbit ?? 0)).toBe(0);
});
