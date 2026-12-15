/**
 * v0.17 tracker Sức khỏe (D-120): chọn tracker, Hôm nay (trống, dữ liệu mẫu, sẵn sàng, đau), Ghi nhanh cân nặng.
 * v0.17.2: ba trạng thái của Hôm nay (Bắt đầu, Đã xong, Nghỉ) và "Tập sớm", dải 7 ngày, thẻ đau lặp lại, dải nền sau nút nổi.
 * Giờ cố định thứ Ba 01/12/2026; lịch mẫu tập T2, T4, T6 nên hôm nay là ngày nghỉ (openHealth chạm "Tập sớm", trừ khi `rest`).
 * v0.17.4: dòng tên buổi của Nhật ký buổi không lặp chữ "buổi".
 */
import type { Page } from '@playwright/test';
import { expect, fab, finishOnboarding, openHealth, openTrackerSheet, switchTracker, test } from './fixtures';

const targets = (page: Page) => page.getByTestId('health-target');
const chips = (page: Page) => page.getByRole('group', { name: 'Hôm nay thấy thế nào?' });
const goTab = (page: Page, name: 'Lịch' | 'Hôm nay') => page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name: new RegExp(`^${name}`) }).click();
const strip = (page: Page) => page.getByRole('list', { name: 'Tuần này' });

/** Lưu xong một buổi hôm nay (Buổi B, buổi 5): mọi bài đủ đỉnh khoảng lần ở mức của lịch, 48 phút. */
async function saveTodaySession(page: Page) {
  await page.evaluate(() => {
    type Item = { exercise: string; sets: number; reps?: [number, number]; sec?: number; load: number | null };
    const plans = (JSON.parse(localStorage.getItem('orbit.health.plans')!) as { data: { id: string; plan: { days: { items: Item[] }[] } }[] }).data;
    const env = JSON.parse(localStorage.getItem('orbit.health.sessions')!) as { v: number; data: unknown[] };
    const start = new Date('2026-12-01T07:10:00+07:00').getTime();
    env.data.push({
      id: 'hom-nay',
      planId: plans[0].id,
      index: 4,
      date: '2026-12-01',
      readiness: { kind: 'khỏe' },
      status: 'xong',
      startedAt: start,
      finishedAt: start + 48 * 60_000,
      exercises: plans[0].plan.days[1].items.map((it, row) => ({
        exercise: it.exercise,
        planned: it.exercise,
        row,
        effort: 1,
        sets: Array.from({ length: it.sets }, () => ({ reps: it.reps ? it.reps[1] : it.sec, load: it.load, done: true })),
      })),
    });
    localStorage.setItem('orbit.health.sessions', JSON.stringify(env));
  });
  await page.reload();
}

test('chọn Sức khỏe từ Cài đặt: màu riêng, trống thì mời tạo lịch, nhớ khi mở lại, quay về Tài chính', async ({ app: page }) => {
  await finishOnboarding(page);
  const sheet = await openTrackerSheet(page);
  await expect(sheet.getByRole('button', { name: /^Sức khỏe/ })).toContainText('Lịch tập, cân nặng · bản thử');
  await sheet.getByRole('button', { name: /^Sức khỏe/ }).click();
  await expect(sheet).toHaveCount(0);

  await expect(page.getByTestId('health-shell')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Chưa có lịch tập' })).toBeVisible();
  await expect(fab(page)).toHaveCount(0);
  await expect(page.getByTestId('fab-health')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Bắt đầu buổi' })).toHaveCount(0);
  // D-120: không dùng vàng; thanh trạng thái theo mép trên của khối Cực quang.
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#e3f4ec');
  await expect(page.getByTestId('tab-band')).toHaveClass(/hero-suc-khoe/);

  await page.getByRole('button', { name: 'Tạo lịch với Claude' }).click();
  await expect(page.getByRole('heading', { name: 'Chưa có lịch tập' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name: 'Kế hoạch' })).toHaveAttribute('aria-current', 'page');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Chưa có lịch tập' })).toBeVisible();
  await page.getByRole('button', { name: 'Tài khoản và cài đặt' }).click();
  await expect(page.getByRole('button', { name: 'Đổi tracker, đang chọn Sức khỏe' })).toContainText('Sức khỏe');
  await page.getByRole('button', { name: 'Quay lại' }).click();

  await switchTracker(page, 'Tài chính');
  await expect(fab(page)).toBeVisible();
  await expect(page.getByTestId('health-shell')).toHaveCount(0);
  // Màu thông báo Cực quang chỉ ở Sức khỏe: về Tài chính thì thông báo lại màu Trăng, Nắng như cũ.
  expect(await page.evaluate(() => document.documentElement.dataset.tracker)).toBeUndefined();
});

test('Hôm nay với dữ liệu mẫu: buổi 5/18, lý do giữ mức (bước lớn), Hơi mệt bớt hiệp, Đau gối bỏ bài, bắt đầu rồi tiếp tục', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await expect(page.getByTestId('health-today-line')).toContainText('buổi 5/18');
  await expect(page.getByTestId('health-summary')).toHaveText(/^6 bài · khoảng \d+ phút$/);
  await expect(targets(page)).toHaveCount(6);
  const first = targets(page).first();
  await expect(first).toContainText('Đá đùi máy');
  await expect(first).toContainText('3 × 12–15 · 30 kg · tựa lưng 4, đệm đùi 2');
  await expect(first.getByTestId('health-reason')).toHaveText('Giữ 30 kg: bước 5 kg là bước lớn, cần đủ đỉnh hai buổi liền');
  // Hình của bài là <img> có alt rỗng (tên đã ở cạnh), không phải SVG chèn vào trang.
  await expect(first.locator('img')).toHaveAttribute('alt', '');
  await expect(first.locator('img')).toHaveAttribute('src', /^data:image\/svg\+xml/);
  await expect(chips(page).getByRole('button', { name: 'Khỏe' })).toHaveAttribute('aria-pressed', 'true');

  await expect(page.getByTestId('health-ready-line')).toHaveText('');

  // v0.17.2: Hơi mệt nói một lần dưới câu hỏi, không lặp ở từng bài.
  await chips(page).getByRole('button', { name: 'Hơi mệt' }).click();
  await expect(chips(page).getByRole('button', { name: 'Hơi mệt' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('health-ready-line')).toHaveText('Bớt 1 hiệp mỗi bài: hôm nay hơi mệt');
  await expect(first).toContainText('2 × 12–15 · 30 kg');
  await expect(page.getByTestId('health-reason')).toHaveCount(0);

  await chips(page).getByRole('button', { name: 'Đau…' }).click();
  const regions = page.getByRole('dialog', { name: 'Đau chỗ nào?' });
  await expect(regions.getByTestId('region-done')).toBeDisabled();
  await regions.getByRole('button', { name: 'Gối' }).click();
  await regions.getByTestId('region-done').click();
  await expect(regions).toHaveCount(0);
  await expect(chips(page).getByRole('button', { name: 'Đau gối' })).toHaveAttribute('aria-pressed', 'true');
  await expect(targets(page)).toHaveCount(4);
  await expect(page.getByTestId('health-ready-line')).toHaveText('Bỏ 2 bài: đang đau gối');
  await expect(page.getByTestId('health-dropped')).toContainText('Bỏ Đá đùi máy: không có bài thay thế hợp');
  await expect(page.getByTestId('health-dropped')).toContainText('Bỏ Móc đùi máy ngồi');

  await page.getByTestId('health-start').click();
  const session = page.getByRole('region', { name: 'Đang tập' });
  await expect(session).toBeVisible();
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await expect(session).toHaveCount(0);
  await expect(page.getByTestId('health-start')).toHaveText('Tiếp tục buổi');
  // Buổi dở giữ câu trả lời lúc bắt đầu; mở lại app vẫn còn buổi dở.
  await expect(chips(page).getByRole('button', { name: 'Đau gối' })).toBeDisabled();
  await page.reload();
  await expect(page.getByTestId('health-start')).toHaveText('Tiếp tục buổi');
});

test('Ghi nhanh cân nặng: kiểm 20–300 kg, nhận dấu phẩy, danh sách gần đây, xóa có hoàn tác', async ({ app: page }) => {
  await openHealth(page);
  await page.getByTestId('fab-health').click();
  const sheet = page.getByRole('dialog', { name: 'Ghi nhanh' });
  await expect(sheet.getByLabel('Ngày')).toHaveValue('2026-12-01');
  await sheet.getByLabel('Cân nặng (kg)').fill('12');
  await sheet.getByTestId('health-kg-save').click();
  await expect(sheet).toContainText('Cân nặng từ 20 đến 300 kg.');
  await sheet.getByLabel('Cân nặng (kg)').fill('72,5');
  await sheet.getByTestId('health-kg-save').click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã ghi 72,5 kg');
  // D-120: không vàng ở tracker này: chữ thông báo và "Hoàn tác" màu Cực quang (#DDF2E8, #7ED3B2), không phải Trăng, Nắng.
  await expect(page.getByTestId('toast').locator('span').first()).toHaveCSS('color', 'rgb(221, 242, 232)');
  await expect(page.getByTestId('toast').getByRole('button', { name: 'Hoàn tác' })).toHaveCSS('color', 'rgb(126, 211, 178)');

  await page.getByTestId('fab-health').click();
  const rows = page.getByRole('dialog', { name: 'Ghi nhanh' }).getByTestId('health-kg-row');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Hôm nay');
  await expect(rows.first()).toContainText('72,5 kg');
  await rows.first().getByRole('button', { name: /^Xóa 72,5 kg/ }).click();
  await expect(rows).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã xóa 72,5 kg');
  await page.getByTestId('toast').getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(rows).toHaveCount(1);
});

test('ngày nghỉ: Nghỉ, buổi tới thứ Tư, dải 7 ngày, đề bài buổi tới, không nút chính; Tập sớm mở Bắt đầu và nhớ tới hết ngày', async ({ app: page }) => {
  await openHealth(page, { demo: true, rest: true });
  await expect(page.getByTestId('health-today-line')).toHaveText('Hôm nay · thứ Ba 1/12');
  await expect(page.getByTestId('health-status')).toHaveText('Nghỉ');
  await expect(page.getByTestId('health-next-date')).toHaveText('Buổi tới: thứ Tư 2/12');
  await expect(page.getByTestId('health-start')).toHaveCount(0);
  await expect(page.getByTestId('health-day-name')).toHaveCount(0);
  await expect(chips(page)).toHaveCount(0);

  // Dải 7 ngày: thứ Hai đầu tuần, mỗi ngày một câu đọc; hôm nay trong rãnh lõm.
  const days = strip(page).getByTestId('health-strip-day');
  await expect(days).toHaveCount(7);
  await expect(days.nth(1)).toHaveAttribute('data-today', 'true');
  expect(await days.evaluateAll((els) => els.map((e) => e.getAttribute('data-mark')))).toEqual(['planned', 'off', 'next', 'off', 'planned', 'off', 'off']);
  await expect(days.nth(0)).toContainText('thứ Hai, ngày tập');
  await expect(days.nth(1)).toContainText('thứ Ba, nghỉ, hôm nay');
  await expect(days.nth(2)).toContainText('thứ Tư, buổi tới');

  await expect(page.getByTestId('health-next-day')).toHaveText('Thứ Tư: buổi B');
  await expect(page.getByTestId('health-next-summary')).toHaveText(/^6 bài · khoảng \d+ phút$/);
  await expect(targets(page)).toHaveCount(6);

  // Hai chạm tới Đang tập: Tập sớm, rồi Bắt đầu buổi.
  await page.getByTestId('health-early').click();
  await expect(page.getByTestId('health-day-name')).toHaveText('Buổi B');
  await expect(page.getByTestId('health-day-name')).toBeFocused();
  await expect(page.getByTestId('health-today-line')).toHaveText('Hôm nay · thứ Ba 1/12 · buổi 5/18');
  await expect(page.getByTestId('health-start')).toHaveText('Bắt đầu buổi');
  await expect(strip(page)).toHaveCount(0);
  // Đổi tab rồi quay lại, mở lại app: vẫn là buổi tập sớm.
  await goTab(page, 'Lịch');
  await goTab(page, 'Hôm nay');
  await expect(page.getByTestId('health-start')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('health-start')).toBeVisible();
  await page.getByTestId('health-start').click();
  await expect(page.getByRole('region', { name: 'Đang tập' })).toBeVisible();

  // Tập sớm chỉ cho hôm nay: thứ Năm (ngày nghỉ) lại là Nghỉ, buổi tới là thứ Sáu.
  await page.clock.setFixedTime(new Date('2026-12-03T09:00:00+07:00'));
  await page.evaluate(() => localStorage.removeItem('orbit.health.current'));
  await page.goto('./');
  await expect(page.getByTestId('health-status')).toHaveText('Nghỉ');
  await expect(page.getByTestId('health-next-date')).toHaveText('Buổi tới: thứ Sáu 4/12');
});

test('đã lưu buổi hôm nay: Đã xong, bài lên mức, buổi tới, Buổi vừa tập có dấu tích; Tập sớm mở buổi kế tiếp', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await saveTodaySession(page);
  await expect(page.getByTestId('health-status')).toHaveText('Đã xong');
  await expect(page.getByTestId('health-today-line')).toHaveText('Hôm nay · thứ Ba 1/12');
  await expect(page.getByTestId('health-done-summary')).toHaveText('Thứ Ba: buổi B · 6 bài · 48 phút');
  // Đá đùi đủ đỉnh hai buổi liền ở 30 kg (bước 5 kg là bước lớn): lần tập tới 35 kg. Các bài khác chờ thêm một buổi đủ đỉnh.
  await expect(page.getByTestId('health-raised')).toHaveText('Đá đùi máy lên 35 kg');
  await expect(page.getByTestId('health-next-date')).toHaveText('Buổi tới: thứ Tư 2/12');
  await expect(page.getByTestId('health-start')).toHaveCount(0);
  await expect(strip(page).getByTestId('health-strip-day').nth(1)).toHaveAttribute('data-mark', 'done');
  await expect(strip(page).getByTestId('health-strip-day').nth(1)).toContainText('thứ Ba, đã tập, hôm nay');

  const rows = page.getByTestId('health-done-row');
  await expect(rows).toHaveCount(6);
  await expect(rows.first()).toContainText('Đá đùi máy');
  await expect(rows.first()).toContainText('30 kg × 15, 15, 15');
  await expect(page.getByTestId('health-done-check')).toHaveCount(6);

  await page.getByTestId('health-early').click();
  await expect(page.getByTestId('health-day-name')).toHaveText('Buổi C');
  await expect(page.getByTestId('health-today-line')).toHaveText('Hôm nay · thứ Ba 1/12 · buổi 6/18');
  await expect(page.getByTestId('health-start')).toHaveText('Bắt đầu buổi');
});

test('đau gối hai buổi liền: thẻ khuyên đi khám, mở Nhờ Claude sửa lịch chọn sẵn Chấn thương; Để sau ẩn tới hết hôm nay', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await page.evaluate(() => {
    const env = JSON.parse(localStorage.getItem('orbit.health.sessions')!) as { v: number; data: { readiness: unknown }[] };
    for (const s of env.data.slice(-2)) s.readiness = { kind: 'đau', regions: ['gối'] };
    localStorage.setItem('orbit.health.sessions', JSON.stringify(env));
  });
  await page.reload();
  const card = page.getByTestId('health-pain-alert');
  await expect(card).toHaveText(/^Gối đau 2 buổi liền\. Nên đi khám trước khi tập nặng\./);
  // Lời khuyên, không báo động: thẻ trắng như mọi thẻ, không đỏ, không vàng.
  await expect(card).toHaveCSS('background-color', 'rgb(255, 255, 255)');

  await card.getByRole('button', { name: 'Nhờ Claude đổi lịch' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nhờ Claude sửa lịch' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Chấn thương' })).toHaveAttribute('aria-pressed', 'true');
  await sheet.getByRole('button', { name: 'Đóng' }).click();
  await expect(sheet).toHaveCount(0);

  await card.getByRole('button', { name: 'Để sau' }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('health-day-name')).toBeVisible();
  await expect(page.getByTestId('health-pain-alert')).toHaveCount(0);
  // Hôm sau còn đau lặp lại thì thẻ hiện lại.
  await page.clock.setFixedTime(new Date('2026-12-02T09:00:00+07:00'));
  await page.reload();
  await expect(page.getByTestId('health-pain-alert')).toBeVisible();
});

test('dải nền sau nút Bắt đầu buổi và thanh tab: chỉ ở Sức khỏe, đặc từ đáy màn tới trên nút', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  const band = page.getByTestId('health-cta-band');
  const start = await page.getByTestId('health-start').boundingBox();
  const box = await band.boundingBox();
  const viewport = page.viewportSize()!;
  expect(box && start).toBeTruthy();
  // Đáy dải là đáy màn; phần đặc (trừ 24 pt tan dần) phủ hết nút và khoảng hở giữa nút với thanh tab.
  expect(Math.round(box!.y + box!.height)).toBe(viewport.height);
  expect(box!.y + 24).toBeLessThanOrEqual(start!.y - 8);
  await expect(band).toHaveCSS('background-image', /linear-gradient/);
  await expect(page.getByTestId('nav-band')).toHaveCount(1);
  await expect(page.getByTestId('edge-fade')).toHaveCount(0);
  // Không có nút chính (ngày nghỉ) thì chỉ còn dải sau thanh tab.
  await page.evaluate(() => localStorage.removeItem('orbit.healthEarly'));
  await page.reload();
  await expect(page.getByTestId('health-status')).toHaveText('Nghỉ');
  await expect(band).toHaveCount(0);
  await expect(page.getByTestId('nav-band')).toHaveCount(1);

  // Tài chính giữ mép mờ cũ.
  await switchTracker(page, 'Tài chính');
  await expect(page.getByTestId('edge-fade')).toHaveCount(1);
  await expect(page.getByTestId('nav-band')).toHaveCount(0);
});

// ───────────────────────── v0.17.4 ─────────────────────────

test('Nhật ký buổi không lặp chữ "buổi": "Buổi A · 4/18"; tên khác thì "Thân trên · buổi 4/18", tên dài rút như Hôm nay', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await goTab(page, 'Lịch');
  await page.locator('[data-testid="health-slot-done"]:visible').first().click();
  const sheet = page.getByRole('dialog', { name: 'Nhật ký buổi' });
  const head = sheet.getByTestId('health-log-head');
  await expect(head).toContainText('Buổi A · 4/18');
  await expect(head).not.toContainText('buổi 4/18');
  await sheet.getByRole('button', { name: 'Đóng' }).click();
  await expect(sheet).toHaveCount(0);

  // Tên buổi dài có phần đầu ngắn: dòng in phần đầu (như chữ lớn của Hôm nay) kèm "buổi".
  await page.evaluate(() => {
    const key = 'orbit.health.plans';
    const env = JSON.parse(localStorage.getItem(key)!) as { v: number; data: { plan: { days: { name: string }[] } }[] };
    env.data[0].plan.days[0].name = 'Thân trên: ngực, lưng';
    localStorage.setItem(key, JSON.stringify(env));
  });
  await page.reload();
  await goTab(page, 'Lịch');
  await page.locator('[data-testid="health-slot-done"]:visible').first().click();
  await expect(head).toContainText('Thân trên · buổi 4/18');
  await expect(head).not.toContainText('ngực, lưng');
});
