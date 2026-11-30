import { expect, onboardWithPlan, openTab, record, test } from './fixtures';

test('W-05: chi vượt hạn mức ngày → 1 thông điệp, có "Vì sao?", tắt được', async ({ app: page }) => {
  // 6.200.000 ÷ 31 ngày = 200k/ngày
  await onboardWithPlan(page, { income: '6,2tr' });
  await expect(page.getByTestId('pace-strip')).toContainText('180k–200k');
  await record(page, '320', 'Ăn uống');

  const card = page.getByTestId('insight-card');
  await expect(card).toHaveCount(1);
  await expect(card).toHaveAttribute('data-rule', 'W-05');
  await expect(card).toContainText('Hôm nay vượt 120k, các ngày còn lại khoảng 170k–190k/ngày');
  await expect(page.getByTestId('pace-strip')).toContainText('vượt 120k');
  await card.getByRole('button', { name: 'Vì sao?' }).click();
  const why = page.getByRole('dialog', { name: 'Vì sao có thông báo này?' });
  await expect(why).toContainText('Đã chi linh hoạt hôm nay: 320.000đ');

  await why.getByRole('button', { name: 'Tắt loại thông báo này' }).click();
  await expect(why).toHaveCount(0);
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã tắt "Vượt hạn mức hôm nay"');

  await openTab(page, 'Tổng quan');
  await page.getByRole('button', { name: 'Cài đặt' }).click();
  await page.getByRole('button', { name: /Cảnh báo và gợi ý/ }).click();
  await expect(page.getByRole('switch', { name: 'Vượt hạn mức hôm nay' })).toHaveAttribute('aria-checked', 'false');
});

test('Thông điệp không lặp lại: ghi tiếp khoản vượt trong ngày không hiện lại W-05', async ({ app: page }) => {
  await onboardWithPlan(page, { income: '6,2tr' });
  await record(page, '320', 'Ăn uống');
  await expect(page.getByTestId('insight-card')).toHaveAttribute('data-rule', 'W-05');
  await page.getByRole('button', { name: 'Đóng thông điệp' }).click();
  await record(page, '50', 'Đi lại');
  await expect(page.getByTestId('insight-card')).toHaveCount(0);
});
