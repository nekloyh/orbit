/**
 * M-34: bảng trượt làm mọi thứ bên dưới trơ (inert), dù bên dưới là tab, trang chồng, màn Ghi hay một bảng khác; chỉ bảng trên
 * cùng dùng được (src/ui/inert.ts). v0.17.4: trang cũng là một lớp, trang mở chồng lên trang thì trang dưới trơ. Thanh thông báo và vùng đọc giờ nghỉ (`data-inert-keep`) không trơ để vẫn được đọc. Đóng bảng thì phần bên dưới
 * dùng lại được và tiêu điểm về nút đã mở bảng.
 * Bảng mở bằng bàn phím (focus rồi Enter): WebKit không đặt tiêu điểm lên nút khi bấm chuột, nên "nút đã mở bảng" chỉ chắc chắn
 * khi đi bằng phím. Tên file kết thúc bằng `a11y.spec.ts` nên chạy ở cả hai project (iPhone 12 mini và Galaxy S9+).
 */
import type { Locator, Page } from '@playwright/test';
import { expect, finishOnboarding, openAdd, openHealth, openSettings, record, tapSplit, test, typeKeys } from './fixtures';

/** Nằm trong vùng trơ (chính nó hay một tổ tiên có `inert`). */
const inInert = (loc: Locator) => loc.evaluate((el) => el.closest('[inert]') !== null);

/** Thử đặt tiêu điểm: phần tử trong vùng trơ thì không nhận. Nhận được thì tiêu điểm ở lại đó. */
const takesFocus = (loc: Locator) =>
  loc.evaluate((el) => {
    (el as HTMLElement).focus();
    return document.activeElement === el;
  });

async function byKeyboard(page: Page, loc: Locator) {
  await loc.focus();
  await page.keyboard.press('Enter');
}

test('bảng trên trang chồng: trang bên dưới trơ, Tab chỉ đi trong bảng; đóng bảng thì trang dùng lại được và tiêu điểm về dòng đã mở', async ({
  app: page,
}) => {
  await finishOnboarding(page);
  await openSettings(page);
  const settings = page.getByRole('region', { name: 'Cài đặt' });
  await expect(settings).toBeVisible();
  const pageBack = settings.getByRole('button', { name: 'Quay lại' });
  const row = settings.getByRole('button', { name: /^Đổi tracker/ });

  await byKeyboard(page, row);
  const sheet = page.getByRole('dialog', { name: 'Chọn tracker' });
  await expect(sheet).toBeFocused();
  expect(await inInert(settings)).toBe(true);
  expect(await inInert(sheet)).toBe(false);
  expect(await takesFocus(pageBack)).toBe(false);
  // Tab đi vòng trong bảng, không lọt xuống trang bên dưới: Shift+Tab từ khung về nút cuối (Đóng), Tab từ nút cuối về nút đầu.
  await page.keyboard.press('Shift+Tab');
  await expect(sheet.getByRole('button', { name: 'Đóng', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  expect(await sheet.evaluate((el) => el.contains(document.activeElement) && document.activeElement !== el)).toBe(true);

  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(row).toBeFocused();
  expect(await inInert(settings)).toBe(false);
  // Nền (tab, thanh tab) vẫn trơ vì trang còn mở.
  await expect(page.getByTestId('app-background')).toHaveAttribute('inert', '');
  expect(await takesFocus(pageBack)).toBe(true);
});

test('bảng trên màn Ghi và hai bảng chồng nhau: chỉ bảng trên cùng dùng được; đóng bảng trên thì bảng dưới dùng lại được, tiêu điểm về nút đã mở', async ({
  app: page,
}) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  const save = add.getByTestId('add-save');
  expect(await inInert(save)).toBe(false);

  // Bảng "Chọn danh mục" trên màn Ghi.
  const all = add.getByRole('group', { name: 'Danh mục' }).getByRole('button', { name: 'Tất cả danh mục' });
  await byKeyboard(page, all);
  const cats = page.getByRole('dialog', { name: 'Chọn danh mục' });
  await expect(cats).toBeFocused();
  expect(await inInert(cats)).toBe(false);
  expect(await inInert(save)).toBe(true);
  expect(await takesFocus(save)).toBe(false);
  await page.keyboard.press('Escape');
  await expect(cats).toHaveCount(0);
  await expect(all).toBeFocused();
  expect(await inInert(save)).toBe(false);

  // "Bỏ thay đổi?" trên bảng Chia tiền, cả hai trên màn Ghi: bảng Chia tiền và màn Ghi cùng trơ.
  await typeKeys(add, '120');
  await tapSplit(add);
  const split = page.getByRole('dialog', { name: 'Chia tiền' });
  const name2 = split.getByLabel('Tên người 2');
  await name2.fill('Minh');
  const close = split.getByRole('button', { name: 'Đóng' });
  await byKeyboard(page, close);
  const ask = page.getByRole('dialog', { name: 'Bỏ thay đổi?' });
  await expect(ask).toBeFocused();
  expect(await inInert(ask)).toBe(false);
  expect(await inInert(split)).toBe(true);
  expect(await takesFocus(name2)).toBe(false);
  expect(await inInert(save)).toBe(true);

  await byKeyboard(page, ask.getByRole('button', { name: 'Tiếp tục sửa' }));
  await expect(ask).toHaveCount(0);
  await expect(close).toBeFocused();
  expect(await inInert(split)).toBe(false);
  expect(await inInert(save)).toBe(true);
  expect(await takesFocus(name2)).toBe(true);

  // Xóa chữ về như lúc mở thì ✕ đóng ngay; màn Ghi dùng lại được.
  await name2.fill('');
  await close.click();
  await expect(split).toHaveCount(0);
  expect(await inInert(save)).toBe(false);
});

test('thanh thông báo "Đã lưu · Hoàn tác" không trơ khi bảng mở: vẫn được đọc, Hoàn tác vẫn tới được', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '35', 'Mua sắm');
  // Thông báo hiện 5 giây: mở bảng ngay (trang Cài đặt, bảng Chọn tracker).
  await page.getByRole('button', { name: 'Tài khoản và cài đặt' }).click();
  await page.getByRole('button', { name: /^Đổi tracker/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Chọn tracker' });
  await expect(sheet).toBeVisible();
  const toast = page.getByTestId('toast');
  await expect(toast).toHaveAttribute('role', 'status');
  expect(await inInert(toast)).toBe(false);
  expect(await inInert(page.getByRole('region', { name: 'Cài đặt' }))).toBe(true);
  expect(await takesFocus(toast.getByRole('button', { name: 'Hoàn tác' }))).toBe(true);
});

test('Sức khỏe: bảng trên màn Đang tập làm màn trơ trừ vùng đọc giờ nghỉ; bảng bài trên bảng buổi, Esc chỉ đóng bảng trên', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await page.getByTestId('health-start').click();
  const session = page.getByRole('region', { name: 'Đang tập' });
  await expect(session).toBeVisible();
  // Đang nghỉ (đồng hồ của fixture đứng yên nên không hết giờ): viên nghỉ có nút +30 giây, Bỏ qua.
  await page.getByTestId('set-tick-0').click();
  await expect(page.getByTestId('rest-pill')).toBeVisible();

  const reps = page.getByTestId('set-reps-1');
  await byKeyboard(page, reps);
  const sheet = page.getByRole('dialog', { name: 'Số lần · hiệp 2' });
  await expect(sheet).toBeFocused();
  // Vùng đọc giờ nghỉ (aria-live) không trơ: "Hết giờ nghỉ" vẫn được đọc khi bảng đang mở. Phần còn lại của màn trơ.
  expect(await inInert(page.getByTestId('rest-live'))).toBe(false);
  expect(await inInert(page.getByTestId('rest-pill'))).toBe(true);
  expect(await takesFocus(page.getByTestId('rest-skip'))).toBe(false);
  expect(await takesFocus(page.getByTestId('session-menu'))).toBe(false);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(reps).toBeFocused();
  expect(await inInert(page.getByTestId('rest-pill'))).toBe(false);
  expect(await takesFocus(page.getByTestId('session-menu'))).toBe(true);
  await session.getByRole('button', { name: 'Quay lại' }).click();
  await expect(session).toHaveCount(0);

  // Kế hoạch: bảng bài mở trên bảng Buổi A. Bảng dưới trơ; Esc đóng bảng trên, bảng dưới còn và dùng lại được.
  await page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name: 'Kế hoạch' }).click();
  await page.getByTestId('health-plan-day').first().click();
  const daySheet = page.getByRole('dialog', { name: 'Buổi A' });
  await expect(daySheet).toBeVisible();
  const item = daySheet.getByTestId('health-plan-item').nth(1);
  await byKeyboard(page, item);
  const exercise = page.getByRole('dialog', { name: 'Đẩy ngực máy' });
  await expect(exercise).toBeFocused();
  expect(await inInert(daySheet)).toBe(true);
  expect(await takesFocus(item)).toBe(false);

  await page.keyboard.press('Escape');
  await expect(exercise).toHaveCount(0);
  await expect(daySheet).toBeVisible();
  expect(await inInert(daySheet)).toBe(false);
  await expect(item).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(daySheet).toHaveCount(0);
});

test('trang trên trang (Cài đặt rồi Sao lưu): trang dưới trơ, chỉ trang trên cùng dùng được; đóng thì Cài đặt dùng lại được và tiêu điểm về dòng đã mở', async ({
  app: page,
}) => {
  await finishOnboarding(page);
  await openSettings(page);
  const settings = page.getByRole('region', { name: 'Cài đặt' });
  await expect(settings).toBeVisible();
  const settingsBack = settings.getByRole('button', { name: 'Quay lại' });
  const row = settings.getByRole('button', { name: /Sao lưu và khôi phục/ });
  expect(await inInert(settings)).toBe(false);

  await byKeyboard(page, row);
  const backup = page.getByRole('region', { name: 'Sao lưu', exact: true });
  await expect(backup).toBeVisible();
  // Tiêu điểm vào trang mới, không ở lại dòng đã mở trang (dòng đó đã trơ).
  await expect(backup).toBeFocused();
  expect(await inInert(settings)).toBe(true);
  expect(await inInert(backup)).toBe(false);
  expect(await takesFocus(row)).toBe(false);
  expect(await takesFocus(settingsBack)).toBe(false);
  const backupBack = backup.getByRole('button', { name: 'Quay lại' });
  expect(await takesFocus(backupBack)).toBe(true);
  // Nền vẫn trơ như khi chỉ có một trang.
  await expect(page.getByTestId('app-background')).toHaveAttribute('inert', '');

  await page.keyboard.press('Enter');
  await expect(backup).toHaveCount(0);
  await expect(row).toBeFocused();
  expect(await inInert(settings)).toBe(false);
  await expect(page.getByTestId('app-background')).toHaveAttribute('inert', '');

  // Đóng nốt Cài đặt: hết lớp, tiêu điểm về nút đã mở Cài đặt (mở bằng chuột thì WebKit không đặt tiêu điểm lên nút đó).
  await byKeyboard(page, settingsBack);
  await expect(settings).toHaveCount(0);
  await expect(page.locator('[inert]')).toHaveCount(0);
});

test('Sức khỏe: màn Đang tập là một lớp: mở thì tiêu điểm vào màn, mọi thứ ngoài màn trơ trừ thanh thông báo; vùng đọc giờ nghỉ dùng được; đóng thì tiêu điểm về nút Bắt đầu', async ({
  app: page,
}) => {
  await openHealth(page, { demo: true });
  const start = page.getByTestId('health-start');
  await byKeyboard(page, start);
  const session = page.getByRole('region', { name: 'Đang tập' });
  await expect(session).toBeVisible();
  await expect(session).toBeFocused();
  // Cả #root (tab, thanh tab và mọi thứ vẽ tại chỗ) trơ, không chỉ khung nền.
  expect(await inInert(page.locator('#root'))).toBe(true);
  expect(await inInert(session)).toBe(false);
  await page.getByTestId('set-tick-0').click();
  await expect(page.getByTestId('rest-pill')).toBeVisible();
  expect(await inInert(page.getByTestId('rest-live'))).toBe(false);
  expect(await takesFocus(page.getByTestId('rest-skip'))).toBe(true);

  await byKeyboard(page, session.getByRole('button', { name: 'Quay lại' }));
  await expect(session).toHaveCount(0);
  await expect(page.locator('[inert]')).toHaveCount(0);
  await expect(start).toBeFocused();
});
