/** v0.5.2: thêm, đổi tên, ẩn ví; nhiều ngân hàng, nhiều ví điện tử (D-59). */
import type { Page } from '@playwright/test';
import { addScreen, addTab, expect, finishOnboarding, openAdd, openTab, rowValue, test, typeKeys } from './fixtures';

async function openWallets(page: Page) {
  await openTab(page, 'Ngân sách');
  await page.getByRole('button', { name: 'Sửa ví', exact: true }).click();
  await expect(page.getByTestId('wallet-row-cash')).toBeVisible();
}

async function addWalletNamed(page: Page, name: string, keys?: string) {
  await page.getByTestId('wallet-add').click();
  const sheet = page.getByRole('dialog', { name: 'Thêm ví' });
  await sheet.getByLabel('Tên ví').fill(name);
  if (keys) {
    await sheet.getByTestId('wallet-new-amount').click();
    await typeKeys(page.getByRole('dialog').last(), keys);
    await page.getByRole('dialog').last().getByRole('button', { name: 'Xong', exact: true }).click();
  }
  await sheet.getByRole('button', { name: 'Thêm ví' }).click();
}

test('D-59: thêm nhiều ngân hàng và ví điện tử, đặt số dư, tên trùng bị chặn', async ({ app: page }) => {
  await finishOnboarding(page);
  await openWallets(page);
  await addWalletNamed(page, 'Vietcombank', '5KK');
  await expect(page.getByTestId('toast')).toContainText('Đã thêm ví Vietcombank');
  await expect(page.locator('[data-testid^="wallet-row-w-"]')).toContainText(['Vietcombank']);
  await expect(page.locator('[data-testid^="wallet-row-w-"]')).toContainText('5.000.000 ₫');

  // Tên trùng ví khác (không phân biệt hoa thường): báo lỗi, nút Thêm ví khóa.
  await page.getByTestId('wallet-add').click();
  const dup = page.getByRole('dialog', { name: 'Thêm ví' });
  await dup.getByLabel('Tên ví').fill('vietcombank');
  await expect(dup.getByText('Đã có ví tên này')).toBeVisible();
  await expect(dup.getByRole('button', { name: 'Thêm ví' })).toBeDisabled();
  await dup.getByLabel('Tên ví').fill('MoMo');
  await dup.getByRole('button', { name: 'Thêm ví' }).click();
  await expect(page.getByText(/Tổng 5 ví/)).toBeVisible();

  // Đổi tên ví có sẵn: tên mới hiện ở khắp nơi.
  await page.getByTestId('wallet-edit-bank').click();
  const rename = page.getByRole('dialog', { name: 'Sửa ví' });
  await rename.getByLabel('Tên ví').fill('Techcombank');
  await rename.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(page.getByTestId('wallet-row-bank')).toContainText('Techcombank');
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-nhieu-vi.png' });
});

test('D-59: màn Thêm chọn được ví mới (danh sách chip khi hơn 3 ví), chuyển ví giữa các ví, ví đã ẩn không còn trong chỗ chọn', async ({ app: page }) => {
  await finishOnboarding(page);
  await openWallets(page);
  await addWalletNamed(page, 'Vietcombank', '5KK');
  await addWalletNamed(page, 'MoMo');
  await page.getByRole('button', { name: 'Quay lại' }).last().click();

  // 5 ví: chạm ô ví mở danh sách chip, chọn Vietcombank.
  let add = await openAdd(page);
  await add.getByTestId('add-wallet').click();
  await add.getByTestId('wallet-menu').getByRole('button', { name: 'Vietcombank' }).click();
  await expect(add.getByTestId('add-wallet')).toHaveText('Vietcombank');
  await typeKeys(add, '45');
  await add.getByRole('button', { name: 'Ăn uống', exact: true }).click();
  await add.getByTestId('add-save').click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 45.000 ₫');
  await openTab(page, 'Ngân sách');
  await expect(page.getByTestId('wallets-section')).toContainText('Vietcombank');
  await expect(rowValue(page.getByTestId('wallet-balance').filter({ hasText: 'Vietcombank' }))).toHaveText('4.955.000');

  // Chuyển ví: các ví mới nằm trong hai hàng Từ / Đến.
  add = await openAdd(page);
  await addTab(add, 'Chuyển ví').click();
  await expect(add.getByRole('group', { name: 'Từ ví' }).getByRole('button')).toHaveCount(5);
  await add.getByRole('group', { name: 'Đến ví' }).getByRole('button', { name: 'MoMo' }).click();
  await typeKeys(add, '1KK');
  await add.getByRole('button', { name: 'Lưu chuyển tiền' }).click();
  await expect(page.getByTestId('toast')).toContainText('→ MoMo');
  await page.getByTestId('toast').getByRole('button', { name: 'Hoàn tác' }).click();

  // Ẩn ví khi còn tiền thì bị khóa; MoMo (số dư 0 sau hoàn tác) ẩn được và biến khỏi chỗ chọn.
  await openWallets(page);
  await page.getByTestId('wallet-edit-w-' + (await page.locator('[data-testid^="wallet-row-w-"]').last().getAttribute('data-testid'))!.slice('wallet-row-w-'.length)).click();
  await expect(page.getByRole('dialog', { name: 'Sửa ví' }).getByRole('button', { name: 'Ẩn ví' })).toBeEnabled();
  await page.getByRole('dialog', { name: 'Sửa ví' }).getByRole('button', { name: 'Ẩn ví' }).click();
  await expect(page.getByTestId('toast')).toContainText('Đã ẩn ví MoMo');
  await expect(page.getByText('Ví đã ẩn')).toBeVisible();
  await page.locator('[data-testid^="wallet-row-w-"]').first().locator('xpath=..').getByRole('button', { name: /Sửa ví Vietcombank/ }).click();
  await expect(page.getByRole('dialog', { name: 'Sửa ví' }).getByRole('button', { name: 'Ẩn ví' })).toBeDisabled();
  await page.getByRole('dialog', { name: 'Sửa ví' }).getByRole('button', { name: 'Đóng' }).click();
  await page.getByRole('button', { name: 'Quay lại' }).last().click();
  add = await openAdd(page);
  await addTab(add, 'Chuyển ví').click();
  await expect(addScreen(page).getByRole('group', { name: 'Từ ví' }).getByRole('button', { name: 'MoMo' })).toHaveCount(0);
});
