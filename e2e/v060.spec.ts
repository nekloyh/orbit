/** v0.6.0: ít chữ, đi vay không đọc nhầm thành thu nhập (D-60). v0.7: Ngân sách bỏ mục gập, nhóm luôn mở (D-66). */
import { addTab, expect, finishOnboarding, openAdd, openTab, record, test, typeKeys } from './fixtures';

test('D-66: Ngân sách không còn mục gập: nhóm Ví luôn mở, tiêu đề nhóm có tổng và là heading cho VoiceOver', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '45', 'Ăn uống');
  await openTab(page, 'Ngân sách');
  const wallets = page.getByTestId('wallets-section');
  await expect(wallets.getByRole('heading', { name: 'Ví', exact: true })).toBeVisible();
  await expect(page.getByTestId('budget-scroll').locator('button[aria-expanded]')).toHaveCount(0);
  await expect(wallets.getByRole('heading', { name: 'Ví', exact: true }).locator('..')).toContainText('−45.000');
  await expect(page.getByTestId('wallet-balance')).toHaveCount(3);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-ngan-sach-v070.png' });
});

test('D-60: đi vay cộng vào ví nhưng không tô xanh như thu nhập; Ví cho thấy đang nợ và số thực có', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  await addTab(add, 'Vay nợ').click();
  await add.getByRole('radio', { name: 'Đi vay' }).click();
  await typeKeys(add, '20KK');
  await add.getByRole('button', { name: '+ Người mới' }).click();
  await add.getByLabel('Tên người').fill('MoMo');
  await add.getByLabel('Tên người').press('Enter');
  await add.getByRole('button', { name: 'Lưu khoản đi vay' }).click();

  const row = page.getByTestId('day-row').filter({ hasText: 'MoMo' });
  await expect(row).toContainText('+20.000.000');
  await expect(row.locator('span').last()).not.toHaveClass(/text-thu/);
  // Hôm nay không có thu nhập: tổng ngày vẫn 0, tiền vay không phải tiền kiếm được.
  await expect(page.getByTestId('day-total')).toHaveText('0');

  await openTab(page, 'Ngân sách');
  // D-66: số Thực có ở dải Trăng = tiền trong ví trừ tiền đang nợ.
  await expect(page.getByTestId('wallets-owe')).toHaveText('Trong ví 20tr · đang nợ 20tr');
  await expect(page.getByTestId('budget-real')).toHaveText('0');
});
