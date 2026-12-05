import type { Locator, Page } from '@playwright/test';
import { back, editScreen, expect, finishOnboarding, openBackupPage, openTab, pickCategory, record, test, typeKeys } from './fixtures';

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
  await pickCategory(sheet, 'Mua sắm');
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

/**
 * v0.15: danh sách nạp theo khoảng ngày. 90 khoản tháng 10–11/2026 trên 28 ngày (trong 3 tháng đầu), một khoản cũ
 * tháng 5/2026 (Đi lại), một khoản thu tháng 1/2025 (Lương). Từ tháng 4/2026 lùi về tháng 1/2025 không có gì: danh sách
 * phải tự lùi qua các khoảng trống.
 */
function windowBackup() {
  const tx = (id: string, date: string, categoryId: string, note: string, kind = 'expense', i = 0) => ({
    id,
    kind,
    amount: 10_000 + i * 1_000,
    categoryId,
    walletId: 'cash',
    note,
    date,
    createdAt: 1_790_000_000_000 + i,
    updatedAt: 1_790_000_000_000 + i,
  });
  const recent = Array.from({ length: 90 }, (_, i) =>
    tx(`r${i}`, `2026-${i % 2 ? '10' : '11'}-${String((i % 28) + 1).padStart(2, '0')}`, ['an-uong', 'ca-phe', 'mua-sam'][i % 3]!, `gần ${i}`, 'expense', i),
  );
  const cats = [
    ['an-uong', 'Ăn uống', '🍜', 'expense'],
    ['ca-phe', 'Cà phê/Đồ uống', '☕', 'expense'],
    ['di-lai', 'Đi lại', '🛵', 'expense'],
    ['mua-sam', 'Mua sắm', '🛍️', 'expense'],
    ['luong', 'Lương', '💰', 'income'],
  ].map(([id, name, icon, type], order) => ({ id, name, icon, type, order, archived: false }));
  return {
    app: 'orbit',
    version: 1,
    exportedAt: 1_796_000_000_000,
    data: {
      transactions: [...recent, tx('old-may', '2026-05-15', 'di-lai', 'xe tháng năm'), tx('old-2025', '2025-01-10', 'luong', 'lương rất cũ', 'income', 5)],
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

/** Chiều cao khối dòng của 3 tháng đầu: 28 tiêu đề ngày (42) và 90 dòng (56). */
const WINDOW_HEIGHT = 28 * 42 + 90 * 56;

async function restoreWindowBackup(page: Page, backup = windowBackup()) {
  await finishOnboarding(page);
  await openBackupPage(page);
  await page.getByTestId('restore-input').setInputFiles({ name: 'orbit-window.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByTestId('restore-confirm').click();
  await expect(page.getByTestId('toast')).toContainText('Đã khôi phục');
  await back(page);
  await back(page);
  await openTab(page, 'Giao dịch');
  await expect(page.getByTestId('tx-row').first()).toBeVisible();
}

/** Chiều cao khối dòng của cuộn ảo (không tính khoảng chừa cho thanh điều hướng). */
function rowsHeight(list: Locator) {
  return list.evaluate((el) => parseFloat((el.querySelector(':scope > div.relative') as HTMLElement).style.height));
}

test('v0.15: mở tab chỉ nạp 3 tháng; cuộn xuống thì nạp thêm, không nhảy, tới tận khoản cũ nhất', async ({ app: page }) => {
  await restoreWindowBackup(page);
  const list = page.getByTestId('ledger-list');
  await page.waitForTimeout(300);
  expect(await rowsHeight(list)).toBe(WINDOW_HEIGHT);
  // Tới cuối 3 tháng đầu thì khoản tháng 5 được nối vào cuối; vị trí cuộn và dòng đang thấy giữ nguyên.
  const target = await list.evaluate((el) => {
    el.scrollTo({ top: el.scrollHeight });
    return el.scrollTop;
  });
  expect(target).toBeGreaterThan(0);
  const topRow = () =>
    list.evaluate((el) => {
      const top = el.getBoundingClientRect().top;
      const rows = [...el.querySelectorAll('[data-testid="tx-row"]')].filter((r) => r.getBoundingClientRect().bottom > top + 1);
      rows.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      return rows[0]?.textContent ?? '';
    });
  // Cuộn ảo dựng các dòng ở vị trí mới sau sự kiện cuộn: đợi có dòng rồi mới ghi dòng đang thấy.
  await expect.poll(topRow).not.toBe('');
  const seen = await topRow();
  await expect.poll(() => rowsHeight(list)).toBeGreaterThan(WINDOW_HEIGHT);
  expect(Math.abs((await list.evaluate((el) => el.scrollTop)) - target)).toBeLessThanOrEqual(1);
  expect(await topRow()).toBe(seen);
  // Cuộn tiếp: qua khoảng trống nhiều tháng, tới khoản năm 2025, và không còn nạp thêm.
  await expect(async () => {
    await list.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
    await expect(page.getByText('lương rất cũ', { exact: true })).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 10_000 });
  await expect(page.getByText('xe tháng năm', { exact: true })).toHaveCount(1);
  expect(await rowsHeight(list)).toBe(WINDOW_HEIGHT + 2 * (42 + 56));
});

test('v0.15: lọc danh mục, tìm theo ghi chú và chọn tháng thấy khoản cũ ngay', async ({ app: page }) => {
  await restoreWindowBackup(page);
  const list = page.getByTestId('ledger-list');
  const chips = page.getByRole('group', { name: 'Lọc giao dịch' });
  await chips.getByRole('button', { name: 'Đi lại', exact: true }).click();
  await expect(page.getByTestId('tx-row')).toHaveCount(1);
  await expect(page.getByTestId('tx-row')).toContainText('xe tháng năm');
  await chips.getByRole('button', { name: 'Tất cả', exact: true }).click();
  await expect.poll(() => rowsHeight(list)).toBe(WINDOW_HEIGHT);
  await page.getByRole('button', { name: 'Tìm giao dịch' }).click();
  await page.getByLabel('Tìm theo ghi chú').fill('rat cu');
  await expect(page.getByTestId('tx-row')).toHaveCount(1);
  await expect(page.getByTestId('tx-row')).toContainText('lương rất cũ');
  // Thoát tìm: trở lại 3 tháng đầu.
  await page.getByRole('button', { name: 'Hủy' }).click();
  await expect.poll(() => rowsHeight(list)).toBe(WINDOW_HEIGHT);
  // Bảng chọn tháng vẫn liệt kê mọi tháng có giao dịch.
  await page.getByRole('button', { name: /^Bộ lọc/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Bộ lọc' });
  await expect(sheet.getByRole('button', { name: /^Tháng/ })).toHaveText(['Tháng 11/2026', 'Tháng 10/2026', 'Tháng 5/2026', 'Tháng 1/2025']);
  await sheet.getByRole('button', { name: 'Tháng 1/2025' }).click();
  await expect(page.getByTestId('tx-row')).toHaveCount(1);
  await expect(page.getByTestId('tx-row')).toContainText('lương rất cũ');
});

test('v0.15: chọn chip Thu nhập thấy ngay khoản thu cũ hơn 3 tháng, không cần cuộn', async ({ app: page }) => {
  await restoreWindowBackup(page);
  const chips = page.getByRole('group', { name: 'Lọc giao dịch' });
  await chips.getByRole('button', { name: 'Thu nhập', exact: true }).click();
  // Đọc theo chỉ mục loại: khoản thu tháng 1/2025 có ngay, 3 tháng đầu không có khoản thu nào.
  await expect(page.getByTestId('tx-row')).toHaveCount(1);
  await expect(page.getByTestId('tx-row')).toContainText('lương rất cũ');
  await expect(page.getByText('Không có giao dịch khớp')).toHaveCount(0);
  // Tìm trong lúc lọc Thu nhập: lọc trên các khoản thu đã nạp.
  await page.getByRole('button', { name: 'Tìm giao dịch' }).click();
  await page.getByLabel('Tìm theo ghi chú').fill('rat cu');
  await expect(page.getByTestId('tx-row')).toHaveCount(1);
  await page.getByLabel('Tìm theo ghi chú').fill('không có đâu');
  await expect(page.getByText('Không có giao dịch khớp')).toBeVisible();
});

test('v0.15: khoản cũ nhiều năm chỉ cách một lần nạp thêm, cuộn tới cuối là thấy', async ({ app: page }) => {
  // 30 khoản hôm nay và một khoản tháng 6/2019: giữa hai bên là hơn bảy năm trống. Nạp thêm nhảy thẳng tới khối 3 tháng
  // chứa khoản cũ (bước tính ở domain/ledgerWindow.ts, có unit test), nên khoản cũ hiện trong thời gian chờ thường.
  const backup = windowBackup();
  const today = backup.data.transactions.slice(0, 30).map((t, i) => ({ ...t, id: `h${i}`, date: '2026-12-01', note: `hôm nay ${i}` }));
  const old = { ...backup.data.transactions[0]!, id: 'old-2019', date: '2019-06-10', note: 'khoản năm 2019' };
  backup.data.transactions = [...today, old];
  await restoreWindowBackup(page, backup);
  const list = page.getByTestId('ledger-list');
  await list.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
  await list.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
  await expect(page.getByText('khoản năm 2019', { exact: true })).toBeVisible();
  expect(await rowsHeight(list)).toBe(2 * 42 + 31 * 56);
});
