import { expect, finishOnboarding, onboardWithPlan, openTab, record, test, typeKeys } from './fixtures';

test('N-05: mở bằng tab Safari chỉ hiện hướng dẫn cài, không cho ghi', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Cài Orbit vào màn hình chính' })).toBeVisible();
  await expect(page.getByText('Thêm vào Màn hình chính')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Bàn phím số' })).toHaveCount(0);
});

test('N-07 + F-20: onboarding 3 bước với kế hoạch 1 phút', async ({ app: page }) => {
  await onboardWithPlan(page, { income: '15tr', fixed: { name: 'Tiền nhà', amount: '5tr' }, saving: '2tr' });
  // 8.000.000 ÷ 31 ngày = 258.064 → 250k; 250k × 0,9 = 225k → 220k
  await expect(page.getByTestId('pace-strip')).toContainText('220k–250k');
  await openTab(page, 'Tổng quan');
  await expect(page.getByText('Tiền linh hoạt', { exact: true })).toBeVisible();
  await expect(page.getByText('8.000.000đ')).toBeVisible();
  await expect(page.getByText('Tiền nhà')).toBeVisible();
});

test('F-01/F-02/F-05/F-06: ghi một khoản chi trong 3 chạm, hoàn tác được', async ({ app: page }) => {
  await finishOnboarding(page);
  await typeKeys(page, '35');
  await expect(page.getByTestId('amount-preview')).toHaveText('35.000đ');
  await page.getByRole('button', { name: 'Ăn uống', exact: true }).click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 35.000đ · Ăn uống');
  await expect(page.getByTestId('amount-preview')).toHaveText('0đ');
  await openTab(page, 'Sổ');
  await expect(page.getByTestId('tx-row')).toHaveCount(1);
  await expect(page.getByTestId('tx-row')).toContainText('35.000đ');
  await page.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(page.getByTestId('tx-row')).toHaveCount(0);
});

test('F-03/F-04: quy tắc nhập số kiểu Việt, luôn thấy số đầy đủ', async ({ app: page }) => {
  await finishOnboarding(page);
  const preview = page.getByTestId('amount-preview');
  for (const [keys, shown] of [
    ['1500', '1.500.000đ'],
    ['1,5tr', '1.500.000đ'],
    ['35000', '35.000đ'],
    ['45k', '45.000đ'],
    ['2,5', '2.500đ'],
  ]) {
    await typeKeys(page, `C${keys}`);
    await expect(preview).toHaveText(shown);
  }
});

test('Chạm danh mục khi chưa gõ số: không lưu, nhắc gõ số trước', async ({ app: page }) => {
  await finishOnboarding(page);
  await page.getByRole('button', { name: 'Ăn uống', exact: true }).click();
  await expect(page.getByText('Gõ số tiền trước rồi chạm danh mục')).toBeVisible();
  await expect(page.getByTestId('toast')).toHaveCount(0);
});

test('F-08 + N-09: ghi bù hôm qua bằng 1 chạm, ngày được giữ cho các khoản sau', async ({ app: page }) => {
  await finishOnboarding(page);
  await page.getByRole('button', { name: 'Hôm qua', exact: true }).click();
  await expect(page.getByTestId('backfill-banner')).toContainText('Hôm qua');
  await record(page, '50', 'Đi lại');
  await record(page, '20', 'Cà phê/Đồ uống');
  await expect(page.getByTestId('backfill-banner')).toBeVisible();
  await openTab(page, 'Sổ');
  await page.getByRole('button', { name: 'Tháng trước' }).click();
  await expect(page.getByTestId('ledger-month')).toHaveText('Tháng 11/2026');
  await expect(page.getByTestId('ledger-list').getByText('Hôm qua')).toBeVisible();
  await expect(page.getByTestId('tx-row')).toHaveCount(2);
});

test('N-08: đánh dấu hôm nay không tiêu gì', async ({ app: page }) => {
  await finishOnboarding(page);
  await page.getByRole('button', { name: 'Hôm nay không tiêu gì' }).click();
  await expect(page.getByTestId('toast')).toContainText('không tiêu gì');
  await openTab(page, 'Sổ');
  await expect(page.getByText('Không tiêu gì ✓')).toBeVisible();
});

test('F-07/F-24: khoản thu, hoàn tiền; tổng chi trừ hoàn tiền', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '400', 'Mua sắm');
  await page.getByRole('radio', { name: 'Hoàn tiền' }).click();
  await record(page, '100', 'Mua sắm');
  await page.getByRole('radio', { name: 'Thu' }).click();
  await record(page, '15tr', 'Lương');
  await openTab(page, 'Tổng quan');
  await expect(page.getByTestId('total-income')).toHaveText('15.000.000đ');
  await expect(page.getByTestId('total-expense')).toHaveText('300.000đ');
});

test('F-44: lưu khoản Thu xong tự quay về Chi; mở lại app luôn ở Chi', async ({ app: page }) => {
  await finishOnboarding(page);
  await page.getByRole('radio', { name: 'Thu' }).click();
  await record(page, '2tr', 'Thưởng');
  await expect(page.getByRole('radio', { name: 'Chi', exact: true })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: 'Ăn uống', exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'Thu' }).click();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Chi', exact: true })).toHaveAttribute('aria-checked', 'true');
});

test('Cho vay xong tự quay về Chi', async ({ app: page }) => {
  await finishOnboarding(page);
  await page.getByRole('radio', { name: /Khác/ }).click();
  await page.getByRole('button', { name: /^Cho vay/ }).click();
  await typeKeys(page, '500');
  await page.getByRole('button', { name: 'Người mới' }).click();
  await page.getByLabel('Người vay').fill('Minh');
  await page.getByRole('dialog').getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(page.getByTestId('toast')).toContainText('Cho vay Minh');
  await expect(page.getByRole('radio', { name: 'Chi', exact: true })).toHaveAttribute('aria-checked', 'true');
});

test('Gõ số rồi gõ ghi chú: lưu thẳng từ bảng gợi ý, danh mục đoán sẵn đứng đầu', async ({ app: page }) => {
  await finishOnboarding(page);
  await typeKeys(page, '45');
  await page.getByLabel('Ghi chú').fill('phở bò');
  const targets = page.getByTestId('note-save-targets');
  await expect(targets.getByRole('button').first()).toHaveText('🍜 Ăn uống');
  await targets.getByRole('button').first().click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 45.000đ · Ăn uống');
  await expect(page.getByLabel('Ghi chú')).toHaveValue('');
  await openTab(page, 'Sổ');
  await expect(page.getByTestId('tx-row')).toContainText('phở bò');
});

test('F-40: ô danh mục không đổi chỗ ngay sau khi lưu; mở lại app mới xếp lại', async ({ app: page }) => {
  await finishOnboarding(page);
  const first = page.getByTestId('tile-grid').getByRole('button').first();
  await expect(first).toHaveAccessibleName('Ăn uống');
  await record(page, '30', 'Cà phê/Đồ uống');
  await record(page, '25', 'Cà phê/Đồ uống');
  await expect(first).toHaveAccessibleName('Ăn uống');
  await page.reload();
  await expect(first).toHaveAccessibleName('Cà phê/Đồ uống');
});
