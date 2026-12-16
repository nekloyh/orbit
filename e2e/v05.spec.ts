/** v0.5: gõ là thay (D-54), giao diện gọn và màu dịu (D-53). */
import { addScreen, editScreen, expect, expectWallets, finishOnboarding, openAdd, openTab, pickCategory, pickDay, pickType, record, rowValue, test, typeKeys } from './fixtures';

test('D-54: số điền sẵn đang được chọn: gõ số là thay, ⌫ là xóa hết, phím sau gõ tiếp như thường', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '30', 'Ăn uống');

  // Sửa giao dịch (màn Thêm, D-58): 30.000 đang được chọn.
  await openTab(page, 'Giao dịch');
  await page.getByTestId('tx-row').click();
  const sheet = editScreen(page);
  const preview = sheet.getByTestId('amount-preview');
  await expect(preview).toHaveText('30.000');
  await expect(preview).toHaveAttribute('data-fresh', 'true');
  await expect(sheet.getByText('Gõ số mới để thay, ⌫ để xóa')).toBeVisible();
  await typeKeys(sheet, '5');
  await expect(preview).toHaveText('5.000'); // trước đây nối thành 300.005
  await expect(preview).not.toHaveAttribute('data-fresh', 'true');
  await typeKeys(sheet, '5');
  await expect(preview).toHaveText('55.000');
  await sheet.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByTestId('tx-row')).toContainText('−55.000');

  // Mở lại: ⌫ xóa hết số cũ (trước đây bớt một chữ số thành 5.500.000).
  await page.getByTestId('tx-row').click();
  const again = editScreen(page);
  await expect(again.getByTestId('amount-preview')).toHaveText('55.000');
  await typeKeys(again, '<');
  await expect(again.getByTestId('amount-preview')).toHaveText('0');
  await expect(again.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();
  await typeKeys(again, '42');
  await expect(again.getByTestId('amount-preview')).toHaveText('42.000');
  await again.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByTestId('tx-row')).toContainText('−42.000');

  // Màn Thêm: số điền từ gợi ý ghi chú cũng đang được chọn.
  await record(page, '45', 'Đi lại', { note: 'grab về nhà' });
  const add = await openAdd(page);
  await add.getByLabel('Ghi chú').fill('gra');
  await add.getByTestId('note-suggestions').getByRole('button', { name: /grab về nhà/ }).click();
  const amount = add.getByTestId('amount-preview');
  await expect(amount).toHaveText('45.000');
  await expect(amount).toHaveAttribute('data-fresh', 'true');
  await expect(add.getByText('Gõ số mới để thay, ⌫ để xóa')).toBeVisible();
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-go-la-thay.png' });
  await typeKeys(add, '6');
  await expect(amount).toHaveText('6.000');
  await typeKeys(add, '0');
  await expect(amount).toHaveText('60.000');
  await add.getByRole('button', { name: 'Lưu khoản chi' }).click();
  await expect(addScreen(page)).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 60.000 ₫ · Đi lại');
});

test('D-53: màu dịu và thanh điều hướng sáng; chữ tiêu đề và chip gọn', async ({ app: page }) => {
  await finishOnboarding(page);
  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
  // D-69: thanh tab là một khối trắng nổi trên nền đất (chuyển trắng sang trắng ấm), không còn kính mờ.
  expect(await nav.getByTestId('tab-bar').evaluate((el) => getComputedStyle(el).backgroundImage)).toBe('linear-gradient(rgb(255, 255, 255), rgb(247, 246, 242))');
  // D-63: ô Ghi là ô vuông Nắng bên trong vùng chạm của nút.
  await expect(page.getByTestId('fab-add').locator('span').first()).toHaveCSS('background-color', 'rgb(242, 201, 76)');
  await expect(nav.getByRole('button', { name: /^Tổng quan/ })).toHaveCSS('color', 'rgb(23, 23, 43)');
  // D-129: tab có khối trả lời bằng số (Ngân sách: Thực có) giữ tên màn cho trình đọc màn hình; tên màn hiện ra (Giao dịch) cỡ 28.
  await openTab(page, 'Ngân sách');
  await expect(page.getByRole('heading', { name: 'Ngân sách', level: 1 })).toHaveClass(/sr-only/);
  await openTab(page, 'Giao dịch');
  await expect(page.getByRole('heading', { name: 'Giao dịch', level: 1 })).toHaveCSS('font-size', '28px');
  const add = await openAdd(page);
  // D-71: danh mục là núm tròn 52; đang chọn tô Nắng, còn lại là núm trắng nổi.
  const knob = add.getByRole('group', { name: 'Danh mục' }).getByRole('button', { name: 'Ăn uống', exact: true }).locator('span').first();
  const kb = (await knob.boundingBox())!;
  expect([Math.round(kb.width), Math.round(kb.height)]).toEqual([52, 52]);
  await expect(knob).toHaveCSS('background-color', 'rgb(242, 201, 76)');
  const other = add.getByRole('button', { name: 'Đi lại', exact: true }).locator('span').first();
  expect(await other.evaluate((el) => getComputedStyle(el).backgroundImage)).toMatch(/^linear-gradient/);
});

test('D-55/D-71: 5 loại trong thẻ "Chi ⌄"; "Hôm qua" trong thẻ ngày và nhớ ngày ghi bù; ví đổi bằng một chạm, mặc định theo danh mục', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  await expect(add.getByTestId('add-type')).toHaveText('Chi');
  await add.getByTestId('add-type').click();
  const tabs = add.getByRole('radiogroup', { name: 'Loại giao dịch' }).getByRole('radio');
  await expect(tabs).toHaveText(['Chi', 'Thu', 'Chuyển ví', 'Quỹ', 'Vay nợ']);
  for (const t of await tabs.all()) await expect(t).toBeInViewport();
  await expect(tabs.first()).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await expect(add.getByTestId('type-menu')).toHaveCount(0);
  await expect(add).toBeVisible(); // Esc chỉ đóng thẻ, không đóng màn Ghi

  // Ghi bù hôm qua: ngày ở dòng "Hôm nay · Tiền mặt" đổi thành "Hôm qua, 30/11" (một dữ kiện, một chỗ).
  await pickDay(add, 'Hôm qua');
  await expect(add.getByTestId('add-date')).toHaveText('Hôm qua, 30/11');
  await expect(add.getByTestId('add-context')).toHaveCount(0);
  // Ví: chạm để đổi, không mở bảng.
  const walletCell = add.getByTestId('add-wallet');
  await expect(walletCell).toHaveText('Tiền mặt');
  await walletCell.click();
  await expect(walletCell).toHaveText('Ngân hàng');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await typeKeys(add, '500');
  await pickCategory(add, 'Hóa đơn & Nhà ở');
  await add.getByRole('button', { name: 'Lưu khoản chi' }).click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 500.000 ₫ · Hóa đơn & Nhà ở');

  // Mở lại: vẫn ghi bù hôm qua (ngày được nhớ trong phiên); mở màn Thêm thì thông báo cũ đóng, không che bàn phím.
  const again = await openAdd(page);
  await expect(page.getByTestId('toast')).toHaveCount(0);
  await expect(again.getByTestId('add-date')).toHaveText('Hôm qua, 30/11');
  // Ví theo danh mục: Hóa đơn lần trước trả từ Ngân hàng.
  await pickCategory(again, 'Hóa đơn & Nhà ở');
  await expect(again.getByTestId('add-wallet')).toHaveText('Ngân hàng');
  await pickCategory(again, 'Ăn uống');
  await expect(again.getByTestId('add-wallet')).toHaveText('Ngân hàng'); // ví vừa chọn tay thành ví mặc định của khoản chi
  await pickDay(again, 'Hôm nay');
  await expect(again.getByTestId('add-date')).toHaveText('Hôm nay, 1/12');
  await again.getByRole('button', { name: 'Đóng' }).click();
  const third = await openAdd(page);
  await expect(third.getByTestId('add-date')).toHaveText('Hôm nay, 1/12');

  // Thu nhập mặc định vào Ngân hàng (chưa có khoản Lương nào trước đó).
  await third.getByRole('button', { name: 'Đóng' }).click();
  await record(page, '15KK', 'Lương', { side: 'Thu nhập' });
  await openTab(page, 'Ngân sách');
  await expectWallets(page, { bank: '14.500.000 ₫' });
});

test('D-55: Quỹ mới gõ tên ngay tại chỗ, hoàn tác xóa cả quỹ; Vay nợ: chip khoản đang mở có động từ, đổi người thì thay số điền sẵn', async ({ app: page }) => {
  await finishOnboarding(page);
  // Quỹ mới + góp lần đầu, một lớp.
  let add = await openAdd(page);
  await pickType(add, 'Quỹ');
  await expect(add.getByRole('radio', { name: 'Góp vào quỹ' })).toHaveAttribute('aria-checked', 'true');
  await typeKeys(add, '2KK');
  await add.getByRole('button', { name: '+ Quỹ mới' }).click();
  await add.getByLabel('Tên quỹ').fill('Quỹ du lịch');
  await add.getByLabel('Tên quỹ').press('Enter');
  await expect(add.getByRole('button', { name: /^Quỹ du lịch/ })).toHaveAttribute('aria-pressed', 'true');
  await add.getByRole('button', { name: 'Lưu khoản góp quỹ' }).click();
  await expect(page.getByTestId('toast')).toContainText('Góp Quỹ du lịch (quỹ mới)');
  await openTab(page, 'Ngân sách');
  await expect(page.getByTestId('tile-goals')).toHaveAttribute('aria-label', 'Quỹ: 2.000.000 đồng');
  await page.getByTestId('tile-goals').click();
  await expect(page.getByRole('button', { name: /Quỹ du lịch/ })).toHaveAccessibleName('Quỹ du lịch: 2.000.000 ₫, chưa đặt mục tiêu');
  await expect(page.getByRole('button', { name: /Quỹ du lịch/ })).toContainText('chưa đặt mục tiêu');
  await page.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(page.getByRole('button', { name: /Quỹ du lịch/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Quay lại' }).last().click();

  // Hai khoản cho vay, rồi thu nợ từ tab Vay nợ.
  for (const [who, keys] of [
    ['Lan', '500'],
    ['Minh', '200'],
  ] as const) {
    add = await openAdd(page);
    await pickType(add, 'Vay nợ');
    await typeKeys(add, keys);
    await add.getByRole('button', { name: '+ Người mới' }).click();
    await add.getByLabel('Tên người').fill(who);
    await add.getByLabel('Tên người').press('Enter');
    await add.getByRole('button', { name: 'Lưu khoản cho vay' }).click();
    await expect(page.getByTestId('toast')).toContainText(`Cho vay ${who}`);
  }
  add = await openAdd(page);
  await pickType(add, 'Vay nợ');
  const open = add.getByRole('group', { name: 'Khoản đang mở' });
  await open.getByRole('button', { name: /^Thu · Lan/ }).click();
  await expect(add.getByTestId('amount-preview')).toHaveText('500.000');
  await expect(add.getByTestId('amount-preview')).toHaveAttribute('data-fresh', 'true');
  // Đổi sang Minh: số điền sẵn của Lan được thay bằng số Minh còn nợ (không ghi dư 300.000).
  await open.getByRole('button', { name: /^Thu · Minh/ }).click();
  await expect(add.getByTestId('amount-preview')).toHaveText('200.000');
  await add.getByRole('button', { name: 'Lưu khoản thu nợ' }).click();
  await expect(page.getByTestId('toast')).toContainText('Thu nợ Minh');
  add = await openAdd(page);
  await pickType(add, 'Vay nợ');
  await expect(add.getByRole('group', { name: 'Khoản đang mở' }).getByRole('button')).toHaveText([/^Thu · Lan còn 500k/]);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-them-vay-no.png' });
});

test('D-56: tạo quỹ ở Ngân sách: số mục tiêu không bắt buộc; chạm ô số tiền thì bỏ tiêu điểm ô chữ để bàn phím iOS không che bàn phím số', async ({ app: page }) => {
  await finishOnboarding(page);
  await openTab(page, 'Ngân sách');
  // D-74: núm Quỹ trên khối Trăng mở trang Quỹ.
  await page.getByTestId('tile-goals').click();
  await page.getByTestId('create-goal').click();
  const sheet = page.getByRole('dialog', { name: 'Quỹ mới' });
  await sheet.getByLabel('Tên quỹ').fill('Mua laptop');
  await expect(sheet.getByRole('button', { name: 'Tạo quỹ' })).toBeEnabled(); // không cần số mục tiêu
  // Ô tên vẫn đang có tiêu điểm (bàn phím iOS đang mở) khi chạm ô số tiền.
  await expect(sheet.getByLabel('Tên quỹ')).toBeFocused();
  await sheet.getByTestId('goal-target').click();
  const amount = page.getByRole('dialog', { name: 'Số mục tiêu' });
  await expect(amount).toBeVisible();
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('INPUT');
  await typeKeys(amount, '20KK');
  await amount.getByRole('button', { name: 'Xong', exact: true }).click();
  await sheet.getByRole('button', { name: 'Tạo quỹ' }).click();
  await expect(page.getByTestId('toast')).toContainText('Đã tạo Mua laptop');
  await expect(page.getByRole('button', { name: /Mua laptop/ })).toHaveAccessibleName('Mua laptop: 0 trên 20.000.000 ₫, 0%');
  await expect(rowValue(page.getByRole('button', { name: /Mua laptop/ }))).toHaveText('0 / 20tr');

  // Quỹ không đặt số mục tiêu.
  await page.getByRole('button', { name: '+ Quỹ' }).click();
  await page.getByRole('dialog', { name: 'Quỹ mới' }).getByLabel('Tên quỹ').fill('Quỹ sửa xe');
  await page.getByRole('dialog', { name: 'Quỹ mới' }).getByRole('button', { name: 'Tạo quỹ' }).click();
  await expect(page.getByRole('button', { name: /Quỹ sửa xe/ })).toContainText('chưa đặt mục tiêu');
});

test('D-55 rà soát: Vay nợ không sáng "Cho vay" khi đang thu khoản mở, ghi chú được giữ; đổi Chi ↔ Chi từ quỹ giữ danh mục; Chuyển ví không trùng ví', async ({
  app: page,
}) => {
  await finishOnboarding(page);
  let add = await openAdd(page);
  await pickType(add, 'Vay nợ');
  const dir = add.getByRole('radiogroup', { name: 'Khoản vay mới' });
  await expect(dir.getByRole('radio', { name: 'Cho vay' })).toHaveAttribute('aria-checked', 'true');
  await typeKeys(add, '300');
  await add.getByRole('button', { name: '+ Người mới' }).click();
  await add.getByLabel('Tên người').fill('Lan');
  await add.getByLabel('Tên người').press('Enter');
  await add.getByRole('button', { name: 'Lưu khoản cho vay' }).click();
  await expect(page.getByTestId('toast')).toContainText('Cho vay Lan');

  // Thu một phần khoản đang mở: không ô "Khoản mới" nào sáng, không có "Hẹn trả"; ghi chú lưu vào giao dịch.
  add = await openAdd(page);
  await pickType(add, 'Vay nợ');
  await add.getByRole('group', { name: 'Khoản đang mở' }).getByRole('button', { name: /^Thu · Lan/ }).click();
  await expect(dir.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(add.getByRole('group', { name: 'Người' }).getByRole('button', { name: 'Lan', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(add.getByLabel('Ngày hẹn trả')).toHaveCount(0);
  await typeKeys(add, '100');
  await add.getByLabel('Ghi chú').fill('đợt 1');
  await add.getByRole('button', { name: 'Lưu khoản thu nợ' }).click();
  await expect(page.getByTestId('toast')).toContainText('Thu nợ Lan');
  await openTab(page, 'Giao dịch');
  await expect(page.getByTestId('tx-row').filter({ hasText: 'đợt 1' })).toContainText('Thu nợ · Lan');

  // Chi → Quỹ (Chi từ quỹ) → Chi: danh mục đã chọn vẫn giữ.
  add = await openAdd(page);
  const cats = add.getByRole('group', { name: 'Danh mục' });
  await cats.getByRole('button', { name: 'Đi lại', exact: true }).click();
  await pickType(add, 'Quỹ');
  await add.getByRole('radio', { name: 'Chi từ quỹ' }).click();
  await expect(cats.getByRole('button', { name: 'Đi lại', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await pickType(add, 'Chi');
  await expect(cats.getByRole('button', { name: 'Đi lại', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await add.getByRole('button', { name: 'Đóng' }).click();

  // Lương vào Ngân hàng; mở Thu, chọn Lương (ví Ngân hàng) rồi sang Chuyển ví: ví đi và ví đến khác nhau.
  await record(page, '10KK', 'Lương', { side: 'Thu nhập' });
  add = await openAdd(page);
  await pickType(add, 'Thu');
  await pickCategory(add, 'Lương');
  await expect(add.getByTestId('add-wallet')).toHaveText('Ngân hàng');
  await pickType(add, 'Chuyển ví');
  const from = add.getByRole('group', { name: 'Từ ví' }).getByRole('button', { pressed: true });
  const to = add.getByRole('group', { name: 'Đến ví' }).getByRole('button', { pressed: true });
  await expect(from).toHaveText('Tiền mặt');
  await expect(to).toHaveText('Ngân hàng');
  await typeKeys(add, '50');
  await expect(add.getByRole('button', { name: 'Lưu chuyển tiền' })).toBeEnabled();
});
