/**
 * v0.17 tracker Sức khỏe (D-120): tab Kế hoạch và trang Nhập lịch tập. Dán lịch của Claude (mẫu ở bench/suc-khoe/mau), lỗi theo
 * tên buổi và bài, lịch bị cắt giữa chừng, so với lịch đang dùng, chọn file, xem các buổi, chép nhật ký, xóa lịch.
 * v0.17.2: bảng Chép nhật ký (ba câu hỏi, xem trước), Nhờ Claude sửa lịch (ba chạm), ngày bắt đầu đã qua (một chạm), so với
 * chu kỳ trước kèm mức mang sang, lời nhắc kèm mức đã tập.
 * v0.17.4: lời lưu ý Claude viết trước khối lịch hiện ở trang nhập, được lưu vào ghi chú và hiện ở Hôm nay tới khi xong buổi đầu.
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
  expect(taps).toBe(5);

  // Ngày giả là thứ Ba, không có trong lịch mẫu: Hôm nay báo Nghỉ; "Tập sớm" mở buổi đầu (không tính vào 5 chạm nhập lịch).
  await expect(page.getByTestId('health-status')).toHaveText('Nghỉ');
  await page.getByTestId('health-early').click();
  await expect(page.getByTestId('health-day-name')).toHaveText('Buổi A');
  await expect(page.getByTestId('health-today-line')).toContainText('buổi 1/18');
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
  const compare = page.getByTestId('health-import-compare');
  await expect(compare).toContainText('So với chu kỳ trước');
  await expect(compare.getByTestId('health-import-added')).toHaveText(/^Thêm \d+/);
  await expect(compare.getByTestId('health-import-kept')).toHaveText(/^Giữ \d+/);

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
  const sheet = page.getByRole('dialog', { name: 'Chép nhật ký cho Claude' });
  await sheet.getByTestId('health-log-copy').click();
  await expect(sheet.getByTestId('health-log-copy')).toHaveText('Đã chép');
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
  // Chỉ còn một nút chép nhật ký (thẻ nhấn thay cho dòng việc).
  await expect(page.getByRole('button', { name: /^Chép nhật ký cho Claude/ })).toHaveCount(1);
  await card.getByRole('button', { name: 'Chép nhật ký cho Claude' }).click();
  await page.getByRole('dialog', { name: 'Chép nhật ký cho Claude' }).getByTestId('health-log-copy').click();
  expect(await getClip(page)).toContain('Số buổi đã tập: 17 / 18');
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
  // Hôm nay mở cùng bảng Chép nhật ký với Kế hoạch; chép xong thì "Nhập lịch Claude gửi" mở trang Nhập lịch.
  await page.getByTestId('health-copy-log').click();
  const sheet = page.getByRole('dialog', { name: 'Chép nhật ký cho Claude' });
  await sheet.getByTestId('health-log-copy').click();
  await expect(sheet.getByTestId('health-log-copy')).toHaveText('Đã chép');
  expect(await getClip(page)).toContain('Số buổi đã tập: 18 / 18');
  await sheet.getByTestId('health-log-import').click();
  await expect(sheet).toHaveCount(0);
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

// ───────────────────────── v0.17.2 ─────────────────────────

/** Mẫu 3a (chu kỳ kế tiếp, mọi mức để null) với ngày bắt đầu 24/11: đã qua 7 ngày so với giờ cố định 01/12 của test. */
const mau3aStale = () => mau('3a.txt').replace('"startDate": "2026-12-14"', '"startDate": "2026-11-24"');

test('Chép nhật ký: ba câu hỏi đi vào nhật ký, xem trước gập sẵn, chép xong mở Nhập lịch; nhập xong về Hôm nay', async ({ app: page }) => {
  await openDemo(page);
  await tabKeHoach(page).click();
  await page.getByTestId('health-copy-log').click();
  const sheet = page.getByRole('dialog', { name: 'Chép nhật ký cho Claude' });
  await expect(sheet).toContainText('Nội dung này gửi cho Claude khi bạn dán.');
  await expect(sheet.getByTestId('health-log-import')).toHaveCount(0);
  // Bài nào cũng đã ghi mức: không có thẻ báo.
  await expect(sheet.getByTestId('health-log-issues')).toHaveCount(0);

  await expect(sheet.getByTestId('health-log-preview')).toHaveCount(0);
  await sheet.getByTestId('health-log-preview-toggle').click();
  await expect(sheet.getByTestId('health-log-preview')).toHaveText(/^4 buổi · \d tuần · cân [\d,]+ → [\d,]+ kg$/);

  await sheet.getByLabel('Mục tiêu có đổi không?').fill('Muốn tăng cơ tay');
  await sheet.getByLabel('Bài không thích').fill('Plank');
  await sheet.getByTestId('health-log-copy').click();
  await expect(sheet.getByTestId('health-log-copy')).toHaveText('Đã chép');
  const log = await getClip(page);
  expect(log).toContain('Tôi trả lời thêm:\nMục tiêu có đổi không: Muốn tăng cơ tay\nBài không thích: Plank');
  expect(log).not.toContain('Chỗ đau mới');

  // Sửa câu trả lời thì nút lại là "Chép cho Claude"; đóng rồi mở lại vẫn còn chữ đã gõ.
  await sheet.getByLabel('Bài thích').fill('Đạp đùi');
  await expect(sheet.getByTestId('health-log-copy')).toHaveText('Chép cho Claude');
  await sheet.getByRole('button', { name: 'Đóng' }).click();
  await expect(sheet).toHaveCount(0);
  await page.getByTestId('health-copy-log').click();
  await expect(sheet.getByLabel('Bài thích')).toHaveValue('Đạp đùi');
  await sheet.getByTestId('health-log-copy').click();
  await sheet.getByTestId('health-log-import').click();
  await expect(sheet).toHaveCount(0);
  await setClip(page, mau('2a.txt'));
  await page.getByTestId('health-import-paste').click();
  await useButton(page).click();
  await page.getByTestId('health-import-confirm').click();
  await expect(page.getByTestId('health-today-line')).toContainText('buổi 1/24');
});

test('Nhờ Claude sửa lịch trong 3 chạm: mở, lý do, chép; nút chính thành Nhập lịch Claude gửi', async ({ app: page }) => {
  await openDemo(page);
  await tabKeHoach(page).click();
  let taps = 0;
  const tap = async (target: Locator) => {
    await target.click();
    taps++;
  };
  const open = page.getByTestId('health-revise-open');
  // Thấy ngay dưới tóm tắt, không phải cuộn.
  await expect(open).toBeInViewport();
  await tap(open);
  const sheet = page.getByRole('dialog', { name: 'Nhờ Claude sửa lịch' });
  await expect(sheet.getByTestId('health-revise-copy')).toBeDisabled();
  await tap(sheet.getByTestId('health-revise-reason-lịch bận'));
  await expect(sheet.getByTestId('health-revise-reason-lịch bận')).toHaveAttribute('aria-pressed', 'true');
  await tap(sheet.getByTestId('health-revise-copy'));
  expect(taps).toBe(3);
  const text = await getClip(page);
  expect(text).toContain('Tôi đang tập dở chu kỳ "Toàn thân 3 buổi, chủ yếu trên máy": đã tập 4 / 18 buổi');
  expect(text).toContain('lịch của tôi bận hơn');
  expect(text).toContain('startDate: 2026-12-01');
  await expect(sheet.getByTestId('health-revise-copy')).toHaveText('Đã chép');

  // Đổi lý do và ghi thêm thì chép lại được, lời ghi đi vào yêu cầu.
  await sheet.getByTestId('health-revise-reason-mục tiêu').click();
  await sheet.getByLabel('Ghi thêm').fill('muốn tăng cơ tay');
  await expect(sheet.getByTestId('health-revise-copy')).toHaveText('Chép yêu cầu');
  await sheet.getByTestId('health-revise-copy').click();
  expect(await getClip(page)).toContain('Lời của tôi: muốn tăng cơ tay');
  await sheet.getByTestId('health-revise-import').click();
  await expect(sheet).toHaveCount(0);
  await expect(importText(page)).toBeVisible();
});

test('lời nhắc tạo lịch kèm hôm nay và mức đã tập', async ({ app: page }) => {
  await openDemo(page);
  await tabKeHoach(page).click();
  await page.getByTestId('health-copy-prompt').click();
  const prompt = await getClip(page);
  expect(prompt).toContain('bắt đầu từ thứ Hai tới (2026-12-07) hay ngay hôm nay');
  expect(prompt).toMatch(/Mức tôi đang tập, Orbit ghi từ các buổi gần nhất[^\n]*Đạp đùi máy [^;]*10–12 lần: \d+ kg/);
});

test('chu kỳ kế tiếp: ngày bắt đầu đã qua sửa bằng một chạm, hoàn tác được; so với chu kỳ trước kèm mức mang sang', async ({ app: page }) => {
  await openDemo(page);
  await openImportFromKeHoach(page);
  await setClip(page, mau3aStale());
  await page.getByTestId('health-import-paste').click();

  const stale = page.getByTestId('health-import-stale');
  await expect(stale).toContainText('Lịch bắt đầu 24/11, đã qua 7 ngày');
  await expect(stale).toContainText('Tuần nhẹ và các tuần ở tab Lịch sẽ lệch theo.');
  await expect(page.getByTestId('health-import-preview')).toContainText('bắt đầu 24/11');
  await page.getByTestId('health-import-start-today').click();
  await expect(stale).toHaveCount(0);
  await expect(page.getByTestId('health-import-start-fixed')).toContainText('Bắt đầu hôm nay, thứ Ba 01/12');
  await expect(page.getByTestId('health-import-preview')).toContainText('bắt đầu 01/12');
  await page.getByTestId('health-import-start-undo').click();
  await expect(stale).toBeVisible();
  await expect(page.getByTestId('health-import-preview')).toContainText('bắt đầu 24/11');
  await page.getByTestId('health-import-start-today').click();

  // So với chu kỳ trước: chỉ bài có trong buổi tập; bài giữ nhận mức của lịch cũ (3a để mọi mức null).
  const compare = page.getByTestId('health-import-compare');
  await expect(compare.getByTestId('health-import-added')).toHaveText(/^Thêm \d+.*và \d+ bài khác$/);
  await expect(compare.getByTestId('health-import-dropped')).toContainText('Đẩy vai máy');
  await expect(compare.getByTestId('health-import-kept')).toHaveText(/^Giữ \d+mức tạ từ chu kỳ trước$/);
  const loads = compare.getByTestId('health-import-kept-load');
  await expect(loads).toHaveCount(5);
  await expect(loads.filter({ hasText: 'Đẩy ngực máy' })).toHaveText(/^Đẩy ngực máy\d+ kg$/);
  await compare.getByTestId('health-import-kept-more').click();
  await expect(loads.filter({ hasText: 'Đạp đùi máy' })).toHaveText(/^Đạp đùi máy\d+ kg$/);
  await expect(compare.getByTestId('health-import-added')).not.toContainText('bài khác');
  // Thanh "Dùng lịch này" không che gì: cuộn hết xuống thì dòng cuối của xem trước nằm trên thanh.
  await page.getByRole('region', { name: 'Nhập lịch tập' }).locator('main').evaluate((el) => el.scrollTo(0, el.scrollHeight));
  const bar = await page.getByTestId('health-import-bar').boundingBox();
  const end = await page.getByTestId('health-import-caution').boundingBox();
  expect(end!.y + end!.height).toBeLessThanOrEqual(bar!.y + 1);

  await useButton(page).click();
  await page.getByTestId('health-import-confirm').click();
  await expect(page.getByTestId('health-today-line')).toContainText('buổi 1/30');
  await tabKeHoach(page).click();
  await expect(page.getByTestId('health-plan-span')).toHaveText('6 tuần · 30 buổi · bắt đầu 01/12');
});

// ───────────────────────── v0.17.4 ─────────────────────────

test('lời lưu ý Claude viết trước khối lịch: hiện ở trang nhập, lưu vào ghi chú, hiện ở Hôm nay tới khi xong buổi đầu', async ({ app: page }) => {
  await openEmpty(page);
  await page.getByRole('button', { name: 'Tạo lịch với Claude' }).click();
  await page.getByTestId('health-open-import').click();
  // Mẫu 2b: năm câu lưu ý (thuốc huyết áp, gối) trước khối ```json; lịch tập thứ Ba nên hôm nay (thứ Ba 01/12) là ngày tập.
  await setClip(page, mau('2b.txt'));
  await page.getByTestId('health-import-paste').click();
  const notes = page.getByTestId('health-import-notes');
  await expect(notes).toContainText('Claude lưu ý');
  await expect(notes).toContainText('Trước khi tập: bạn đang dùng thuốc huyết áp');
  // Trần 500 ký tự giữ trọn câu: câu thứ năm (531 ký tự cả đoạn) bị bỏ, không cắt giữa chừng.
  await expect(notes).toContainText('thì dừng lại và báo bác sĩ.');
  await expect(notes).not.toContainText('squat sâu');
  await useButton(page).click();

  // Lưu vào ghi chú của bản sao sẽ lưu.
  const stored = await page.evaluate(() => (JSON.parse(localStorage.getItem('orbit.health.plans')!) as { data: { plan: { notes?: string } }[] }).data[0].plan.notes ?? '');
  expect(stored.startsWith('Trước khi tập: bạn đang dùng thuốc huyết áp')).toBe(true);
  expect([...stored].length).toBeLessThanOrEqual(500);

  // Hôm nay, buổi đầu: một dòng "Claude lưu ý: …" gập 2 dòng, "Xem" mở tại chỗ, "Thu gọn" gập lại.
  await expect(page.getByTestId('health-today-line')).toContainText('buổi 1/24');
  await expect(page.getByTestId('health-start')).toHaveText('Bắt đầu buổi');
  const line = page.getByTestId('health-claude-note');
  await expect(line).toContainText('Claude lưu ý: Trước khi tập: bạn đang dùng thuốc huyết áp');
  const more = line.getByTestId('health-claude-note-more');
  await expect(more).toHaveText('Xem');
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  const collapsed = (await line.boundingBox())!.height;
  await more.click();
  await expect(more).toHaveText('Thu gọn');
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  expect((await line.boundingBox())!.height).toBeGreaterThan(collapsed);
  await more.click();
  await expect(more).toHaveText('Xem');
  await page.reload();
  await expect(line).toContainText('Claude lưu ý: Trước khi tập');

  // Xong một buổi (thứ Bảy 28/11, trước hôm nay, để Hôm nay vẫn là ngày tập): dòng lưu ý không còn.
  await page.evaluate(() => {
    type Item = { exercise: string; sets: number; reps?: [number, number]; sec?: number; load: number | null };
    const plans = (JSON.parse(localStorage.getItem('orbit.health.plans')!) as { data: { id: string; plan: { days: { items: Item[] }[] } }[] }).data;
    const env = (JSON.parse(localStorage.getItem('orbit.health.sessions') ?? 'null') as { v: number; data: unknown[] } | null) ?? { v: 1, data: [] };
    const start = new Date('2026-11-28T07:10:00+07:00').getTime();
    env.data.push({
      id: 'buoi-dau',
      planId: plans[0].id,
      index: 0,
      date: '2026-11-28',
      readiness: { kind: 'khỏe' },
      status: 'xong',
      startedAt: start,
      finishedAt: start + 40 * 60_000,
      exercises: plans[0].plan.days[0].items.map((it, row) => ({
        exercise: it.exercise,
        planned: it.exercise,
        row,
        effort: 1,
        sets: Array.from({ length: it.sets }, () => ({ reps: it.reps ? it.reps[0] : it.sec, load: it.load, done: true })),
      })),
    });
    localStorage.setItem('orbit.health.sessions', JSON.stringify(env));
  });
  await page.reload();
  await expect(page.getByTestId('health-today-line')).toContainText('buổi 2/24');
  await expect(page.getByTestId('health-start')).toHaveText('Bắt đầu buổi');
  await expect(line).toHaveCount(0);
});

test('lịch chỉ có lời dẫn "Đây là lịch của bạn:" trước khối lịch: không có "Claude lưu ý", Hôm nay không có dòng lưu ý', async ({ app: page }) => {
  await openEmpty(page);
  await page.getByRole('button', { name: 'Tạo lịch với Claude' }).click();
  await page.getByTestId('health-open-import').click();
  await setClip(page, `Đây là lịch của bạn:\n\n${mau('1a.txt')}`);
  await page.getByTestId('health-import-paste').click();
  await expect(page.getByTestId('health-import-preview')).toBeVisible();
  await expect(page.getByTestId('health-import-notes')).toHaveCount(0);
  await useButton(page).click();
  await expect(page.getByTestId('health-status')).toHaveText('Nghỉ');
  await expect(page.getByTestId('health-claude-note')).toHaveCount(0);
});
