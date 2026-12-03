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
  await page.getByLabel('Gõ DELETE để xác nhận').fill('delete');
  await page.getByTestId('wipe-confirm').click();
  await expect(page.getByTestId('onboarding-start')).toBeVisible();

  // Cài lại app thì mở vào màn chào: khôi phục được ngay ở đó, không phải đi hết các bước.
  await page.getByTestId('onboarding-restore').click();
  await page.getByTestId('restore-input').setInputFiles(file);
  await expect(page.getByRole('dialog')).toContainText('1 giao dịch');
  await page.getByTestId('restore-confirm').click();
  await expect(page.getByTestId('toast')).toContainText('Đã khôi phục');
  await back(page);
  await expect(page.getByTestId('onboarding-start')).toHaveCount(0);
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
