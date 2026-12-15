import { type Locator, type Page, test as base, expect } from '@playwright/test';

/** Giờ cố định của mọi test: 9:00 sáng thứ Ba 01/12/2026 (tháng 12 có 31 ngày). */
export const NOW = new Date('2026-12-01T09:00:00+07:00');

export const test = base.extend<{ app: Page }>({
  /** Trang ở chế độ "đã cài vào màn hình chính" và giờ cố định. */
  app: async ({ page }, use) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { get: () => true, configurable: true });
      // Vùng an toàn của iPhone 12 mini dọc: tai thỏ 50px, thanh Home 34px.
      const safeArea = () => {
        document.documentElement.style.setProperty('--sat', '50px');
        document.documentElement.style.setProperty('--sab', '34px');
      };
      if (document.documentElement) safeArea();
      document.addEventListener('DOMContentLoaded', safeArea);
    });
    await page.clock.setFixedTime(NOW);
    await use(page);
  },
});

export { expect };

/**
 * Gõ trên bàn phím số trong app: chữ số, "K" = phím 000, "C" = giữ ⌫ để xóa hết, "<" = ⌫ một lần.
 * Ví dụ "35" → 35.000 ₫ (quy tắc ×1.000), "15KK" → 15.000.000 ₫, "65K" → 65.000 ₫.
 */
export async function typeKeys(scope: Page | Locator, keys: string) {
  const pad = scope.getByRole('group', { name: 'Bàn phím số' });
  // Màn Thêm và bảng số trượt lên 220 ms: chạm phím khi còn đang trượt thì trên máy CI chậm cú chạm có thể rơi ra ngoài phím.
  await expect(pad).toBeVisible();
  await settle('page' in scope && typeof scope.page === 'function' ? scope.page() : (scope as Page));
  for (const k of keys.match(/K|C|<|[0-9]/g) ?? []) {
    if (k === 'C') {
      // Giữ ⌫ tới khi số hiện 0 (app xóa hết sau 500 ms); số đã là 0 thì thả ngay, không chờ cứng.
      const del = pad.getByRole('button', { name: 'Xóa một số' });
      await del.dispatchEvent('pointerdown');
      await expect(scope.locator('[data-testid="amount-preview"], [data-testid="amount-sheet-preview"]')).toHaveText('0');
      await del.dispatchEvent('pointerup');
      continue;
    }
    await pad.getByRole('button', { name: k === '<' ? 'Xóa một số' : k === 'K' ? '000' : k, exact: true }).click();
  }
}

/** Nhập số trong bảng số tiền (AmountField) rồi bấm Xong. */
export async function fillAmount(page: Page, opener: Locator, keys: string) {
  const before = await page.getByRole('dialog').count();
  await opener.click();
  const sheet = page.getByRole('dialog').last();
  await typeKeys(sheet, `C${keys}`);
  await sheet.getByRole('button', { name: 'Xong', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(before);
}

/**
 * Chờ mọi hiệu ứng có hồi kết (trang trượt vào, bảng trượt lên, đổi màu) chạy xong. Dùng thay cho chờ cứng
 * trước khi chụp ảnh hoặc kéo bằng chuột giả lập; hiệu ứng lặp vô hạn (nhấp nháy) không tính.
 */
export async function settle(page: Page) {
  await page.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const running = () => document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity);
    for (let i = 0; i < 5 && running().length > 0; i++) await Promise.all(running().map((a) => a.finished.catch(() => undefined)));
  });
}

/** Ô số bên phải của một dòng danh sách (ListRow, dòng chạm được hoặc không): kiểm đúng số, không lẫn với tên dòng. */
export function rowValue(row: Locator) {
  return row.locator('span.text-right').last();
}

export function fab(page: Page) {
  return page.getByTestId('fab-add');
}

/**
 * D-72: màn chào chỉ hiện bước đang làm (2 Tiền đang có, 3 Kế hoạch tháng, 4 Bắt đầu); "Để sau" sang bước kế.
 * Trả về nút của bước có `testId`, sau khi bỏ qua các bước đứng trước nó.
 */
export async function onboardingStep(page: Page, testId: 'onboarding-wallets' | 'onboarding-plan' | 'onboarding-start') {
  await expect(page.getByTestId('onboarding-step')).toBeVisible();
  const target = page.getByTestId(testId);
  const want = { 'onboarding-wallets': 2, 'onboarding-plan': 3, 'onboarding-start': 4 }[testId];
  // Bước hiện tại có thể đổi ngay sau lúc đọc (kế hoạch vừa lưu ở trang trước tới chậm một nhịp): đọc lại số bước mỗi lượt và
  // thử lại cả khối, không bấm theo một lần đọc cũ. Trước đây vòng lặp đôi khi bấm "Để sau" đúng lúc nút đó biến mất ở bước 4.
  await expect(async () => {
    const step = Number(/Bước (\d)/.exec((await page.getByTestId('onboarding-step').textContent()) ?? '')?.[1]);
    if (step < want) await page.getByTestId('onboarding-later').click({ timeout: 1000 });
    await expect(target).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  return target;
}

export async function finishOnboarding(page: Page) {
  await page.goto('./');
  await (await onboardingStep(page, 'onboarding-start')).click();
  await expect(fab(page)).toBeVisible();
}

/** Onboarding có lập kế hoạch tháng: thu nhập, (tùy chọn) một khoản cố định, tiết kiệm. Số gõ theo quy tắc ×1.000. */
export async function onboardWithPlan(page: Page, plan: { income: string; fixed?: { name: string; amount: string }; saving?: string }) {
  await page.goto('./');
  await (await onboardingStep(page, 'onboarding-plan')).click();
  await fillAmount(page, page.getByTestId('plan-income'), plan.income);
  if (plan.fixed) {
    await page.getByRole('button', { name: 'Thêm khoản cố định' }).click();
    await page.getByLabel('Tên khoản cố định').last().fill(plan.fixed.name);
    await fillAmount(page, page.getByRole('button', { name: /^Số tiền/ }).last(), plan.fixed.amount);
  }
  if (plan.saving) await fillAmount(page, page.getByTestId('plan-saving'), plan.saving);
  await page.getByTestId('plan-save').click();
  // Trang Kế hoạch đóng ngay khi lưu, kho báo "đã có kế hoạch" chậm hơn một chút: chờ màn chào sang bước 4 rồi mới
  // xét nút "Để sau", không thì bấm trúng nút đang biến mất (lộ ra trên Chromium, D-75).
  await expect(page.getByTestId('onboarding-step')).toContainText('Bước 4');
  await (await onboardingStep(page, 'onboarding-start')).click();
  await expect(fab(page)).toBeVisible();
}

export function addScreen(page: Page) {
  return page.getByRole('dialog', { name: 'Thêm giao dịch' });
}

/** Sửa giao dịch dùng chung màn Thêm (D-58). */
export function editScreen(page: Page) {
  return page.getByRole('dialog', { name: 'Sửa giao dịch' });
}

export async function openAdd(page: Page) {
  await fab(page).click();
  await expect(addScreen(page)).toBeVisible();
  return addScreen(page);
}

export type AddTabName = 'Chi' | 'Thu' | 'Chuyển ví' | 'Quỹ' | 'Vay nợ';

/** D-71: loại khoản nằm trong thẻ "Chi ⌄" ở đầu màn Ghi: mở thẻ rồi chọn một trong 5 loại. */
export async function pickType(add: Locator, name: AddTabName) {
  await add.getByTestId('add-type').click();
  await add.getByRole('radiogroup', { name: 'Loại giao dịch' }).getByRole('radio', { name, exact: true }).click();
  await expect(add.getByTestId('add-type')).toHaveText(name);
}

/** D-71: ngày ở dòng "Hôm nay · Tiền mặt": chạm để mở thẻ Hôm nay / Hôm qua / Ngày khác. */
export async function pickDay(add: Locator, name: 'Hôm nay' | 'Hôm qua') {
  await add.getByRole('button', { name: /^Ngày: / }).click();
  await add.getByTestId('date-menu').getByRole('radio', { name, exact: true }).click();
  await expect(add.getByTestId('date-menu')).toHaveCount(0);
}

/** D-71: chạm "Chia tiền" trong thẻ loại khoản. */
export async function tapSplit(add: Locator) {
  await add.getByTestId('add-type').click();
  await add.getByTestId('open-split').click();
}

/**
 * D-71: chọn danh mục ở màn Ghi. Bốn danh mục hay dùng (và danh mục đang chọn ngoài bốn núm) là núm;
 * danh mục khác chọn qua núm "Tất cả".
 */
export async function pickCategory(add: Locator, name: string) {
  const group = add.getByRole('group', { name: 'Danh mục' });
  await expect(group.getByRole('button').first()).toBeVisible();
  const knob = group.getByRole('button', { name, exact: true });
  if ((await knob.count()) > 0) {
    if ((await knob.getAttribute('aria-pressed')) !== 'true') await knob.click();
    return;
  }
  await group.getByRole('button', { name: 'Tất cả danh mục' }).click();
  const sheet = add.page().getByRole('dialog', { name: 'Chọn danh mục' });
  await sheet.getByRole('group', { name: 'Tất cả danh mục' }).getByRole('button', { name, exact: true }).click();
  await expect(sheet).toHaveCount(0);
}

/** Ghi một khoản qua nút +: gõ số, chọn chip, (tùy chọn) ghi chú, rồi Lưu. `side: 'Thu nhập'` là tab Thu. */
export async function record(page: Page, keys: string, category: string, opts: { side?: 'Thu nhập'; note?: string } = {}) {
  const add = await openAdd(page);
  if (opts.side) await pickType(add, 'Thu');
  await typeKeys(add, keys);
  if (opts.note) {
    await add.getByLabel('Ghi chú').fill(opts.note);
    await add.getByLabel('Ghi chú').blur();
  }
  await pickCategory(add, category);
  await add.getByTestId('add-save').click();
  await expect(addScreen(page)).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã lưu');
}

export type TabName = 'Tổng quan' | 'Giao dịch' | 'Thống kê' | 'Ngân sách';

/**
 * Mở bảng "Chọn tracker". D-64: ở Tài chính, nút đổi tracker nằm trong Cài đặt (dải Tổng quan chỉ còn tên tháng và hồ sơ);
 * ở Thói quen, nút vẫn ở đầu màn Hôm nay.
 */
export async function openTrackerSheet(page: Page) {
  const direct = page.getByRole('button', { name: /^Đổi tracker/ });
  if (!(await direct.first().isVisible())) await page.getByRole('button', { name: 'Tài khoản và cài đặt' }).click();
  await page.getByRole('button', { name: /^Đổi tracker/ }).last().click();
  const sheet = page.getByRole('dialog', { name: 'Chọn tracker' });
  await expect(sheet).toBeVisible();
  return sheet;
}

/** Đổi tracker bằng bảng "Chọn tracker". */
export async function switchTracker(page: Page, name: 'Sức khỏe' | 'Tài chính' | 'Thói quen') {
  const sheet = await openTrackerSheet(page);
  await sheet.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expect(sheet).toHaveCount(0);
}

/**
 * Onboarding rồi sang tracker Sức khỏe (D-120). `demo`: mở lại app với `?suckhoe-demo=1` để gieo dữ liệu mẫu (lịch mẫu 1a,
 * 4 buổi đã tập, 3 lần cân; src/features/health/devSeed.ts), Hôm nay ở Buổi B. Không có `demo` thì chưa có lịch nào.
 * v0.17.2: thứ Ba 01/12 không phải thứ tập của lịch mẫu (T2, T4, T6) nên Hôm nay mở ở trạng thái Nghỉ; hàm này chạm "Tập sớm"
 * (app nhớ tới hết ngày) để Hôm nay ở Buổi B có nút Bắt đầu buổi như trước. `rest`: dừng ở trạng thái Nghỉ.
 */
export async function openHealth(page: Page, opts: { demo?: boolean; rest?: boolean } = {}) {
  await finishOnboarding(page);
  await switchTracker(page, 'Sức khỏe');
  if (!opts.demo) {
    await expect(page.getByRole('heading', { name: 'Chưa có lịch tập' })).toBeVisible();
    return;
  }
  await page.goto('./?suckhoe-demo=1');
  await expect(page.getByTestId('health-status')).toHaveText('Nghỉ');
  if (opts.rest) return;
  await page.getByTestId('health-early').click();
  await expect(page.getByTestId('health-day-name')).toHaveText('Buổi B');
}

export async function openTab(page: Page, name: TabName) {
  await page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name: new RegExp(`^${name}`) }).click();
}

/**
 * D-74: số dư từng ví nằm ở trang Ví, mở bằng núm Ví trên khối Trăng của Ngân sách (tab Ngân sách đang mở).
 * Kiểm từng ví theo id ("cash", "bank", "ewallet", "w-…") rồi quay lại tab.
 */
export async function expectWallets(page: Page, expected: Record<string, string>) {
  await page.getByTestId('tile-wallets').click();
  const region = page.getByRole('region', { name: 'Ví' });
  for (const [id, text] of Object.entries(expected)) await expect(region.getByTestId(`wallet-row-${id}`)).toContainText(text);
  await back(page);
  await expect(region).toHaveCount(0);
}

/** Nút Quay lại của trang trên cùng (các trang xếp chồng đều còn trong DOM). */
export async function back(page: Page) {
  await page.getByRole('button', { name: 'Quay lại' }).last().click();
}

export async function openSettings(page: Page) {
  await openTab(page, 'Tổng quan');
  await page.getByRole('button', { name: 'Tài khoản và cài đặt' }).click();
}

export async function openBackupPage(page: Page) {
  await openSettings(page);
  await page.getByRole('button', { name: /Sao lưu và khôi phục/ }).click();
}
