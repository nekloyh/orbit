/** v0.5.1: một màn ghi cho mọi khoản tiền (D-58): Cần làm ở Tổng quan, hóa đơn, thu nợ, quỹ, sửa giao dịch, dòng lưu trên bàn phím iOS. */
import type { Page } from '@playwright/test';
import { addScreen, back, editScreen, expect, fab, fillAmount, finishOnboarding, onboardingStep, openAdd, openTab, pickDay, pickType, record, test, typeKeys } from './fixtures';

/** Kế hoạch: thu nhập 15tr, Tiền nhà 5tr đến hạn ngày 2 (trong 3 ngày tới, nên hiện ở "Cần làm"). */
async function onboardWithRentDue(page: Page) {
  await page.goto('./');
  await (await onboardingStep(page, 'onboarding-plan')).click();
  await fillAmount(page, page.getByTestId('plan-income'), '15KK');
  await page.getByRole('button', { name: 'Thêm khoản cố định' }).click();
  await page.getByLabel('Tên khoản cố định').last().fill('Tiền nhà');
  await fillAmount(page, page.getByRole('button', { name: /^Số tiền/ }).last(), '5KK');
  await page.getByLabel('Đến hạn').last().selectOption('2');
  await page.getByTestId('plan-save').click();
  await (await onboardingStep(page, 'onboarding-start')).click();
  await expect(fab(page)).toBeVisible();
}

test('D-58: Tổng quan có "Còn để tiêu" và "Cần làm"; trả hóa đơn một chạm, không trừ hai lần', async ({ app: page }) => {
  await onboardWithRentDue(page);
  await expect(page.getByRole('heading', { level: 1 }).filter({ hasText: 'Tháng 12' })).toBeVisible();
  await expect(page.getByTestId('overview-scroll').getByText('Còn để tiêu', { exact: true })).toBeVisible();
  await expect(page.getByTestId('overview-left')).toHaveText('10.000.000');
  await expect(page.getByTestId('overview-sub')).toHaveText('Hôm nay còn tiêu được 280k–320k');
  const todo = page.getByTestId('todo-row');
  await expect(todo).toHaveCount(1);
  await expect(todo).toContainText('Trả Tiền nhà');
  await expect(todo).toContainText('2/12');
  await expect(todo).toContainText('5tr');
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-can-lam.png' });

  // Chạm việc: màn Thêm điền sẵn khoản cố định, số tiền, danh mục; một chạm Lưu.
  await todo.click();
  const add = addScreen(page);
  await expect(add.getByRole('group', { name: 'Hóa đơn chưa trả' }).getByRole('button', { name: /Tiền nhà/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(add.getByTestId('amount-preview')).toHaveText('5.000.000');
  await expect(add.getByTestId('amount-preview')).toHaveAttribute('data-fresh', 'true');
  await expect(add.getByRole('group', { name: 'Danh mục' }).getByRole('button', { pressed: true })).toHaveAccessibleName('Hóa đơn & Nhà ở');
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-tra-hoa-don.png' });
  await add.getByRole('button', { name: 'Lưu đã trả' }).click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 5.000.000 ₫ · Tiền nhà');
  await expect(page.getByTestId('todo-section')).toHaveCount(0);
  // Khoản cố định đã nằm trong kế hoạch: trả đúng số thì "Còn lại để tiêu" không đổi.
  await expect(page.getByTestId('overview-left')).toHaveText('10.000.000');
  await openTab(page, 'Ngân sách');
  // D-74: hóa đơn đã trả gom vào dòng "Đã xong" cuối nhóm Sắp tới, kèm số đã trả.
  await expect(page.getByTestId('upcoming-done')).toContainText('Tiền nhà 5tr');

  // Khoản chi thường vẫn trừ; hóa đơn đã trả không còn chip "Chưa trả".
  await openTab(page, 'Tổng quan');
  await record(page, '50', 'Ăn uống');
  await expect(page.getByTestId('overview-left')).toHaveText('9.950.000');
  // D-71: hóa đơn chưa trả nằm trong "Tất cả danh mục".
  const again = await openAdd(page);
  await again.getByRole('button', { name: 'Tất cả danh mục' }).click();
  const cats = page.getByRole('dialog', { name: 'Chọn danh mục' });
  await expect(cats.getByRole('group', { name: 'Tất cả danh mục' })).toBeVisible();
  await expect(cats.getByRole('group', { name: 'Hóa đơn chưa trả' })).toHaveCount(0);
});

test('D-58: thu nợ từ "Cần làm" và trang khoản vay; sửa khoản thu nợ giữ người, chỉ đổi số', async ({ app: page }) => {
  await finishOnboarding(page);
  let add = await openAdd(page);
  await pickType(add, 'Vay nợ');
  await typeKeys(add, '500');
  await add.getByRole('button', { name: '+ Người mới' }).click();
  await add.getByLabel('Tên người').fill('Lan');
  await add.getByLabel('Tên người').press('Enter');
  await add.getByLabel('Ngày hẹn trả').fill('2026-12-03');
  await expect(add.getByLabel('Ngày hẹn trả')).toHaveValue('2026-12-03');
  await add.getByRole('button', { name: 'Lưu khoản cho vay' }).click();

  const todo = page.getByTestId('todo-row');
  await expect(todo).toContainText('Thu nợ Lan');
  await expect(todo).toContainText('500k');
  await todo.click();
  add = addScreen(page);
  await expect(add.getByRole('group', { name: 'Khoản đang mở' }).getByRole('button', { name: /^Thu · Lan/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(add.getByTestId('amount-preview')).toHaveText('500.000');
  await typeKeys(add, '200');
  await add.getByRole('button', { name: 'Lưu khoản thu nợ' }).click();
  await expect(page.getByTestId('toast')).toContainText('Thu nợ Lan');
  await expect(todo).toContainText('300k');

  // Sửa khoản thu nợ: chỉ có tab Vay nợ, người giữ nguyên.
  await openTab(page, 'Giao dịch');
  await page.getByTestId('tx-row').filter({ hasText: 'Thu nợ' }).click();
  const edit = editScreen(page);
  // D-71: chỉ một loại đổi được thì loại khoản là chữ, không có thẻ chọn.
  await expect(edit.getByTestId('add-type')).toHaveText('Vay nợ');
  await expect(edit.getByRole('button', { name: /^Loại khoản/ })).toHaveCount(0);
  await expect(edit.getByTestId('edit-debt')).toHaveText('Thu nợ · Lan');
  await typeKeys(edit, '250');
  await edit.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu thay đổi');
  await expect(page.getByTestId('tx-row').filter({ hasText: 'Thu nợ' })).toContainText('+250.000');

  // Trang khoản vay: "Ghi khoản thu nợ" mở màn Thêm với số còn lại.
  // D-74: núm Đang nợ trên khối Trăng của Ngân sách mở trang Vay nợ.
  await openTab(page, 'Ngân sách');
  await page.getByTestId('tile-debts').click();
  await page.getByRole('region', { name: 'Vay nợ' }).getByRole('button', { name: /Lan/ }).first().click();
  await page.getByRole('button', { name: 'Ghi khoản thu nợ' }).click();
  await expect(addScreen(page).getByTestId('amount-preview')).toHaveText('250.000');
});

test('D-58: góp và chi từ quỹ mở màn Thêm; sửa giao dịch: nhân bản, chuyển ví chỉ sửa trong Chuyển ví', async ({ app: page }) => {
  await finishOnboarding(page);
  await openTab(page, 'Ngân sách');
  await page.getByTestId('tile-goals').click();
  await page.getByTestId('create-goal').click();
  await page.getByLabel('Tên quỹ').fill('Quỹ xe');
  await page.getByRole('button', { name: 'Tạo quỹ' }).last().click();
  await page.getByRole('button', { name: /Quỹ xe/ }).click();
  await page.getByRole('button', { name: 'Góp quỹ' }).click();
  let add = addScreen(page);
  await expect(add.getByRole('radio', { name: 'Góp vào quỹ' })).toHaveAttribute('aria-checked', 'true');
  await expect(add.getByRole('group', { name: 'Quỹ' }).getByRole('button', { name: /^Quỹ xe/ })).toHaveAttribute('aria-pressed', 'true');
  await typeKeys(add, '300');
  await add.getByRole('button', { name: 'Lưu khoản góp quỹ' }).click();
  await expect(page.getByTestId('goal-balance')).toHaveText('300.000 ₫');
  await page.getByRole('button', { name: 'Chi từ quỹ' }).click();
  add = addScreen(page);
  await expect(add.getByRole('radio', { name: 'Chi từ quỹ' })).toHaveAttribute('aria-checked', 'true');
  await typeKeys(add, '100');
  await add.getByRole('button', { name: 'Lưu khoản chi' }).click();
  await expect(page.getByTestId('goal-balance')).toHaveText('200.000 ₫');

  // Chuyển ví rồi sửa: chỉ tab Chuyển ví; nhân bản sang hôm nay. Quay lại hai lần: trang quỹ, trang Quỹ (D-74).
  await back(page);
  await back(page);
  await openTab(page, 'Tổng quan');
  add = await openAdd(page);
  await pickType(add, 'Chuyển ví');
  await typeKeys(add, '1KK');
  await add.getByRole('button', { name: 'Lưu chuyển tiền' }).click();
  await openTab(page, 'Giao dịch');
  await page.getByTestId('tx-row').filter({ hasText: '→' }).click();
  const edit = editScreen(page);
  await expect(edit.getByTestId('add-type')).toHaveText('Chuyển ví');
  await expect(edit.getByRole('button', { name: /^Loại khoản/ })).toHaveCount(0);
  await expect(edit.getByRole('group', { name: 'Đến ví' }).getByRole('button', { pressed: true })).toHaveText('Ngân hàng');
  await edit.getByRole('button', { name: 'Nhân bản sang hôm nay' }).click();
  await expect(page.getByTestId('toast')).toContainText('Đã nhân bản');
  await expect(page.getByTestId('tx-row').filter({ hasText: '→' })).toHaveCount(2);
});

test('D-58 N9: gõ ghi chú khi bàn phím iOS mở: nút lưu nằm ngay trong hàng ghi chú, ghi rõ danh mục đoán từ ghi chú', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  const save = add.getByTestId('keyboard-save');
  await expect(save).toHaveCount(0);
  await add.getByLabel('Ghi chú').fill('grab về nhà');
  // Chưa có số tiền: nút chỉ đóng bàn phím để gõ số.
  await expect(save).toHaveText('Xong');
  await save.click();
  await expect(add.getByLabel('Ghi chú')).not.toBeFocused();
  await typeKeys(add, '45');
  await add.getByLabel('Ghi chú').focus();
  await expect(save).toHaveText('Lưu 45k · Đi lại');
  // Cùng hàng với ô ghi chú, nên luôn nằm ngay trên bàn phím iOS.
  const row = (await add.getByLabel('Ghi chú').boundingBox())!;
  const b = (await save.boundingBox())!;
  expect(Math.abs(b.y + b.height / 2 - (row.y + row.height / 2))).toBeLessThan(2);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-luu-tren-ban-phim.png' });
  await save.click();
  await expect(addScreen(page)).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 45.000 ₫ · Đi lại');
});

test('D-58 rà soát: sửa giao dịch không để gợi ý ghi chú thay số đã lưu; đổi sang tháng khác thì bỏ liên kết hóa đơn; đã ghi thu thì cảnh báo', async ({
  app: page,
}) => {
  // Ca dài nhất của bộ: chạy riêng 9 giây, nhưng khi đủ 8 luồng thì 43–46 giây, sát hạn mặc định 45 giây.
  test.setTimeout(90_000);
  await onboardWithRentDue(page);
  await record(page, '30', 'Cà phê/Đồ uống', { note: 'cà phê sữa' });
  await record(page, '45', 'Cà phê/Đồ uống', { note: 'cà phê sữa' });
  await openTab(page, 'Giao dịch');
  await page.getByTestId('tx-row').filter({ hasText: '30.000' }).click();
  const edit = editScreen(page);
  await edit.getByLabel('Ghi chú').fill('cà phê s');
  await edit.getByTestId('note-suggestions').getByRole('button', { name: /cà phê sữa/ }).click();
  await expect(edit.getByTestId('amount-preview')).toHaveText('30.000'); // trước đây bị thay bằng 45.000
  await edit.getByRole('button', { name: 'Đóng' }).click();

  // Hóa đơn tháng 12 đang chọn, chạm "Hôm qua" (30/11): bỏ liên kết, lưu thành khoản chi thường của tháng 11.
  await openTab(page, 'Tổng quan');
  await page.getByTestId('todo-row').click();
  const add = addScreen(page);
  await expect(add.getByTestId('add-save')).toHaveText('Lưu đã trả');
  await pickDay(add, 'Hôm qua');
  await expect(add.getByTestId('add-save')).toHaveText('Lưu khoản chi');
  // Về hôm nay: chip hóa đơn của tháng 12 hiện lại trong "Tất cả danh mục", chưa chọn.
  await pickDay(add, 'Hôm nay');
  await expect(add.getByRole('group', { name: 'Hóa đơn chưa trả' })).toHaveCount(0);
  await add.getByRole('button', { name: 'Tất cả danh mục' }).click();
  const cats = page.getByRole('dialog', { name: 'Chọn danh mục' });
  await expect(cats.getByRole('group', { name: 'Hóa đơn chưa trả' }).getByRole('button', { name: /Tiền nhà/ })).toHaveAttribute('aria-pressed', 'false');
  await cats.getByRole('button', { name: 'Đóng' }).click();
  await add.getByRole('button', { name: 'Đóng' }).click();

  // Đã gõ tay 5tr lương: chip thu nhập dự kiến vẫn có (chưa đủ 80%), nhưng nói rõ đã ghi thu để không ghi trùng.
  await record(page, '5KK', 'Lương', { side: 'Thu nhập' });
  const thu = await openAdd(page);
  await pickType(thu, 'Thu');
  await thu.getByRole('group', { name: 'Thu nhập dự kiến' }).getByRole('button').click();
  await expect(thu.getByTestId('income-already')).toContainText('Tháng 12 đã ghi thu 5.000.000 ₫');
  await expect(thu.getByTestId('add-save')).toHaveText('Lưu thu thêm');
});
