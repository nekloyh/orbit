import { expect, onboardWithPlan, openSettings, openTab, record, test } from './fixtures';

test('W-05: chi vượt hạn mức ngày → 1 thông điệp trong thanh báo và ở Lưu ý, có "Vì sao?", tắt được', async ({ app: page }) => {
  // 6.200.000 ÷ 31 ngày = 200.000 ₫/ngày
  await onboardWithPlan(page, { income: '6200' });
  await openTab(page, 'Ngân sách');
  await expect(page.getByTestId('daily-range')).toContainText('180.000–200.000 ₫');
  await expect(page.getByTestId('budget-dot')).toHaveCount(0);
  await record(page, '320', 'Ăn uống');

  const inToast = page.getByTestId('toast').getByTestId('insight-card');
  await expect(inToast).toHaveAttribute('data-rule', 'W-05');
  await expect(inToast).toContainText('Hôm nay vượt 120k, các ngày còn lại khoảng 170k–190k/ngày');
  await expect(page.getByTestId('budget-dot')).toBeVisible();

  const notice = page.getByTestId('budget-scroll').getByTestId('insight-card');
  await expect(notice).toHaveAttribute('data-rule', 'W-05');
  await expect(page.getByTestId('daily-range')).toContainText('vượt 120.000 ₫');
  await notice.getByRole('button', { name: 'Vì sao?' }).click();
  const why = page.getByRole('dialog', { name: 'Vì sao có thông báo này?' });
  await expect(why).toContainText('Đã chi linh hoạt hôm nay: 320.000 ₫');

  await why.getByRole('button', { name: 'Tắt loại thông báo này' }).click();
  await expect(why).toHaveCount(0);
  await expect(notice).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã tắt "Vượt hạn mức hôm nay"');

  await openSettings(page);
  await page.getByRole('button', { name: /Cảnh báo và gợi ý/ }).click();
  await expect(page.getByRole('switch', { name: 'Vượt hạn mức hôm nay' })).toHaveAttribute('aria-checked', 'false');
});

test('Thông điệp không lặp lại: ghi tiếp khoản vượt trong ngày không hiện lại W-05', async ({ app: page }) => {
  await onboardWithPlan(page, { income: '6200' });
  await record(page, '320', 'Ăn uống');
  await expect(page.getByTestId('toast').getByTestId('insight-card')).toHaveAttribute('data-rule', 'W-05');
  await openTab(page, 'Ngân sách');
  await page.getByTestId('budget-scroll').getByTestId('insight-card').getByRole('button', { name: 'Đóng' }).click();
  await record(page, '50', 'Đi lại');
  await expect(page.getByTestId('toast')).toContainText('Đi lại');
  await expect(page.getByTestId('toast').getByTestId('insight-card')).toHaveCount(0);
});
