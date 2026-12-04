/** v0.12 (SPEC-v0.10 mục 5, D-79): Phát hiện ở đầu Xem lại tuần. */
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
