/**
 * D-129: hàng đầu chung của mọi tab ở cả ba tracker. Ba vòng nhỏ đổi tracker một chạm và cho liếc hai tracker kia (cung, chấm
 * báo), nút tài khoản mở Cài đặt một chạm từ mọi tab; Tổng quan chưa có kế hoạch thì số chính không đỏ.
 */
import type { Page } from '@playwright/test';
import { back, expect, fab, finishOnboarding, onboardWithPlan, openHealth, openTab, record, switchTracker, test, trackerRing, trackerRings } from './fixtures';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Điều hướng chính' });

async function addHabit(page: Page, name: string) {
  await page.getByTestId('fab-habit').click();
  const sheet = page.getByRole('dialog', { name: 'Thói quen mới' });
  await sheet.getByLabel('Tên thói quen').fill(name);
  await sheet.getByTestId('habit-save').click();
  await expect(sheet).toHaveCount(0);
}

test('một chạm sang tracker khác từ mỗi tracker; tên tracker mới hiện rồi tan, trình đọc màn hình nghe "Đã chuyển sang …"', async ({ app: page }) => {
  await finishOnboarding(page);
  const rings = trackerRings(page);
  await expect(rings).toHaveAccessibleName('Đổi tracker, đang chọn Tài chính');
  // Rãnh 128 × 40, mỗi vòng có vùng chạm 44 × 44; vòng đang mở là núm có aria-current.
  const box = (await rings.boundingBox())!;
  expect([Math.round(box.width), Math.round(box.height)]).toEqual([128, 40]);
  for (const name of ['Tài chính', 'Thói quen', 'Sức khỏe'] as const) {
    const b = (await trackerRing(page, name).boundingBox())!;
    expect([Math.round(b.width), Math.round(b.height)]).toEqual([44, 44]);
  }
  await expect(trackerRing(page, 'Tài chính')).toHaveAttribute('aria-current', 'true');
  await expect(trackerRing(page, 'Thói quen')).not.toHaveAttribute('aria-current', /./);

  // Tài chính → Thói quen: một chạm.
  await openTab(page, 'Ngân sách');
  await trackerRing(page, 'Thói quen').click();
  await expect(page.getByTestId('habit-shell')).toBeVisible();
  await expect(rings).toHaveAccessibleName('Đổi tracker, đang chọn Thói quen');
  const name = page.getByTestId('tracker-name');
  await expect(name).toHaveText('Thói quen');
  await expect(name).toHaveAttribute('data-shown', 'true');
  await expect(name).toHaveCSS('opacity', '1');
  await expect(page.getByTestId('tracker-announce')).toHaveText('Đã chuyển sang Thói quen');
  // 1,2 giây rồi tan (không còn hiện, không bắt chạm).
  await expect(name).not.toHaveAttribute('data-shown', /./, { timeout: 3_000 });
  await expect(name).toHaveCSS('opacity', '0');

  // Thói quen → Sức khỏe.
  await trackerRing(page, 'Sức khỏe').click();
  await expect(page.getByRole('heading', { name: 'Chưa có lịch tập' })).toBeVisible();
  await expect(rings).toHaveAccessibleName('Đổi tracker, đang chọn Sức khỏe');
  await expect(page.getByTestId('tracker-announce')).toHaveText('Đã chuyển sang Sức khỏe');

  // Sức khỏe → Tài chính: vào Tổng quan, không về tab Ngân sách đã xem trước đó.
  await trackerRing(page, 'Tài chính').click();
  await expect(fab(page)).toBeVisible();
  await expect(nav(page).getByRole('button', { name: /^Tổng quan/ })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('tracker-announce')).toHaveText('Đã chuyển sang Tài chính');

  // Ba đường còn lại, dùng hàm chung của bộ test.
  await switchTracker(page, 'Sức khỏe');
  await expect(page.getByTestId('health-shell')).toBeVisible();
  await switchTracker(page, 'Thói quen');
  await expect(page.getByTestId('habit-shell')).toBeVisible();
  await switchTracker(page, 'Tài chính');
  await expect(fab(page)).toBeVisible();

  // Chạm vòng của tracker đang mở: không làm gì.
  await trackerRing(page, 'Tài chính').click();
  await expect(rings).toHaveAccessibleName('Đổi tracker, đang chọn Tài chính');

  // Bàn phím: Tab tới vòng, Enter là đổi.
  await trackerRing(page, 'Thói quen').focus();
  await page.keyboard.press('Enter');
  await expect(rings).toHaveAccessibleName('Đổi tracker, đang chọn Thói quen');
});

test('Giảm chuyển động: tên tracker hiện và tắt ngay, không mờ dần', async ({ app: page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await finishOnboarding(page);
  await trackerRing(page, 'Thói quen').click();
  const name = page.getByTestId('tracker-name');
  await expect(name).toHaveAttribute('data-shown', 'true');
  expect(await name.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s');
});

test('chấm báo: Thói quen còn việc thì hiện ở các tracker khác, tích đủ thì tắt; tracker đang mở không có chấm', async ({ app: page }) => {
  await finishOnboarding(page);
  const habits = trackerRing(page, 'Thói quen');
  // Chưa có thói quen nào (vỏ app tính lúc rảnh, không mở Thói quen): vòng trống, không chấm.
  await expect(habits).toHaveAccessibleName('Thói quen: hôm nay không có việc');
  await expect(habits.getByTestId('tracker-alert')).toHaveCount(0);

  await switchTracker(page, 'Thói quen');
  await addHabit(page, 'Đọc sách');
  await addHabit(page, 'Đi bộ');
  await expect(habits).toHaveAccessibleName('Thói quen: 0 trên 2, còn việc hôm nay');
  await expect(habits.getByTestId('tracker-alert')).toHaveCount(0); // đang mở
  await expect(habits.getByTestId('tracker-ring')).toHaveAttribute('data-tone', 'habit');

  await switchTracker(page, 'Tài chính');
  await expect(habits).toHaveAccessibleName('Thói quen: 0 trên 2, còn việc hôm nay');
  await expect(habits.getByTestId('tracker-alert')).toHaveCount(1);
  await expect(habits.getByTestId('tracker-ring')).toHaveAttribute('data-tone', 'closed');
  // Ở mọi tab của tracker đang mở.
  await openTab(page, 'Thống kê');
  await expect(habits.getByTestId('tracker-alert')).toHaveCount(1);

  await switchTracker(page, 'Thói quen');
  const row = (n: string) => page.getByTestId('habit-row').filter({ hasText: n }).getByTestId('habit-check');
  await row('Đọc sách').click();
  await expect(habits).toHaveAccessibleName('Thói quen: 1 trên 2, còn việc hôm nay');
  await row('Đi bộ').click();
  await expect(habits).toHaveAccessibleName('Thói quen: 2 trên 2, đủ vòng hôm nay');
  await expect(habits.getByTestId('tracker-ring')).toHaveAttribute('data-tone', 'done');

  await switchTracker(page, 'Sức khỏe');
  await expect(habits).toHaveAccessibleName('Thói quen: 2 trên 2, đủ vòng hôm nay');
  await expect(habits.getByTestId('tracker-alert')).toHaveCount(0);
});

test('chấm báo: Sức khỏe chỉ khi hôm nay có buổi chưa tập; Tài chính khi tiêu nhanh hơn ngày, đúng cả khi mở thẳng tracker khác', async ({ app: page }) => {
  // Lịch mẫu: 4/18 buổi, thứ Ba 1/12 là ngày nghỉ.
  await openHealth(page, { demo: true, rest: true });
  const health = trackerRing(page, 'Sức khỏe');
  await switchTracker(page, 'Tài chính');
  await expect(health).toHaveAccessibleName('Sức khỏe: 4 trên 18 buổi');
  await expect(health.getByTestId('tracker-alert')).toHaveCount(0);
  await expect(health.getByTestId('tracker-ring')).toHaveAttribute('data-arc', '22');

  // "Tập sớm": hôm nay thành ngày có buổi tập.
  await switchTracker(page, 'Sức khỏe');
  await page.getByTestId('health-early').click();
  await expect(page.getByTestId('health-day-name')).toHaveText('Buổi B');
  await switchTracker(page, 'Thói quen');
  await expect(health).toHaveAccessibleName('Sức khỏe: 4 trên 18 buổi, hôm nay có buổi tập');
  await expect(health.getByTestId('tracker-alert')).toHaveCount(1);

  // Tài chính: chưa có kế hoạch thì vòng trống, không chấm.
  const finance = trackerRing(page, 'Tài chính');
  await expect(finance).toHaveAccessibleName('Tài chính: chưa có kế hoạch tháng');
  await expect(finance.getByTestId('tracker-alert')).toHaveCount(0);
});

test('chấm báo Tài chính: tiêu nhanh hơn ngày; mở app thẳng vào Thói quen vẫn tính đúng; số của hôm qua coi như trống', async ({ app: page }) => {
  // Để tiêu 6,2tr (200k/ngày); 1/12 tháng mới qua 3%, tiêu 500k là 8%: nhanh hơn ngày.
  await onboardWithPlan(page, { income: '6200' });
  await record(page, '500', 'Ăn uống');
  await switchTracker(page, 'Thói quen');
  const finance = trackerRing(page, 'Tài chính');
  await expect(finance).toHaveAccessibleName('Tài chính: đã tiêu 8% tiền để tiêu tháng này, đang tiêu nhanh hơn ngày');
  await expect(finance.getByTestId('tracker-alert')).toHaveCount(1);

  // Mở lại app ở Thói quen, không còn dòng đã lưu: Tài chính tự tính lại dù không mở.
  await page.evaluate(() => localStorage.removeItem('orbit.status.finance'));
  await page.reload();
  await expect(page.getByTestId('habit-shell')).toBeVisible();
  await expect(finance.getByTestId('tracker-alert')).toHaveCount(1);

  // Dòng của ngày khác (hôm qua) không được vẽ thành số của hôm nay: coi như thiếu, vỏ app tính lại từ dữ liệu (chưa có lịch).
  await page.evaluate(() => localStorage.setItem('orbit.status.health', JSON.stringify({ v: 1, day: '2026-11-30', share: 0.5, count: [9, 18], alert: 'session' })));
  await page.reload();
  const health = trackerRing(page, 'Sức khỏe');
  await expect(health).toHaveAccessibleName('Sức khỏe: chưa có lịch tập');
  await expect(health.getByTestId('tracker-alert')).toHaveCount(0);
  await expect(health.getByTestId('tracker-ring')).toHaveAttribute('data-arc', '0');
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem('orbit.status.health')))!)).toMatchObject({ day: '2026-12-01', count: [0, 0] });
});

test('mở app ở Tài chính: vòng Thói quen và Sức khỏe có cung và chấm báo mà không mở hai tracker đó, không tải màn nào của chúng', async ({
  app: page,
}) => {
  // Dữ liệu: lịch mẫu 4/18 buổi và "Tập sớm" (hôm nay có Buổi B); hai thói quen, một đã tích.
  await openHealth(page, { demo: true });
  await switchTracker(page, 'Thói quen');
  await addHabit(page, 'Đọc sách');
  await addHabit(page, 'Đi bộ');
  await page.getByTestId('habit-row').filter({ hasText: 'Đọc sách' }).getByTestId('habit-check').click();
  await expect(trackerRing(page, 'Thói quen')).toHaveAccessibleName('Thói quen: 1 trên 2, còn việc hôm nay');
  await switchTracker(page, 'Tài chính');
  // Mở lại app (ở Tài chính) mà không còn dòng nào của hai tracker kia, như máy mở app ngày mới.
  await page.evaluate(() => ['orbit.status.habits', 'orbit.status.health'].forEach((k) => localStorage.removeItem(k)));
  // Tên các file JS trang xin trong lần mở này (page.clock giả cả `performance`, nên không đọc được Resource Timing).
  const scripts: string[] = [];
  page.on('request', (r) => {
    const name = new URL(r.url()).pathname.split('/').pop() ?? '';
    if (name.endsWith('.js')) scripts.push(name);
  });
  await page.reload();
  await expect(fab(page)).toBeVisible();

  const habits = trackerRing(page, 'Thói quen');
  const health = trackerRing(page, 'Sức khỏe');
  await expect(habits).toHaveAccessibleName('Thói quen: 1 trên 2, còn việc hôm nay');
  await expect(habits.getByTestId('tracker-ring')).toHaveAttribute('data-arc', '50');
  await expect(habits.getByTestId('tracker-ring')).toHaveAttribute('data-tone', 'closed');
  await expect(habits.getByTestId('tracker-alert')).toHaveCount(1);
  await expect(health).toHaveAccessibleName('Sức khỏe: 4 trên 18 buổi, hôm nay có buổi tập');
  await expect(health.getByTestId('tracker-ring')).toHaveAttribute('data-arc', '22');
  await expect(health.getByTestId('tracker-alert')).toHaveCount(1);
  // Chấm báo màu Sao Hỏa viền kem (D-129: cham-bao chỉ đạt 2,04:1 trên rãnh).
  await expect(habits.getByTestId('tracker-alert')).toHaveAttribute('fill', 'var(--color-vuot)');

  // Lần mở này không tải màn nào của Thói quen, Sức khỏe: chỉ gói tính lúc rảnh.
  await expect(page.getByTestId('habit-shell')).toHaveCount(0);
  await expect(page.getByTestId('health-shell')).toHaveCount(0);
  expect(scripts.some((n) => /^statusRefresh-.*\.js$/.test(n))).toBe(true);
  expect(scripts.filter((n) => /^(HabitShell|HealthShell)-.*\.js$/.test(n))).toEqual([]);

  // Tích tiếp ở Thói quen thì dòng do tracker ghi thay dòng tính lúc rảnh; về Tài chính, chấm báo tắt.
  await switchTracker(page, 'Thói quen');
  await page.getByTestId('habit-row').filter({ hasText: 'Đi bộ' }).getByTestId('habit-check').click();
  await switchTracker(page, 'Tài chính');
  await expect(habits).toHaveAccessibleName('Thói quen: 2 trên 2, đủ vòng hôm nay');
  await expect(habits.getByTestId('tracker-alert')).toHaveCount(0);
});

test('Cài đặt một chạm từ mọi tab của cả ba tracker', async ({ app: page }) => {
  await finishOnboarding(page);
  const tabs = {
    'Tài chính': ['Tổng quan', 'Giao dịch', 'Thống kê', 'Ngân sách'],
    'Thói quen': ['Hôm nay', 'Lịch', 'Thống kê', 'Thói quen'],
    'Sức khỏe': ['Hôm nay', 'Lịch', 'Tiến bộ', 'Kế hoạch'],
  } as const;
  for (const tracker of ['Tài chính', 'Thói quen', 'Sức khỏe'] as const) {
    await switchTracker(page, tracker);
    for (const tab of tabs[tracker]) {
      await nav(page).getByRole('button', { name: new RegExp(`^${tab}`) }).click();
      await expect(trackerRings(page)).toHaveAccessibleName(`Đổi tracker, đang chọn ${tracker}`);
      await page.getByRole('button', { name: 'Tài khoản và cài đặt' }).click();
      const settings = page.getByRole('region', { name: 'Cài đặt' });
      await expect(settings, `${tracker} · ${tab}`).toBeVisible();
      await back(page);
      await expect(settings).toHaveCount(0);
    }
  }
});

test('Tổng quan chưa có kế hoạch: số chính không đỏ dù chi nhiều hơn thu, câu dưới nói chưa có kế hoạch', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '300', 'Ăn uống');
  const left = page.getByTestId('overview-left');
  await expect(left).toHaveText('−300.000');
  await expect(left).toHaveCSS('color', 'rgb(23, 23, 43)');
  await expect(page.getByTestId('overview-sub')).toHaveText('Chưa có kế hoạch tháng');
});

test('Tổng quan có kế hoạch mà chi vượt: số chính vẫn đỏ', async ({ app: page }) => {
  await onboardWithPlan(page, { income: '200' });
  await record(page, '300', 'Ăn uống');
  const left = page.getByTestId('overview-left');
  await expect(left).toHaveText('100.000');
  await expect(left).toHaveCSS('color', 'rgb(179, 48, 41)');
  await expect(page.getByTestId('overview-scroll').getByText('Chi vượt kế hoạch', { exact: true })).toBeVisible();
});
