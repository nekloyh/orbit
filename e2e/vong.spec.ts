/**
 * D-131 (chặng 3 "Vòng"): vòng ngày của Thói quen (tích thì chấm trượt, đủ hết thì vòng khép xanh, Hoàn tác lùi lại; hơn 8 thói
 * quen thì một cung, một chấm; Giảm chuyển động thì hiện ngay hình cuối), khối "số" của Lịch và Thống kê Thói quen, màn trống
 * chung của Thói quen và Sức khỏe, ô tick rãnh lõm, tên nhịp ở dòng dưới vòng Tổng quan. Vòng chu kỳ và Hết vòng chu kỳ của Sức
 * khỏe: e2e/suc-khoe-het-vong.spec.ts.
 */
import type { Page } from '@playwright/test';
import { expect, finishOnboarding, onboardWithPlan, openHealth, switchTracker, test } from './fixtures';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Điều hướng chính' });
const row = (page: Page, name: string) => page.getByTestId('habit-row').filter({ hasText: name });
const ring = (page: Page) => page.getByTestId('day-orbit');
const sub = (page: Page) => page.getByTestId('habit-today-sub');

async function addHabit(page: Page, name: string) {
  await page.getByTestId('fab-habit').click();
  const sheet = page.getByRole('dialog', { name: 'Thói quen mới' });
  await sheet.getByLabel('Tên thói quen').fill(name);
  await sheet.getByTestId('habit-save').click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText(`Đã thêm "${name}"`);
}

/** Ghi lại mọi vị trí của chấm và việc lượt xanh có hiện, từ giờ tới lần gọi `ringLog` (theo dõi DOM của vòng ngày). */
async function watchRing(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { ringLog: { t: string[]; sweep: boolean }; ringObs?: MutationObserver };
    w.ringObs?.disconnect();
    w.ringLog = { t: [], sweep: false };
    const svg = document.querySelector('[data-testid="day-orbit"]')!;
    w.ringObs = new MutationObserver(() => {
      const dot = svg.querySelector('[data-testid="day-orbit-dot"]');
      w.ringLog.t.push(dot?.getAttribute('data-t') ?? 'không');
      if (svg.querySelector('[data-testid="day-orbit-sweep"]')) w.ringLog.sweep = true;
    });
    w.ringObs.observe(svg, { subtree: true, attributes: true, childList: true });
  });
}
const ringLog = (page: Page) => page.evaluate(() => (window as unknown as { ringLog: { t: string[]; sweep: boolean } }).ringLog);
/** Vị trí chấm đã đi qua nằm hẳn giữa `a` và `b`. */
const between = (t: string[], a: number, b: number) => t.some((x) => Number(x) > Math.min(a, b) + 0.01 && Number(x) < Math.max(a, b) - 0.01);

async function threeHabits(page: Page) {
  await finishOnboarding(page);
  await switchTracker(page, 'Thói quen');
  for (const name of ['Đọc sách', 'Tập gym', 'Ngủ trước 23h']) await addHabit(page, name);
  await expect(ring(page)).toHaveAttribute('data-n', '3');
}

test('vòng ngày: tích thì chấm trượt tới thói quen kế tiếp; đủ hết thì vòng khép xanh; Hoàn tác lùi lại', async ({ app: page }) => {
  await threeHabits(page);
  await expect(ring(page)).toHaveAttribute('data-mode', 'points');
  await expect(ring(page).getByTestId('day-orbit-point')).toHaveCount(3);
  await expect(ring(page)).toHaveAttribute('data-head', '0.000');
  await expect(page.getByTestId('habit-today-count')).toHaveText('0/3');
  await expect(sub(page)).toHaveText('Còn 3 thói quen · kế tiếp Đọc sách');
  await expect(page.getByRole('img', { name: 'Hôm nay xong 0 trên 3 thói quen' })).toBeVisible();
  // Khối đầu không quá 400 điểm (D-129).
  expect((await page.getByTestId('tab-band').boundingBox())!.height).toBeLessThanOrEqual(400);

  // Ô tick chưa làm là rãnh lõm, không viền đen; vùng chạm 44.
  const check = row(page, 'Đọc sách').getByTestId('habit-check');
  await expect(check).toHaveCSS('border-top-width', '0px');
  await expect(check).toHaveCSS('background-color', 'rgb(223, 220, 212)');
  const box = (await check.boundingBox())!;
  expect(Math.round(box.width)).toBeGreaterThanOrEqual(44);
  expect(Math.round(box.height)).toBeGreaterThanOrEqual(44);

  await watchRing(page);
  await check.click();
  await expect(page.getByTestId('habit-today-count')).toHaveText('1/3');
  await expect(ring(page)).toHaveAttribute('data-head', '0.333');
  await expect(ring(page).getByTestId('day-orbit-dot')).toHaveAttribute('data-t', '0.333');
  await expect(ring(page).locator('[data-testid="day-orbit-point"][data-done="true"]')).toHaveCount(1);
  await expect(sub(page)).toHaveText('Còn 2 thói quen · kế tiếp Tập gym');
  expect(between((await ringLog(page)).t, 0, 1 / 3)).toBe(true);
  // Đã làm là hình đặc Cực quang đậm.
  await expect(check).toHaveAttribute('aria-checked', 'true');
  await expect(check).toHaveCSS('background-color', 'rgb(15, 117, 83)');

  // Tích không theo thứ tự: chấm vẫn ở thói quen chưa xong đầu tiên, khúc của thói quen vừa tích sáng.
  await row(page, 'Ngủ trước 23h').getByTestId('habit-check').click();
  await expect(page.getByTestId('habit-today-count')).toHaveText('2/3');
  await expect(ring(page)).toHaveAttribute('data-head', '0.333');
  await expect(ring(page).getByTestId('day-orbit-arc')).toHaveCount(2);
  await expect(sub(page)).toHaveText('Còn 1 thói quen · kế tiếp Tập gym');

  // Đủ hết: chấm trượt tới chỗ khép vòng, rồi lượt xanh chạy quanh vòng; xong thì một vòng xanh, không chấm.
  await watchRing(page);
  await row(page, 'Tập gym').getByTestId('habit-check').click();
  await expect(page.getByTestId('habit-today-count')).toHaveText('3/3');
  await expect(ring(page)).toHaveAttribute('data-closed', 'true');
  await expect(ring(page).getByTestId('day-orbit-dot')).toHaveCount(0);
  await expect(ring(page).getByTestId('day-orbit-arc')).toHaveCount(1);
  await expect(ring(page).getByTestId('day-orbit-arc')).toHaveAttribute('stroke', 'var(--color-thu)');
  await expect(sub(page)).toHaveText('Đủ vòng hôm nay');
  const closing = await ringLog(page);
  expect(between(closing.t, 1 / 3, 1)).toBe(true);
  expect(closing.sweep).toBe(true);

  // Hoàn tác: vòng mở lại, chấm lùi về Tập gym.
  await watchRing(page);
  await page.getByTestId('toast').getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(page.getByTestId('habit-today-count')).toHaveText('2/3');
  await expect(ring(page)).toHaveAttribute('data-full', 'false');
  await expect(ring(page)).toHaveAttribute('data-closed', 'false');
  await expect(ring(page).getByTestId('day-orbit-dot')).toHaveAttribute('data-t', '0.333');
  await expect(sub(page)).toHaveText('Còn 1 thói quen · kế tiếp Tập gym');
  expect(between((await ringLog(page)).t, 1 / 3, 1)).toBe(true);

  // Mở lại app khi đủ vòng: vòng xanh ngay, không chạy lại lượt xanh.
  await row(page, 'Tập gym').getByTestId('habit-check').click();
  await expect(ring(page)).toHaveAttribute('data-closed', 'true');
  await page.reload();
  await expect(ring(page)).toHaveAttribute('data-closed', 'true');
  await watchRing(page);
  await page.waitForTimeout(700);
  expect((await ringLog(page)).sweep).toBe(false);
});

test('Giảm chuyển động: tích hay đủ vòng thì hiện ngay hình cuối, chấm không trượt, không có lượt xanh', async ({ app: page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await threeHabits(page);
  await watchRing(page);
  await row(page, 'Đọc sách').getByTestId('habit-check').click();
  await expect(ring(page).getByTestId('day-orbit-dot')).toHaveAttribute('data-t', '0.333');
  await row(page, 'Tập gym').getByTestId('habit-check').click();
  await expect(ring(page).getByTestId('day-orbit-dot')).toHaveAttribute('data-t', '0.667');
  await row(page, 'Ngủ trước 23h').getByTestId('habit-check').click();
  await expect(ring(page)).toHaveAttribute('data-closed', 'true');
  const log = await ringLog(page);
  expect(log.t.every((t) => ['0.000', '0.333', '0.667', 'không'].includes(t))).toBe(true);
  expect(log.sweep).toBe(false);
});

test('hơn 8 thói quen: một cung và một chấm, không vẽ từng điểm', async ({ app: page }) => {
  await finishOnboarding(page);
  await switchTracker(page, 'Thói quen');
  for (let i = 1; i <= 9; i++) await addHabit(page, `Việc ${i}`);
  await expect(ring(page)).toHaveAttribute('data-mode', 'arc');
  await expect(ring(page)).toHaveAttribute('data-n', '9');
  await expect(ring(page).getByTestId('day-orbit-point')).toHaveCount(0);
  await expect(ring(page).getByTestId('day-orbit-arc')).toHaveCount(0);
  await expect(ring(page).getByTestId('day-orbit-dot')).toHaveCount(1);
  await row(page, 'Việc 3').getByTestId('habit-check').click();
  await row(page, 'Việc 7').getByTestId('habit-check').click();
  await expect(page.getByTestId('habit-today-count')).toHaveText('2/9');
  await expect(ring(page).getByTestId('day-orbit-arc')).toHaveCount(1);
  await expect(ring(page).getByTestId('day-orbit-dot')).toHaveAttribute('data-t', '0.222');
  await expect(sub(page)).toHaveText('Còn 7 thói quen · kế tiếp Việc 1');
});

test('Lịch và Thống kê Thói quen: câu trả lời nằm trong khối đầu (nhãn, một số 64, một câu)', async ({ app: page }) => {
  await threeHabits(page);
  await row(page, 'Đọc sách').getByTestId('habit-check').click();
  await expect(page.getByTestId('habit-today-count')).toHaveText('1/3');

  await nav(page).getByRole('button', { name: /^Lịch/ }).click();
  await expect(page.getByRole('heading', { name: 'Lịch', level: 1 })).toBeAttached();
  await expect(page.getByTestId('tab-band')).toContainText('Hôm nay đã xong');
  await expect(page.getByTestId('habit-day-count')).toHaveText('1/3');
  await expect(page.getByTestId('habit-day-count')).toHaveCSS('font-size', '64px');
  await expect(page.getByTestId('habit-day-sub')).toHaveText('Còn 2 thói quen');
  expect((await page.getByTestId('tab-band').boundingBox())!.height).toBeLessThanOrEqual(400);
  // Tháng đã qua, chưa chạm ngày nào: khối đầu nói số ngày đạt hết của tháng.
  await page.getByRole('button', { name: /^Chọn tháng/ }).click();
  await page.getByRole('dialog', { name: 'Chọn tháng' }).getByRole('button', { name: /^Tháng 11/ }).click();
  await expect(page.getByTestId('habit-day-count')).toHaveText('0');
  await expect(page.getByTestId('habit-day-sub')).toHaveText('Đạt hết mọi thói quen');
  // Ngày chưa có thói quen nào (thói quen tạo hôm nay).
  await page.getByTestId('habit-calendar').locator('[data-date="2026-11-27"]').click();
  await expect(page.getByTestId('tab-band')).toContainText('Ngày 27/11 đã xong');
  await expect(page.getByTestId('habit-day-count')).toHaveText('–');
  await expect(page.getByTestId('habit-day-sub')).toHaveText('Ngày này chưa có thói quen nào');

  await nav(page).getByRole('button', { name: /^Thống kê/ }).click();
  await expect(page.getByRole('heading', { name: 'Thống kê', level: 1 })).toBeAttached();
  await expect(page.getByTestId('habit-rate')).toHaveCSS('font-size', '64px');
  await expect(page.getByTestId('habit-perfect')).toHaveText(/^\d+ ngày đạt hết mọi thói quen$/);
  expect((await page.getByTestId('tab-band').boundingBox())!.height).toBeLessThanOrEqual(400);
});

test('màn trống chung: vòng chưa có chấm, một câu, một nút Đêm (Thói quen, Sức khỏe Hôm nay, Lịch, Tiến bộ)', async ({ app: page }) => {
  await finishOnboarding(page);
  await switchTracker(page, 'Thói quen');
  const empty = page.getByTestId('empty-orbit');
  await expect(empty).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Chưa có thói quen' })).toHaveCount(1);
  await expect(page.getByTestId('habit-today-count')).toHaveCount(0);
  await expect(page.getByTestId('day-orbit')).toHaveCount(0);
  await expect(empty.locator('path')).toHaveClass('orbit-draw');
  await expect(page.getByTestId('empty-action').getByRole('button')).toHaveCount(1);
  await expect(page.getByTestId('empty-action').getByRole('button')).toHaveClass(/\bink\b/);
  await page.getByTestId('empty-action').getByRole('button', { name: 'Thêm thói quen' }).click();
  await expect(page.getByRole('dialog', { name: 'Thói quen mới' })).toBeVisible();
  await page.reload();

  await openHealthEmpty(page);
  for (const tab of ['Hôm nay', 'Lịch', 'Tiến bộ'] as const) {
    await nav(page).getByRole('button', { name: new RegExp(`^${tab}`) }).click();
    await expect(page.getByTestId('empty-orbit')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Chưa có lịch tập' })).toHaveCount(1);
    await expect(page.getByTestId('empty-action').getByRole('button', { name: 'Tạo lịch với Claude' })).toBeVisible();
    await expect(page.getByTestId('health-week-bar')).toHaveCount(0);
  }
});

/** Sang Sức khỏe khi chưa có lịch (đã qua màn chào). */
async function openHealthEmpty(page: Page) {
  await switchTracker(page, 'Sức khỏe');
  await expect(page.getByRole('heading', { name: 'Chưa có lịch tập' })).toBeVisible();
}

test('Tổng quan: tên nhịp "Đúng quỹ đạo" đứng trước dòng dưới vòng; Thói quen không có tên nhịp', async ({ app: page }) => {
  await onboardWithPlan(page, { income: '6200' });
  await expect(page.getByTestId('overview-pace-word')).toHaveText('Đúng quỹ đạo');
  await expect(page.getByTestId('overview-sub')).toHaveText('Hôm nay còn tiêu được 180k–200k');
  await switchTracker(page, 'Thói quen');
  await expect(page.getByTestId('habit-today-scroll')).toBeVisible();
  await expect(page.getByTestId('overview-pace-word')).toHaveCount(0);
});

test('Sức khỏe Lịch có dữ liệu mẫu: không vàng trong vòng chu kỳ', async ({ app: page }) => {
  await openHealth(page, { demo: true, rest: true });
  await nav(page).getByRole('button', { name: /^Lịch/ }).click();
  const strokes = await page.getByTestId('cycle-orbit').locator('[stroke]').evaluateAll((els) => els.map((e) => e.getAttribute('stroke')));
  expect(strokes.some((s) => /vang|nang/.test(s ?? ''))).toBe(false);
});
