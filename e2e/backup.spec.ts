import { readFile } from 'node:fs/promises';
import type { Download, Page } from '@playwright/test';
import { back, expect, finishOnboarding, openBackupPage, openTab, record, test } from './fixtures';

/** Ép nhánh "tải file" (máy test không có share sheet). */
async function noShareSheet(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  });
}

async function backupNow(page: Page): Promise<Download[]> {
  const downloads: Download[] = [];
  page.on('download', (d) => downloads.push(d));
  await page.getByTestId('backup-now').click();
  await expect.poll(() => downloads.length).toBe(2);
  return downloads;
}

test('N-04 + F-31: sao lưu 1 chạm ra JSON + CSV, ghi nhận lần sao lưu', async ({ app: page }) => {
  await noShareSheet(page);
  await finishOnboarding(page);
  await record(page, '35', 'Ăn uống');
  await openBackupPage(page);
  await expect(page.getByText('chưa sao lưu lần nào')).toBeVisible();
  await expect(page.getByTestId('backup-now')).toHaveText('Sao lưu ngay (1 giao dịch)');

  const [json, csv] = await backupNow(page);
  expect(json.suggestedFilename()).toBe('orbit-sao-luu-2026-12-01-0900.json');
  expect(csv.suggestedFilename()).toBe('orbit-giao-dich-2026-12-01-0900.csv');
  const backup = JSON.parse(await readFile((await json.path())!, 'utf8'));
  expect(backup.app).toBe('orbit');
  expect(backup.data.transactions).toHaveLength(1);
  const csvText = await readFile((await csv.path())!, 'utf8');
  expect(csvText.charCodeAt(0)).toBe(0xfeff);
  expect(csvText).toContain('Ăn uống');
  await expect(page.getByText(/Lần gần nhất: hôm nay/)).toBeVisible();
});

test('F-32: sao lưu → xóa sạch → khôi phục lại đủ dữ liệu', async ({ app: page }, info) => {
  await noShareSheet(page);
  await finishOnboarding(page);
  await record(page, '45', 'Ăn uống', { note: 'bún chả' });
  await openBackupPage(page);
  const [json] = await backupNow(page);
  const file = info.outputPath('backup.json');
  await json.saveAs(file);

  await back(page);
  await page.getByRole('button', { name: /Xóa toàn bộ dữ liệu/ }).click();
  await page.getByLabel('Gõ “xóa dữ liệu” để xác nhận').fill('  Xoa du LIEU ');
  await page.getByTestId('wipe-confirm').click();
  await expect(page.getByTestId('onboarding-step')).toBeVisible();

  // Cài lại app thì mở vào màn chào: khôi phục được ngay ở đó, không phải đi hết các bước.
  await page.getByTestId('onboarding-restore').click();
  await page.getByTestId('restore-input').setInputFiles(file);
  await expect(page.getByRole('dialog')).toContainText('1 giao dịch');
  // Màn chào chưa có dữ liệu: không có gì để cảnh báo hay Hoàn tác (D-68).
  await expect(page.getByTestId('restore-summary')).toContainText('Đang có trên máy0 giao dịchchưa có giao dịch');
  await expect(page.getByTestId('restore-older')).toHaveCount(0);
  await page.getByTestId('restore-confirm').click();
  await expect(page.getByTestId('toast')).toContainText('Đã khôi phục');
  await expect(page.getByTestId('restore-undo-card')).toHaveCount(0);
  await back(page);
  await expect(page.getByTestId('onboarding-step')).toHaveCount(0);
  await openTab(page, 'Giao dịch');
  await expect(page.getByTestId('tx-row')).toContainText('bún chả');
  await expect(page.getByTestId('tx-row')).toContainText('−45.000');
});

test('F-32: file không phải bản sao lưu Orbit bị từ chối, dữ liệu giữ nguyên', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '35', 'Ăn uống');
  await openBackupPage(page);
  await page.getByTestId('restore-input').setInputFiles({
    name: 'khac.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"hello":"world"}'),
  });
  await expect(page.getByText(/không phải file sao lưu của Orbit/i)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('backup-now')).toHaveText('Sao lưu ngay (1 giao dịch)');
});

const OLD = new Date('2026-11-29T20:00:00+07:00').getTime();

/** File sao lưu xuất hai ngày trước: hai khoản cũ, một số tiền lẻ (bản cũ từng ghi được số lẻ). */
function oldBackup() {
  const tx = (id: string, date: string, amount: number, note: string) => ({
    id, kind: 'expense', amount, categoryId: 'an-uong', walletId: 'cash', note, date, createdAt: OLD, updatedAt: OLD,
  });
  return {
    app: 'orbit',
    version: 3,
    exportedAt: OLD,
    data: {
      transactions: [tx('c1', '2026-11-27', 30_000.5, 'cơm cũ'), tx('c2', '2026-11-28', 20_000, 'trà cũ')],
      categories: [{ id: 'an-uong', name: 'Ăn uống', icon: '🍜', type: 'expense', order: 0, archived: false }],
      monthPlans: [],
      dayMarks: [],
      quickAdds: [],
      recurrings: [],
      debts: [],
      goals: [],
      insightLogs: [],
      settings: [{ id: 'app', installedAt: OLD - 1e9, mutedRules: [], onboardingDone: true, lastKind: 'expense', schemaVersion: 5 }],
      habits: [],
      habitLogs: [],
      splits: [],
      splitGroups: [],
    },
  };
}

function asFile(name: string, data: unknown) {
  return { name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) };
}

test('F-32 v0.16.3: chọn nhầm file cũ — bảng so hai bên, cảnh báo; khôi phục rồi Hoàn tác trả lại dữ liệu mới', async ({ app: page }) => {
  await noShareSheet(page);
  await finishOnboarding(page);
  await record(page, '45', 'Ăn uống', { note: 'bún chả mới' });
  await openBackupPage(page);
  await page.getByTestId('restore-input').setInputFiles(asFile('orbit-cu.json', oldBackup()));
  const summary = page.getByTestId('restore-summary');
  await expect(summary).toContainText('Trong file2 giao dịchmới nhất 28/11/2026');
  await expect(summary).toContainText('Đang có trên máy1 giao dịchmới nhất 01/12/2026');
  await expect(page.getByTestId('restore-older')).toHaveText('File cũ hơn dữ liệu trên máy: 1 khoản ghi hoặc sửa sau lúc xuất file sẽ mất.');
  await expect(page.getByTestId('restore-rounded')).toHaveText('Có 1 số tiền lẻ, đã làm tròn về đồng.');
  await page.getByTestId('restore-confirm').click();
  await expect(page.getByTestId('toast')).toContainText('Đã khôi phục');
  const card = page.getByTestId('restore-undo-card');
  await expect(card).toContainText('Đã khôi phục lúc 09:00');
  await expect(page.getByTestId('backup-now')).toHaveText('Sao lưu ngay (2 giao dịch)');

  // Tải được bản chụp dữ liệu trước khi khôi phục.
  const saved = page.waitForEvent('download');
  await page.getByTestId('restore-save-before').click();
  const before = await saved;
  expect(before.suggestedFilename()).toBe('orbit-truoc-khoi-phuc-2026-12-01-0900.json');
  expect(await readFile((await before.path())!, 'utf8')).toContain('bún chả mới');

  await page.getByTestId('restore-undo').click();
  await expect(page.getByTestId('toast')).toContainText('Đã trở lại dữ liệu trước khi khôi phục');
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId('backup-now')).toHaveText('Sao lưu ngay (1 giao dịch)');
  await back(page);
  await back(page);
  await openTab(page, 'Giao dịch');
  await expect(page.getByTestId('tx-row')).toHaveCount(1);
  await expect(page.getByTestId('tx-row')).toContainText('bún chả mới');
});

test('F-32 v0.16.3: file lỗi bị từ chối bằng lời tiếng Việt chỉ rõ dòng, không lọt tới lúc ghi', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '35', 'Ăn uống');
  await openBackupPage(page);
  const error = page.getByTestId('restore-error');

  const dup = oldBackup();
  dup.data.transactions[1]!.id = 'c1';
  await page.getByTestId('restore-input').setInputFiles(asFile('trung.json', dup));
  await expect(error).toHaveText('File sao lưu bị lỗi ở giao dịch thứ 2 (28/11/2026, trà cũ): trùng mã với giao dịch thứ 1.');

  const badDate = oldBackup();
  badDate.data.transactions[0]!.date = '2026-02-31';
  await page.getByTestId('restore-input').setInputFiles(asFile('ngay.json', badDate));
  await expect(error).toHaveText('File sao lưu bị lỗi ở giao dịch thứ 1 (cơm cũ): ngày 2026-02-31 không có thật.');

  const zero = oldBackup();
  zero.data.transactions[0]!.amount = 0;
  await page.getByTestId('restore-input').setInputFiles(asFile('khong.json', zero));
  await expect(error).toHaveText('File sao lưu bị lỗi ở giao dịch thứ 1 (27/11/2026, cơm cũ): số tiền phải từ 1 trở lên.');

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('backup-now')).toHaveText('Sao lưu ngay (1 giao dịch)');
});

test('N-04 v0.16.3: bấm "Sao lưu ngay" hai lần khi bảng chia sẻ đang mở thì không mở lần hai, không tải file thay', async ({ app: page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { shareCalls: number };
    w.shareCalls = 0;
    let open = false;
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async () => {
        w.shareCalls++;
        // Như trình duyệt thật: đang có một bảng chia sẻ mở thì lần gọi sau bị từ chối.
        if (open) throw new DOMException('Đang chia sẻ', 'InvalidStateError');
        open = true;
        await new Promise((r) => setTimeout(r, 400));
        open = false;
      },
    });
  });
  await finishOnboarding(page);
  await openBackupPage(page);
  const downloads: Download[] = [];
  page.on('download', (d) => downloads.push(d));
  await expect(page.getByTestId('backup-where')).toContainText('Lưu vào Tệp');
  await page.getByTestId('backup-now').dblclick();
  await expect(page.getByTestId('toast')).toHaveText('Đã gửi file sao lưu');
  expect(await page.evaluate(() => (window as unknown as { shareCalls: number }).shareCalls)).toBe(1);
  expect(downloads).toHaveLength(0);
});
