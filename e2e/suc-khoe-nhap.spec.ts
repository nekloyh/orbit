/**
 * v0.17 tracker Sức khỏe (D-120): tab Kế hoạch và trang Nhập lịch tập. Dán lịch của Claude (mẫu ở bench/suc-khoe/mau), lỗi theo
 * tên buổi và bài, lịch bị cắt giữa chừng, so với lịch đang dùng, chọn file, xem các buổi, chép nhật ký, xóa lịch.
 * Chỉ chạy trên Chromium: quyền đọc/ghi bộ nhớ tạm do Playwright cấp chỉ có ở đó.
 */
import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { expect, openHealth, test } from './fixtures';

test.skip(({ browserName }) => browserName !== 'chromium', 'quyền bộ nhớ tạm chỉ cấp được trên Chromium');

const mau = (name: string): string => readFileSync(new URL(`../bench/suc-khoe/mau/${name}`, import.meta.url), 'utf8');

/** Cấp quyền bộ nhớ tạm, onboarding, sang Sức khỏe (chưa có lịch; `demo`: lịch mẫu 1a, 4 buổi đã tập). */
async function openEmpty(page: Page) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openHealth(page);
}

async function openDemo(page: Page) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openHealth(page, { demo: true });
}

const setClip = (page: Page, text: string) => page.evaluate((t) => navigator.clipboard.writeText(t), text);
const getClip = (page: Page) => page.evaluate(() => navigator.clipboard.readText());
const tabKeHoach = (page: Page) => page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name: 'Kế hoạch' });
const importText = (page: Page) => page.getByTestId('health-import-text');
const useButton = (page: Page) => page.getByTestId('health-import-use');

async function openImportFromKeHoach(page: Page) {
  await tabKeHoach(page).click();
  await page.getByTestId('health-import-new').click();
  await expect(importText(page)).toBeVisible();
}

test('nhập lịch đầu tiên trong 5 chạm: Tạo lịch → Chép lời nhắc → Nhập lịch Claude gửi → Dán → Dùng lịch này', async ({ app: page }) => {
  await openEmpty(page);
  let taps = 0;
  const tap = async (target: Locator) => {
    await target.click();
    taps++;
  };

  await tap(page.getByRole('button', { name: 'Tạo lịch với Claude' }));
  await tap(page.getByTestId('health-copy-prompt'));
  await expect(page.getByTestId('health-copy-prompt')).toHaveText('Đã chép');
  // Việc ngoài app (không tính chạm): dán lời nhắc vào Claude, trả lời, chép câu trả lời của Claude.
  await setClip(page, mau('1a.txt'));
  await tap(page.getByTestId('health-open-import'));
  await tap(page.getByTestId('health-import-paste'));
  await expect(page.getByTestId('health-import-title')).toHaveText('Toàn thân 3 buổi, chủ yếu trên máy');
  await tap(useButton(page));

  await expect(page.getByTestId('health-day-name')).toHaveText('Buổi A');
  await expect(page.getByTestId('health-today-line')).toContainText('buổi 1/18');
  expect(taps).toBe(5);
});

test('Chép lời nhắc: chữ chép có orbit.workout và id kho, nút đổi thành Đã chép 2 giây; bộ nhớ tạm từ chối thì hiện bảng chữ đã chọn', async ({ app: page }) => {
  await openEmpty(page);
  await page.getByRole('button', { name: 'Tạo lịch với Claude' }).click();
  const button = page.getByTestId('health-copy-prompt');
  await expect(button).toHaveText('Chép lời nhắc');
  await button.click();
  await expect(button).toHaveText('Đã chép');
  const prompt = await getClip(page);
  expect(prompt).toContain('orbit.workout');
  expect(prompt).toContain('dap-dui-may');
  await expect(button).toHaveText('Chép lời nhắc', { timeout: 5000 });

  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('bị từ chối'));
  });
  await button.click();
  const sheet = page.getByRole('dialog', { name: 'Chép lời nhắc' });
  await expect(sheet).toContainText('Giữ vào chữ để chép');
  const area = sheet.getByTestId('health-copy-fallback');
  await expect(area).toHaveAttribute('readonly', '');
  await expect(area).toHaveValue(prompt);
  await expect(area).toBeFocused();
  await expect(button).toHaveText('Chép lời nhắc');
});

test('lịch thiếu số lần: lỗi nêu buổi và bài, Chép lỗi cho Claude đưa danh sách đánh số lên bộ nhớ tạm, nút Dùng bị khóa', async ({ app: page }) => {
  await openEmpty(page);
  await page.getByRole('button', { name: 'Tạo lịch với Claude' }).click();
  await page.getByTestId('health-open-import').click();
  expect(mau('1a.txt')).toContain('"reps": [10, 12], ');
  // Gõ (không dán): bộ đọc chạy sau 250 ms.
  await importText(page).fill(mau('1a.txt').replace('"reps": [10, 12], ', ''));

  const card = page.getByTestId('health-import-problem');
  await expect(card).toContainText('Chưa nhập được: 1 chỗ cần Claude sửa');
  const issue = page.getByTestId('health-import-issue');
  await expect(issue).toHaveCount(1);
  await expect(issue).toContainText('Buổi A, bài 1 "Đạp đùi máy"');
  await expect(card).not.toContainText('JSON');
  // Trên màn hình: chữ thường, không tên trường tiếng Anh; lời chép cho Claude giữ tên trường để Claude sửa đúng chỗ.
  await expect(issue).toContainText('thiếu số lần hoặc số giây');
  await expect(card).not.toContainText('(reps)');
  await expect(useButton(page)).toBeDisabled();
  await expect(useButton(page)).toHaveText('Chưa nhập được');

  await page.getByTestId('health-import-copy-fix').click();
  await expect(page.getByTestId('health-import-copy-fix')).toHaveText('Đã chép');
  expect(await getClip(page)).toMatch(/\n1\. Buổi A, bài 1 "Đạp đùi máy": thiếu số lần \(reps\) hoặc số giây \(sec\)/);

  // Sửa xong (dán bản đúng) thì thẻ lỗi biến mất và nút Dùng mở.
  await setClip(page, mau('1a.txt'));
  await page.getByTestId('health-import-paste').click();
  await expect(card).toHaveCount(0);
  await expect(useButton(page)).toBeEnabled();
});

test('lịch bị cắt giữa chừng: nói rõ, Dán nối thêm nối phần sau vào cuối rồi xem trước đọc được', async ({ app: page }) => {
  await openEmpty(page);
  await page.getByRole('button', { name: 'Tạo lịch với Claude' }).click();
  await page.getByTestId('health-open-import').click();
  await setClip(page, mau('3b-phan-1.txt'));
  await page.getByTestId('health-import-paste').click();

  const card = page.getByTestId('health-import-problem');
  await expect(card).toContainText('Lịch bị cắt giữa chừng');
  await expect(card).toContainText('Nhắn Claude chữ “tiếp”, rồi dán phần sau vào cuối ô trên');
  await expect(page.getByTestId('health-import-paste')).toHaveText('Dán nối thêm');
  await expect(useButton(page)).toBeDisabled();
  const first = await importText(page).inputValue();

  await setClip(page, mau('3b-phan-2.txt'));
  await page.getByTestId('health-import-paste').click();
  await expect(page.getByTestId('health-import-preview')).toBeVisible();
  await expect(page.getByTestId('health-import-title')).toHaveText('Tăng cơ 5 buổi trên máy, nương vai trái');
  await expect(page.getByTestId('health-import-preview')).toContainText('6 tuần · 30 buổi · bắt đầu 14/12');
  await expect(page.getByTestId('health-import-preview')).toContainText('T2 · T3 · T4 · T5 · T6');
  await expect(page.getByTestId('health-import-caution')).toContainText('Lịch do Claude soạn, chưa qua chuyên gia.');
  await expect(page.getByTestId('health-plan-day')).toHaveCount(5);
  await expect(page.getByTestId('health-import-paste')).toHaveText('Dán');
  // Phần đầu còn nguyên, phần sau được nối vào cuối (không thay).
  expect((await importText(page).inputValue()).startsWith(first.trimEnd())).toBe(true);
  await expect(useButton(page)).toBeEnabled();
});

test('chọn file: đọc được file không đuôi lạ bị lọc; file quá 1,5 MB bị từ chối bằng một câu', async ({ app: page }) => {
  await openEmpty(page);
  await page.getByRole('button', { name: 'Tạo lịch với Claude' }).click();
  await page.getByTestId('health-open-import').click();
  const input = page.getByTestId('health-import-file');
  // Không có accept: iOS làm xám các đuôi lạ.
  await expect(input).not.toHaveAttribute('accept', /.+/);

  await input.setInputFiles({ name: 'lich-tap.txt', mimeType: 'text/plain', buffer: Buffer.from(mau('1b.txt')) });
  await expect(page.getByTestId('health-import-preview')).toBeVisible();
  await expect(useButton(page)).toBeEnabled();

  await input.setInputFiles({ name: 'to.txt', mimeType: 'text/plain', buffer: Buffer.alloc(1_500_001, 97) });
  await expect(page.getByTestId('health-import-file-note')).toContainText('tối đa 1,5 MB');
  // File bị từ chối không đụng tới chữ đang có.
  await expect(page.getByTestId('health-import-preview')).toBeVisible();
});

test('Quay lại khi còn chữ chưa lưu: hỏi "Bỏ lịch đang nhập?"; Tiếp tục sửa giữ chữ, Bỏ đóng trang', async ({ app: page }) => {
  await openEmpty(page);
  await page.getByRole('button', { name: 'Tạo lịch với Claude' }).click();
  await page.getByTestId('health-open-import').click();
  // Trang trống thì đóng ngay.
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await expect(importText(page)).toHaveCount(0);

  await page.getByTestId('health-open-import').click();
  await importText(page).fill('chưa xong');
  await page.getByRole('button', { name: 'Quay lại' }).click();
  const ask = page.getByRole('dialog', { name: 'Bỏ lịch đang nhập?' });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Tiếp tục sửa' }).click();
  await expect(importText(page)).toHaveValue('chưa xong');
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await page.getByRole('dialog', { name: 'Bỏ lịch đang nhập?' }).getByRole('button', { name: 'Bỏ', exact: true }).click();
  await expect(importText(page)).toHaveCount(0);
});

test('nhập lịch thứ hai khi đang dùng lịch: so sánh, hỏi vì mới xong 4/18 buổi, rồi Dùng lại lịch cũ từ Lịch cũ', async ({ app: page }) => {
  await openDemo(page);
  await openImportFromKeHoach(page);
  await setClip(page, mau('2a.txt'));
  await page.getByTestId('health-import-paste').click();
  await expect(page.getByTestId('health-import-compare')).toHaveText(/^giữ \d+ bài/);
  await expect(page.getByTestId('health-import-compare')).toContainText('thêm');

  await useButton(page).click();
  const ask = page.getByRole('dialog', { name: 'Đổi lịch tập?' });
  await expect(ask).toContainText('Lịch đang dùng mới xong 4/18 buổi. Đổi sang lịch mới?');
  // Giữ lịch cũ: về lại trang nhập, chưa lưu gì.
  await ask.getByRole('button', { name: 'Giữ lịch cũ' }).click();
  await expect(importText(page)).toBeVisible();
  await useButton(page).click();
  await ask.getByTestId('health-import-confirm').click();

  // Nhập từ tab Kế hoạch xong thì về Hôm nay, buổi đầu của lịch mới.
  await expect(page.getByTestId('health-today-line')).toContainText('buổi 1/24');

  await tabKeHoach(page).click();
  await expect(page.getByTestId('health-plan-title')).toHaveText('Giảm mỡ 4 buổi trên máy: hỏi bác sĩ trước khi tập');
  await page.getByTestId('health-old-plans').click();
  const old = page.getByTestId('health-old-plan');
  await expect(old).toHaveCount(1);
  await expect(old).toContainText('Toàn thân 3 buổi, chủ yếu trên máy');
  await old.getByRole('button', { name: 'Dùng lại' }).click();
  await expect(page.getByTestId('health-plan-title')).toHaveText('Toàn thân 3 buổi, chủ yếu trên máy');
  // Lịch cũ giữ nguyên 4 buổi đã tập.
  await expect(page.getByTestId('health-plan-progress')).toHaveText('Buổi 5/18');
});

test('tab Kế hoạch với lịch mẫu: tóm tắt, ba buổi, mở buổi xem bài, mở bài xem hình lớn, chép nhật ký', async ({ app: page }) => {
  await openDemo(page);
  await tabKeHoach(page).click();
  await expect(page.getByTestId('health-plan-title')).toHaveText('Toàn thân 3 buổi, chủ yếu trên máy');
  await expect(page.getByTestId('health-plan-span')).toHaveText('6 tuần · 18 buổi · bắt đầu 14/12');
  await expect(page.getByTestId('health-plan-summary')).toContainText('T2 · T4 · T6');
  await expect(page.getByTestId('health-plan-progress')).toHaveText('Buổi 5/18');
  await expect(page.getByTestId('health-plan-summary')).toContainText('tuần 6');
  await expect(page.getByTestId('health-beta-note')).toHaveText('Bản thử: dữ liệu Sức khỏe chưa nằm trong file sao lưu.');
  await expect(page.getByTestId('health-log-card')).toHaveCount(0);

  const days = page.getByTestId('health-plan-day');
  await expect(days).toHaveCount(3);
  await expect(days.first()).toContainText('Buổi A');
  await expect(days.first()).toContainText('6 bài');
  await expect(days.first().getByTestId('exercise-thumb')).toHaveCount(5);
  await expect(days.first()).toContainText('+1');

  await days.first().click();
  const daySheet = page.getByRole('dialog', { name: 'Buổi A' });
  const items = daySheet.getByTestId('health-plan-item');
  await expect(items).toHaveCount(6);
  await expect(items.first()).toContainText('Đạp đùi máy');
  await expect(items.first()).toContainText('3 × 10–12 · 50 kg · máy');
  await items.nth(1).click();
  const exercise = page.getByRole('dialog', { name: 'Đẩy ngực máy' });
  await expect(exercise).toContainText('Bả vai ép về sau');
  await expect(exercise).toContainText('Vùng cơ: vai, khuỷu');
  await expect(exercise).toContainText('Bài thay thế: Đẩy ngực tạ đơn trên ghế, Ép ngực máy');
  await expect(exercise.locator('img')).toHaveAttribute('src', /^data:image\/svg\+xml/);
  await exercise.getByRole('button', { name: 'Đóng' }).click();
  await daySheet.getByRole('button', { name: 'Đóng' }).click();
  await expect(daySheet).toHaveCount(0);

  await page.getByTestId('health-copy-log').click();
  await expect(page.getByTestId('health-copy-log')).toContainText('Đã chép');
  const log = await getClip(page);
  expect(log).toContain('Toàn thân 3 buổi, chủ yếu trên máy');
  expect(log).toContain('Số buổi đã tập: 4 / 18');
});

test('sắp hết chu kỳ: "Chép nhật ký cho Claude" lên đầu thành thẻ nhấn', async ({ app: page }) => {
  await openDemo(page);
  // Nhân 4 buổi mẫu thành 17 buổi đã tập (còn 1 buổi).
  await page.evaluate(() => {
    const key = 'orbit.health.sessions';
    const env = JSON.parse(localStorage.getItem(key) ?? 'null') as { v: number; data: Record<string, unknown>[] };
    env.data = Array.from({ length: 17 }, (_, i) => ({ ...env.data[i % env.data.length], id: `them-${i}`, index: i }));
    localStorage.setItem(key, JSON.stringify(env));
  });
  await page.reload();
  await tabKeHoach(page).click();
  const card = page.getByTestId('health-log-card');
  await expect(card).toContainText('gửi nhật ký để Claude soạn chu kỳ sau');
  await card.getByRole('button', { name: 'Chép nhật ký cho Claude' }).click();
  expect(await getClip(page)).toContain('Số buổi đã tập: 17 / 18');
  // Chỉ còn một nút chép nhật ký (thẻ nhấn thay cho dòng việc).
  await expect(page.getByRole('button', { name: /^Chép nhật ký cho Claude/ })).toHaveCount(1);
});

test('xóa lịch: hỏi lại nói đúng việc sẽ mất, xóa xong về trạng thái chưa có lịch', async ({ app: page }) => {
  await openDemo(page);
  await tabKeHoach(page).click();
  await page.getByTestId('health-delete-plan').click();
  const ask = page.getByRole('dialog', { name: 'Xóa lịch này?' });
  await expect(ask).toContainText('4 buổi đã tập theo lịch này cũng bị xóa khỏi Lịch và Tiến bộ');
  await ask.getByRole('button', { name: 'Hủy' }).click();
  await expect(ask).toHaveCount(0);
  await expect(page.getByTestId('health-plan-title')).toBeVisible();

  await page.getByTestId('health-delete-plan').click();
  await page.getByTestId('health-delete-confirm').click();
  await expect(page.getByRole('heading', { name: 'Chưa có lịch tập', level: 1 })).toBeVisible();
  await expect(page.getByTestId('health-steps')).toBeVisible();
  await expect(page.getByTestId('health-plan-title')).toHaveCount(0);
});

test('hết chu kỳ: Hôm nay chép được nhật ký ngay và mở Nhập lịch mới', async ({ app: page }) => {
  await openDemo(page);
  // 18/18 buổi: chép buổi mẫu cuối thành đủ 18 thứ tự.
  await page.evaluate(() => {
    const key = 'orbit.health.sessions';
    const env = JSON.parse(localStorage.getItem(key)!) as { v: number; data: { id: string; index: number }[] };
    const last = env.data[env.data.length - 1];
    env.data = Array.from({ length: 18 }, (_, i) => ({ ...last, id: `s${i}`, index: i }));
    localStorage.setItem(key, JSON.stringify(env));
  });
  await page.reload();
  await expect(page.getByTestId('health-done-count')).toHaveText('18/18');
  await page.getByTestId('health-copy-log').click();
  await expect(page.getByTestId('health-copy-log')).toHaveText('Đã chép');
  expect(await getClip(page)).toContain('Số buổi đã tập: 18 / 18');
  await page.getByTestId('health-import-new').click();
  await expect(importText(page)).toBeVisible();
});

test('mở Nhập lịch rồi quay lại không nhập: xóa lịch sau đó vẫn ở tab Kế hoạch', async ({ app: page }) => {
  await openDemo(page);
  await openImportFromKeHoach(page);
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await expect(importText(page)).toHaveCount(0);
  await page.getByTestId('health-delete-plan').click();
  await page.getByTestId('health-delete-confirm').click();
  await expect(page.getByRole('heading', { name: 'Chưa có lịch tập' })).toBeVisible();
  await expect(tabKeHoach(page)).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('health-steps')).toBeVisible();
});
