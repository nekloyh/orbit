/** v0.9 (SPEC-v0.9): Ngân sách hướng B (D-74). Ba núm trên khối Trăng kiểm ở v060.spec.ts. */
import { addScreen, expect, fillAmount, onboardWithPlan, openAdd, openTab, pickType, record, test, typeKeys } from './fixtures';

test('D-74: Sắp tới xếp theo ngày, gồm cả hẹn trả nợ; việc xong gom một dòng; gập mục chỉ còn tiêu đề và nhớ sau khi mở lại', async ({ app: page }) => {
  test.setTimeout(60_000);
  await onboardWithPlan(page, { income: '6200', fixed: { name: 'Tiền nhà', amount: '2KK' } });
  // Cho Minh vay 500k, hẹn trả 3/12.
  const add = await openAdd(page);
  await pickType(add, 'Vay nợ');
  await typeKeys(add, '500');
  await add.getByRole('button', { name: '+ Người mới' }).click();
  await add.getByLabel('Tên người').fill('Minh');
  await add.getByLabel('Tên người').press('Enter');
  await add.getByLabel('Ngày hẹn trả').fill('2026-12-03');
  await add.getByRole('button', { name: 'Lưu khoản cho vay' }).click();
  await expect(addScreen(page)).toHaveCount(0);

  await openTab(page, 'Ngân sách');
  const upcoming = page.getByTestId('upcoming-section');
  const toggle = upcoming.getByRole('button', { name: /^Sắp tới/ });
  // Minh hẹn 3/12 trước Tiền nhà hạn 5/12; thu nhập chưa đặt ngày nhận đứng cuối.
  await expect(upcoming.getByRole('listitem')).toHaveText([/^Minh trả nợ500k · hẹn 3\/12/, /^Tiền nhà2tr · hạn/, /^Thu nhập 6,2tr/]);
  await expect(toggle).toContainText('còn 3 việc');
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-ngan-sach-sap-toi-v090.png' });

  // Trả Tiền nhà: dòng đó vào "Đã xong" ở cuối nhóm, kèm số đã trả.
  await upcoming.getByTestId('bill-row').getByRole('button', { name: 'Đã trả' }).click();
  await addScreen(page).getByRole('button', { name: 'Lưu đã trả' }).click();
  await expect(page.getByTestId('upcoming-done')).toHaveText('Đã xong: Tiền nhà 2tr');
  await expect(toggle).toContainText('còn 2 việc');

  // Gập: chỉ còn dòng tiêu đề 44 pt có số tóm tắt; mở lại app vẫn gập.
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(upcoming.getByRole('listitem')).toHaveCount(0);
  expect(Math.round((await upcoming.boundingBox())!.height)).toBe(44);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-ngan-sach-gap-v090.png' });
  await page.reload();
  await openTab(page, 'Ngân sách');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(upcoming.getByRole('listitem')).toHaveCount(2);
});

test('D-74: Hạn mức là vòng nhỏ phẳng đổi màu theo mức; Kế hoạch là một dòng, lối duy nhất vào trang Kế hoạch', async ({ app: page }) => {
  test.setTimeout(60_000);
  await onboardWithPlan(page, { income: '6200', saving: '1KK' });
  await openTab(page, 'Ngân sách');
  await expect(page.getByTestId('budget-plan-flex')).toHaveText('5.200.000');
  await expect(page.getByTestId('plan-row')).toContainText('Thu 6,2tr − tiết kiệm 1tr');

  // Đặt hạn mức Ăn uống 200k từ dòng Kế hoạch.
  await page.getByTestId('plan-row').click();
  const plan = page.getByRole('region', { name: 'Ngân sách tháng 12' });
  await plan.getByRole('button', { name: 'Đặt' }).click();
  await fillAmount(page, plan.getByRole('button', { name: /^Ăn uống/ }), '200');
  await page.getByTestId('plan-save').click();
  await expect(plan).toHaveCount(0);

  const limits = page.getByTestId('limits-section');
  const food = page.getByTestId('limit-row').filter({ hasText: 'Ăn uống' });
  await record(page, '190', 'Ăn uống');
  await expect(food).toContainText('còn 10k');
  await expect(food.getByTestId('mini-ring')).toHaveAttribute('data-tone', 'near');
  await expect(limits.getByRole('button', { name: /^Hạn mức/ })).toContainText('1 danh mục');
  await record(page, '30', 'Ăn uống');
  await expect(food).toContainText('vượt 20k');
  await expect(food.getByTestId('mini-ring')).toHaveAttribute('data-tone', 'over');
  await expect(limits.getByRole('button', { name: /^Hạn mức/ })).toContainText('1 vượt');
  // Phần trăm không hiện thành chữ nữa (vòng nói thay) nhưng VoiceOver vẫn nghe.
  await expect(food).toContainText('đã dùng 110% hạn mức');
  // Không còn ba dòng trùng Tổng quan.
  await expect(page.getByText('Hôm nay nên tiêu')).toHaveCount(0);
  await expect(page.getByTestId('budget-scroll').getByText('Còn lại', { exact: true })).toHaveCount(0);
});
