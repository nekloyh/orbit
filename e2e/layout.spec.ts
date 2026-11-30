import type { Page } from '@playwright/test';
import { back, expect, onboardWithPlan, openTab, record, test, typeKeys } from './fixtures';

async function box(page: Page, selector: string) {
  return (await page.locator(selector).first().boundingBox())!;
}

async function noHorizontalOverflow(page: Page) {
  const { scroll, width } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: window.innerWidth }));
  expect(scroll).toBeLessThanOrEqual(width);
}

/** Màn Nhập: vùng thẻ không chồng lên phần nhập; bàn phím, lưới danh mục, thanh tab nằm trọn trong màn hình. */
async function entryFits(page: Page) {
  const vh = page.viewportSize()!.height;
  const top = await box(page, '[data-testid=entry-top]');
  const kinds = await box(page, '[role=radiogroup]');
  const grid = await box(page, '[data-testid=tile-grid]');
  const pad = await box(page, '[aria-label="Bàn phím số"]');
  const nav = await box(page, 'nav');
  expect(top.y).toBeGreaterThanOrEqual(50); // dưới tai thỏ
  expect(top.y + top.height).toBeLessThanOrEqual(kinds.y + 1);
  expect(grid.y + grid.height).toBeLessThanOrEqual(pad.y);
  expect(pad.y + pad.height).toBeLessThanOrEqual(nav.y + 1);
  expect(nav.y + nav.height).toBeLessThanOrEqual(vh + 1);
  expect(pad.height).toBeGreaterThanOrEqual(4 * 44); // phím ≥ 44pt theo HIG
  const card = page.getByTestId('insight-card');
  if (await card.count()) {
    const c = (await card.boundingBox())!;
    expect(c.y + c.height).toBeLessThanOrEqual(top.y + top.height + 1); // thẻ hiện trọn, không bị cắt
  }
}

for (const scheme of ['light', 'dark'] as const) {
  test(`Bố cục iPhone 12 mini (${scheme})`, async ({ app: page }, info) => {
    await page.emulateMedia({ colorScheme: scheme });
    const shot = async (name: string) => {
      await page.waitForTimeout(350); // chờ hiệu ứng mở trang/sheet
      await noHorizontalOverflow(page);
      await page.screenshot({ path: `test-results/screens/${info.project.name}-${scheme}-${name}.png` });
    };

    await onboardWithPlan(page, { income: '6,2tr', fixed: { name: 'Tiền nhà', amount: '2tr' } });
    await record(page, '45', 'Ăn uống');
    await record(page, '30', 'Cà phê/Đồ uống');
    await expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 8000 });
    await entryFits(page);
    await shot('nhap');

    // Vượt hạn mức ngày → thẻ cảnh báo; mở "Vì sao?" (thẻ cao nhất) vẫn không đè phần nhập.
    await record(page, '1,2tr', 'Mua sắm');
    await expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 8000 });
    await expect(page.getByTestId('insight-card')).toBeVisible();
    await entryFits(page);
    await shot('nhap-the');
    await page.getByRole('button', { name: 'Vì sao?' }).click();
    await shot('nhap-the-vi-sao');
    await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
    await page.getByRole('button', { name: 'Đóng thông điệp' }).click();

    await typeKeys(page, '35');
    await page.getByLabel('Ghi chú').fill('cà phê sữa');
    await shot('nhap-goi-y');
    await page.getByLabel('Ghi chú').fill('');
    await page.getByLabel('Ghi chú').blur();
    await typeKeys(page, 'C');

    await openTab(page, 'Tổng quan');
    await shot('tong-quan');
    await page.getByTestId('overview-scroll').evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
    await shot('tong-quan-cuoi');
    await openTab(page, 'Sổ');
    await shot('so');
    await page.getByTestId('tx-row').first().click();
    await shot('sua-giao-dich');
    await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();

    await openTab(page, 'Tổng quan');
    await page.getByRole('button', { name: 'Cài đặt' }).click();
    await shot('cai-dat');
    await page.getByRole('button', { name: /Sao lưu và khôi phục/ }).click();
    await shot('sao-luu');
    await back(page);
    await page.getByRole('button', { name: /Xóa toàn bộ dữ liệu/ }).click();
    await page.getByLabel('Gõ DELETE để xác nhận').fill('delete');
    await shot('xoa-du-lieu');
    await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
    await back(page);
    await page.getByRole('button', { name: 'Sửa', exact: true }).click();
    const plan = page.getByRole('region', { name: /Kế hoạch/ });
    const title = (await plan.getByRole('heading', { level: 1 }).boundingBox())!;
    const backBtn = (await plan.getByRole('button', { name: 'Quay lại' }).boundingBox())!;
    expect(backBtn.height).toBeLessThan(40); // "Quay lại" không xuống dòng
    expect(title.x).toBeGreaterThanOrEqual(backBtn.x + backBtn.width);
    await shot('ke-hoach');
  });
}
