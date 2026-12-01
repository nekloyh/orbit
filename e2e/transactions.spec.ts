import { back, editScreen, expect, finishOnboarding, openBackupPage, openTab, record, test, typeKeys } from './fixtures';

test('F-11: sửa số tiền; xóa có hoàn tác', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '35', 'Ăn uống');
  await openTab(page, 'Giao dịch');
  await page.getByTestId('tx-row').click();
  // D-58: sửa ngay trên màn Thêm, số cũ đang được chọn nên gõ là thay.
  const edit = editScreen(page);
  await typeKeys(edit, '40');
  await edit.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('tx-row')).toContainText('−40.000');

  await page.getByTestId('tx-row').click();
  await editScreen(page).getByRole('button', { name: 'Xóa', exact: true }).click();
  await expect(page.getByTestId('tx-row')).toHaveCount(0);
  await page.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(page.getByTestId('tx-row')).toContainText('−40.000');
});

test('Sửa giao dịch: đổi danh mục bằng chip và đổi ví', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '35', 'Ăn uống');
  await openTab(page, 'Giao dịch');
  await page.getByTestId('tx-row').click();
  const sheet = editScreen(page);
  await expect(sheet.getByTestId('add-context')).toHaveText('Sửa giao dịch');
  await expect(sheet.getByTestId('amount-preview')).toHaveText('35.000');
  await sheet.getByRole('group', { name: 'Danh mục' }).getByRole('button', { name: 'Mua sắm', exact: true }).click();
  await sheet.getByTestId('add-wallet').click();
  await expect(sheet.getByTestId('add-wallet')).toHaveText('Ngân hàng');
  await sheet.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByTestId('tx-row')).toContainText('Mua sắm');
  await page.getByTestId('tx-row').click();
  await expect(editScreen(page).getByTestId('add-wallet')).toHaveText('Ngân hàng');
  await expect(editScreen(page).getByRole('button', { name: 'Mua sắm', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('F-42: vuốt trái để nhân bản sang hôm nay', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '35', 'Ăn uống');
  await openTab(page, 'Giao dịch');
  const row = page.getByTestId('tx-row');
  const box = (await row.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width - 20, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 220, y, { steps: 12 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Nhân bản', exact: true }).click();
  await expect(page.getByTestId('toast')).toContainText('Đã nhân bản');
  await expect(page.getByTestId('tx-row')).toHaveCount(2);
});

test('N-01: tìm theo ghi chú, lọc theo loại và danh mục, lọc theo tháng', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '45', 'Ăn uống', { note: 'phở bò' });
  await record(page, '30', 'Cà phê/Đồ uống');
  await record(page, '2KK', 'Thưởng', { side: 'Thu nhập' });
  await openTab(page, 'Giao dịch');
  await expect(page.getByTestId('tx-row')).toHaveCount(3);
  await page.getByRole('button', { name: 'Tìm giao dịch' }).click();
  await page.getByLabel('Tìm theo ghi chú').fill('pho');
  await expect(page.getByTestId('tx-row')).toHaveCount(1);
  await page.getByRole('button', { name: 'Hủy' }).click();
  const chips = page.getByRole('group', { name: 'Lọc giao dịch' });
  await chips.getByRole('button', { name: 'Thu nhập', exact: true }).click();
  await expect(page.getByTestId('tx-row')).toHaveCount(1);
  await expect(page.getByTestId('tx-row')).toContainText('+2.000.000');
  await chips.getByRole('button', { name: 'Cà phê/Đồ uống', exact: true }).click();
  await expect(page.getByTestId('tx-row')).toHaveCount(1);
  await expect(page.getByTestId('tx-row')).toContainText('−30.000');
  await chips.getByRole('button', { name: 'Tất cả', exact: true }).click();
  await page.getByRole('button', { name: /^Bộ lọc/ }).click();
  await page.getByRole('dialog', { name: 'Bộ lọc' }).getByRole('button', { name: 'Tháng 12/2026' }).click();
  await expect(page.getByTestId('tx-row')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Xem mọi tháng' })).toBeVisible();
});

function bigBackup(n: number) {
  const txs = Array.from({ length: n }, (_, i) => {
    const day = String((i % 30) + 1).padStart(2, '0');
    return {
      id: `t${i}`,
      kind: 'expense',
      amount: 10_000 + (i % 50) * 1_000,
      categoryId: ['an-uong', 'ca-phe', 'di-lai', 'mua-sam'][i % 4],
      walletId: 'cash',
      note: `khoản ${i}`,
      date: `2026-11-${day}`,
      createdAt: 1_790_000_000_000 + i,
      updatedAt: 1_790_000_000_000 + i,
    };
  });
  const cats = [
    ['an-uong', 'Ăn uống', '🍜'],
    ['ca-phe', 'Cà phê/Đồ uống', '☕'],
    ['di-lai', 'Đi lại', '🛵'],
    ['mua-sam', 'Mua sắm', '🛍️'],
  ].map(([id, name, icon], order) => ({ id, name, icon, type: 'expense', order, archived: false }));
  return {
    app: 'orbit',
    version: 1,
    exportedAt: 1_796_000_000_000,
    data: {
      transactions: txs,
      categories: cats,
      monthPlans: [],
      dayMarks: [],
      quickAdds: [],
      recurrings: [],
      debts: [],
      goals: [],
      insightLogs: [],
      settings: [
        { id: 'app', installedAt: 1_790_000_000_000, mutedRules: [], onboardingDone: true, lastKind: 'expense', schemaVersion: 1, lastBackupAt: 1_796_000_000_000 },
      ],
    },
  };
}

test('F-10 + F-32: nhập 1.000 giao dịch, danh sách cuộn ảo mượt', async ({ app: page }) => {
  await finishOnboarding(page);
  await openBackupPage(page);
  await page.getByTestId('restore-input').setInputFiles({
    name: 'orbit-1000.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(bigBackup(1000))),
  });
  await expect(page.getByRole('dialog')).toContainText('1000 giao dịch');
  await page.getByTestId('restore-confirm').click();
  await expect(page.getByTestId('toast')).toContainText('Đã khôi phục');
  await back(page);
  await back(page);
  await openTab(page, 'Giao dịch');
  await expect(page.getByTestId('tx-row').first()).toBeVisible();
  const rendered = await page.getByTestId('tx-row').count();
  expect(rendered).toBeGreaterThan(5);
  expect(rendered).toBeLessThan(80);
  const list = page.getByTestId('ledger-list');
  const started = Date.now();
  await list.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
  await expect(page.getByText('khoản 0', { exact: true })).toBeVisible();
  expect(Date.now() - started).toBeLessThan(2000);
});
