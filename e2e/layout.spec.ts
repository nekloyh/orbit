import type { Locator, Page } from '@playwright/test';
import { addScreen, back, editScreen, expect, onboardWithPlan, openAdd, openSettings, openTab, openTrackerSheet, pickType, record, safeTop, settle, test, typeKeys } from './fixtures';

const VH = (page: Page) => page.viewportSize()!.height;
const BOTTOM = 20; // UI-02: nút và nhãn cách mép dưới 20pt (thanh Home 34pt, phần dưới 14pt là vùng vuốt)
const TOP = (page: Page) => safeTop(page) + 44; // UI-01: tai thỏ hay Dynamic Island + 44pt dưới vùng mờ của thanh trạng thái

async function noHorizontalOverflow(page: Page) {
  const { scroll, width } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: window.innerWidth }));
  expect(scroll).toBeLessThanOrEqual(width);
}

/** D-63: thanh tab kính nổi cao 56, cách mép màn 16, đáy cách đáy màn 22; ô Ghi rộng một ô (vùng chạm 56 cao), cách mép dưới ít nhất 20. */
async function navFits(page: Page) {
  const bar = (await page.getByTestId('tab-bar').boundingBox())!;
  expect(Math.round(bar.height)).toBe(56);
  expect(Math.round(bar.y + bar.height)).toBe(VH(page) - 22);
  expect(Math.round(bar.x)).toBe(16);
  const plus = (await page.getByTestId('fab-add').boundingBox())!;
  expect(Math.round(plus.height)).toBe(56);
  expect(plus.y + plus.height).toBeLessThanOrEqual(VH(page) - BOTTOM);
}

/** UI-01: hàng đầu tiên của màn hoặc trang (tên, nút) nằm dưới vùng mờ (từ 94pt ở iPhone 12 mini, 103pt ở iPhone 15 Plus). */
async function topClear(first: Locator) {
  const y = (await first.boundingBox())!.y;
  expect(y).toBeGreaterThanOrEqual(TOP(first.page()));
}

/** Màn Ghi (D-71): ghi chú trên khối Trăng, rồi danh mục, bàn phím và nút Lưu nằm trọn trên thanh Home, không chồng nhau. */
async function addFits(page: Page, add: Locator = addScreen(page)) {
  await expect(add).toBeVisible();
  await add.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  const chips = (await add.getByTestId('add-chips').boundingBox())!;
  const note = (await add.getByLabel('Ghi chú').boundingBox())!;
  const pad = (await add.getByRole('group', { name: 'Bàn phím số' }).boundingBox())!;
  const save = (await add.getByTestId('add-save').boundingBox())!;
  const close = (await add.getByRole('button', { name: 'Đóng' }).boundingBox())!;
  expect(close.y).toBeGreaterThanOrEqual(TOP(page)); // UI-01: hàng nút đầu tiên dưới vùng mờ
  expect(note.y).toBeGreaterThanOrEqual(TOP(page)); // dưới tai thỏ
  expect(note.y + note.height).toBeLessThanOrEqual(chips.y + 1);
  expect(chips.height).toBeGreaterThanOrEqual(76); // một hàng núm danh mục có tên
  expect(chips.y + chips.height).toBeLessThanOrEqual(pad.y);
  expect(pad.height).toBeGreaterThanOrEqual(4 * (VH(page) >= 900 ? 56 : 44)); // D-137: màn cao thì phím cao 56
  expect(pad.y + pad.height).toBeLessThanOrEqual(save.y);
  expect(Math.round(save.height)).toBe(48);
  expect(save.y + save.height).toBeLessThanOrEqual(VH(page) - BOTTOM);
}

/** Chờ màn sẵn sàng (trang tải muộn hiện tiêu đề) và hiệu ứng chạy xong, kiểm không tràn ngang, rồi chụp. */
function shooter(page: Page, prefix: string) {
  return async (name: string, ready?: Locator) => {
    if (ready) await expect(ready).toBeVisible();
    await settle(page);
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `test-results/screens/${prefix}-${name}.png` });
  };
}

/** Thiết kế chỉ có giao diện sáng (D-52): khung app nền đất ấm (D-69), nền trang Vàng theo dải trên ở Tổng quan, điều khiển của trình duyệt cũng sáng. */
async function lightOnly(page: Page) {
  await expect(page.locator('#root > div').first()).toHaveCSS('background-color', 'rgb(236, 234, 228)');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(255, 240, 191)');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('light');
}

/**
 * D-65: lượt đi qua mọi màn chỉ chạy ở hệ thống sáng. Mã nguồn không có chỗ nào đổi theo chế độ tối
 * (kiểm tĩnh ở src/ui/lightOnly.test.ts), nên lượt tối chỉ cần mở ba màn đại diện ở test kế tiếp.
 */
test('Bố cục iPhone: đi qua mọi màn', async ({ app: page }, info) => {
  // Đi qua mọi màn và chụp ảnh. 06/12/2026: chạy riêng 28–59 giây, nhưng trong `pnpm gate` (8 luồng, lặp hai lần) ba lượt liền
  // vượt trần 90 giây cũ do tải máy. Lỗi bố cục thì hỏng ở bước kiểm, không ở hết giờ, nên nâng trần không che lỗi.
  test.setTimeout(180_000);
  const shot = shooter(page, `${info.project.name}-light`);

  await onboardWithPlan(page, { income: '6200', fixed: { name: 'Tiền nhà', amount: '2KK' } });
  await lightOnly(page);
  await navFits(page);
  await topClear(page.getByRole('button', { name: 'Tháng 12', exact: true }));
  await shot('tong-quan-trong');

  const add = await openAdd(page);
  await typeKeys(add, '65K');
  await addFits(page);
  await shot('them');
  await add.getByLabel('Ghi chú').fill('cà');
  await pickType(add, 'Thu');
  await shot('them-thu');
  await add.getByRole('button', { name: 'Đóng' }).click();

  await record(page, '45', 'Ăn uống');
  await record(page, '30', 'Cà phê/Đồ uống');
  await record(page, '1200', 'Mua sắm');
  const cell = (await page.locator('[data-date="2026-12-01"]').boundingBox())!;
  expect([Math.round(cell.width), Math.round(cell.height)]).toEqual([44, 44]); // D-70: ô lịch tròn 44, cũng là vùng chạm
  await shot('tong-quan');
  await expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 12_000 });

  await openTab(page, 'Giao dịch');
  // D-129: hàng đầu tiên của mọi tab là hàng đầu chung (ba vòng nhỏ, nút tài khoản); tên màn ẩn hay nằm ở hàng dưới.
  await topClear(page.locator('[data-testid="tracker-header"]:visible'));
  await shot('giao-dich');
  await page.getByTestId('tx-row').first().click();
  // D-58: sửa giao dịch dùng chung màn Thêm, cùng bố cục: chip, ghi chú, bàn phím, nút lưu vừa một màn.
  await addFits(page, editScreen(page));
  await shot('sua-giao-dich');
  await editScreen(page).getByRole('button', { name: 'Đóng' }).click();

  await openTab(page, 'Thống kê');
  await topClear(page.locator('[data-testid="tracker-header"]:visible'));
  await shot('thong-ke');
  await openTab(page, 'Ngân sách');
  await expect(page.getByTestId('budget-dot')).toBeVisible();
  await shot('ngan-sach');
  await page.getByTestId('budget-scroll').evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
  await shot('ngan-sach-cuoi');
  await page.getByTestId('tile-wallets').click();
  await topClear(page.getByRole('region', { name: 'Ví' }).locator('h1'));
  await shot('vi');
  await page.getByTestId('wallet-row-bank').click();
  await shot('vi-so-du', page.getByRole('dialog'));
  await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
  await page.getByRole('button', { name: 'Chuyển tiền giữa ví' }).click();
  await typeKeys(addScreen(page), '2KK');
  await addFits(page);
  await shot('chuyen-vi');
  await addScreen(page).getByRole('button', { name: 'Đóng' }).click();
  await back(page);
  await page.getByTestId('plan-row').click();
  await shot('lap-ngan-sach', page.getByRole('region', { name: 'Kế hoạch tháng 12' }).locator('h1'));
  await back(page);

  await openSettings(page);
  await topClear(page.getByRole('region', { name: 'Cài đặt' }).locator('h1'));
  await shot('cai-dat');
  await page.getByTestId('ai-row').click();
  await topClear(page.getByRole('region', { name: 'AI' }).locator('h1'));
  await shot('ai');
  await back(page);
  await page.getByRole('button', { name: /Sao lưu và khôi phục/ }).click();
  await shot('sao-luu', page.getByRole('region', { name: 'Sao lưu' }).locator('h1'));
  await back(page);
  await page.getByRole('button', { name: /Xóa toàn bộ dữ liệu/ }).click();
  await page.getByLabel('Gõ “xóa dữ liệu” để xác nhận').fill('xóa dữ liệu');
  await shot('xoa-du-lieu', page.getByRole('dialog'));
  await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
  await back(page);
  await openTrackerSheet(page);
  await shot('chon-tracker');
});

test('Hệ thống ở chế độ tối: app vẫn một giao diện sáng, bố cục như lượt sáng', async ({ app: page }, info) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const shot = shooter(page, `${info.project.name}-dark`);
  await onboardWithPlan(page, { income: '6200', fixed: { name: 'Tiền nhà', amount: '2KK' } });
  await lightOnly(page);
  await navFits(page);
  await shot('tong-quan-trong');
  const add = await openAdd(page);
  await typeKeys(add, '65K');
  await addFits(page);
  // Ô nhập là điều khiển của trình duyệt: phải theo bảng màu sáng.
  expect(await add.getByLabel('Ghi chú').evaluate((el) => getComputedStyle(el).colorScheme)).toBe('light');
  await shot('them');
  await add.getByRole('button', { name: 'Đóng' }).click();
  await openSettings(page);
  await topClear(page.getByRole('region', { name: 'Cài đặt' }).locator('h1'));
  await shot('cai-dat');
});
