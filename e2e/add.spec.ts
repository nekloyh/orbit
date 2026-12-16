import { addScreen, expect, fab, finishOnboarding, onboardWithPlan, openAdd, openTab, pickType, record, test, typeKeys } from './fixtures';

test('N-05: mở bằng tab Safari chỉ hiện hướng dẫn cài, không cho ghi', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Cài Orbit vào màn hình chính' })).toBeVisible();
  await expect(page.getByText('Thêm vào Màn hình chính')).toBeVisible();
  await expect(fab(page)).toHaveCount(0);
});

test('N-07 + F-20: onboarding 4 bước (một bước mỗi lúc, D-72) với ngân sách 1 phút', async ({ app: page }) => {
  await onboardWithPlan(page, { income: '15KK', fixed: { name: 'Tiền nhà', amount: '5KK' }, saving: '2KK' });
  await expect(page.getByTestId('overview-left')).toHaveText('8.000.000');
  // 8.000.000 ÷ 31 ngày = 258.064 → 250.000; × 0,9 = 225.000 → 220.000
  await expect(page.getByTestId('overview-sub')).toHaveText('Hôm nay còn tiêu được 220k–250k');
  await openTab(page, 'Ngân sách');
  await expect(page.getByTestId('bill-row').filter({ hasText: 'Tiền nhà' })).toBeVisible();
  // D-74: kế hoạch tháng là một dòng "Để tiêu" (thu nhập − cố định − tiết kiệm) kèm phép tính.
  await expect(page.getByTestId('budget-plan-flex')).toHaveText('8.000.000');
  await expect(page.getByTestId('plan-row')).toContainText('Thu 15tr − cố định 5tr − tiết kiệm 2tr');
});

test('F-01/F-02/F-05/F-06: nút + → gõ số → Lưu, hoàn tác được', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  await expect(add.getByTestId('add-type')).toHaveText('Chi');
  // Danh mục dùng nhiều nhất được chọn sẵn, như thiết kế.
  await expect(add.getByRole('button', { name: 'Ăn uống', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(add.getByRole('button', { name: 'Lưu khoản chi' })).toBeDisabled();
  await typeKeys(add, '35');
  await expect(add.getByTestId('amount-preview')).toHaveText('35.000');
  await add.getByRole('button', { name: 'Lưu khoản chi' }).click();
  await expect(addScreen(page)).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 35.000 ₫ · Ăn uống');
  await expect(page.getByTestId('day-section')).toContainText('Ăn uống');
  // D-70: ô lịch không còn ghi số tiền; VoiceOver vẫn đọc số trong nhãn của ô.
  await expect(page.locator('[data-date="2026-12-01"]')).toHaveAttribute('aria-label', /chi 35\.000 ₫/);
  await openTab(page, 'Giao dịch');
  await expect(page.getByTestId('tx-row')).toHaveCount(1);
  await expect(page.getByTestId('tx-row')).toContainText('−35.000');
  await page.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(page.getByTestId('tx-row')).toHaveCount(0);
});

test('F-03/F-04: quy tắc nhập số kiểu Việt và phím 000', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  const preview = add.getByTestId('amount-preview');
  for (const [keys, shown] of [
    ['35', '35.000'],
    ['1500', '1.500.000'],
    ['35000', '35.000'],
    ['65000', '65.000'],
    ['5000', '5.000.000'],
    ['5K', '5.000'],
    ['65K', '65.000'],
    ['1K<', '100'],
  ] as const) {
    await typeKeys(add, `C${keys}`);
    await expect(preview).toHaveText(shown);
  }
  await typeKeys(add, 'C');
  await expect(preview).toHaveText('0');
});

test('F-08: ghi bù từ lịch: chọn ngày cũ → Thêm giao dịch → ô lịch đổi màu', async ({ app: page }) => {
  await finishOnboarding(page);
  // D-70: chạm tên tháng để mở cả tháng; đổi tháng bằng vuốt ngang, VoiceOver dùng nút "Tháng trước" (ẩn với mắt).
  await page.getByRole('button', { name: 'Tháng 12', exact: true }).click();
  await page.getByRole('button', { name: 'Tháng trước' }).dispatchEvent('click');
  await expect(page.getByRole('heading', { level: 1 }).filter({ hasText: 'Tháng 11' })).toBeVisible();
  await page.locator('[data-date="2026-11-28"]').click();
  await expect(page.getByTestId('day-section')).toContainText('Thứ Bảy 28/11 chưa có khoản nào');
  await page.getByTestId('day-section').getByRole('button', { name: 'Thêm giao dịch' }).click();
  const add = addScreen(page);
  await expect(add.getByTestId('add-date')).toHaveText('Thứ Bảy 28/11');
  await typeKeys(add, '50');
  await add.getByRole('button', { name: 'Đi lại', exact: true }).click();
  await add.getByRole('button', { name: 'Lưu khoản chi' }).click();
  await expect(page.locator('[data-date="2026-11-28"]')).toHaveAttribute('aria-label', /chi 50\.000 ₫/);
  await expect(page.locator('[data-date="2026-11-28"]')).not.toHaveAttribute('data-level', '0');
  await expect(page.getByTestId('day-total')).toHaveText('−50.000');
  await openTab(page, 'Giao dịch');
  await expect(page.getByTestId('day-header')).toContainText('Thứ Bảy · 28/11');
});

test('N-08: đánh dấu ngày không tiêu gì', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  await add.getByRole('button', { name: /^Ngày: / }).click(); // D-71: thẻ ngày có "Ngày khác"
  await add.getByLabel('Chọn ngày').fill('2026-11-30');
  await typeKeys(add, '20');
  await add.getByRole('button', { name: 'Lưu khoản chi' }).click();
  await page.getByRole('button', { name: 'Ngày này không tiêu gì' }).click();
  await expect(page.getByTestId('toast')).toContainText('không tiêu gì');
  await expect(page.getByTestId('day-section')).toContainText('Thứ Ba 1/12 không tiêu gì');
  await openTab(page, 'Giao dịch');
  await expect(page.getByText('Không tiêu gì', { exact: true })).toBeVisible();
});

test('F-07/F-24: khoản thu, hoàn tiền; tổng chi trừ hoàn tiền', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '400', 'Mua sắm');
  const add = await openAdd(page);
  await pickType(add, 'Thu');
  await add.getByRole('radio', { name: 'Hoàn tiền' }).click();
  await typeKeys(add, '100');
  await add.getByRole('button', { name: 'Mua sắm', exact: true }).click();
  await add.getByRole('button', { name: 'Lưu tiền hoàn' }).click();
  await expect(page.getByTestId('toast')).toContainText('Hoàn tiền Mua sắm');
  await record(page, '15KK', 'Lương', { side: 'Thu nhập' });
  await expect(page.getByTestId('overview-left')).toHaveText('14.700.000');
  // D-129: tháng chưa có kế hoạch thì dòng dưới số nói thiếu kế hoạch (tổng chi, thu ở tab Thống kê ngay dưới).
  await expect(page.getByTestId('overview-sub')).toHaveText('Chưa có kế hoạch tháng');
  await openTab(page, 'Thống kê');
  await expect(page.getByTestId('stats-total')).toHaveText('300.000');
  await page.getByRole('radio', { name: 'Thu nhập' }).click();
  await expect(page.getByTestId('stats-total')).toHaveText('15.000.000');
});

test('F-44: mở màn thêm luôn bắt đầu ở Chi', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '2KK', 'Thưởng', { side: 'Thu nhập' });
  const add = await openAdd(page);
  await expect(add.getByTestId('add-type')).toHaveText('Chi');
  await expect(add.getByRole('button', { name: 'Ăn uống', exact: true })).toBeVisible();
});

test('Cho vay người mới từ màn thêm: gõ tên ngay trong hàng chip, không mở bảng (D-55)', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  await pickType(add, 'Vay nợ');
  await expect(add.getByRole('radio', { name: 'Cho vay' })).toHaveAttribute('aria-checked', 'true');
  await typeKeys(add, '500');
  await add.getByRole('button', { name: '+ Người mới' }).click();
  await add.getByLabel('Tên người').fill('Minh');
  await add.getByLabel('Tên người').press('Enter');
  await expect(add.getByRole('button', { name: 'Minh', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('dialog')).toHaveCount(1); // chỉ màn Thêm, không có bảng chồng lên
  await add.getByRole('button', { name: 'Lưu khoản cho vay' }).click();
  await expect(page.getByTestId('toast')).toContainText('Cho vay Minh');
  await expect(addScreen(page)).toHaveCount(0);
  // D-74: khoản vay nằm ở trang Vay nợ, mở bằng núm Vay nợ trên khối Trăng của Ngân sách.
  await openTab(page, 'Ngân sách');
  await page.getByTestId('tile-debts').click();
  await expect(page.getByRole('region', { name: 'Vay nợ' })).toContainText('Minh');
});

test('Ghi chú đoán danh mục; gợi ý từ lịch sử điền sẵn số và danh mục', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  await typeKeys(add, '45');
  await add.getByLabel('Ghi chú').fill('grab về nhà');
  await add.getByLabel('Ghi chú').blur();
  await expect(add.getByRole('button', { name: 'Đi lại', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await add.getByRole('button', { name: 'Lưu khoản chi' }).click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 45.000 ₫ · Đi lại');

  const again = await openAdd(page);
  await again.getByLabel('Ghi chú').fill('gra');
  await again.getByTestId('note-suggestions').getByRole('button', { name: /grab về nhà/ }).click();
  await expect(again.getByTestId('amount-preview')).toHaveText('45.000');
  await expect(again.getByRole('button', { name: 'Đi lại', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('F-40: chip danh mục xếp theo số lần dùng khi mở màn thêm', async ({ app: page }) => {
  await finishOnboarding(page);
  const chips = () => addScreen(page).getByRole('group', { name: 'Danh mục' }).getByRole('button');
  await openAdd(page);
  await expect(chips().first()).toHaveAccessibleName('Ăn uống');
  await addScreen(page).getByRole('button', { name: 'Đóng' }).click();
  await record(page, '30', 'Cà phê/Đồ uống');
  await record(page, '25', 'Cà phê/Đồ uống');
  await openAdd(page);
  await expect(chips().first()).toHaveAccessibleName('Cà phê/Đồ uống');
  await expect(chips().first()).toHaveAttribute('aria-pressed', 'true');
});
