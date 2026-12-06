/** v0.16.1: trang Tuần so chi linh hoạt với kế hoạch (M-21), tháng trước dùng một phần thì không so (M-22), cờ chưa chắc ở Chia tiền và "Điền" (M-23). */
import type { Page } from '@playwright/test';
import { addScreen, back, expect, finishOnboarding, openAdd, openBackupPage, openTab, tapSplit, test } from './fixtures';

const row = (id: string, date: string, amount: number, categoryId: string, extra: Record<string, unknown> = {}) => ({
  id, kind: 'expense', amount, categoryId, walletId: 'cash', note: '', date, createdAt: 1_795_000_000_000, updatedAt: 1_795_000_000_000, ...extra,
});

function backup(transactions: unknown[], monthPlans: unknown[], installedAt: string, dayMarks: unknown[] = []) {
  return {
    app: 'orbit',
    version: 1,
    exportedAt: 1_796_000_000_000,
    data: {
      transactions,
      categories: [
        { id: 'an-uong', name: 'Ăn uống', icon: '🍜', type: 'expense', order: 0, archived: false },
        { id: 'hoa-don', name: 'Hóa đơn & Nhà ở', icon: '🏠', type: 'expense', order: 1, archived: false },
      ],
      monthPlans,
      dayMarks,
      quickAdds: [],
      recurrings: [],
      debts: [],
      goals: [],
      insightLogs: [],
      settings: [{ id: 'app', installedAt: new Date(installedAt).getTime(), mutedRules: [], onboardingDone: true, lastKind: 'expense', schemaVersion: 1, lastBackupAt: 1_796_000_000_000, roundSeen: '2026-11' }],
    },
  };
}

async function restore(page: Page, data: unknown) {
  await finishOnboarding(page);
  await openBackupPage(page);
  await page.getByTestId('restore-input').setInputFiles({ name: 'orbit.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
  await page.getByTestId('restore-confirm').click();
  await expect(page.getByTestId('toast')).toContainText('Đã khôi phục');
  await back(page);
  await back(page);
  await page.reload();
}

test.use({ serviceWorkers: 'block' });

test('M-21: tuần đóng tiền nhà không "vượt kế hoạch"; dòng kế hoạch nói rõ so chi linh hoạt', async ({ app: page }) => {
  // Kế hoạch tháng 11: thu 11tr, tiền nhà 5tr → 6tr tiền để tiêu, khoảng 1,4tr cho 7 ngày. Cài app 20/11: chưa đủ 3 tuần nên so với kế hoạch.
  const plan = {
    month: '2026-11', expectedIncome: 11_000_000, savingTarget: 0, categoryLimits: {}, carryOver: 0,
    fixedItems: [{ id: 'nha', name: 'Tiền nhà', amount: 5_000_000, dueDay: 23, categoryId: 'hoa-don' }],
  };
  const txs = [
    row('nha', '2026-11-23', 5_000_000, 'hoa-don', { fixedItemId: 'nha', note: 'Tiền nhà' }),
    row('a1', '2026-11-24', 600_000, 'an-uong'),
    row('a2', '2026-11-26', 400_000, 'an-uong'),
  ];
  // Các ngày còn lại đánh dấu không chi, để lời nhắc ghi bù không đứng trước thông điệp xem lại tuần.
  const marks = ['2026-11-25', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30'].map((date) => ({ date, noSpend: true }));
  await restore(page, backup(txs, [plan], '2026-11-20T09:00:00+07:00', marks));

  await openTab(page, 'Ngân sách');
  const card = page.getByTestId('budget-scroll').getByTestId('insight-card').filter({ hasText: 'Tuần 23/11–29/11' });
  await expect(card).toContainText('Tuần 23/11–29/11: chi 6tr, trong đó linh hoạt 1tr, kế hoạch khoảng 1,4tr · ghi 7/7 ngày');
  await card.getByRole('button', { name: 'Xem lại tuần' }).click();
  const region = page.getByRole('region', { name: 'Tuần 23/11–29/11' });
  // Tổng chi vẫn là tổng thật; phần so với kế hoạch chỉ tính tiền linh hoạt.
  await expect(region.getByTestId('week-expense')).toContainText('6.000.000');
  await expect(region.getByText('Chi linh hoạt 1tr so với kế hoạch 7 ngày khoảng 1,4tr: trong kế hoạch.')).toBeVisible();
});

test('M-22: tháng trước mới dùng một phần thì trang Tháng không so phần trăm', async ({ app: page }) => {
  // Khoản đầu tiên 20/10: tháng 10 chỉ có một phần, không phải mốc so sánh.
  const txs = [row('o1', '2026-10-20', 300_000, 'an-uong'), row('n1', '2026-11-10', 900_000, 'an-uong')];
  await restore(page, backup(txs, [], '2026-10-20T09:00:00+07:00'));

  await openTab(page, 'Ngân sách');
  await page.getByRole('button', { name: /^Tổng kết tháng 11/ }).click();
  const region = page.getByRole('region', { name: 'Tổng kết tháng 11' });
  await expect(region.getByTestId('summary-expense')).toContainText('900.000');
  await expect(region.getByText('Chưa ghi trọn tháng 10 nên chưa so sánh.')).toBeVisible();
  await expect(region.getByText(/Chi nhiều hơn/)).toHaveCount(0);
});

test('M-23: "lẩu 1.200" hiện cờ kiểm lại ở dòng Điền và ở bảng Chia tiền; sửa tổng thì cờ tắt', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  await add.getByLabel('Ghi chú').fill('lẩu 1.200');
  const fill = add.getByTestId('note-fill');
  await expect(fill).toHaveAttribute('data-unsure', 'true');
  await expect(fill).toHaveAccessibleName('Điền lẩu, 1.200 đồng, nên kiểm lại');
  await expect(fill).toContainText('· kiểm lại');
  // Số không có hai cách hiểu: không có cờ.
  await add.getByLabel('Ghi chú').fill('lẩu 600');
  await expect(add.getByTestId('note-fill')).not.toHaveAttribute('data-unsure', 'true');
  await expect(add.getByTestId('note-fill')).not.toContainText('kiểm lại');

  // Câu chia tiền ở ô ghi chú, chưa gõ số: bảng Chia lấy tổng từ câu và hiện cờ.
  await add.getByLabel('Ghi chú').fill('lẩu 1.200 chia 4');
  await add.getByLabel('Ghi chú').blur();
  await tapSplit(add);
  const sheet = page.getByRole('dialog', { name: 'Chia tiền' });
  const total = sheet.getByRole('button', { name: /^Tổng hóa đơn/ });
  await expect(sheet.getByTestId('split-total')).toHaveText('1.200');
  await expect(total).toHaveAttribute('data-unsure', 'true');
  await expect(total).toHaveAccessibleName('Tổng hóa đơn: 1.200 ₫, nên kiểm lại');
  await expect(total).toContainText('· kiểm lại');
  // Cờ không chặn nút lưu.
  for (const [i, name] of ['Minh', 'Lan', 'Tú'].entries()) await sheet.getByLabel(`Tên người ${i + 2}`).fill(name);
  await expect(sheet.getByTestId('split-save')).toBeEnabled();

  // Sửa tổng: cờ tắt.
  await total.click();
  const amount = page.getByRole('dialog', { name: 'Tổng hóa đơn' });
  await amount.getByRole('button', { name: 'Xong' }).click();
  await expect(total).not.toHaveAttribute('data-unsure', 'true');
  await expect(total).toHaveAccessibleName('Tổng hóa đơn: 1.200 ₫');
  await expect(addScreen(page)).toHaveCount(1);
});
