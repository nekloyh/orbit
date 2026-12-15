/**
 * v0.17.1 tracker Sức khỏe: ba chỗ chưa có test giao diện. Đồng hồ nghỉ chạy tới 0 (v0.17.2: dải nhấp nháy rồi "Nghỉ quá"),
 * báo lỗi kho lưu trữ (bộ nhớ đầy, dữ liệu hỏng), "Xóa toàn bộ dữ liệu" dọn cả kho Sức khỏe lẫn cờ tracker. M-34: đồng hồ nghỉ
 * còn sau khi tải lại trang. M-32: kho ở IndexedDB (bộ nhớ đầy giả bằng cách cho IDBObjectStore.put/add ném lỗi; dòng hỏng
 * ghi thẳng vào bảng); chép từ localStorage cũ ở e2e/suc-khoe-chuyen.spec.ts.
 */
import { type Page, test as pwTest } from '@playwright/test';
import { type HealthTable, NOW, expect, healthRows, openHealth, setHealthRows, test } from './fixtures';

// Đồng hồ nghỉ so Date.now với giờ kết thúc: fixture `app` (setFixedTime) giữ giờ đứng yên nên không bao giờ hết giờ.
// Ở đây dùng đồng hồ giả của Playwright (install) rồi tự chạy tới (runFor). runFor chạy mọi hẹn giờ trong khoảng nó đi qua,
// nên mỗi pha (đếm, dải, "Nghỉ quá") được kiểm trong khoảng riêng của nó.
async function restPage(page: Page, reducedMotion: 'reduce' | 'no-preference' = 'no-preference') {
  await page.emulateMedia({ reducedMotion });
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
  await page.getByTestId('health-start').click();
  await expect(page.getByRole('region', { name: 'Đang tập' })).toBeVisible();
}

/** Tích hiệp j rồi dừng đồng hồ một giây sau đó, để từng bước chạy tay, không phụ thuộc máy nhanh hay chậm. */
async function tickAndPause(page: Page, j: number) {
  await page.getByTestId(`set-tick-${j}`).click();
  await expect(page.getByTestId('rest-pill')).toBeVisible();
  const t = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(t + 1000);
}

/** Số hoạt cảnh đang chạy trên dải "Hết giờ nghỉ" (nhấp nháy). */
const bandAnimations = (page: Page) =>
  page.getByTestId('rest-over').evaluate((el) => el.getAnimations().map((a) => a.effect?.getComputedTiming().iterations ?? 0));

pwTest('đồng hồ nghỉ chạy tới 0: dải "Hết giờ nghỉ" nhấp nháy 3 giây, rồi viên "Nghỉ quá" đếm tiếp tới khi sang bài', async ({ page }) => {
  await restPage(page);
  await tickAndPause(page, 0);
  await expect(page.getByTestId('rest-over')).toHaveCount(0);

  // Bài đầu của buổi B nghỉ 75 giây.
  await page.clock.runFor(30_000);
  await expect(page.getByTestId('rest-time')).toHaveText(/^Nghỉ 0:4[0-9]$/);
  await expect(page.getByTestId('rest-over')).toHaveCount(0);

  // Tới giây 76: đã quá 75 giây nghỉ nhưng dải chưa lặng (giây 78). Chạy quá đà thì cả hai cùng xảy ra.
  await page.clock.runFor(45_000);
  const band = page.getByTestId('rest-over');
  await expect(band).toBeVisible();
  await expect(band).toHaveText('Hết giờ nghỉ');
  await expect(page.getByTestId('rest-pill')).toHaveCount(0);
  await expect(page.getByTestId('rest-overtime')).toHaveCount(0);
  // Nhấp nháy đúng 3 nhịp (đổi độ đậm nhạt), có hồi kết.
  expect(await bandAnimations(page)).toEqual([3]);

  await page.clock.runFor(1_000);
  await expect(band).toBeVisible();

  // Giây 79,5: dải đã lặng thành viên nhạt đếm giờ nghỉ quá (tính từ giờ kết thúc), không biến mất.
  await page.clock.runFor(2_500);
  await expect(band).toHaveCount(0);
  const pill = page.getByTestId('rest-overtime');
  await expect(pill).toBeVisible();
  await expect(pill).toHaveText(/^Nghỉ quá 0:0[45]$/);
  await expect(page.getByTestId('rest-pill')).toHaveCount(0);

  await page.clock.runFor(10_000);
  await expect(pill).toHaveText(/^Nghỉ quá 0:1[45]$/);
  await page.clock.runFor(60_000);
  await expect(pill).toHaveText(/^Nghỉ quá 1:1[45]$/);

  // Sang bài thì viên ẩn.
  await page.getByTestId('session-next').click();
  await expect(page.getByTestId('session-title')).toHaveText('Bài 2/6');
  await expect(pill).toHaveCount(0);
  await page.clock.runFor(5_000);
  await expect(page.getByTestId('rest-overtime')).toHaveCount(0);
  await expect(page.getByTestId('rest-over')).toHaveCount(0);
});

pwTest('"Nghỉ quá" tắt khi tích hiệp kế (đếm nghỉ mới) hoặc khi chạm vào viên; Giảm chuyển động thì dải đứng yên', async ({ page }) => {
  await restPage(page, 'reduce');
  await tickAndPause(page, 0);
  await page.clock.runFor(76_000);
  await expect(page.getByTestId('rest-over')).toBeVisible();
  expect(await bandAnimations(page)).toEqual([]);
  await page.clock.runFor(4_000);
  await expect(page.getByTestId('rest-overtime')).toBeVisible();

  // Tích hiệp 2: đếm nghỉ mới thay viên "Nghỉ quá".
  await page.getByTestId('set-tick-1').click();
  await expect(page.getByTestId('rest-overtime')).toHaveCount(0);
  await expect(page.getByTestId('rest-time')).toHaveText(/^Nghỉ 1:1[45]$/);

  // Hết giờ lần nữa, rồi chạm viên để ẩn.
  await page.clock.runFor(76_000);
  await expect(page.getByTestId('rest-over')).toBeVisible();
  await page.clock.runFor(4_000);
  await page.getByTestId('rest-overtime').click();
  await expect(page.getByTestId('rest-overtime')).toHaveCount(0);
  await expect(page.getByTestId('rest-pill')).toHaveCount(0);
  await page.clock.runFor(5_000);
  await expect(page.getByTestId('rest-overtime')).toHaveCount(0);
});

/**
 * Tải lại trang (như iOS tắt app web chạy nền rồi mở lại), rồi mở lại màn Đang tập bằng "Tiếp tục buổi". App khởi động và mở
 * trang cần hẹn giờ, nên cho giờ chạy lại suốt lúc đó; `awayMs`: nhảy giờ tới chừng ấy trong lúc còn ở Hôm nay (màn Đang tập
 * chưa mở, đồng hồ nghỉ không chạy). Mở xong thì dừng giờ một giây sau, để từng bước sau đó chạy tay.
 */
async function reloadAndOpen(page: Page, awayMs = 0) {
  await page.reload();
  await page.clock.resume();
  await expect(page.getByTestId('health-start')).toHaveText('Tiếp tục buổi');
  if (awayMs) await page.clock.fastForward(awayMs);
  await page.getByTestId('health-start').click();
  await expect(page.getByRole('region', { name: 'Đang tập' })).toBeVisible();
  const t = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(t + 1000);
}

/** Số giây trên viên nghỉ ("Nghỉ 0:44" → 44). */
async function restSeconds(page: Page): Promise<number> {
  const m = /^Nghỉ (\d+):(\d{2})$/.exec(await page.getByTestId('rest-time').innerText());
  expect(m).not.toBeNull();
  return Number(m![1]) * 60 + Number(m![2]);
}

pwTest('tải lại trang giữa giờ nghỉ: đồng hồ đếm tiếp; tải lại khi đã hết giờ: thẳng viên "Nghỉ quá", không dải (M-34)', async ({ page }) => {
  await restPage(page);
  await tickAndPause(page, 0);
  // Bài đầu của buổi B nghỉ 75 giây; 30 giây sau trang bị tắt (iOS chuyển sang nghe nhạc) rồi mở lại.
  await page.clock.runFor(30_000);
  await expect(page.getByTestId('rest-time')).toHaveText(/^Nghỉ 0:4[0-9]$/);
  await reloadAndOpen(page);
  // Đếm tiếp từ giờ kết thúc đã nhớ: không bắt đầu lại từ 1:15, không mất (lúc tải lại giờ vẫn chạy vài giây).
  await expect(page.getByTestId('rest-pill')).toBeVisible();
  const left = await restSeconds(page);
  expect(left).toBeGreaterThanOrEqual(30);
  expect(left).toBeLessThanOrEqual(44);
  await page.clock.runFor(10_000);
  // Lần đọc đầu có thể sớm hơn lần vẽ của nhịp vừa qua một giây.
  await expect.poll(async () => left - (await restSeconds(page))).toBeGreaterThanOrEqual(10);
  expect(left - (await restSeconds(page))).toBeLessThanOrEqual(11);

  // Tải lại lần nữa; giờ nghỉ hết trong lúc còn ở Hôm nay (đi vắng thêm 60 giây), rồi mới mở lại màn Đang tập.
  await reloadAndOpen(page, 60_000);
  const pill = page.getByTestId('rest-overtime');
  await expect(pill).toBeVisible();
  await expect(pill).toHaveText(/^Nghỉ quá 0:[2-5][0-9]$/);
  // Người dùng vừa đi vắng: không dải nhấp nháy, không đọc "Hết giờ nghỉ".
  await expect(page.getByTestId('rest-over')).toHaveCount(0);
  await expect(page.getByTestId('rest-pill')).toHaveCount(0);
  await expect(page.getByTestId('rest-live')).toHaveText('');
  await page.clock.runFor(3_000);
  await expect(page.getByTestId('rest-over')).toHaveCount(0);
  await expect(pill).toBeVisible();

  // Chạm viên để ẩn: tải lại sau đó không còn gì.
  await pill.click();
  await expect(pill).toHaveCount(0);
  await reloadAndOpen(page);
  await expect(page.getByTestId('rest-overtime')).toHaveCount(0);
  await expect(page.getByTestId('rest-pill')).toHaveCount(0);
});

/** Từ đây mọi lần ghi vào IndexedDB (put, add) báo hết chỗ (QuotaExceededError), như iPhone hết dung lượng. */
async function fillDisk(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { realIdb?: [typeof IDBObjectStore.prototype.put, typeof IDBObjectStore.prototype.add] };
    w.realIdb ??= [IDBObjectStore.prototype.put, IDBObjectStore.prototype.add];
    const full = () => {
      throw new DOMException('đầy', 'QuotaExceededError');
    };
    IDBObjectStore.prototype.put = full;
    IDBObjectStore.prototype.add = full;
  });
}

async function freeDisk(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { realIdb: [typeof IDBObjectStore.prototype.put, typeof IDBObjectStore.prototype.add] };
    [IDBObjectStore.prototype.put, IDBObjectStore.prototype.add] = w.realIdb;
  });
}

test('bộ nhớ trình duyệt đầy: lần ghi hỏng và hiện lời báo "Bộ nhớ của trình duyệt đã đầy"', async ({ app: page }) => {
  await openHealth(page);
  await expect(page.getByTestId('health-storage-error')).toHaveCount(0);
  await fillDisk(page);
  await page.getByTestId('fab-health').click();
  const sheet = page.getByRole('dialog', { name: 'Ghi nhanh' });
  await sheet.getByLabel('Cân nặng (kg)').fill('72,5');
  await sheet.getByTestId('health-kg-save').click();
  // Không có toast "Đã ghi": dữ liệu không được báo là đã lưu khi chưa lưu.
  await expect(page.getByTestId('toast')).not.toContainText('Đã ghi 72,5 kg');
  await expect(page.getByTestId('health-storage-error')).toContainText('Bộ nhớ của trình duyệt đã đầy');
  expect(await healthRows(page, 'bodyMetrics')).toEqual([]);
  // Hết đầy: ghi lại được, lời báo hết.
  await freeDisk(page);
  // Bảng Ghi nhanh còn mở (chưa lưu được thì giữ màn); đã đóng thì mở lại.
  if (!(await sheet.isVisible())) await page.getByTestId('fab-health').click();
  await sheet.getByLabel('Cân nặng (kg)').fill('72,5');
  await sheet.getByTestId('health-kg-save').click();
  await expect(page.getByTestId('toast')).toContainText('Đã ghi 72,5 kg');
  await expect(page.getByTestId('health-storage-error')).toHaveCount(0);
  expect((await healthRows(page, 'bodyMetrics')).map((m) => m.kg)).toEqual([72.5]);
});

test('bộ nhớ đầy lúc tích một hiệp: báo chưa lưu, hiệp không hiện là đã tích, không đếm nghỉ; hết đầy thì tích lại được, đếm nghỉ, còn sau khi tải lại', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await page.getByTestId('health-start').click();
  await expect(page.getByRole('region', { name: 'Đang tập' })).toBeVisible();
  const before = await healthRows(page, 'healthCurrent');
  await fillDisk(page);
  await page.getByTestId('set-tick-0').click();
  await expect(page.getByTestId('toast')).toContainText('Chưa lưu được. Thử lại.');
  await expect(page.getByTestId('set-tick-0')).toHaveAttribute('aria-checked', 'false');
  // Hiệp chưa lưu thì không đếm nghỉ cho nó.
  await expect(page.getByTestId('rest-pill')).toHaveCount(0);
  expect(await healthRows(page, 'healthCurrent')).toEqual(before);

  await freeDisk(page);
  await page.getByTestId('set-tick-0').click();
  await expect(page.getByTestId('set-tick-0')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('rest-pill')).toBeVisible();
  await page.reload();
  await page.getByTestId('health-start').click();
  await expect(page.getByTestId('set-tick-0')).toHaveAttribute('aria-checked', 'true');
});

test('dòng hỏng trong bảng buổi tập: bỏ dòng đó, báo lời, giữ chuỗi gốc ở healthBroken; các buổi khác còn', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await expect(page.getByTestId('health-storage-error')).toHaveCount(0);
  const rows = await healthRows<Record<string, unknown>>(page, 'workouts');
  const bad = { ...rows[0], id: 'hong', date: 'hôm qua' };
  await setHealthRows(page, 'workouts', [...rows, bad]);
  await expect(page.getByTestId('health-day-name')).toBeVisible();
  const notice = page.getByTestId('health-storage-error');
  await expect(notice).toHaveText('Một phần dữ liệu Sức khỏe đọc không được nên đã bỏ qua.');
  expect(await healthRows(page, 'workouts')).toEqual(rows);
  const kept = await healthRows<{ key: string; raw: string }>(page, 'healthBroken');
  expect(kept.map((b) => b.key)).toEqual(['workouts/hong']);
  expect(JSON.parse(kept[0].raw)).toEqual(bad);
  // Đã dọn: mở lần sau không còn báo, bản gốc vẫn giữ.
  await page.reload();
  await expect(page.getByTestId('health-day-name')).toBeVisible();
  await expect(notice).toHaveCount(0);
  expect(await healthRows(page, 'healthBroken')).toHaveLength(1);
});

test('"Xóa toàn bộ dữ liệu" xóa cả kho Sức khỏe và lựa chọn tracker, app về màn chào', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  const tables: HealthTable[] = ['healthPlans', 'workouts', 'healthCurrent', 'bodyMetrics', 'exercisePrefs', 'healthBroken'];
  const counts = async () => Promise.all(tables.map(async (t) => (await healthRows(page, t)).length));
  expect((await counts()).slice(0, 2)).toEqual([1, 4]);
  const keys = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('orbit.health')));

  await page.getByRole('button', { name: 'Tài khoản và cài đặt' }).click();
  await page.getByRole('button', { name: /Xóa toàn bộ dữ liệu/ }).click();
  await page.getByLabel('Gõ “xóa dữ liệu” để xác nhận').fill('xóa dữ liệu');
  await page.getByTestId('wipe-confirm').click();
  await expect(page.getByTestId('onboarding-step')).toBeVisible();

  expect(await keys()).toEqual([]);
  expect(await counts()).toEqual([0, 0, 0, 0, 0, 0]);
  // Mở lại app: không còn Sức khỏe, vào Tài chính như người mới.
  await page.reload();
  await expect(page.getByTestId('onboarding-step')).toBeVisible();
  await expect(page.getByTestId('health-day-name')).toHaveCount(0);
  expect(await counts()).toEqual([0, 0, 0, 0, 0, 0]);
});

