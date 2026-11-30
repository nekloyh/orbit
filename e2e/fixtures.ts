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

const KEY_NAMES: Record<string, string> = { ',': 'Dấu phẩy', k: 'Nghìn', tr: 'Triệu', C: 'Xóa hết' };

/** Gõ trên bàn phím số trong app, ví dụ "1,5tr", "35", "C". */
export async function typeKeys(scope: Page | Locator, keys: string) {
  const pad = scope.getByRole('group', { name: 'Bàn phím số' });
  for (const k of keys.match(/000|tr|C|[0-9,k]/g) ?? []) {
    await pad.getByRole('button', { name: KEY_NAMES[k] ?? k, exact: true }).click();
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

export async function finishOnboarding(page: Page) {
  await page.goto('./');
  await page.getByTestId('onboarding-start').click();
  await expect(page.getByRole('group', { name: 'Bàn phím số' })).toBeVisible();
}

/** Onboarding có lập kế hoạch: thu nhập, (tùy chọn) một khoản cố định, tiết kiệm. */
export async function onboardWithPlan(page: Page, plan: { income: string; fixed?: { name: string; amount: string }; saving?: string }) {
  await page.goto('./');
  await page.getByTestId('onboarding-plan').click();
  await fillAmount(page, page.getByTestId('plan-income'), plan.income);
  if (plan.fixed) {
    await page.getByRole('button', { name: 'Thêm khoản cố định' }).click();
    await page.getByLabel('Tên khoản cố định').last().fill(plan.fixed.name);
    await fillAmount(page, page.getByRole('button', { name: /^Số tiền/ }).last(), plan.fixed.amount);
  }
  if (plan.saving) await fillAmount(page, page.getByTestId('plan-saving'), plan.saving);
  await page.getByTestId('plan-save').click();
  await page.getByTestId('onboarding-start').click();
  await expect(page.getByRole('group', { name: 'Bàn phím số' })).toBeVisible();
}

export async function record(page: Page, keys: string, category: string) {
  await typeKeys(page, keys);
  await page.getByRole('button', { name: category, exact: true }).click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu');
}

export async function openTab(page: Page, name: 'Nhập' | 'Tổng quan' | 'Sổ') {
  await page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name, exact: true }).click();
}

/** Nút Quay lại của trang trên cùng (các trang xếp chồng đều còn trong DOM). */
export async function back(page: Page) {
  await page.getByRole('button', { name: 'Quay lại' }).last().click();
}

export async function openBackupPage(page: Page) {
  await openTab(page, 'Tổng quan');
  await page.getByRole('button', { name: 'Cài đặt' }).click();
  await page.getByRole('button', { name: /Sao lưu và khôi phục/ }).click();
}
