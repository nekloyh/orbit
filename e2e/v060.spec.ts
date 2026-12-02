/** v0.6.0: ít chữ, gập mục ở Ngân sách, đi vay không đọc nhầm thành thu nhập (D-60). */
import { addTab, expect, finishOnboarding, openAdd, openTab, record, test, typeKeys } from './fixtures';

test('D-60: Ngân sách gập mục thành một dòng tóm tắt, chạm mới xổ ra; mở rồi thì giữ khi quay lại', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '45', 'Ăn uống');
  await openTab(page, 'Ngân sách', { keepFolded: true });
  const wallets = page.getByTestId('wallets-section');
  const head = wallets.getByRole('button', { name: /^Ví/ });
  await expect(head).toHaveAttribute('aria-expanded', 'false');
  // Tiêu đề mục vẫn là heading để VoiceOver nhảy theo mục.
  await expect(wallets.getByRole('heading', { name: /^Ví/ })).toBeVisible();
  await expect(head).toContainText('−45k');
  await expect(page.getByTestId('wallet-balance')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-ngan-sach-gap.png' });
  await head.click();
  await expect(page.getByTestId('wallet-balance')).toHaveCount(3);
  await openTab(page, 'Tổng quan');
  await openTab(page, 'Ngân sách', { keepFolded: true });
  await expect(page.getByTestId('wallet-balance')).toHaveCount(3);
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
  await expect(page.getByTestId('wallets-owe')).toContainText('20.000.000');
  await expect(page.getByTestId('wallets-section')).toContainText('Thực có');
  await expect(page.getByTestId('wallets-section').getByText('Thực có').locator('..')).toContainText('0 ₫');
});
