/**
 * v0.17.2 tracker Sức khỏe, phần không nhìn thấy: tiêu điểm của bảng trượt (vào bảng khi mở, Tab đi vòng trong bảng, về nút đã
 * mở khi đóng; ô tự focus thì giữ), nền trơ (inert) khi màn Đang tập hay bảng trượt mở, và vùng đọc ẩn nhận "Hết giờ nghỉ".
 * Bảng mở bằng bàn phím (focus rồi Enter): WebKit không đặt tiêu điểm lên nút khi bấm chuột, nên "nút đã mở bảng" chỉ chắc
 * chắn khi đi bằng phím.
 */
import { type Page, test as pwTest } from '@playwright/test';
import { NOW, expect, openHealth, settle, test } from './fixtures';

async function startSession(page: Page) {
  await page.getByTestId('health-start').click();
  const session = page.getByRole('region', { name: 'Đang tập' });
  await expect(session).toBeVisible();
  return session;
}

/** Thử đặt tiêu điểm lên nút đầu tiên của thanh tab: nền trơ thì không được. */
const navTakesFocus = (page: Page) =>
  page.evaluate(() => {
    const b = document.querySelector<HTMLElement>('nav[aria-label="Điều hướng chính"] button');
    b?.focus();
    const ok = !!b && document.activeElement === b;
    b?.blur();
    return ok;
  });

test('bảng trượt: tiêu điểm vào bảng khi mở, Tab và Shift+Tab đi vòng trong bảng, Esc trả tiêu điểm về ô đã mở', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  const opener = page.getByTestId('set-reps-0');
  await opener.focus();
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog', { name: 'Số lần · hiệp 1' });
  await expect(sheet).toBeVisible();
  // Khung bảng nhận tiêu điểm, không phải ô số (focus ô số là bật bàn phím Android và chọn hết chữ).
  await expect(sheet).toBeFocused();
  await expect(sheet.getByTestId('value-input')).not.toBeFocused();

  // Đi vòng: Shift+Tab từ khung về nút cuối (Xong), Tab từ nút cuối về nút đầu (✕ Đóng), Shift+Tab từ nút đầu về nút cuối.
  await page.keyboard.press('Shift+Tab');
  await expect(sheet.getByTestId('value-done')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(sheet.getByRole('button', { name: 'Đóng' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(sheet.getByTestId('value-done')).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(opener).toBeFocused();

  // Bảng Tùy chọn cũng vậy, và đóng bằng nút Đóng trong bảng.
  const menuButton = page.getByTestId('session-menu');
  await menuButton.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('dialog', { name: 'Bài này' });
  await expect(menu).toBeFocused();
  await menu.getByRole('button', { name: 'Đóng', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(menu).toHaveCount(0);
  await expect(menuButton).toBeFocused();
});

test('nền trơ (inert) khi màn Đang tập hay bảng trượt mở; bảng có ô tự focus thì giữ ô đó', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  const background = page.getByTestId('app-background');
  await expect(background).not.toHaveAttribute('inert');
  expect(await navTakesFocus(page)).toBe(true);

  const session = await startSession(page);
  await expect(background).toHaveAttribute('inert', '');
  expect(await navTakesFocus(page)).toBe(false);
  // Bảng mở trên màn Đang tập: nền vẫn trơ, đóng bảng thì nền vẫn trơ vì màn Đang tập còn mở.
  await page.getByTestId('session-menu').click();
  await expect(page.getByRole('dialog', { name: 'Bài này' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(background).toHaveAttribute('inert', '');
  await page.getByRole('button', { name: 'Quay lại' }).last().click();
  await expect(session).toHaveCount(0);
  await expect(background).not.toHaveAttribute('inert');
  expect(await navTakesFocus(page)).toBe(true);

  // Bảng Ghi nhanh mở trên tab: ô Cân nặng có autoFocus, bảng không giành tiêu điểm của ô đó.
  const fab = page.getByTestId('fab-health');
  await fab.focus();
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog', { name: 'Ghi nhanh' });
  await expect(sheet.getByLabel('Cân nặng (kg)')).toBeFocused();
  await expect(background).toHaveAttribute('inert', '');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(background).not.toHaveAttribute('inert');
  await expect(fab).toBeFocused();
});

// Đồng hồ giả của Playwright (install, pauseAt, runFor) như e2e/suc-khoe-loi.spec.ts: fixture `app` giữ giờ đứng yên nên
// không bao giờ hết giờ nghỉ.
pwTest('hết giờ nghỉ: vùng đọc ẩn luôn có trong màn, nhận "Hết giờ nghỉ" một lần khi hết giờ, không đọc nhịp đếm "Nghỉ quá"', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { get: () => true, configurable: true });
    const safeArea = () => {
      document.documentElement.style.setProperty('--sat', '50px');
      document.documentElement.style.setProperty('--sab', '34px');
    };
    if (document.documentElement) safeArea();
    document.addEventListener('DOMContentLoaded', safeArea);
  });
  await page.clock.install({ time: NOW });
  await openHealth(page, { demo: true });
  await startSession(page);

  // Có sẵn từ lúc mở màn, trước khi đếm nghỉ: VoiceOver chỉ đọc vùng đã có mặt khi chữ bên trong đổi.
  const live = page.getByTestId('rest-live');
  await expect(live).toHaveCount(1);
  await expect(live).toHaveAttribute('aria-live', 'polite');
  await expect(live).toHaveText('');

  await page.getByTestId('set-tick-0').click();
  await expect(page.getByTestId('rest-pill')).toBeVisible();
  await expect(live).toHaveText('');

  // Bài đầu của buổi B nghỉ 75 giây; dải "Hết giờ nghỉ" lặng thành "Nghỉ quá" 3 giây sau khi hiện. Tới giây 76: dải còn hiện.
  const t = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(t + 1000);
  await page.clock.runFor(75_000);
  await expect(page.getByTestId('rest-over')).toBeVisible();
  await expect(live).toHaveText('Hết giờ nghỉ');
  // Dải nhìn thấy không còn vai trò status: một lời báo, không đọc hai lần.
  await expect(page.getByTestId('rest-over')).not.toHaveAttribute('role', 'status');

  await page.clock.runFor(3_500);
  await expect(page.getByTestId('rest-over')).toHaveCount(0);
  // Viên "Nghỉ quá" đếm mỗi giây nhưng không nằm trong vùng đọc; vùng đọc trống, chờ lần hết giờ sau.
  await expect(page.getByTestId('rest-overtime')).toBeVisible();
  await expect(page.getByTestId('rest-overtime')).not.toHaveAttribute('aria-live');
  await expect(live).toHaveText('');
  await page.clock.runFor(5_000);
  await expect(live).toHaveText('');
});

test('− và + của hiệp hiện tại: mỗi nút có vùng chạm 44 × 44 px không lấn ô bên cạnh; nhãn đọc nói số còn là gợi ý', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  const reps = page.getByTestId('set-reps-0');
  await expect(reps).toHaveAttribute('aria-label', 'Hiệp 1, 15 lần, gợi ý. Chạm để sửa');
  await expect(page.getByTestId('set-minus-0')).toHaveAttribute('aria-label', 'Bớt 1 lần');
  await expect(page.getByTestId('set-plus-0')).toHaveAttribute('aria-label', 'Thêm 1 lần');

  // elementFromPoint chỉ thấy phần trong khung nhìn: đưa hàng hiệp vào giữa màn trước khi đo (màn iPhone thấp hơn).
  await page.getByTestId('set-stepper-0').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  // Màn Đang tập trượt vào từ phải (anim-page-in): đo khi còn trượt thì hàng lệch sang phải, một phần ra ngoài màn.
  await settle(page);
  // Đo lại tới khi đúng (tối đa 5 giây): WebKit trong container đôi khi còn dịch hàng vài px sau khi hiệu ứng báo xong, đo một lần
  // thì có lượt nút ✓ chỉ còn 34 px trong màn. Ngưỡng không nới: hàng đứng yên thì mỗi nút đủ 44 px.
  await expect(async () => {
    // Đo bằng elementFromPoint: nút nào nhận cú chạm ở từng điểm trên hàng, từ mép phải ô Mức tới mép trái ✓.
    const spans = await page.evaluate(() => {
      const ids = ['set-load-0', 'set-minus-0', 'set-reps-0', 'set-plus-0', 'set-tick-0'];
      const els = ids.map((id) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!);
      const minus = els[1].getBoundingClientRect();
      const y = minus.top + minus.height / 2;
      const out: Record<string, [number, number]> = {};
      for (let x = Math.floor(els[0].getBoundingClientRect().left); x <= Math.ceil(els[4].getBoundingClientRect().right); x += 0.5) {
        const hit = document.elementFromPoint(x, y)?.closest('button');
        const i = hit ? els.indexOf(hit) : -1;
        if (i < 0) continue;
        const id = ids[i];
        const cur = out[id];
        out[id] = cur ? [Math.min(cur[0], x), Math.max(cur[1], x)] : [x, x];
      }
      return { spans: out, height: minus.height };
    });
    expect(spans.height).toBeGreaterThanOrEqual(44);
    // Mỗi nút là một hộp thật rộng 44 px. Lấy mẫu mỗi 0,5 px nên số đo lệch được tối đa 0,5 px, không hơn.
    for (const id of ['set-minus-0', 'set-reps-0', 'set-plus-0', 'set-tick-0']) {
      expect(spans.spans[id], id).toBeDefined();
      const [a, b] = spans.spans[id];
      expect(b - a + 0.5, id).toBeGreaterThanOrEqual(43.5);
      expect(await page.getByTestId(id).evaluate((el) => el.getBoundingClientRect().width), id).toBeGreaterThanOrEqual(44);
    }
    // Các vùng nối tiếp nhau, không chồng: mép phải vùng này nhỏ hơn mép trái vùng sau.
    const order = ['set-load-0', 'set-minus-0', 'set-reps-0', 'set-plus-0', 'set-tick-0'];
    for (let i = 1; i < order.length; i++) expect(spans.spans[order[i - 1]][1]).toBeLessThan(spans.spans[order[i]][0]);
  }).toPass({ timeout: 5_000 });

  await page.getByTestId('set-plus-0').click();
  await expect(reps).toHaveAttribute('aria-label', 'Hiệp 1, 16 lần. Chạm để sửa');
});
