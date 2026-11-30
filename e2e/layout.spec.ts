import type { Page } from '@playwright/test';
import { addScreen, back, expect, onboardWithPlan, openAdd, openSettings, openTab, record, test, typeKeys } from './fixtures';

const VH = 812;
const HOME = 34; // thanh Home của iPhone 12 mini

async function box(page: Page, selector: string) {
  return (await page.locator(selector).first().boundingBox())!;
}

async function noHorizontalOverflow(page: Page) {
  const { scroll, width } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: window.innerWidth }));
  expect(scroll).toBeLessThanOrEqual(width);
}

/** Thanh điều hướng theo thiết kế: cao 92 gồm 34 của thanh Home, nút + Vàng 52px. */
async function navFits(page: Page) {
  const nav = await box(page, 'nav');
  expect(Math.round(nav.height)).toBe(92);
  expect(Math.round(nav.y + nav.height)).toBe(VH);
  const plus = (await page.getByTestId('fab-add').boundingBox())!;
  expect(Math.round(plus.width)).toBe(52);
  expect(plus.y + plus.height).toBeLessThanOrEqual(VH - HOME);
}

/** Màn Thêm giao dịch: chip, ghi chú, bàn phím và nút Lưu nằm trọn trên thanh Home, không chồng nhau. */
async function addFits(page: Page) {
  const add = addScreen(page);
  const chips = (await add.getByTestId('add-chips').boundingBox())!;
  const note = (await add.getByLabel('Ghi chú').boundingBox())!;
  const pad = (await add.getByRole('group', { name: 'Bàn phím số' }).boundingBox())!;
  const save = (await add.getByRole('button', { name: /^Lưu / }).boundingBox())!;
  expect(chips.y).toBeGreaterThanOrEqual(50 + 44); // dưới tai thỏ và khối Vàng
  expect(chips.height).toBeGreaterThanOrEqual(52); // ít nhất một hàng chip
  expect(chips.y + chips.height).toBeLessThanOrEqual(note.y + 1);
  expect(note.y + note.height).toBeLessThanOrEqual(pad.y);
  expect(pad.height).toBeGreaterThanOrEqual(4 * 48);
  expect(pad.y + pad.height).toBeLessThanOrEqual(save.y);
  expect(Math.round(save.height)).toBe(52);
  expect(save.y + save.height).toBeLessThanOrEqual(VH - HOME);
}

for (const scheme of ['light', 'dark'] as const) {
  test(`Bố cục iPhone 12 mini (hệ thống ${scheme})`, async ({ app: page }, info) => {
    await page.emulateMedia({ colorScheme: scheme });
    const shot = async (name: string) => {
      await page.waitForTimeout(350); // chờ hiệu ứng mở trang/sheet
      await noHorizontalOverflow(page);
      await page.screenshot({ path: `test-results/screens/${info.project.name}-${scheme}-${name}.png` });
    };

    await onboardWithPlan(page, { income: '6200', fixed: { name: 'Tiền nhà', amount: '2KK' } });
    // Thiết kế chỉ có giao diện sáng: chế độ tối của hệ thống không đổi nền.
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(255, 255, 255)');
    await navFits(page);
    await shot('tong-quan-trong');

    const add = await openAdd(page);
    await typeKeys(add, '65K');
    await addFits(page);
    await shot('them');
    await add.getByLabel('Ghi chú').fill('cà');
    await add.getByRole('radio', { name: 'Thu nhập' }).click();
    await shot('them-thu');
    await add.getByRole('button', { name: 'Đóng' }).click();

    await record(page, '45', 'Ăn uống');
    await record(page, '30', 'Cà phê/Đồ uống');
    await record(page, '1200', 'Mua sắm');
    const cell = (await page.locator('[data-date="2026-12-01"]').boundingBox())!;
    expect(Math.round(cell.height)).toBe(40);
    await shot('tong-quan');
    await expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 12_000 });

    await openTab(page, 'Giao dịch');
    await shot('giao-dich');
    await page.getByTestId('tx-row').first().click();
    await shot('sua-giao-dich');
    await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();

    await openTab(page, 'Thống kê');
    await shot('thong-ke');
    await openTab(page, 'Ngân sách');
    await expect(page.getByTestId('budget-dot')).toBeVisible();
    await shot('ngan-sach');
    await page.getByTestId('budget-scroll').evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
    await shot('ngan-sach-cuoi');
    await page.getByRole('button', { name: 'Sửa ngân sách' }).click();
    await shot('lap-ngan-sach');
    await back(page);

    await openSettings(page);
    await shot('cai-dat');
    await page.getByRole('button', { name: /Sao lưu và khôi phục/ }).click();
    await shot('sao-luu');
    await back(page);
    await page.getByRole('button', { name: /Xóa toàn bộ dữ liệu/ }).click();
    await page.getByLabel('Gõ DELETE để xác nhận').fill('delete');
    await shot('xoa-du-lieu');
    await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
    await back(page);
    await page.getByRole('button', { name: /Đổi tracker/ }).click();
    await shot('chon-tracker');
  });
}
