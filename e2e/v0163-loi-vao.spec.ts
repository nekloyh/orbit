/**
 * v0.16.3 đợt 5 (lối vào và tên gọi): "+ Khoản vay" ở trang Vay nợ, hàng "Chia tiền" luôn có, mục "Nhìn lại" ở Thống kê,
 * núm "Vay nợ" nói cả hai chiều. Khổ Galaxy S9+ (Quay lại, núm vừa khổ 412) ở e2e/android.spec.ts.
 */
import type { Locator, Page } from '@playwright/test';
import { addScreen, back, expect, finishOnboarding, openAdd, openBackupPage, openTab, pickCategory, settle, tapSplit, test, typeKeys } from './fixtures';

const debtsPage = (page: Page) => page.getByRole('region', { name: 'Vay nợ' });

async function openDebts(page: Page) {
  await openTab(page, 'Ngân sách');
  await page.getByTestId('tile-debts').click();
  await expect(debtsPage(page)).toBeVisible();
}

/** Màn Ghi đang ở Vay nợ: gõ số, thêm người mới, lưu khoản cho vay. */
async function lend(add: Locator, keys: string, person: string) {
  await typeKeys(add, keys);
  await add.getByRole('button', { name: '+ Người mới' }).click();
  await add.getByLabel('Tên người').fill(person);
  await add.getByLabel('Tên người').press('Enter');
  await add.getByRole('button', { name: 'Lưu khoản cho vay' }).click();
}

/**
 * Dòng "được nợ" nằm trọn trong núm (không bị cắt, không lấn lề), đúng số dòng; ba núm một hàng, trong khổ màn, không tràn
 * ngang; cỡ chữ 13 trong thang.
 */
async function tileFits(page: Page, lines: 1 | 2) {
  const note = page.getByTestId('tile-debts-note');
  const m = await note.evaluate((el) => {
    const tile = el.closest('button')!;
    const pad = parseFloat(getComputedStyle(tile).paddingRight);
    return { cut: el.scrollWidth - el.clientWidth, right: el.getBoundingClientRect().right, inner: tile.getBoundingClientRect().right - pad, height: el.getBoundingClientRect().height, size: getComputedStyle(el).fontSize };
  });
  expect(m.cut, 'dòng "được nợ" không bị cắt').toBeLessThanOrEqual(0);
  expect(m.right).toBeLessThanOrEqual(m.inner + 0.5);
  expect(Math.round(m.height)).toBe(16 * lines);
  expect(m.size).toBe('13px');
  const tiles = await page.locator('[data-testid^="tile-"][aria-label]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
  expect(new Set(tiles.map((r) => Math.round(r.top))).size).toBe(1);
  const width = await page.evaluate(() => window.innerWidth);
  for (const r of tiles) expect(r.right).toBeLessThanOrEqual(width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

test('Việc 1: "+ Khoản vay" mở màn Ghi ở Vay nợ ngay trên trang; ghi xong vẫn ở trang Vay nợ, khoản mới có trong danh sách', async ({ app: page }) => {
  await finishOnboarding(page);
  await openDebts(page);
  await expect(debtsPage(page)).not.toContainText('Ghi khoản mới');
  await expect(debtsPage(page)).toContainText('Chưa có khoản vay nào.');
  await page.getByTestId('debts-add').click();
  const add = addScreen(page);
  await expect(add).toBeVisible();
  await expect(add.getByTestId('add-type')).toHaveText('Vay nợ');
  await lend(add, '500', 'Minh');
  await expect(addScreen(page)).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Cho vay Minh');
  await expect(debtsPage(page)).toBeVisible();
  await expect(debtsPage(page).getByRole('button', { name: /Cho vay · Minh/ })).toContainText('còn 500k');
  await expect(debtsPage(page)).not.toContainText('Chưa có khoản vay nào.');
  await expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 8_000 });
  await settle(page);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-vay-no.png' });
});

test('Việc 2: hàng "Chia tiền" luôn ở đầu trang Vay nợ: chưa chia thì chỉ cách, chia rồi thì số người và số ròng', async ({ app: page }) => {
  await finishOnboarding(page);
  await openDebts(page);
  const row = page.getByTestId('debts-open-splits');
  await expect(page.getByTestId('debts-splits-sub')).toHaveText('Ghi khoản chung rồi bấm Chia ở màn Ghi');
  await row.click();
  const splits = page.getByRole('region', { name: 'Chia tiền' });
  await expect(splits).toContainText('Chưa có lần chia nào');
  await back(page);
  await back(page);

  // Chia 120k cho 3 (mình trả): Minh, Lan mỗi người nợ mình 40k.
  const add = await openAdd(page);
  await typeKeys(add, '120');
  await pickCategory(add, 'Cà phê/Đồ uống');
  await tapSplit(add);
  const sheet = page.getByRole('dialog', { name: 'Chia tiền' });
  for (const [i, name] of ['Minh', 'Lan'].entries()) {
    const field = sheet.getByLabel(`Tên người ${i + 2}`);
    if ((await field.count()) === 0) await sheet.getByTestId('split-add-person').click();
    await field.fill(name);
  }
  await sheet.getByTestId('split-save').click();
  await expect(addScreen(page)).toHaveCount(0);

  await openDebts(page);
  await expect(page.getByTestId('debts-splits-sub')).toHaveText('2 người · người khác nợ mình 80k');
  // Cùng số với đầu trang Chia tiền.
  await row.click();
  await expect(splits.getByTestId('split-owed-to-me')).toHaveText('80.000 ₫');
  await expect(splits.getByTestId('split-i-owe')).toHaveText('0 ₫');
});

test('Việc 5: chỉ cho vay 500k — núm ghi "Vay nợ 0" kèm "được nợ 500k"; Thực có không cộng tiền người khác nợ', async ({ app: page }) => {
  await finishOnboarding(page);
  await openTab(page, 'Ngân sách');
  const tile = page.getByTestId('tile-debts');
  await expect(tile).toHaveAttribute('aria-label', 'Vay nợ: 0 đồng');
  await expect(page.getByTestId('tile-debts-note')).toHaveCount(0);
  await expect(page.getByTestId('budget-real')).toHaveText('0');

  await tile.click();
  await page.getByTestId('debts-add').click();
  await lend(addScreen(page), '500', 'Minh');
  await expect(addScreen(page)).toHaveCount(0);
  await back(page);

  await expect(tile).toContainText('Vay nợ');
  await expect(tile.locator('span').nth(1)).toHaveText('0');
  await expect(page.getByTestId('tile-debts-note')).toHaveText('được nợ 500k');
  await expect(tile).toHaveAttribute('aria-label', 'Vay nợ: 0 đồng, người khác nợ mình 500.000 đồng');
  // Cho vay trừ ví 500k; Thực có = Ví − tiền mình nợ (0), không cộng 500k người khác nợ.
  await expect(page.getByTestId('tile-wallets')).toHaveAttribute('aria-label', 'Ví: −500.000 đồng');
  await expect(page.getByTestId('budget-real')).toHaveText('−500.000');
  await tileFits(page, 1);
  await expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 8_000 });
  await settle(page);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-ngan-sach-vay-no.png' });

  // Số dài hơn ("được nợ 12,5tr": 500k + 12tr) không vừa một dòng ở khổ 375: xuống dòng, không bị cắt mất số.
  await tile.click();
  await page.getByTestId('debts-add').click();
  await lend(addScreen(page), '12KK', 'Lan');
  await expect(addScreen(page)).toHaveCount(0);
  await back(page);
  await expect(page.getByTestId('tile-debts-note')).toHaveText('được nợ 12,5tr');
  await tileFits(page, 2);
});

// ---------- Việc 3: Nhìn lại ở Thống kê ----------

const row = (id: string, date: string, amount: number) => ({
  id, kind: 'expense', amount, categoryId: 'an-uong', walletId: 'cash', note: '', date, createdAt: 1_795_000_000_000, updatedAt: 1_795_000_000_000,
});

/** Cài app 10/11, kế hoạch tháng 11 có 6tr tiền để tiêu (khoảng 1,4tr cho 7 ngày), tuần 23–29/11 chi 600k. */
function backup() {
  return {
    app: 'orbit',
    version: 1,
    exportedAt: 1_796_000_000_000,
    data: {
      transactions: [row('a1', '2026-11-12', 300_000), row('a2', '2026-11-24', 600_000)],
      categories: [{ id: 'an-uong', name: 'Ăn uống', icon: '🍜', type: 'expense', order: 0, archived: false }],
      monthPlans: [{ month: '2026-11', expectedIncome: 6_000_000, savingTarget: 0, categoryLimits: {}, carryOver: 0, fixedItems: [] }],
      dayMarks: [],
      quickAdds: [],
      recurrings: [],
      debts: [],
      goals: [],
      insightLogs: [],
      settings: [
        { id: 'app', installedAt: new Date('2026-11-10T09:00:00+07:00').getTime(), mutedRules: [], onboardingDone: true, lastKind: 'expense', schemaVersion: 1, lastBackupAt: 1_796_000_000_000, roundSeen: '2026-11' },
      ],
    },
  };
}

test.describe('Việc 3', () => {
  test.use({ serviceWorkers: 'block' });

  test('Nhìn lại: tuần trước ghi khoảng ngày và kết luận như trang Tuần, mở trang Tuần; tháng trước mở Tổng kết tháng', async ({ app: page }) => {
    await finishOnboarding(page);
    await openBackupPage(page);
    await page.getByTestId('restore-input').setInputFiles({ name: 'orbit.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup())) });
    await page.getByTestId('restore-confirm').click();
    await expect(page.getByTestId('toast')).toContainText('Đã khôi phục');
    await back(page);
    await back(page);
    await page.reload();

    await openTab(page, 'Thống kê');
    const section = page.getByTestId('lookback-section');
    await expect(section.getByRole('heading', { name: 'Nhìn lại' })).toBeVisible();
    const week = page.getByTestId('lookback-week');
    await expect(week).toContainText('Tuần trước');
    await expect(week).toContainText('23–29/11 · trong kế hoạch');
    // Mục nằm trên Kỷ lục.
    const records = page.getByTestId('records-section');
    await expect(records).toBeVisible();
    expect((await section.boundingBox())!.y).toBeLessThan((await records.boundingBox())!.y);
    await page.getByTestId('stats-scroll').evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
    await settle(page);
    await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-thong-ke-nhin-lai.png' });

    await week.click();
    const review = page.getByRole('region', { name: 'Tuần 23/11–29/11' });
    await expect(review.getByTestId('week-compare')).toContainText('trong kế hoạch');
    await back(page);
    await expect(review).toHaveCount(0);

    const month = page.getByTestId('lookback-month');
    await expect(month).toContainText('Tháng trước');
    await expect(month).toContainText('Tổng kết tháng 11');
    await month.click();
    await expect(page.getByRole('region', { name: 'Tổng kết tháng 11' })).toBeVisible();
  });

  test('Nhìn lại: mới cài hôm nay thì chưa có tuần trước, tháng trước nên không có mục', async ({ app: page }) => {
    await finishOnboarding(page);
    await openTab(page, 'Thống kê');
    // Kỷ lục hiện sau khi đọc cả lịch sử; lúc đó phần Nhìn lại (đọc ít hơn) đã đọc xong.
    await expect(page.getByTestId('records-section')).toBeVisible();
    await expect(page.getByTestId('lookback-section')).toHaveCount(0);
  });
});
