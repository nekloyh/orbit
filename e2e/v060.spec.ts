/** v0.6.0: ít chữ, đi vay không đọc nhầm thành thu nhập (D-60). v0.9: Ngân sách hướng B, ba núm và mục gập (D-74). */
import { back, expect, expectWallets, finishOnboarding, openAdd, openTab, pickType, record, test, typeKeys } from './fixtures';

test('D-74: Ngân sách — Thực có và ba núm Ví · Quỹ · Đang nợ trên khối Trăng; núm mở trang chi tiết', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '45', 'Ăn uống');
  await openTab(page, 'Ngân sách');
  await expect(page.getByTestId('budget-real')).toHaveText('−45.000');
  await expect(page.getByTestId('tile-wallets')).toHaveAttribute('aria-label', 'Ví: −45.000 đồng');
  await expect(page.getByTestId('tile-wallets')).toContainText('−45k');
  await expect(page.getByTestId('tile-goals')).toHaveAttribute('aria-label', 'Quỹ: 0 đồng');
  await expect(page.getByTestId('tile-debts')).toHaveAttribute('aria-label', 'Đang nợ: 0 đồng');
  // Không còn nhóm Ví, Quỹ, Vay nợ trên tab, không còn nút + mơ hồ ở đầu màn.
  await expect(page.getByRole('button', { name: 'Sửa ngân sách' })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-ngan-sach-v090.png' });
  await page.getByTestId('tile-goals').click();
  await expect(page.getByRole('region', { name: 'Quỹ' }).getByTestId('create-goal')).toBeVisible();
  await back(page);
  await page.getByTestId('tile-debts').click();
  await expect(page.getByRole('region', { name: 'Vay nợ' })).toBeVisible();
  await back(page);
  await expectWallets(page, { cash: '−45.000 ₫', bank: '0 ₫', ewallet: '0 ₫' });
});

test('D-60: đi vay cộng vào ví nhưng không tô xanh như thu nhập; Ví cho thấy đang nợ và số thực có', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  await pickType(add, 'Vay nợ');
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
  // D-74: số Thực có ở khối Trăng = Ví − Đang nợ, hai núm bên dưới nói số đó từ đâu ra.
  await expect(page.getByTestId('tile-wallets')).toContainText('20tr');
  await expect(page.getByTestId('tile-debts')).toContainText('20tr');
  await expect(page.getByTestId('budget-real')).toHaveText('0');
});
