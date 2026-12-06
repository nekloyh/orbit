/**
 * v0.16.2 (D-108): Quay lại sau khi tải lại trang và ở Hết vòng, vùng chạm 48, lời theo máy. Chạy ở cả hai project (iPhone 12 mini và Galaxy S9+); phần nút Quay lại chỉ có trên Android.
 */
import type { Locator } from '@playwright/test';
import {
  addScreen,
  expect,
  fillAmount,
  finishOnboarding,
  onboardWithPlan,
  openAdd,
  openBackupPage,
  openSettings,
  openTab,
  pickCategory,
  pickDay,
  pickType,
  settle,
  test,
  typeKeys,
} from './fixtures';

const android = (name: string) => name === 'galaxy-s9plus';

test('U-12: tải lại trang khi đang mở trang chồng — lần Quay lại đầu tiên như lúc mở app mới', async ({ app: page }, info) => {
  test.skip(!android(info.project.name), 'iPhone không có nút Quay lại (D-75)');
  await finishOnboarding(page);
  await openTab(page, 'Ngân sách');
  await page.getByTestId('tile-wallets').click();
  await expect(page.getByRole('region', { name: 'Ví' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (history.state as { orbit?: number } | null)?.orbit ?? 0)).toBe(2);
  await page.reload();
  await expect(page.getByTestId('fab-add')).toBeVisible();
  // Mục cũ được lùi qua hết: đứng ở mục gốc như lúc mở app.
  await expect.poll(() => page.evaluate(() => (history.state as { orbit?: number } | null)?.orbit ?? 0)).toBe(0);
  // Lớp mới vẫn chạy như thường: mở màn Ghi rồi Quay lại thì đóng.
  await openAdd(page);
  await page.goBack();
  await expect(addScreen(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/orbit\/$/);
  // Không còn lớp nào: Quay lại rời app (về trang trước khi mở app), không phải bấm thừa.
  await page.goBack();
  await expect(page).not.toHaveURL(/\/orbit\//);
});

test('U-12: state ghi nhiều mục hơn lịch sử thật (go() không làm gì) — Quay lại vẫn đóng trang, không thoát app', async ({ app: page }, info) => {
  test.skip(!android(info.project.name), 'iPhone không có nút Quay lại (D-75)');
  await finishOnboarding(page);
  // Lịch sử chỉ có trang trắng và app, nhưng state nói đã thêm 3 mục.
  await page.evaluate(() => history.replaceState({ orbit: 3 }, ''));
  await page.reload();
  await expect(page.getByTestId('fab-add')).toBeVisible();
  await page.waitForTimeout(1_200); // quá hạn chờ 1 giây của backStack
  await openTab(page, 'Ngân sách');
  await page.getByTestId('tile-wallets').click();
  const wallets = page.getByRole('region', { name: 'Ví' });
  await expect(wallets).toBeVisible();
  await page.goBack();
  await expect(wallets).toHaveCount(0);
  await expect(page).toHaveURL(/\/orbit\/$/);
});

test('U-13: Hết vòng có lớp Quay lại — Quay lại đi tiếp sang tháng mới, không thoát app', async ({ app: page }, info) => {
  test.skip(!android(info.project.name), 'iPhone không có nút Quay lại (D-75)');
  test.setTimeout(60_000);
  await finishOnboarding(page);
  await openTab(page, 'Ngân sách');
  await page.getByRole('button', { name: /^Chọn tháng/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Tháng 11\/2026/ }).click();
  await page.getByRole('button', { name: 'Lập ngân sách tháng 11' }).click();
  await fillAmount(page, page.getByTestId('plan-income'), '4200');
  await page.getByTestId('plan-save').click();
  const add = await openAdd(page);
  await pickDay(add, 'Hôm qua');
  await typeKeys(add, '420');
  await pickCategory(add, 'Ăn uống');
  await add.getByTestId('add-save').click();
  await expect(addScreen(page)).toHaveCount(0);
  await page.reload();
  const round = page.getByRole('dialog', { name: 'Hết vòng tháng 11' });
  await expect(round).toBeVisible();
  await page.goBack();
  await expect(round).toHaveCount(0);
  await expect(page).toHaveURL(/\/orbit\/$/);
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('fab-add')).toBeVisible();
  await expect(page.getByTestId('round-screen')).toHaveCount(0);
});

/** Vùng chạm thật: từ tâm nút đi ra bốn phía tới khi điểm chạm không còn thuộc nút. */
function hitArea(loc: Locator) {
  return loc.evaluate((e) => {
    const r = e.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const own = (x: number, y: number) => {
      const t = document.elementFromPoint(x, y);
      return !!t && (t === e || e.contains(t));
    };
    const ext = (dx: number, dy: number) => {
      let k = 0;
      while (k < 60 && own(cx + dx * (k + 1), cy + dy * (k + 1))) k++;
      return k;
    };
    const l = ext(-1, 0), rr = ext(1, 0), u = ext(0, -1), d = ext(0, 1);
    return { w: l + rr + 1, h: u + d + 1, left: cx - l, right: cx + rr, top: cy - u, bottom: cy + d };
  });
}
async function expectHit48(loc: Locator) {
  await settle(loc.page());
  const box = (await loc.boundingBox())!;
  const a = await hitArea(loc);
  // Dò từng 1 px từ tâm lẻ nửa điểm nên hụt tối đa 2 px so với vùng thật (48, hay 47,5 ở dòng công tắc).
  expect(a.w, 'rộng vùng chạm').toBeGreaterThanOrEqual(46);
  expect(a.h, 'cao vùng chạm').toBeGreaterThanOrEqual(46);
  return { box, a };
}
const overlaps = (a: { left: number; right: number; top: number; bottom: number }, b: { x: number; y: number; width: number; height: number }) =>
  Math.min(a.right, b.x + b.width) - Math.max(a.left, b.x) > 0 && Math.min(a.bottom, b.y + b.height) - Math.max(a.top, b.y) > 0;

test('U-04: vùng chạm 48 × 48 cho nút nhỏ, hình và chỗ không đổi, không lấn nút bên cạnh', async ({ app: page }) => {
  test.setTimeout(60_000);
  await onboardWithPlan(page, { income: '6200' });
  // Công tắc 50 × 30 ở trang AI.
  await openSettings(page);
  await page.getByRole('region', { name: 'Cài đặt' }).getByRole('button', { name: /^AI/ }).first().click();
  const switches = page.getByRole('region', { name: 'AI' }).getByRole('switch');
  await expect(switches.first()).toBeVisible();
  expect(await switches.count()).toBeGreaterThan(1);
  for (const s of await switches.all()) {
    // Giữa màn: thông báo vừa lưu kế hoạch nằm sát đáy, đừng đo nhầm vào nó.
    await s.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    const { box } = await expectHit48(s);
    expect([Math.round(box.width), Math.round(box.height)]).toEqual([50, 30]);
  }
  // Vùng chạm (lớp ::after) của hai công tắc liền nhau không chồng lên nhau.
  const spans = await switches.evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      const h = parseFloat(getComputedStyle(e, '::after').height);
      return { top: r.top + r.height / 2 - h / 2, bottom: r.top + r.height / 2 + h / 2 };
    }),
  );
  for (let i = 1; i < spans.length; i++) expect(spans[i].top).toBeGreaterThanOrEqual(spans[i - 1].bottom);
  await page.getByRole('region', { name: 'AI' }).getByRole('button', { name: 'Quay lại' }).click();
  // Nút Quay lại của trang 40 × 44.
  await expectHit48(page.getByRole('region', { name: 'Cài đặt' }).getByRole('button', { name: 'Quay lại' }));
  await page.getByRole('region', { name: 'Cài đặt' }).getByRole('button', { name: 'Quay lại' }).click();

  // "Hủy" của ô tìm giao dịch 29 × 44: không lấn ô tìm.
  await openTab(page, 'Giao dịch');
  await page.getByRole('button', { name: 'Tìm giao dịch' }).click();
  const cancel = page.getByRole('button', { name: 'Hủy', exact: true });
  const { a: cancelArea } = await expectHit48(cancel);
  expect(overlaps(cancelArea, (await page.getByLabel('Tìm theo ghi chú').boundingBox())!)).toBe(false);
  await cancel.click();

  // "Sửa" ngày hẹn trả 29 × 22,5 ở trang một khoản vay.
  const add = await openAdd(page);
  await pickType(add, 'Vay nợ');
  await typeKeys(add, '300');
  await add.getByRole('button', { name: '+ Người mới' }).click();
  await add.getByLabel('Tên người').fill('An');
  await add.getByLabel('Tên người').press('Enter');
  await add.getByRole('button', { name: 'Lưu khoản cho vay' }).click();
  await expect(addScreen(page)).toHaveCount(0);
  await openTab(page, 'Ngân sách');
  await page.getByTestId('tile-debts').click();
  await page.getByRole('region', { name: 'Vay nợ' }).getByRole('button', { name: /An/ }).first().click();
  const edit = page.getByRole('button', { name: 'Sửa', exact: true });
  // Thông báo "Cho vay An" nổi ngay trên nút "Sửa": chờ nó tự tắt (5 giây) rồi mới đo.
  await expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 8_000 });
  const { box: editBox } = await expectHit48(edit);
  expect(editBox.height).toBeLessThan(30); // chữ vẫn như cũ, chỉ vùng chạm lớn ra
});

test('U-04: "sửa câu" ở trang Kiểm tra có vùng chạm 48 tầng trên số tổng', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  await add.getByTestId('open-type').click();
  const typed = page.getByRole('dialog', { name: 'Gõ câu' });
  await typed.getByTestId('type-text').fill('sáng phở 45, grab 60, tối siêu thị 320');
  await typed.getByTestId('type-split').click();
  const retype = page.getByTestId('review-retype');
  await expect(retype).toBeVisible();
  await settle(page);
  const { box } = await expectHit48(retype);
  expect(box.height).toBeLessThan(24);
});

test('U-02: lời chỉ chỗ lưu file và chỗ giữ key theo máy (iPhone: Tệp/iCloud; máy khác: Drive)', async ({ app: page }, info) => {
  await finishOnboarding(page);
  await openBackupPage(page);
  const where = page.getByTestId('backup-where');
  if (android(info.project.name)) {
    await expect(where).toContainText('Drive');
    await expect(where).toContainText('Google Trang tính');
    await expect(where).not.toContainText(/iCloud|iPhone|Numbers/);
  } else {
    await expect(where).toContainText('"Lưu vào Tệp" → iCloud Drive');
    await expect(where).toContainText('Numbers');
  }
  await page.getByRole('region', { name: 'Sao lưu' }).getByRole('button', { name: 'Quay lại' }).click();
  await page.getByRole('region', { name: 'Cài đặt' }).getByRole('button', { name: /^AI/ }).first().click();
  // Chưa có key thì ô dán key và câu giải thích hiện sẵn.
  await expect(page.getByTestId('ai-key-where')).toContainText(android(info.project.name) ? 'trên máy này' : 'trên iPhone này');
});
