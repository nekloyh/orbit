/** v0.17 tracker Sức khỏe (D-120): màn Đang tập, mỗi bài một màn. Dữ liệu mẫu `?suckhoe-demo=1` (buổi 5/18 = Buổi B, 6 bài, 17 hiệp). */
import type { Locator, Page } from '@playwright/test';
import { expect, openHealth, test } from './fixtures';

/** Bắt đầu buổi từ Hôm nay, trả về trang Đang tập. */
async function startSession(page: Page) {
  await page.getByTestId('health-start').click();
  const session = page.getByRole('region', { name: 'Đang tập' });
  await expect(session).toBeVisible();
  return session;
}

const tick = (page: Page, j: number) => page.getByTestId(`set-tick-${j}`);
const title = (page: Page) => page.getByTestId('session-title');
const name = (page: Page) => page.getByTestId('exercise-name');
const next = (page: Page) => page.getByTestId('session-next');
const segs = (page: Page) => page.getByTestId('session-seg');
const menu = (page: Page) => page.getByRole('dialog', { name: 'Bài này' });

/** Sửa lịch đã gieo thành 5 bài × 3 hiệp (bỏ Hít đất, Cuốn tay trước cáp 2 → 3 hiệp) rồi tải lại: đúng ca "5 × 3" của mục tiêu 22 chạm. */
async function makeFiveByThree(page: Page) {
  await page.evaluate(() => {
    const key = 'orbit.health.plans';
    const env = JSON.parse(localStorage.getItem(key) ?? 'null') as { v: number; data: { plan: { days: { id: string; items: { exercise: string; sets: number }[] }[] } }[] };
    const b = env.data[0].plan.days.find((d) => d.id === 'B')!;
    b.items = b.items.filter((it) => it.exercise !== 'hit-dat');
    for (const it of b.items) it.sets = 3;
    localStorage.setItem(key, JSON.stringify(env));
  });
  await page.reload();
  await expect(page.getByTestId('health-summary')).toHaveText(/^5 bài/);
}

test('5 bài × 3 hiệp theo đề bài: từ "Bắt đầu buổi" tới buổi đã lưu trong 22 chạm', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await makeFiveByThree(page);
  let taps = 0;
  const tap = async (l: Locator) => {
    await l.click();
    taps += 1;
  };

  await tap(page.getByTestId('health-start'));
  await expect(title(page)).toHaveText('Bài 1/5');
  for (let i = 1; i <= 5; i++) {
    await expect(title(page)).toHaveText(`Bài ${i}/5`);
    for (let j = 0; j < 3; j++) {
      await tap(tick(page, j));
      await expect(tick(page, j)).toHaveAttribute('aria-checked', 'true');
    }
    await tap(next(page));
    if (i === 5) await expect(page.getByRole('dialog', { name: 'Xong buổi tập' })).toBeVisible();
  }
  const finish = page.getByRole('dialog', { name: 'Xong buổi tập' });
  await expect(page.getByTestId('finish-summary')).toHaveText(/^5 bài · 15\/15 hiệp · \d+ phút$/);
  await tap(finish.getByTestId('finish-save'));

  await expect(page.getByRole('region', { name: 'Đang tập' })).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã lưu buổi tập');
  expect(taps).toBeLessThanOrEqual(22);
  expect(taps).toBe(22);
  // Lưu xong, Hôm nay báo đã tập (v0.17.2) thay vì mời tập buổi kế tiếp.
  await expect(page.getByTestId('health-status')).toHaveText('Đã xong');
  await expect(page.getByTestId('health-start')).toHaveCount(0);
});

test('mỗi hiệp một cú chạm khi số đề bài đúng: 6 bài × 17 hiệp của buổi B không tốn chạm nào ngoài ✓, Bài tiếp, Xong, Lưu', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  let taps = 0;
  const tap = async (l: Locator) => {
    await l.click();
    taps += 1;
  };
  await tap(page.getByTestId('health-start'));
  const sets = [3, 3, 3, 3, 2, 3];
  for (let i = 0; i < sets.length; i++) {
    await expect(title(page)).toHaveText(`Bài ${i + 1}/6`);
    for (let j = 0; j < sets[i]; j++) await tap(tick(page, j));
    await tap(next(page));
  }
  await tap(page.getByTestId('finish-save'));
  await expect(page.getByRole('region', { name: 'Đang tập' })).toHaveCount(0);
  // 1 (bắt đầu) + 17 hiệp + 6 (5 Bài tiếp + Xong buổi) + 1 (Lưu).
  expect(taps).toBe(25);
});

test('màn đầu tiên: hình qua <img>, ý hướng dẫn, số chỉnh máy, lý do giữ mức, cột Lần trước, hiệp hiện tại', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  await expect(title(page)).toHaveText('Bài 1/6');
  await expect(segs(page)).toHaveCount(6);
  await expect(segs(page).first()).toHaveAttribute('data-state', 'hiện tại');
  await expect(segs(page).nth(1)).toHaveAttribute('data-state', 'chưa');
  await expect(name(page)).toHaveText('Đá đùi máy');
  await expect(page.getByTestId('exercise-art').locator('img')).toHaveAttribute('src', /^data:image\/svg\+xml/);
  await expect(page.getByTestId('exercise-cues')).toHaveText('Duỗi chậm, siết đùi trước · Hạ xuống có kiểm soát');
  await expect(page.getByTestId('exercise-setup')).toContainText('Máy: tựa lưng 4 · đệm đùi 2');
  await expect(page.getByTestId('session-reason')).toHaveText('Giữ 30 kg: bước 5 kg là bước lớn, cần đủ đỉnh hai buổi liền');
  await expect(page.getByTestId('set-row')).toHaveCount(3);
  // Lần trước viết gọn mức × lần (khoảng trắng hẹp không ngắt).
  await expect(page.getByTestId('set-prev-0')).toHaveText(/^30\s×\s15$/);
  await expect(page.getByTestId('set-load-0')).toHaveText('30 kg');
  await expect(page.getByTestId('set-reps-0')).toHaveText('15');
  await expect(page.getByTestId('set-row').first()).toHaveAttribute('aria-current', 'step');
  // Bài có tạ đầu tiên của vùng gối: một dòng khởi động (mức × 0,5, làm tròn tới bước 5 kg). Chỉ để hiện.
  await expect(page.getByTestId('exercise-warmup')).toHaveText('Khởi động: 1 hiệp 15 kg × 10');
  // Chỉ hiệp hiện tại có − và +.
  await expect(page.getByTestId('set-minus-0')).toBeVisible();
  await expect(page.getByTestId('set-plus-0')).toBeVisible();
  await expect(page.getByTestId('set-plus-1')).toHaveCount(0);
  await expect(next(page)).toHaveText('Bài tiếp: Móc đùi máy ngồi');
  // Bài sau cùng vùng gối: không có dòng khởi động.
  await segs(page).nth(1).click();
  await expect(name(page)).toHaveText('Móc đùi máy ngồi');
  await expect(page.getByTestId('exercise-warmup')).toHaveCount(0);
  await segs(page).first().click();
  // Bài thân người (Hít đất): không có cột Mức. Chưa tích hiệp cuối thì chưa có câu "Còn sức mấy lần?".
  await segs(page).nth(5).click();
  await expect(name(page)).toHaveText('Hít đất');
  await expect(page.getByTestId('set-load-0')).toHaveCount(0);
  await expect(page.getByTestId('effort')).toHaveCount(0);
  await expect(next(page)).toHaveText('Xong buổi');
});

test('sửa mức tạ (nhận dấu phẩy) và số lần của một hiệp rồi tích; tích lần nữa thì bỏ tích', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);

  await page.getByTestId('set-load-0').click();
  const load = page.getByRole('dialog', { name: 'Mức tạ · hiệp 1' });
  await expect(load.getByTestId('value-input')).toHaveValue('30');
  await load.getByTestId('value-plus').click();
  await expect(load.getByTestId('value-input')).toHaveValue('35');
  await load.getByTestId('value-input').fill('37,5');
  await load.getByTestId('value-done').click();
  await expect(load).toHaveCount(0);
  await expect(page.getByTestId('set-load-0')).toHaveText('37,5 kg');
  // Hiệp sau chưa tích còn cùng mức cũ thì đổi theo, nhưng vẫn là số gợi ý (xám); hiệp vừa sửa thành số đã ghi.
  await expect(page.getByTestId('set-load-1')).toHaveText('37,5 kg');
  await expect(page.getByTestId('set-load-2')).toHaveText('37,5 kg');
  await expect(page.getByTestId('set-load-0')).not.toHaveAttribute('data-suggested');
  await expect(page.getByTestId('set-load-1')).toHaveAttribute('data-suggested', 'true');

  await page.getByTestId('set-reps-0').click();
  const reps = page.getByRole('dialog', { name: 'Số lần · hiệp 1' });
  await reps.getByTestId('value-minus').click();
  await reps.getByTestId('value-minus').click();
  await expect(reps.getByTestId('value-input')).toHaveValue('13');
  await reps.getByTestId('value-done').click();
  await expect(page.getByTestId('set-reps-0')).toHaveText('13');
  // Số lần chỉ đổi đúng hiệp đó.
  await expect(page.getByTestId('set-reps-1')).toHaveText('15');

  await tick(page, 0).click();
  await expect(tick(page, 0)).toHaveAttribute('aria-checked', 'true');
  // Hiệp hiện tại chuyển xuống hiệp 2.
  await expect(page.getByTestId('set-row').nth(1)).toHaveAttribute('aria-current', 'step');
  await tick(page, 0).click();
  await expect(tick(page, 0)).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('set-row').first()).toHaveAttribute('aria-current', 'step');
  // Số đã sửa còn nguyên sau khi bỏ tích.
  await expect(page.getByTestId('set-load-0')).toHaveText('37,5 kg');
  await expect(page.getByTestId('set-reps-0')).toHaveText('13');
});

test('đồng hồ nghỉ: hiện sau khi tích, +30 giây, Bỏ qua; "Còn sức mấy lần?" sau hiệp cuối, chạm lần nữa thì bỏ chọn', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  await expect(page.getByTestId('rest-pill')).toHaveCount(0);
  await tick(page, 0).click();
  // Đề bài đầu tiên nghỉ 75 giây. Đồng hồ test đứng yên nên chữ ổn định; chừa một giây phòng khi giờ nhích.
  await expect(page.getByTestId('rest-time')).toHaveText(/^Nghỉ 1:1[45]$/);
  await page.getByTestId('rest-add').click();
  await expect(page.getByTestId('rest-time')).toHaveText(/^Nghỉ 1:4[45]$/);
  await page.getByTestId('rest-skip').click();
  await expect(page.getByTestId('rest-pill')).toHaveCount(0);

  await expect(page.getByTestId('effort')).toHaveCount(0);
  await tick(page, 1).click();
  await expect(page.getByTestId('effort')).toHaveCount(0);
  await tick(page, 2).click();
  const effort = page.getByTestId('effort');
  await expect(effort).toContainText('Còn sức mấy lần?');
  const one = effort.getByRole('button', { name: '1–2' });
  await one.click();
  await expect(one).toHaveAttribute('aria-pressed', 'true');
  await effort.getByRole('button', { name: '3+' }).click();
  await expect(one).toHaveAttribute('aria-pressed', 'false');
  await expect(effort.getByRole('button', { name: '3+' })).toHaveAttribute('aria-pressed', 'true');
  await effort.getByRole('button', { name: '3+' }).click();
  await expect(effort.getByRole('button', { name: '3+' })).toHaveAttribute('aria-pressed', 'false');
  // Bỏ tích hiệp cuối thì câu hỏi biến mất.
  await tick(page, 2).click();
  await expect(effort).toHaveCount(0);
});

test('đóng giữa chừng: buổi còn đang tập, tải lại trang vẫn tiếp tục đúng bài và các dấu tích', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  for (const j of [0, 1, 2]) await tick(page, j).click();
  await next(page).click();
  await expect(title(page)).toHaveText('Bài 2/6');
  await tick(page, 0).click();

  await page.getByRole('button', { name: 'Quay lại' }).click();
  await expect(page.getByRole('region', { name: 'Đang tập' })).toHaveCount(0);
  await expect(page.getByTestId('health-start')).toHaveText('Tiếp tục buổi');

  await page.reload();
  await expect(page.getByTestId('health-start')).toHaveText('Tiếp tục buổi');
  await page.getByTestId('health-start').click();
  // Bài 1 đã xong; bài 2 còn dở nên mở thẳng bài 2 với hiệp 1 đã tích.
  await expect(title(page)).toHaveText('Bài 2/6');
  await expect(name(page)).toHaveText('Móc đùi máy ngồi');
  await expect(tick(page, 0)).toHaveAttribute('aria-checked', 'true');
  await expect(tick(page, 1)).toHaveAttribute('aria-checked', 'false');
  await expect(segs(page).first()).toHaveAttribute('data-state', 'xong');
  await expect(segs(page).nth(1)).toHaveAttribute('data-state', 'hiện tại');
  // Chạm đoạn tiến độ nhảy tới bài đó; bài 1 còn nguyên ba dấu tích.
  await segs(page).first().click();
  await expect(title(page)).toHaveText('Bài 1/6');
  for (const j of [0, 1, 2]) await expect(tick(page, j)).toHaveAttribute('aria-checked', 'true');
});

test('"Máy đang bận": bài xuống cuối buổi, bài sau lên thay; bài cuối thì không dời được', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  await expect(name(page)).toHaveText('Đá đùi máy');
  await page.getByTestId('session-menu').click();
  await expect(menu(page).getByTestId('menu-later')).toBeEnabled();
  await menu(page).getByTestId('menu-later').click();
  await expect(menu(page)).toHaveCount(0);
  await expect(title(page)).toHaveText('Bài 1/6');
  await expect(name(page)).toHaveText('Móc đùi máy ngồi');
  await expect(next(page)).toHaveText('Bài tiếp: Đẩy vai máy');
  await segs(page).nth(5).click();
  await expect(name(page)).toHaveText('Đá đùi máy');
  // Đề bài đi theo bài: vẫn là 3 hiệp 30 kg và lý do giữ mức (bước lớn).
  await expect(page.getByTestId('set-load-0')).toHaveText('30 kg');
  await expect(page.getByTestId('session-reason')).toHaveText('Giữ 30 kg: bước 5 kg là bước lớn, cần đủ đỉnh hai buổi liền');
  await page.getByTestId('session-menu').click();
  await expect(menu(page).getByTestId('menu-later')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);

  // Thứ tự mới được giữ sau khi tải lại.
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await page.reload();
  await page.getByTestId('health-start').click();
  await expect(name(page)).toHaveText('Móc đùi máy ngồi');
});

test('đổi bài thay thế: chỉ khi chưa tích hiệp nào, ghi lý do máy bận, giữ sau khi tải lại', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  await page.getByTestId('session-menu').click();
  await menu(page).getByTestId('menu-swap').click();
  const options = page.getByRole('dialog', { name: 'Đổi bài thay thế' }).getByTestId('swap-option');
  await expect(options).toHaveCount(1);
  await expect(options.first()).toContainText('Đạp đùi máy');
  await options.first().click();
  await expect(name(page)).toHaveText('Đạp đùi máy');
  await expect(page.getByTestId('session-reason')).toHaveText('Đổi từ "Đá đùi máy": máy bận');
  await expect(page.getByTestId('set-row')).toHaveCount(3);

  // Tích một hiệp thì hết đường đổi: mục vẫn còn, mờ đi, kèm lý do.
  await tick(page, 0).click();
  await page.getByTestId('session-menu').click();
  await expect(menu(page).getByTestId('menu-skip')).toBeVisible();
  await expect(menu(page).getByTestId('menu-swap')).toBeDisabled();
  await expect(menu(page).getByTestId('menu-swap')).toContainText('Đã tích 1 hiệp');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Quay lại' }).click();
  await page.reload();
  // Hôm nay liệt kê đúng buổi đang tập dở: bài đã đổi và số hiệp đã tích, không phải bài theo lịch.
  const first = page.getByTestId('health-target').first();
  await expect(first).toContainText('Đạp đùi máy');
  await expect(first).toContainText('1/3 hiệp');
  await expect(first.getByTestId('health-reason')).toHaveText('Đổi từ "Đá đùi máy": máy bận');
  await page.getByTestId('health-start').click();
  await expect(name(page)).toHaveText('Đạp đùi máy');
  await expect(tick(page, 0)).toHaveAttribute('aria-checked', 'true');
});

test('không đổi được bài thay thế: mục vẫn hiện, mờ đi, nói vì sao (bài thay thế đã có trong buổi, lịch không có)', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  // Móc đùi đổi sang Đạp đùi máy: bài thay thế duy nhất của Đá đùi máy đã có trong buổi.
  await segs(page).nth(1).click();
  await page.getByTestId('session-menu').click();
  await menu(page).getByTestId('menu-swap').click();
  const options = page.getByRole('dialog', { name: 'Đổi bài thay thế' }).getByTestId('swap-option');
  await expect(options.first()).toContainText('Đạp đùi máy');
  await options.first().click();
  await expect(name(page)).toHaveText('Đạp đùi máy');
  await segs(page).first().click();
  await expect(name(page)).toHaveText('Đá đùi máy');
  await page.getByTestId('session-menu').click();
  const swap = menu(page).getByTestId('menu-swap');
  await expect(swap).toBeDisabled();
  await expect(swap).toContainText('Đổi bài thay thế');
  await expect(swap).toContainText('Đạp đùi máy đã có trong buổi');
  await page.keyboard.press('Escape');

  // Lịch không ghi bài thay thế nào cho Đẩy vai máy.
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await page.evaluate(() => {
    const key = 'orbit.health.plans';
    const env = JSON.parse(localStorage.getItem(key) ?? 'null') as { v: number; data: { plan: { exercises: { id: string; alternatives: string[] }[] } }[] };
    env.data[0].plan.exercises.find((e) => e.id === 'day-vai-may')!.alternatives = [];
    localStorage.setItem(key, JSON.stringify(env));
  });
  await page.reload();
  await page.getByTestId('health-start').click();
  await segs(page).nth(2).click();
  await expect(name(page)).toHaveText('Đẩy vai máy');
  await page.getByTestId('session-menu').click();
  await expect(menu(page).getByTestId('menu-swap')).toBeDisabled();
  await expect(menu(page).getByTestId('menu-swap')).toContainText('Lịch không có bài thay thế');
});

test('số điền sẵn từ lần trước, xám tới khi ghi: giống lần trước 1 chạm (✓), hơn một lần 2 chạm (+, ✓); −/+ chỉ ở hiệp hiện tại', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  // Móc đùi máy ngồi: lần trước 14, 13, 12 lần ở 30 kg; hôm nay giữ 30 kg nên điền đúng các số đó.
  await segs(page).nth(1).click();
  await expect(name(page)).toHaveText('Móc đùi máy ngồi');
  for (const [j, n] of [[0, '14'], [1, '13'], [2, '12']] as const) {
    await expect(page.getByTestId(`set-reps-${j}`)).toHaveText(n);
    await expect(page.getByTestId(`set-reps-${j}`)).toHaveAttribute('data-suggested', 'true');
    await expect(page.getByTestId(`set-load-${j}`)).toHaveAttribute('data-suggested', 'true');
  }

  // Hiệp 1 hơn lần trước một lần: + rồi ✓ (2 chạm). Chạm + thì số thành số đã ghi.
  await page.getByTestId('set-plus-0').click();
  await expect(page.getByTestId('set-reps-0')).toHaveText('15');
  await expect(page.getByTestId('set-reps-0')).not.toHaveAttribute('data-suggested');
  await expect(page.getByTestId('set-reps-1')).toHaveAttribute('data-suggested', 'true');
  await tick(page, 0).click();
  // −/+ sang hiệp 2 (hiệp hiện tại mới).
  await expect(page.getByTestId('set-plus-0')).toHaveCount(0);
  await expect(page.getByTestId('set-plus-1')).toBeVisible();
  // Hiệp 2 giống lần trước: chỉ ✓ (1 chạm). Số xám được ghi đúng như đang hiện, rồi thành đen.
  await tick(page, 1).click();
  await expect(page.getByTestId('set-reps-1')).not.toHaveAttribute('data-suggested');
  // Hiệp 3 kém lần trước một lần: − rồi ✓.
  await page.getByTestId('set-minus-2').click();
  await expect(page.getByTestId('set-reps-2')).toHaveText('11');
  await tick(page, 2).click();

  const saved = await page.evaluate(() => {
    const env = JSON.parse(localStorage.getItem('orbit.health.current') ?? 'null') as { data: { exercises: { exercise: string; sets: { reps: number; load: number; done: boolean; entered?: boolean }[] }[] } };
    return env.data.exercises.find((l) => l.exercise === 'moc-dui-may')!.sets;
  });
  expect(saved).toEqual([
    { reps: 15, load: 30, done: true, entered: true },
    { reps: 13, load: 30, done: true },
    { reps: 11, load: 30, done: true, entered: true },
  ]);

  // Chạm số ở giữa vẫn mở bảng chỉnh số cho thay đổi lớn; bỏ tích hiệp 3 thì −/+ quay lại hiệp đó.
  await tick(page, 2).click();
  await page.getByTestId('set-reps-2').click();
  const sheet = page.getByRole('dialog', { name: 'Số lần · hiệp 3' });
  await expect(sheet.getByTestId('value-input')).toHaveValue('11');
  await sheet.getByTestId('value-input').fill('20');
  await sheet.getByTestId('value-done').click();
  await expect(page.getByTestId('set-reps-2')).toHaveText('20');
  await page.getByTestId('set-minus-2').click();
  await expect(page.getByTestId('set-reps-2')).toHaveText('19');

  // Tải lại: số và trạng thái đã ghi còn nguyên.
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await page.reload();
  await page.getByTestId('health-start').click();
  await segs(page).nth(1).click();
  await expect(page.getByTestId('set-reps-0')).toHaveText('15');
  await expect(page.getByTestId('set-reps-1')).toHaveText('13');
  await expect(page.getByTestId('set-reps-2')).toHaveText('19');
  await expect(page.getByTestId('set-reps-2')).not.toHaveAttribute('data-suggested');
});

test('bỏ bài với lý do Đau: sang bài kế, bài đã bỏ ghi rõ và làm lại được', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  await page.getByTestId('session-menu').click();
  await menu(page).getByTestId('menu-skip').click();
  await page.getByRole('dialog', { name: 'Bỏ bài này vì sao?' }).getByTestId('skip-pain').click();
  await expect(title(page)).toHaveText('Bài 2/6');
  await expect(segs(page).first()).toHaveAttribute('data-state', 'bỏ');

  await segs(page).first().click();
  await expect(page.getByTestId('exercise-skipped')).toContainText('Đã bỏ bài này vì đau');
  await expect(page.getByTestId('set-table')).toHaveCount(0);
  await page.getByTestId('unskip').click();
  await expect(page.getByTestId('set-table')).toBeVisible();
  await expect(segs(page).first()).toHaveAttribute('data-state', 'hiện tại');

  // Lý do khác.
  await page.getByTestId('session-menu').click();
  await menu(page).getByTestId('menu-skip').click();
  await page.getByTestId('skip-other').click();
  await expect(title(page)).toHaveText('Bài 2/6');
  await expect(segs(page).first()).toHaveAttribute('data-state', 'bỏ');
});

test('số chỉnh máy: sửa từ màn tập, nhớ cho lần sau', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  await expect(page.getByTestId('exercise-setup')).toContainText('Máy: tựa lưng 4 · đệm đùi 2');
  await page.getByTestId('setup-edit').click();
  const sheet = page.getByRole('dialog', { name: 'Chỉnh máy' });
  await expect(sheet.getByLabel('Tựa lưng')).toHaveValue('4');
  await sheet.getByLabel('Tựa lưng').fill('6');
  await sheet.getByLabel('Đệm đùi').fill('');
  await sheet.getByTestId('setup-save').click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('exercise-setup')).toContainText('Máy: tựa lưng 6');
  await expect(page.getByTestId('exercise-setup')).not.toContainText('đệm đùi');
  // Bài chưa có số nào: "chưa ghi số chỉnh · ghi".
  await segs(page).nth(2).click();
  await expect(name(page)).toHaveText('Đẩy vai máy');
  await expect(page.getByTestId('exercise-setup')).toContainText('Máy: chưa ghi số chỉnh');
  await expect(page.getByTestId('setup-edit')).toHaveText('ghi');
});

test('xong buổi có ghi chú: dòng tóm tắt, lưu, Hôm nay chuyển sang buổi 6/18', async ({ app: page }, testInfo) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  for (const j of [0, 1, 2]) await tick(page, j).click();
  await tick(page, 0).click();
  await tick(page, 0).click();
  await segs(page).nth(5).click();
  await expect(next(page)).toHaveText('Xong buổi');
  await next(page).click();
  const sheet = page.getByRole('dialog', { name: 'Xong buổi tập' });
  // Chỉ bài 1 có hiệp tích: "1 bài", như dòng của buổi này ở tab Lịch sau khi lưu.
  await expect(page.getByTestId('finish-summary')).toHaveText(/^1 bài · 3\/17 hiệp · \d+ phút$/);
  await sheet.getByTestId('finish-note').fill('Vai hơi mỏi, máy đạp đùi bận');
  // Ghi chú đã gõ: đóng nhầm (Quay lại của Android) thì hỏi, Tiếp tục sửa giữ chữ.
  // Nút Quay lại chỉ có trên Android (D-75); iPhone thì bỏ bước này.
  if (testInfo.project.name === 'galaxy-s9plus') {
    await page.goBack();
    const ask = page.getByRole('dialog', { name: 'Bỏ thay đổi?' });
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: 'Tiếp tục sửa' }).click();
  }
  await expect(sheet.getByTestId('finish-note')).toHaveValue('Vai hơi mỏi, máy đạp đùi bận');
  await sheet.getByTestId('finish-save').click();

  await expect(page.getByRole('region', { name: 'Đang tập' })).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã lưu buổi tập');
  await expect(page.getByTestId('health-status')).toHaveText('Đã xong');
  // "Tập sớm" mở buổi kế tiếp: buổi 6/18, Buổi C.
  await page.getByTestId('health-early').click();
  await expect(page.getByTestId('health-today-line')).toContainText('buổi 6/18');
  await expect(page.getByTestId('health-day-name')).toHaveText('Buổi C');
  await expect(page.getByTestId('health-start')).toHaveText('Bắt đầu buổi');
  const saved = await page.evaluate(() => localStorage.getItem('orbit.health.sessions') ?? '');
  expect(saved).toContain('Vai hơi mỏi, máy đạp đùi bận');
  expect(await page.evaluate(() => localStorage.getItem('orbit.health.current'))).toMatch(/null/);
});

test('Xong buổi khi chưa tích hiệp nào hỏi bỏ buổi; Bỏ cả buổi trong menu có xác nhận', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  await segs(page).nth(5).click();
  await next(page).click();
  const ask = page.getByRole('dialog', { name: 'Chưa tích hiệp nào. Bỏ buổi này?' });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Tiếp tục tập' }).click();
  await expect(ask).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Đang tập' })).toBeVisible();
  await next(page).click();
  await ask.getByTestId('discard-confirm').click();
  await expect(page.getByRole('region', { name: 'Đang tập' })).toHaveCount(0);
  await expect(page.getByTestId('health-start')).toHaveText('Bắt đầu buổi');
  await expect(page.getByTestId('health-today-line')).toContainText('buổi 5/18');

  // Bỏ cả buổi từ menu ⋯: hỏi lại, "Tiếp tục tập" thì giữ buổi.
  await startSession(page);
  await tick(page, 0).click();
  await page.getByTestId('session-menu').click();
  await menu(page).getByTestId('menu-discard').click();
  const confirm = page.getByRole('dialog', { name: 'Bỏ cả buổi?' });
  await confirm.getByTestId('discard-keep').click();
  await expect(confirm).toHaveCount(0);
  await expect(tick(page, 0)).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('session-menu').click();
  await menu(page).getByTestId('menu-discard').click();
  await page.getByRole('dialog', { name: 'Bỏ cả buổi?' }).getByTestId('discard-confirm').click();
  await expect(page.getByRole('region', { name: 'Đang tập' })).toHaveCount(0);
  await expect(page.getByTestId('health-start')).toHaveText('Bắt đầu buổi');
  await expect(page.getByTestId('health-today-line')).toContainText('buổi 5/18');
});

test('buổi không còn đang tập (đã xóa lịch) thì báo và cho đóng, không sập', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  // Mô phỏng cửa sổ khác bỏ buổi: xóa khóa buổi đang tập và báo cho kho đọc lại.
  await page.evaluate(() => {
    localStorage.removeItem('orbit.health.current');
    window.dispatchEvent(new StorageEvent('storage', { key: 'orbit.health.current' }));
  });
  await expect(page.getByRole('heading', { name: 'Buổi này không còn đang tập' })).toBeVisible();
  await page.getByRole('button', { name: 'Đóng' }).click();
  await expect(page.getByRole('region', { name: 'Đang tập' })).toHaveCount(0);
});
