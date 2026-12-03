import type { Locator, Page } from '@playwright/test';
import { addScreen, addTab, back, editScreen, expect, onboardWithPlan, openAdd, openSettings, openTab, openTrackerSheet, record, test, typeKeys } from './fixtures';

const VH = 812;
const BOTTOM = 20; // UI-02: nút và nhãn cách mép dưới 20pt (thanh Home 34pt, phần dưới 14pt là vùng vuốt)
const TOP = 50 + 44; // UI-01: tai thỏ 50pt + 44pt dưới vùng mờ của thanh trạng thái

async function noHorizontalOverflow(page: Page) {
  const { scroll, width } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: window.innerWidth }));
  expect(scroll).toBeLessThanOrEqual(width);
}

/** D-63: thanh tab kính nổi cao 56, cách mép màn 16, đáy cách đáy màn 22; ô Ghi rộng một ô (vùng chạm 56 cao), cách mép dưới ít nhất 20. */
async function navFits(page: Page) {
  const bar = (await page.getByTestId('tab-bar').boundingBox())!;
  expect(Math.round(bar.height)).toBe(56);
  expect(Math.round(bar.y + bar.height)).toBe(VH - 22);
  expect(Math.round(bar.x)).toBe(16);
  const plus = (await page.getByTestId('fab-add').boundingBox())!;
  expect(Math.round(plus.height)).toBe(56);
  expect(plus.y + plus.height).toBeLessThanOrEqual(VH - BOTTOM);
}

/** UI-01: hàng đầu tiên của màn hoặc trang (tên, nút) bắt đầu từ 94pt trở xuống, tránh vùng mờ. */
async function topClear(first: Locator) {
  const y = (await first.boundingBox())!.y;
  expect(y).toBeGreaterThanOrEqual(TOP);
}

/** Màn Thêm giao dịch: chip, ghi chú, bàn phím và nút Lưu nằm trọn trên thanh Home, không chồng nhau. */
async function addFits(page: Page, add: Locator = addScreen(page)) {
  await expect(add).toBeVisible();
  await add.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  const chips = (await add.getByTestId('add-chips').boundingBox())!;
  const note = (await add.getByLabel('Ghi chú').boundingBox())!;
  const pad = (await add.getByRole('group', { name: 'Bàn phím số' }).boundingBox())!;
  const save = (await add.getByTestId('add-save').boundingBox())!;
  const close = (await add.getByRole('button', { name: 'Đóng' }).boundingBox())!;
  expect(close.y).toBeGreaterThanOrEqual(TOP); // UI-01: hàng nút đầu tiên dưới vùng mờ
  expect(chips.y).toBeGreaterThanOrEqual(TOP); // dưới tai thỏ và khối Vàng
  expect(chips.height).toBeGreaterThanOrEqual(52); // ít nhất một hàng chip
  expect(chips.y + chips.height).toBeLessThanOrEqual(note.y + 1);
  expect(note.y + note.height).toBeLessThanOrEqual(pad.y);
  expect(pad.height).toBeGreaterThanOrEqual(4 * 44);
  expect(pad.y + pad.height).toBeLessThanOrEqual(save.y);
  expect(Math.round(save.height)).toBe(48);
  expect(save.y + save.height).toBeLessThanOrEqual(VH - BOTTOM);
}

for (const scheme of ['light', 'dark'] as const) {
  test(`Bố cục iPhone 12 mini (hệ thống ${scheme})`, async ({ app: page }, info) => {
    test.setTimeout(90_000); // đi qua mọi màn và chụp ảnh
    await page.emulateMedia({ colorScheme: scheme });
    const shot = async (name: string) => {
      await page.waitForTimeout(350); // chờ hiệu ứng mở trang/sheet
      await noHorizontalOverflow(page);
      await page.screenshot({ path: `test-results/screens/${info.project.name}-${scheme}-${name}.png` });
    };

    await onboardWithPlan(page, { income: '6200', fixed: { name: 'Tiền nhà', amount: '2KK' } });
    // Thiết kế chỉ có giao diện sáng: chế độ tối của hệ thống không đổi nền. Khung app trắng; nền trang Vàng theo dải trên ở Tổng quan (D-52).
    await expect(page.locator('#root > div').first()).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(255, 240, 191)');
    await navFits(page);
    await topClear(page.getByRole('button', { name: /^Chọn tháng, đang xem tháng 12/ }));
    await shot('tong-quan-trong');

    const add = await openAdd(page);
    await typeKeys(add, '65K');
    await addFits(page);
    await shot('them');
    await add.getByLabel('Ghi chú').fill('cà');
    await addTab(add, 'Thu').click();
    await shot('them-thu');
    await add.getByRole('button', { name: 'Đóng' }).click();

    await record(page, '45', 'Ăn uống');
    await record(page, '30', 'Cà phê/Đồ uống');
    await record(page, '1200', 'Mua sắm');
    const cell = (await page.locator('[data-date="2026-12-01"]').boundingBox())!;
    expect(Math.round(cell.height)).toBe(46); // D-64: ô lịch 46 cao, vùng chạm từ 44
    await shot('tong-quan');
    await expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 12_000 });

    await openTab(page, 'Giao dịch');
    await topClear(page.locator('h1:visible'));
    await shot('giao-dich');
    await page.getByTestId('tx-row').first().click();
    // D-58: sửa giao dịch dùng chung màn Thêm, cùng bố cục: chip, ghi chú, bàn phím, nút lưu vừa một màn.
    await addFits(page, editScreen(page));
    await shot('sua-giao-dich');
    await editScreen(page).getByRole('button', { name: 'Đóng' }).click();

    await openTab(page, 'Thống kê');
    await topClear(page.locator('h1:visible'));
    await shot('thong-ke');
    await openTab(page, 'Ngân sách');
    await expect(page.getByTestId('budget-dot')).toBeVisible();
    await shot('ngan-sach');
    await page.getByTestId('budget-scroll').evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
    await shot('ngan-sach-cuoi');
    await page.getByTestId('wallet-balance').first().click();
    await topClear(page.getByRole('region', { name: 'Ví' }).locator('h1'));
    await shot('vi');
    await page.getByTestId('wallet-row-bank').click();
    await shot('vi-so-du');
    await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
    await page.getByRole('button', { name: 'Chuyển tiền giữa ví' }).click();
    await typeKeys(addScreen(page), '2KK');
    await addFits(page);
    await shot('chuyen-vi');
    await addScreen(page).getByRole('button', { name: 'Đóng' }).click();
    await back(page);
    await page.getByRole('button', { name: 'Sửa ngân sách' }).click();
    await shot('lap-ngan-sach');
    await back(page);

    await openSettings(page);
    await topClear(page.getByRole('region', { name: 'Cài đặt' }).locator('h1'));
    await shot('cai-dat');
    await page.getByTestId('ai-row').click();
    await topClear(page.getByRole('region', { name: 'AI' }).locator('h1'));
    await shot('ai');
    await back(page);
    await page.getByRole('button', { name: /Sao lưu và khôi phục/ }).click();
    await shot('sao-luu');
    await back(page);
    await page.getByRole('button', { name: /Xóa toàn bộ dữ liệu/ }).click();
    await page.getByLabel('Gõ DELETE để xác nhận').fill('delete');
    await shot('xoa-du-lieu');
    await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
    await back(page);
    await openTrackerSheet(page);
    await shot('chon-tracker');
  });
}
