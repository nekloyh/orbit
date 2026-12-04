/** v0.12 (SPEC-v0.10 mục 5): Phát hiện ở đầu Xem lại tuần (D-79), Kỷ lục (D-80). */
import { back, expect, finishOnboarding, openBackupPage, openTab, test } from './fixtures';

/**
 * 2/11 – 29/11: mỗi ngày 100k Ăn uống; "Highlands" 50k vào 17, 19, 24, 26/11. Lần thứ tư rơi vào tuần 23/11, nên đó là
 * tuần đầu tiên có Phát hiện P-04; các tuần trước không có mẫu nào đạt ngưỡng.
 */
function notesBackup() {
  const row = (id: string, date: string, amount: number, categoryId: string, note: string) => ({
    id, kind: 'expense', amount, categoryId, walletId: 'cash', note, date, createdAt: 1_795_000_000_000, updatedAt: 1_795_000_000_000,
  });
  const transactions = [];
  for (let d = 2; d <= 29; d++) transactions.push(row(`t${d}`, `2026-11-${String(d).padStart(2, '0')}`, 100_000, 'an-uong', ''));
  for (const d of [17, 19, 24, 26]) transactions.push(row(`h${d}`, `2026-11-${d}`, 50_000, 'ca-phe', d % 2 ? 'Highlands' : 'highlands'));
  return {
    app: 'orbit',
    version: 1,
    exportedAt: 1_796_000_000_000,
    data: {
      transactions,
      categories: [
        { id: 'an-uong', name: 'Ăn uống', icon: '🍜', type: 'expense', order: 0, archived: false },
        { id: 'ca-phe', name: 'Cà phê/Đồ uống', icon: '☕', type: 'expense', order: 1, archived: false },
      ],
      monthPlans: [],
      dayMarks: [],
      quickAdds: [],
      recurrings: [],
      debts: [],
      goals: [],
      insightLogs: [],
      settings: [{ id: 'app', installedAt: new Date('2026-11-02T09:00:00+07:00').getTime(), mutedRules: [], onboardingDone: true, lastKind: 'expense', schemaVersion: 1, lastBackupAt: 1_796_000_000_000 }],
    },
  };
}

test.use({ serviceWorkers: 'block' });
test('D-79: Xem lại tuần mở đầu bằng một Phát hiện có số, tính trên máy', async ({ app: page }) => {
  await finishOnboarding(page);
  await openBackupPage(page);
  await page.getByTestId('restore-input').setInputFiles({ name: 'orbit.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(notesBackup())) });
  await page.getByTestId('restore-confirm').click();
  await expect(page.getByTestId('toast')).toContainText('Đã khôi phục');
  await back(page);
  await back(page);
  await page.reload();

  await openTab(page, 'Ngân sách');
  const card = page.getByTestId('budget-scroll').getByTestId('insight-card').filter({ hasText: 'Tuần 23/11–29/11' });
  await card.getByRole('button', { name: 'Xem lại tuần' }).click();
  const region = page.getByRole('region', { name: 'Tuần 23/11–29/11' });
  const finding = region.getByTestId('week-finding');
  await expect(finding).toHaveAttribute('data-code', 'P-04');
  await expect(finding).toContainText('"Highlands" 4 lần trong tháng 11, tổng 200k.');
  await expect(finding).toContainText('Trung bình 50k mỗi lần.');
  // Hai tuần chi bằng nhau thì nói bằng, không nói "nhiều hơn 0%".
  await expect(region.getByText('Bằng tuần trước (800k).')).toBeVisible();
  // Phát hiện đứng trên tổng chi của tuần.
  const fb = (await finding.boundingBox())!;
  const eb = (await region.getByTestId('week-expense').boundingBox())!;
  expect(fb.y).toBeLessThan(eb.y);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-phat-hien-v0120.png' });
  // Mở Giao dịch đã lọc theo danh mục của phát hiện.
  await finding.getByRole('button', { name: 'Xem các khoản Cà phê/Đồ uống' }).click();
  await expect(page.getByTestId('tx-row')).toHaveCount(4);
});

/** 2/11 – 30/11: mỗi ngày 50k, kế hoạch tháng 11 có 3.000.000 ₫ tiền để tiêu (100k/ngày): 29 ngày liền trong mức. */
function streakBackup() {
  const transactions = [];
  for (let d = 2; d <= 30; d++) {
    transactions.push({
      id: `s${d}`, kind: 'expense', amount: 50_000, categoryId: 'an-uong', walletId: 'cash', note: '',
      date: `2026-11-${String(d).padStart(2, '0')}`, createdAt: 1_795_000_000_000, updatedAt: 1_795_000_000_000,
    });
  }
  const plan = (month: string) => ({ month, expectedIncome: 3_000_000, fixedItems: [], savingTarget: 0, categoryLimits: {}, carryOver: 0 });
  const b = notesBackup();
  return {
    ...b,
    data: {
      ...b.data,
      transactions,
      monthPlans: [plan('2026-11'), plan('2026-12')],
      // Hết vòng tháng 11 đã xem, để lần mở này báo được kỷ lục.
      settings: [{ ...b.data.settings[0], roundSeen: '2026-11' }],
    },
  };
}

test('D-80: Kỷ lục mới báo một lần khi mở app; mục Kỷ lục gập sẵn ở cuối Thống kê', async ({ app: page }) => {
  await finishOnboarding(page);
  await openBackupPage(page);
  await page.getByTestId('restore-input').setInputFiles({ name: 'orbit.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(streakBackup())) });
  await page.getByTestId('restore-confirm').click();
  await expect(page.getByTestId('toast')).toContainText('Đã khôi phục');
  await back(page);
  await back(page);
  // Lần trước đã thấy chuỗi 5 ngày.
  await page.evaluate(() =>
    localStorage.setItem('orbit.records', JSON.stringify({ streak: 5, streakFrom: '2026-10-01', lightWeek: '2026-11-23', zeroMonth: 0, zeroMonthOf: null })),
  );
  await page.reload();
  await expect(page.getByTestId('toast')).toContainText('Kỷ lục mới: 29 ngày liền trong mức.');

  await openTab(page, 'Thống kê');
  const section = page.getByTestId('records-section');
  await expect(section).toHaveAttribute('data-open', 'false');
  await section.getByRole('button', { name: /Kỷ lục/ }).click();
  await expect(section).toHaveAttribute('data-open', 'true');
  await expect(page.getByTestId('record-streak')).toContainText('29 ngày');
  await expect(page.getByTestId('record-streak')).toContainText('Đang chạy 29 ngày');
  await expect(page.getByTestId('record-week')).toContainText('350k');
  await expect(page.getByTestId('record-week')).toContainText('Tuần từ 23/11');
  await expect(page.getByTestId('record-zero')).toContainText('—');
  await section.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-ky-luc-v0120.png' });

  // Mở lại: không báo lần nữa, mục vẫn mở như lần trước.
  await page.reload();
  await openTab(page, 'Thống kê');
  await expect(page.getByTestId('records-section')).toHaveAttribute('data-open', 'true');
  await expect(page.getByTestId('toast')).toHaveCount(0);
});
