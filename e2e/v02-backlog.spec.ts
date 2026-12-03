/** v0.2 backlog không cần AI: B-01 số lẻ dưới 10.000, B-02/B-03 ví, B-04 Thống kê → Giao dịch, B-05 tách gói. */
import { addScreen, back, expect, expectWallets, finishOnboarding, openAdd, openBackupPage, openTab, pickType, record, test, typeKeys } from './fixtures';

test('B-01: gõ 2500 → nút "Hay là 2.500 ₫?" đổi qua lại, lưu đúng số đã chọn', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  const preview = add.getByTestId('amount-preview');
  const alt = add.getByTestId('amount-alt');
  await typeKeys(add, '250');
  await expect(alt).toHaveCount(0); // 3 chữ số: không hỏi
  await typeKeys(add, '0');
  await expect(preview).toHaveText('2.500.000');
  await expect(alt).toHaveText('Hay là 2.500 ₫?');
  await alt.click();
  await expect(preview).toHaveText('2.500');
  await expect(alt).toHaveText('Hay là 2.500.000 ₫?');
  await alt.click();
  await expect(preview).toHaveText('2.500.000');
  await alt.click();
  await expect(preview).toHaveText('2.500');
  // Gõ tiếp thì nút biến mất và cách hiểu theo phím đã bấm.
  await typeKeys(add, '<');
  await expect(alt).toHaveCount(0);
  await typeKeys(add, 'C2500');
  await alt.click();
  await add.getByRole('button', { name: 'Lưu khoản chi' }).click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 2.500 ₫');
});

test('B-01: bảng nhập số tiền cũng có nút đổi cách hiểu', async ({ app: page }) => {
  await finishOnboarding(page);
  await openTab(page, 'Ngân sách');
  await page.getByTestId('tile-goals').click();
  await page.getByTestId('create-goal').click();
  await expect(page.getByTestId('goal-target')).toBeVisible();
  const before = await page.getByRole('dialog').count();
  await page.getByTestId('goal-target').click();
  const sheet = page.getByRole('dialog').last();
  await typeKeys(sheet, 'C1200');
  await expect(sheet.getByTestId('amount-sheet-preview')).toHaveText('1.200.000');
  await sheet.getByTestId('amount-alt').click();
  await expect(sheet.getByTestId('amount-sheet-preview')).toHaveText('1.200');
  await sheet.getByRole('button', { name: 'Xong', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(before);
  await expect(page.getByTestId('goal-target')).toContainText('1.200 ₫');
});

test('B-02 + B-03: số dư ví, chuyển ví không tính vào chi, hoàn tác được', async ({ app: page }) => {
  await finishOnboarding(page);
  // Chi 45.000 từ Tiền mặt (ví mặc định).
  await record(page, '45', 'Ăn uống');
  await openTab(page, 'Ngân sách');
  // D-74: núm Ví trên khối Trăng mở trang Ví, mỗi ví một dòng có số dư.
  await page.getByTestId('tile-wallets').click();
  await expect(page.locator('[data-testid^="wallet-row-"]')).toHaveCount(3);
  await expect(page.getByTestId('wallet-row-cash')).toContainText('Tiền mặt');
  await expect(page.getByTestId('wallet-row-cash')).toContainText('−45.000 ₫');

  // Đặt số dư Ngân hàng bằng số thực có.
  await page.getByTestId('wallet-row-bank').click();
  const sheet = page.getByRole('dialog', { name: 'Ngân hàng bây giờ' });
  await typeKeys(sheet, 'C5KK');
  await sheet.getByRole('button', { name: 'Lưu số dư' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('wallet-row-bank')).toContainText('5.000.000 ₫');

  // Chuyển 2.000.000 từ Ngân hàng sang Tiền mặt.
  await page.getByRole('button', { name: 'Chuyển tiền giữa ví' }).click();
  const add = addScreen(page);
  await expect(add.getByTestId('add-type')).toHaveText('Chuyển ví');
  // D-55: hai hàng "Từ" và "Đến" ngay trong màn, không mở bảng chọn ví.
  await add.getByRole('group', { name: 'Từ ví' }).getByRole('button', { name: 'Ngân hàng' }).click();
  await add.getByRole('group', { name: 'Đến ví' }).getByRole('button', { name: 'Tiền mặt' }).click();
  await typeKeys(add, '2KK');
  await add.getByRole('button', { name: 'Lưu chuyển tiền' }).click();
  await expect(addScreen(page)).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 2.000.000 ₫ · Ngân hàng → Tiền mặt');
  await expect(page.getByTestId('wallet-row-bank')).toContainText('3.000.000 ₫');
  await expect(page.getByTestId('wallet-row-cash')).toContainText('1.955.000 ₫');

  // Không tính vào thu chi: tổng chi tháng vẫn 45.000.
  await back(page);
  await openTab(page, 'Giao dịch');
  const row = page.getByTestId('tx-row').filter({ hasText: 'Ngân hàng → Tiền mặt' });
  await expect(row).toContainText('2.000.000');
  await expect(row).not.toContainText('−2.000.000');
  await expect(row).not.toContainText('+2.000.000');
  await page.getByRole('button', { name: /^Chi tiêu$/ }).click();
  await expect(page.getByTestId('tx-row')).toHaveCount(1);
  await page.getByRole('button', { name: /^Tất cả$/ }).click();
  await openTab(page, 'Thống kê');
  await expect(page.getByTestId('share-row')).toHaveCount(1);
  await expect(page.getByTestId('stats-total')).toHaveText('45.000');

  // Hoàn tác từ thanh báo của lần chuyển kế tiếp.
  await openAdd(page);
  await pickType(addScreen(page), 'Chuyển ví');
  await typeKeys(addScreen(page), '1KK');
  await addScreen(page).getByRole('button', { name: 'Lưu chuyển tiền' }).click();
  await page.getByRole('button', { name: 'Hoàn tác' }).click();
  await openTab(page, 'Ngân sách');
  await expectWallets(page, { bank: '3.000.000 ₫' });
});

test('B-04: chạm danh mục ở Thống kê mở Giao dịch đã lọc danh mục và tháng', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '45', 'Ăn uống');
  await record(page, '30', 'Cà phê/Đồ uống');
  await record(page, '50', 'Ăn uống');
  await openTab(page, 'Thống kê');
  await page.getByTestId('share-row').filter({ hasText: 'Ăn uống' }).click();
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name: /^Giao dịch/ })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByTestId('tx-row')).toHaveCount(2);
  await expect(page.getByRole('group', { name: 'Lọc giao dịch' }).getByRole('button', { name: 'Ăn uống', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByText('Tháng 12/2026')).toBeVisible();
  await page.getByRole('button', { name: 'Xem mọi tháng' }).click();
  await expect(page.getByTestId('tx-row')).toHaveCount(2);
  await page.getByRole('button', { name: /^Tất cả$/ }).click();
  await expect(page.getByTestId('tx-row')).toHaveCount(3);
});

test.describe('B-05', () => {
  // Chặn service worker để mọi lần tải gói đều đi qua mạng và đếm được.
  test.use({ serviceWorkers: 'block' });

  test('gói sao lưu (Zod) chỉ tải khi mở trang Sao lưu', async ({ app: page }) => {
    const chunks: string[] = [];
    page.on('request', (r) => {
      const m = /\/assets\/([A-Za-z]+)-[^/]+\.js$/.exec(r.url());
      if (m) chunks.push(m[1]!);
    });
    await finishOnboarding(page);
    await page.waitForTimeout(2500); // qua lúc tải sẵn các trang nhỏ
    expect(chunks).toContain('SettingsPage'); // trang nhỏ được tải sẵn khi rảnh
    expect(chunks).not.toContain('BackupPage');
    await openBackupPage(page);
    await expect(page.getByRole('region', { name: 'Sao lưu' }).locator('h1')).toBeVisible();
    expect(chunks).toContain('BackupPage');
  });
});
