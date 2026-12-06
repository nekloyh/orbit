/** v0.16.3, quyết định 1: trả một phần khoản cố định. Phần chưa trả vẫn giữ chỗ; "Trả tiếp" điền số còn lại; "Đủ rồi" chốt. */
import type { Page } from '@playwright/test';
import { addScreen, expect, fab, fillAmount, onboardingStep, openTab, test, typeKeys } from './fixtures';

/** Thu 10tr, tiền nhà 5tr hạn 2/12 (hôm nay 1/12): để tiêu 5tr, tiền nhà nằm trong "Cần làm". */
async function onboardRent(page: Page) {
  await page.goto('./');
  await (await onboardingStep(page, 'onboarding-plan')).click();
  await fillAmount(page, page.getByTestId('plan-income'), '10KK');
  await page.getByRole('button', { name: 'Thêm khoản cố định' }).click();
  await page.getByLabel('Tên khoản cố định').last().fill('Tiền nhà');
  await fillAmount(page, page.getByRole('button', { name: /^Số tiền/ }).last(), '5KK');
  await page.getByLabel('Đến hạn').last().selectOption('2');
  await page.getByTestId('plan-save').click();
  await expect(page.getByTestId('onboarding-step')).toContainText('Bước 4');
  await (await onboardingStep(page, 'onboarding-start')).click();
  await expect(fab(page)).toBeVisible();
}

test('quyết định 1: trả trước 1tr tiền nhà 5tr không làm Còn để tiêu tăng; Trả tiếp điền số còn lại; Đủ rồi chốt, hoàn tác được', async ({ app: page }) => {
  test.setTimeout(60_000);
  await onboardRent(page);
  await expect(page.getByTestId('overview-left')).toHaveText('5.000.000');

  // Trả trước 1tr từ "Cần làm".
  await page.getByTestId('todo-row').click();
  const add = addScreen(page);
  await expect(add.getByTestId('amount-preview')).toHaveText('5.000.000');
  await typeKeys(add, '1KK');
  await expect(add.getByTestId('amount-preview')).toHaveText('1.000.000');
  await add.getByRole('button', { name: 'Lưu đã trả' }).click();
  await expect(add).toHaveCount(0);

  // Còn để tiêu không đổi; "Cần làm" vẫn nhắc, với số còn lại.
  await expect(page.getByTestId('overview-left')).toHaveText('5.000.000');
  const todo = page.getByTestId('todo-row');
  await expect(todo).toContainText('Trả tiếp Tiền nhà');
  await expect(todo).toContainText('4tr');
  await todo.click();
  await expect(add.getByTestId('amount-preview')).toHaveText('4.000.000');
  await add.getByRole('button', { name: 'Đóng', exact: true }).click();
  await expect(add).toHaveCount(0);

  // Sắp tới: "đã trả 1tr · còn 4tr", nút "Trả tiếp".
  await openTab(page, 'Ngân sách');
  const upcoming = page.getByTestId('upcoming-section');
  const row = upcoming.getByRole('listitem').filter({ hasText: 'Tiền nhà' });
  await expect(row).toContainText('đã trả 1tr · còn 4tr');
  await row.getByRole('button', { name: 'Trả tiếp', exact: true }).click();
  await expect(add.getByTestId('amount-preview')).toHaveText('4.000.000');
  await add.getByRole('button', { name: 'Đóng', exact: true }).click();
  await expect(add).toHaveCount(0);

  // Chạm vào dòng: bảng có "Trả tiếp" và "Đủ rồi", nút cao từ 44.
  await page.getByTestId('bill-partial-row').click();
  const sheet = page.getByRole('dialog', { name: 'Tiền nhà' });
  await expect(sheet).toBeVisible();
  for (const name of ['Trả tiếp 4tr', 'Đủ rồi']) {
    const box = await sheet.getByRole('button', { name, exact: true }).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-tra-mot-phan.png' });
  await sheet.getByRole('button', { name: 'Đủ rồi', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã chốt Tiền nhà tháng 12: 1tr');
  await expect(page.getByTestId('upcoming-done')).toHaveText('Đã xong: Tiền nhà 1tr');

  // Hoàn tác: về lại trả một phần.
  await page.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(row).toContainText('đã trả 1tr · còn 4tr');

  // Chốt lại: phần thiếu 4tr trở về tiền để tiêu; "Cần làm" thôi nhắc.
  await page.getByTestId('bill-partial-row').click();
  await sheet.getByRole('button', { name: 'Đủ rồi', exact: true }).click();
  await expect(page.getByTestId('upcoming-done')).toHaveText('Đã xong: Tiền nhà 1tr');
  await openTab(page, 'Tổng quan');
  await expect(page.getByTestId('overview-left')).toHaveText('9.000.000');
  await expect(page.getByTestId('todo-section')).toHaveCount(0);
});
