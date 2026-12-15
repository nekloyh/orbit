/**
 * Ghi buổi tập, chặng 1 (trang phác mục 1, 2, 3, 5): thêm, bớt hiệp ngay tại chỗ; dòng "9/18 hiệp · 21 phút" ở đầu màn; giờ nghỉ
 * riêng từng bài (−15, +15, bảng Giờ nghỉ nhớ cho bài); kỷ lục khi tích và bảng Xong buổi đọc như kết quả.
 * Dữ liệu mẫu `?suckhoe-demo=1`: buổi 5/18 là Buổi B, 6 bài, 17 hiệp. Đá đùi máy 3 × 30 kg (lần trước 15, 15, 15; nghỉ 75 giây),
 * Móc đùi máy ngồi 3 × 30 kg (lần trước 14, 13, 12), Hít đất là bài cuối (3 hiệp, nghỉ 60 giây).
 */
import { type Page, test as pwTest } from '@playwright/test';
import { NOW, asInstalledApp, expect, healthRows, openHealth, test } from './fixtures';

async function startSession(page: Page) {
  await page.getByTestId('health-start').click();
  const session = page.getByRole('region', { name: 'Đang tập' });
  await expect(session).toBeVisible();
  return session;
}

const tick = (page: Page, j: number) => page.getByTestId(`set-tick-${j}`);
const rows = (page: Page) => page.getByTestId('set-row');
const segs = (page: Page) => page.getByTestId('session-seg');
const subtitle = (page: Page) => page.getByTestId('session-subtitle');

type Saved = { id: string; exercises: { exercise: string; sets: { reps: number; load: number | null; done: boolean; extra?: boolean; entered?: boolean }[] }[] };
type Pref = { exercise: string; restSec?: number };

test('thêm, bớt hiệp: hiệp thêm chép số hàng trên, có vạch "Hiệp thêm", không vào số hiệp ở đầu màn; Bớt chỉ khi hàng cuối là hiệp thêm, bớt hiệp đã tích có Hoàn tác', async ({
  app: page,
}) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  await expect(page.getByTestId('exercise-name')).toHaveText('Đá đùi máy');
  // Chưa có hiệp thêm: chỉ có "+ Thêm hiệp"; hiệp đề bài không bớt được nên không có Bớt.
  await expect(page.getByTestId('set-add')).toBeVisible();
  await expect(page.getByTestId('set-remove')).toHaveCount(0);
  await expect(page.getByTestId('set-extra-divider')).toHaveCount(0);

  for (const j of [0, 1, 2]) await tick(page, j).click();
  await expect(subtitle(page)).toHaveText(/^3\/17 hiệp · /);
  await page.getByTestId('set-add').click();
  await expect(rows(page)).toHaveCount(4);
  await expect(page.getByTestId('set-extra-divider')).toHaveText('Hiệp thêm');
  // Hiệp mới chép mức và số lần của hàng trên, xám (số gợi ý), thành hiệp hiện tại có −/+; cột Lần trước để trống.
  await expect(page.getByTestId('set-load-3')).toHaveText('30 kg');
  await expect(page.getByTestId('set-reps-3')).toHaveText('15');
  await expect(page.getByTestId('set-reps-3')).toHaveAttribute('data-suggested', 'true');
  await expect(page.getByTestId('set-prev-3')).toHaveText('—');
  await expect(rows(page).nth(3)).toHaveAttribute('aria-current', 'step');
  await expect(page.getByTestId('set-plus-3')).toBeVisible();
  await expect(page.getByTestId('set-remove')).toBeVisible();
  // Hiệp thêm không vào tử số lẫn mẫu số; câu hỏi còn sức bám hiệp đề bài cuối.
  await expect(subtitle(page)).toHaveText(/^3\/17 hiệp · /);
  await expect(page.getByTestId('effort')).toContainText('Sau hiệp 3, còn sức mấy lần?');

  // Bớt một hiệp thêm chưa tích: bỏ luôn, không thông báo.
  await page.getByTestId('set-remove').click();
  await expect(rows(page)).toHaveCount(3);
  await expect(page.getByTestId('set-remove')).toHaveCount(0);
  await expect(page.getByTestId('toast')).toHaveCount(0);

  // Thêm, tích, rồi bớt: hiệp đã tích có "Đã bớt hiệp 4 · Hoàn tác".
  await page.getByTestId('set-add').click();
  await tick(page, 3).click();
  await expect(tick(page, 3)).toHaveAttribute('aria-checked', 'true');
  await expect(subtitle(page)).toHaveText(/^3\/17 hiệp · /);
  let [current] = await healthRows<Saved>(page, 'healthCurrent');
  expect(current.exercises.find((l) => l.exercise === 'da-dui-may')!.sets[3]).toEqual({ reps: 15, load: 30, done: true, extra: true });

  await page.getByTestId('set-remove').click();
  await expect(rows(page)).toHaveCount(3);
  const toast = page.getByTestId('toast');
  await expect(toast).toContainText('Đã bớt hiệp 4');
  await toast.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(rows(page)).toHaveCount(4);
  await expect(tick(page, 3)).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('toast')).toContainText('Đã hoàn tác');
  [current] = await healthRows<Saved>(page, 'healthCurrent');
  expect(current.exercises.find((l) => l.exercise === 'da-dui-may')!.sets).toHaveLength(4);
});

test('chạm số của hiệp thêm mở bảng "Hiệp 4" có Xóa hiệp này; số của hiệp đề bài chỉ để đọc', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  expect(await page.getByTestId('set-num-0').evaluate((el) => el.tagName)).toBe('SPAN');
  await page.getByTestId('set-add').click();
  await expect(page.getByTestId('set-num-3')).toHaveAttribute('aria-label', 'Hiệp 4, hiệp thêm. Chạm để xem tùy chọn');
  await page.getByTestId('set-num-3').click();
  const sheet = page.getByRole('dialog', { name: 'Hiệp 4' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId('set-summary')).toHaveText('Hiệp thêm · 30 kg × 15');
  await sheet.getByTestId('set-delete').click();
  await expect(sheet).toHaveCount(0);
  await expect(rows(page)).toHaveCount(3);
  // Hiệp chưa tích: xóa không cần Hoàn tác.
  await expect(page.getByTestId('toast')).toHaveCount(0);
});

test('bài cuối: tích hiệp cuối của buổi không đếm nghỉ, "+ Thêm hiệp" ngay sau đó thì viên nghỉ hiện lại; hiệp thêm chưa tích bị bỏ lúc lưu', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  await segs(page).nth(5).click();
  await expect(page.getByTestId('exercise-name')).toHaveText('Hít đất');
  for (const j of [0, 1]) {
    await tick(page, j).click();
    await expect(page.getByTestId('rest-pill')).toBeVisible();
    await page.getByTestId('rest-skip').click();
    await expect(page.getByTestId('rest-pill')).toHaveCount(0);
  }
  await tick(page, 2).click();
  await expect(tick(page, 2)).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('rest-pill')).toHaveCount(0);
  // Thêm hiệp là để tập tiếp: đếm nghỉ từ lúc tích hiệp 3 (đồng hồ của fixture đứng yên nên còn đủ 60 giây).
  await page.getByTestId('set-add').click();
  await expect(page.getByTestId('rest-time')).toHaveText(/^Nghỉ (1:00|0:59)$/);
  await expect(page.getByTestId('session-next')).toHaveText('Xong buổi');
  await page.getByTestId('session-next').click();
  const finish = page.getByRole('dialog', { name: 'Xong buổi tập' });
  await expect(finish.getByTestId('finish-summary')).toHaveAttribute('aria-label', /^1 bài · 3\/17 hiệp · \d+ phút$/);
  await finish.getByTestId('finish-save').click();
  await expect(page.getByRole('region', { name: 'Đang tập' })).toHaveCount(0);
  const saved = (await healthRows<Saved>(page, 'workouts')).find((s) => !s.id.startsWith('demo-'))!;
  const pushups = saved.exercises.find((l) => l.exercise === 'hit-dat')!;
  expect(pushups.sets).toHaveLength(3);
  expect(pushups.sets.some((s) => s.extra)).toBe(false);
});

test('giờ nghỉ: −15, +15 chỉ sửa lần này; chạm chữ giờ mở bảng Giờ nghỉ, chạm một mức là lưu, đóng và áp ngay; nhớ cho bài; "Về 1:15" quên số đã nhớ', async ({
  app: page,
}) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  await tick(page, 0).click();
  await expect(page.getByTestId('rest-time')).toHaveText(/^Nghỉ 1:1[45]$/);
  await page.getByTestId('rest-minus').click();
  await expect(page.getByTestId('rest-time')).toHaveText(/^Nghỉ (1:00|0:59)$/);
  await page.getByTestId('rest-plus').click();
  await page.getByTestId('rest-plus').click();
  await expect(page.getByTestId('rest-time')).toHaveText(/^Nghỉ 1:(30|29)$/);
  // Chạm nhanh lúc nghỉ không thành mặc định.
  expect((await healthRows<Pref>(page, 'exercisePrefs')).find((p) => p.exercise === 'da-dui-may')?.restSec).toBeUndefined();

  await page.getByTestId('rest-open').click();
  const sheet = page.getByRole('dialog', { name: 'Giờ nghỉ' });
  await expect(sheet.getByTestId('rest-sheet-value')).toHaveText('1:15');
  // Số bằng lịch: không có dòng "Lịch".
  await expect(sheet.getByTestId('rest-plan')).toHaveCount(0);
  await sheet.getByTestId('rest-preset-120').click();
  await expect(sheet).toHaveCount(0);
  // Áp ngay cho lần nghỉ đang chạy, tính từ lúc bắt đầu nghỉ.
  await expect(page.getByTestId('rest-time')).toHaveText(/^Nghỉ (2:00|1:59)$/);
  await expect.poll(async () => (await healthRows<Pref>(page, 'exercisePrefs')).find((p) => p.exercise === 'da-dui-may')?.restSec).toBe(120);

  // Hiệp sau đếm theo số đã nhớ.
  await page.getByTestId('rest-skip').click();
  await tick(page, 1).click();
  await expect(page.getByTestId('rest-time')).toHaveText(/^Nghỉ (2:00|1:59)$/);

  // Số khác lịch: cuối bảng có "Lịch: 1:15 · Về 1:15"; về lịch là quên số đã nhớ.
  await page.getByTestId('rest-open').click();
  await expect(sheet.getByTestId('rest-sheet-value')).toHaveText('2:00');
  await expect(sheet.getByTestId('rest-plan')).toContainText('Lịch: 1:15');
  await sheet.getByTestId('rest-plan-reset').click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('rest-time')).toHaveText(/^Nghỉ 1:1[45]$/);
  await expect.poll(async () => (await healthRows<Pref>(page, 'exercisePrefs')).find((p) => p.exercise === 'da-dui-may')?.restSec).toBeUndefined();

  // Không đang nghỉ: ⋯ → Giờ nghỉ; chỉnh bằng −/+ thì bấm Lưu.
  await page.getByTestId('rest-skip').click();
  await page.getByTestId('session-menu').click();
  await page.getByRole('dialog', { name: 'Bài này', exact: true }).getByTestId('menu-rest').click();
  await expect(sheet).toBeVisible();
  await sheet.getByTestId('rest-sheet-plus').click();
  await expect(sheet.getByTestId('rest-sheet-value')).toHaveText('1:30');
  await sheet.getByTestId('rest-save').click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(async () => (await healthRows<Pref>(page, 'exercisePrefs')).find((p) => p.exercise === 'da-dui-may')?.restSec).toBe(90);
  await tick(page, 2).click();
  await expect(page.getByTestId('rest-time')).toHaveText(/^Nghỉ 1:(30|29)$/);
});

// Đồng hồ giả của Playwright (install, pauseAt, runFor) như e2e/suc-khoe-loi.spec.ts: fixture `app` giữ giờ đứng yên.
async function clockPage(page: Page) {
  await asInstalledApp(page);
  await page.clock.install({ time: NOW });
  await openHealth(page, { demo: true });
}

pwTest('đầu màn: "0/17 hiệp · vừa bắt đầu", rồi số phút (không đếm giây), quá 3 giờ thì "từ 09:00"', async ({ page }) => {
  await clockPage(page);
  await startSession(page);
  await expect(page.getByTestId('session-title')).toHaveText('Bài 1/6');
  await expect(subtitle(page)).toHaveText('0/17 hiệp · vừa bắt đầu');
  await tick(page, 0).click();
  await expect(subtitle(page)).toHaveText('1/17 hiệp · vừa bắt đầu');
  await page.clock.fastForward('21:00');
  await expect(subtitle(page)).toHaveText('1/17 hiệp · 21 phút');
  await page.clock.fastForward('51:00');
  await expect(subtitle(page)).toHaveText('1/17 hiệp · 72 phút');
  // Quên bấm Xong, quay lại buổi tối: số phút không còn nghĩa, ghi giờ bắt đầu.
  await page.clock.fastForward('02:00:00');
  await expect(subtitle(page)).toHaveText('1/17 hiệp · từ 09:00');
});

pwTest('kỷ lục khi tích: nhãn "Kỷ lục" thay số lần trước; viên nghỉ báo "Kỷ lục mới" 4 giây, vùng đọc nhận một lần; mỗi bài báo một lần; bảng Xong buổi có dòng kỷ lục, ghi chú gập', async ({
  page,
}) => {
  await clockPage(page);
  await startSession(page);
  // Móc đùi máy ngồi: lần trước nhiều nhất 14 lần ở 30 kg. Hôm nay 15 lần ở 30 kg là kỷ lục số lần.
  await segs(page).nth(1).click();
  await expect(page.getByTestId('exercise-name')).toHaveText('Móc đùi máy ngồi');
  await page.getByTestId('set-plus-0').click();
  await expect(page.getByTestId('set-reps-0')).toHaveText('15');
  await tick(page, 0).click();
  await expect(page.getByTestId('rest-pill')).toBeVisible();
  const t = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(t + 500);

  await expect(page.getByTestId('set-prev-0')).toHaveText('Kỷ lục');
  await expect(page.getByTestId('set-prev-0')).toHaveAttribute('data-record', 'true');
  // Nhãn nằm gọn trong cột Lần trước (ở 375 px cột chỉ còn ~59 px), không chạm ô Mức.
  const label = (await page.getByTestId('set-prev-0').locator('span').boundingBox())!;
  const load = (await page.getByTestId('set-load-0').boundingBox())!;
  expect(label.x + label.width).toBeLessThanOrEqual(load.x);
  await expect(page.getByTestId('rest-record-text')).toHaveText('30 kg × 15');
  await expect(page.getByTestId('rest-live')).toHaveText('Kỷ lục mới: 30 kg × 15');
  // −15, +15, Bỏ qua đứng yên và vẫn bấm được.
  await expect(page.getByTestId('rest-minus')).toBeEnabled();
  await expect(page.getByTestId('rest-skip')).toBeVisible();

  await page.clock.runFor(4_500);
  await expect(page.getByTestId('rest-record')).toHaveCount(0);
  await expect(page.getByTestId('rest-time')).toBeVisible();
  await expect(page.getByTestId('rest-live')).toHaveText('');
  await page.clock.resume();

  // Hiệp sau hơn hiệp trước: nhãn dời xuống hiệp sau, viên nghỉ không báo lại.
  for (let k = 0; k < 3; k++) await page.getByTestId('set-plus-1').click();
  await expect(page.getByTestId('set-reps-1')).toHaveText('16');
  await tick(page, 1).click();
  await expect(page.getByTestId('set-prev-1')).toHaveText('Kỷ lục');
  await expect(page.getByTestId('set-prev-0')).toHaveText(/^30\s×\s14$/);
  await expect(page.getByTestId('rest-record')).toHaveCount(0);
  await expect(page.getByTestId('rest-live')).toHaveText('');
  // Bỏ tích: nhãn tính lại ngay.
  await tick(page, 1).click();
  await expect(page.getByTestId('set-prev-0')).toHaveText('Kỷ lục');
  await expect(page.getByTestId('set-prev-1')).toHaveText(/^30\s×\s13$/);

  // Xong buổi: ba con số, dòng kỷ lục kèm số cũ, ghi chú gập sau "+ Ghi chú".
  await segs(page).nth(5).click();
  await page.getByTestId('session-next').click();
  const finish = page.getByRole('dialog', { name: 'Xong buổi tập' });
  await expect(finish.getByTestId('finish-summary')).toHaveAttribute('aria-label', /^1 bài · 1\/17 hiệp · \d+ phút$/);
  await expect(finish.getByTestId('finish-record')).toHaveCount(1);
  await expect(finish.getByTestId('finish-record')).toContainText('Móc đùi máy ngồi 30 kg × 15');
  await expect(finish.getByTestId('finish-record')).toContainText('trước 14 lần');
  await expect(finish.getByTestId('finish-note')).toHaveCount(0);
  await finish.getByTestId('finish-note-open').click();
  await expect(finish.getByTestId('finish-note')).toBeFocused();
});
