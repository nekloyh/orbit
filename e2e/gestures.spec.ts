import type { Locator, Page } from '@playwright/test';
import { expect, finishOnboarding, openTab, settle, test } from './fixtures';

async function drag(page: Page, from: Locator, dx: number, dy: number, at: 'center' | 'left' = 'center') {
  const b = (await from.boundingBox())!;
  const x = at === 'left' ? b.x + 4 : b.x + b.width / 2;
  const y = b.y + Math.min(b.height / 2, 30);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 10 });
  await page.mouse.up();
}

const openMonthSheet = (page: Page) => page.getByRole('button', { name: /Chọn tháng/ }).click();

test('Bảng trượt: kéo xuống để đóng; nút Đóng vẫn đóng như thường', async ({ app: page }) => {
  await finishOnboarding(page);
  await openTab(page, 'Ngân sách'); // D-70: tên tháng ở Tổng quan mở lịch tại chỗ; bảng chọn tháng ở Ngân sách
  await openMonthSheet(page);
  await expect(page.getByRole('dialog')).toBeVisible();
  await settle(page); // chờ hiệu ứng mở bảng xong (chuột giả lập không được bắt ngầm như ngón tay)
  await drag(page, page.getByTestId('sheet-grab'), 0, 40); // kéo ít thì bật lại
  await expect(page.getByRole('dialog')).toBeVisible();
  await settle(page); // chờ bảng bật về chỗ cũ
  await drag(page, page.getByTestId('sheet-grab'), 0, 220);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await openMonthSheet(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('Trang con: vuốt từ mép trái sang phải để quay lại', async ({ app: page }) => {
  await finishOnboarding(page);
  await openTab(page, 'Tổng quan');
  await page.getByRole('button', { name: 'Tài khoản và cài đặt' }).click();
  const settings = page.getByRole('region', { name: 'Cài đặt' });
  await expect(settings).toBeVisible();
  await settle(page); // chờ hiệu ứng trang trượt vào xong
  await drag(page, page.getByTestId('page-edge'), 220, 0, 'left');
  await expect(settings).toHaveCount(0);
  await expect(page.getByTestId('overview-scroll')).toBeVisible();
});
