/**
 * v0.17.1 tracker Sức khỏe: giữ dữ liệu. Trang Sao lưu có mục Sức khỏe xuất / nhập file riêng; và tích một hiệp chưa có mức tạ
 * thì hỏi mức trước, không lưu hiệp thiếu mức.
 * v0.17.5 (M-32): dữ liệu Sức khỏe ở IndexedDB và trong file sao lưu chính (e2e/suc-khoe-chuyen.spec.ts); file riêng vẫn xuất
 * được khi chưa có dữ liệu cũ phải chép, và luôn nhập được.
 * v0.17.2: lịch nhập có ngày bắt đầu đã qua, chọn "Bắt đầu từ hôm nay" thì lưu ngày hôm nay (bản sao, D-120) và giữ sau khi tải lại.
 */
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { type HealthTable, editHealthRows, expect, healthRows, openBackupPage, openHealth, setHealthRows, switchTracker, test } from './fixtures';

/** Ép nhánh "tải file" (máy test không có bảng chia sẻ). */
async function noShareSheet(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  });
}

/** Từ tracker Sức khỏe mở Cài đặt → Sao lưu và khôi phục. */
async function openBackupFromHealth(page: Page) {
  await page.getByRole('button', { name: 'Tài khoản và cài đặt' }).click();
  await page.getByRole('button', { name: /Sao lưu và khôi phục/ }).click();
  await expect(page.getByRole('region', { name: 'Sao lưu' })).toBeVisible();
}

test('xuất file Sức khỏe rồi nhập lại vào kho trống: đủ lịch, buổi, cân nặng và buổi đang tập; file hỏng không đổi gì', async ({ app: page }, info) => {
  await noShareSheet(page);
  await openHealth(page, { demo: true });
  // Có cả buổi đang tập dở (một hiệp đã tích).
  await page.getByTestId('health-start').click();
  await page.getByTestId('set-tick-0').click();
  await expect(page.getByTestId('set-tick-0')).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Quay lại' }).click();

  await openBackupFromHealth(page);
  await expect(page.getByTestId('health-backup-note')).toContainText('đã có trong file sao lưu ở trên');
  await expect(page.getByTestId('backup-where')).toContainText('đủ mọi dữ liệu');
  await expect(page.getByTestId('health-backup-counts')).toHaveText('Trên máy: 1 lịch · 4 buổi đã tập · 3 lần cân · 1 buổi đang tập dở');

  const download = page.waitForEvent('download');
  await page.getByTestId('health-export').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('orbit-suc-khoe-2026-12-01-0900.json');
  const path = info.outputPath('suc-khoe.json');
  await file.saveAs(path);
  const exported = JSON.parse(await readFile(path, 'utf8'));
  expect(exported.format).toBe('orbit.health');
  expect(exported.plans).toHaveLength(1);
  expect(exported.sessions).toHaveLength(4);
  expect(exported.current.exercises[0].sets[0].done).toBe(true);

  // Kho Sức khỏe trống (như máy mới), tracker vẫn là Sức khỏe.
  const tables: HealthTable[] = ['healthPlans', 'workouts', 'healthCurrent', 'bodyMetrics', 'exercisePrefs', 'healthBroken'];
  for (const t of tables) await setHealthRows(page, t, [], { reload: false });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Chưa có lịch tập' })).toBeVisible();
  await openBackupFromHealth(page);
  const counts = page.getByTestId('health-backup-counts');
  await expect(counts).toHaveText('Trên máy: 0 lịch · 0 buổi đã tập · 0 lần cân');

  // File có một mục hỏng: từ chối cả file, không hỏi, kho giữ nguyên.
  const broken = JSON.parse(JSON.stringify(exported));
  broken.sessions[0].date = 'hôm qua';
  await page.getByTestId('health-import-input').setInputFiles({ name: 'hong.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(broken)) });
  await expect(page.getByTestId('health-import-error')).toContainText('Dữ liệu trên máy giữ nguyên');
  await expect(page.getByRole('dialog', { name: 'Nhập dữ liệu Sức khỏe?' })).toHaveCount(0);
  await expect(counts).toHaveText('Trên máy: 0 lịch · 0 buổi đã tập · 0 lần cân');

  await page.getByTestId('health-import-input').setInputFiles(path);
  const ask = page.getByRole('dialog', { name: 'Nhập dữ liệu Sức khỏe?' });
  await expect(ask.getByTestId('health-import-file-counts')).toHaveText('1 lịch · 4 buổi đã tập · 3 lần cân · 1 buổi đang tập dở');
  await expect(ask).toContainText('sẽ được thay bằng dữ liệu trong file');
  await ask.getByTestId('health-import-confirm').click();
  await expect(ask).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã nhập dữ liệu Sức khỏe');
  await expect(counts).toHaveText('Trên máy: 1 lịch · 4 buổi đã tập · 3 lần cân · 1 buổi đang tập dở');

  // Xuất lại ra đúng dữ liệu cũ.
  const again = page.waitForEvent('download');
  await page.getByTestId('health-export').click();
  const second = JSON.parse(await readFile((await (await again).path())!, 'utf8'));
  expect(second).toEqual(exported);
});

test('trang Sao lưu của người không dùng Sức khỏe không có mục Sức khỏe', async ({ app: page }) => {
  await openHealth(page);
  await switchTracker(page, 'Tài chính');
  await page.reload();
  await openBackupPage(page);
  await expect(page.getByTestId('backup-now')).toBeVisible();
  await expect(page.getByTestId('health-backup-note')).toHaveCount(0);
  await expect(page.getByTestId('backup-where')).not.toContainText('Sức khỏe');
});

test('tích hiệp chưa có mức tạ: hỏi mức trước, Xong thì ghi mức và tích; đóng bảng thì không tích', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await page.getByTestId('health-start').click();
  await expect(page.getByTestId('exercise-name')).toHaveText('Đá đùi máy');
  await page.getByRole('button', { name: 'Quay lại' }).click();
  // Bài đầu của buổi đang tập chưa có mức (như bài chưa tập bao giờ mà lịch không ghi mức).
  await editHealthRows<{ exercises: { sets: { load: number | null }[] }[] }>(page, 'healthCurrent', ([current]) => {
    for (const s of current.exercises[0].sets) s.load = null;
  });
  await page.getByTestId('health-start').click();
  await expect(page.getByTestId('set-load-0')).toHaveText('—');

  const ask = page.getByRole('dialog', { name: 'Mức tạ hiệp 1 là bao nhiêu?' });
  // Đóng bảng không bấm Xong: hiệp chưa tích, không đếm nghỉ.
  await page.getByTestId('set-tick-0').click();
  await expect(ask).toBeVisible();
  // Bảng mở ở mức lần trước (cột Lần trước), không ở 0.
  await expect(ask.getByTestId('value-input')).not.toHaveValue('0');
  await page.keyboard.press('Escape');
  await expect(ask).toHaveCount(0);
  await expect(page.getByTestId('set-tick-0')).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('rest-pill')).toHaveCount(0);

  await page.getByTestId('set-tick-0').click();
  await ask.getByTestId('value-input').fill('0');
  await expect(ask.getByTestId('value-done')).toBeDisabled();
  await ask.getByTestId('value-input').fill('30');
  await ask.getByTestId('value-done').click();
  await expect(ask).toHaveCount(0);
  await expect(page.getByTestId('set-tick-0')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('set-load-0')).toHaveText('30 kg');
  await expect(page.getByTestId('rest-pill')).toBeVisible();
  // Hiệp sau chưa tích cũng nhận mức này, nên tích thẳng được.
  await expect(page.getByTestId('set-load-1')).toHaveText('30 kg');
  await page.getByTestId('set-tick-1').click();
  await expect(page.getByTestId('set-tick-1')).toHaveAttribute('aria-checked', 'true');
  await expect(ask).toHaveCount(0);

  // Đã lưu: tải lại vẫn còn.
  await page.reload();
  await page.getByTestId('health-start').click();
  await expect(page.getByTestId('set-load-0')).toHaveText('30 kg');
  await expect(page.getByTestId('set-tick-1')).toHaveAttribute('aria-checked', 'true');
});

test('lịch có ngày bắt đầu đã qua: "Bắt đầu từ hôm nay" lưu ngày hôm nay, tải lại vẫn còn; Hoàn tác thì lưu đúng ngày Claude ghi', async ({ app: page, browserName }) => {
  test.skip(browserName !== 'chromium', 'dán bằng quyền bộ nhớ tạm chỉ cấp được trên Chromium');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const sample = readFileSync(new URL('../bench/suc-khoe/mau/1a.txt', import.meta.url), 'utf8');
  const stale = (date: string) => sample.replace('"startDate": "2026-12-14"', `"startDate": "${date}"`);
  // Giờ của test đứng yên nên hai lần nhập cùng importedAt, mã lại ngẫu nhiên: xếp lịch cũ trước, lịch đang dùng (vừa nhập) sau.
  const storedStarts = async () =>
    (await healthRows<{ active: boolean; plan: { startDate: string } }>(page, 'healthPlans')).sort((a, b) => Number(a.active) - Number(b.active)).map((p) => p.plan.startDate);
  const importText = async (text: string) => {
    await page.evaluate((t) => navigator.clipboard.writeText(t), text);
    await page.getByTestId('health-import-paste').click();
    await expect(page.getByTestId('health-import-title')).toBeVisible();
  };

  await openHealth(page);
  await page.getByRole('button', { name: 'Tạo lịch với Claude' }).click();
  await page.getByTestId('health-open-import').click();
  await importText(stale('2026-11-30'));
  await expect(page.getByTestId('health-import-stale')).toContainText('Lịch bắt đầu 30/11, đã qua 1 ngày');
  await page.getByTestId('health-import-start-today').click();
  await page.getByTestId('health-import-use').click();
  await expect(page.getByTestId('health-import-text')).toHaveCount(0);
  expect(await storedStarts()).toEqual(['2026-12-01']);
  await page.reload();
  await page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name: 'Kế hoạch' }).click();
  await expect(page.getByTestId('health-plan-span')).toHaveText('6 tuần · 18 buổi · bắt đầu 01/12');

  // Lần sau: chọn rồi Hoàn tác thì lưu đúng ngày trong lịch.
  await page.getByTestId('health-import-new').click();
  await importText(stale('2026-11-23'));
  await page.getByTestId('health-import-start-today').click();
  await page.getByTestId('health-import-start-undo').click();
  await page.getByTestId('health-import-use').click();
  await expect(page.getByTestId('health-import-text')).toHaveCount(0);
  expect(await storedStarts()).toEqual(['2026-12-01', '2026-11-23']);
});
