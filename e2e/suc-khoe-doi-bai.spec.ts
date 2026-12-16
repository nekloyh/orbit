/**
 * Ghi buổi tập chặng 1: đổi sang bất kỳ bài nào trong kho (mục 6) và ghi chú ghim của từng bài (mục 4). Dữ liệu mẫu
 * `?suckhoe-demo=1`: buổi 5/18 là Buổi B (Đá đùi máy đầu tiên, Hít đất cuối), buổi kế tiếp là Buổi C (Đạp đùi máy đầu tiên).
 */
import type { Page } from '@playwright/test';
import { expect, healthRows, openHealth, test } from './fixtures';

type Pref = { exercise: string; values: Record<string, string>; unit?: string; note?: string };

const name = (page: Page) => page.getByTestId('exercise-name');
const tick = (page: Page, j: number) => page.getByTestId(`set-tick-${j}`);
const menu = (page: Page) => page.getByRole('dialog', { name: 'Bài này', exact: true });
const swapSheet = (page: Page) => page.getByRole('dialog', { name: 'Đổi bài', exact: true });
const pinned = (page: Page) => page.getByTestId('pinned-note');

async function startSession(page: Page) {
  await page.getByTestId('health-start').click();
  await expect(page.getByRole('region', { name: 'Đang tập' })).toBeVisible();
}

/** ⋯ → Đổi bài: menu đóng rồi bảng Đổi bài mới mở (không chồng hai bảng). */
async function openSwap(page: Page) {
  await page.getByTestId('session-menu').click();
  await menu(page).getByTestId('menu-swap').click();
  await expect(swapSheet(page)).toBeVisible();
  await expect(menu(page)).toHaveCount(0);
  return swapSheet(page);
}

test('đổi sang bài trong kho mà lịch không có: chọn trong lưới theo nhóm cơ, hiệp đầu hỏi kg hay nấc, lần sau không hỏi', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  await expect(name(page)).toHaveText('Đá đùi máy');

  const sheet = await openSwap(page);
  // Một lần cuộn: Trong lịch (bài thay thế lịch ghi), rồi cùng nhóm cơ, rồi các nhóm khác.
  const sections = sheet.getByTestId('swap-section');
  await expect(sections.first()).toHaveAttribute('data-kind', 'lịch');
  await expect(sections.nth(1)).toHaveAttribute('data-kind', 'cùng nhóm');
  await expect(sheet.getByRole('region', { name: 'Trong lịch' }).getByTestId('swap-option')).toHaveText([/Đạp đùi máy/]);
  const same = sheet.getByRole('region', { name: 'Cùng nhóm: đùi trước' });
  await expect(same.locator('[data-exercise="hack-squat-may"]')).toContainText('Hack squat máy');
  await expect(same.locator('[data-exercise="hack-squat-may"]')).toContainText('Máy');
  // Bài đang tập cũng có trong buổi: thẻ mờ, nói lý do, chạm không được.
  const current = same.locator('[data-exercise="da-dui-may"]');
  await expect(current).toBeDisabled();
  await expect(current).toContainText('Đã có trong buổi');
  await expect(sheet.getByRole('region', { name: 'Ngực' })).toBeVisible();

  await same.locator('[data-exercise="hack-squat-may"]').click();
  await expect(swapSheet(page)).toHaveCount(0);
  await expect(name(page)).toHaveText('Hack squat máy');
  await expect(page.getByTestId('session-reason')).toHaveText('Đổi từ "Đá đùi máy": máy bận');
  // Số hiệp lấy từ dòng lịch.
  await expect(page.getByTestId('set-row')).toHaveCount(3);

  // Bài chưa tập bao giờ: tích hiệp 1 thì hỏi mức, đầu bảng có kg | nấc; bước tăng theo dụng cụ của kho (máy: 5 kg, nấc: 1).
  await tick(page, 0).click();
  const ask = page.getByRole('dialog', { name: 'Mức tạ hiệp 1 là bao nhiêu?' });
  await expect(ask).toBeVisible();
  const units = ask.getByRole('radiogroup', { name: 'Đơn vị mức tạ' });
  await expect(units.getByRole('radio', { name: 'kg' })).toHaveAttribute('aria-checked', 'true');
  await expect(ask.getByTestId('value-step')).toHaveText('kg · mỗi lần chạm 5');
  await expect(ask).toContainText('Lần đầu tập bài này. Chọn kg hay nấc một lần, lần sau không hỏi.');
  await units.getByRole('radio', { name: 'nấc' }).click();
  await expect(units.getByRole('radio', { name: 'nấc' })).toHaveAttribute('aria-checked', 'true');
  await expect(ask.getByTestId('value-step')).toHaveText('nấc · mỗi lần chạm 1');
  await ask.getByTestId('value-input').fill('6');
  await ask.getByTestId('value-plus').click();
  await expect(ask.getByTestId('value-input')).toHaveValue('7');
  await ask.getByRole('button', { name: 'Xong hiệp này' }).click();
  await expect(ask).toHaveCount(0);
  await expect(tick(page, 0)).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('set-load-0')).toContainText('nấc 7');
  await expect
    .poll(async () => (await healthRows<Pref>(page, 'exercisePrefs')).find((p) => p.exercise === 'hack-squat-may')?.unit)
    .toBe('nấc');

  // Hiệp sau theo mức hiệp 1 (sessionView.setValue): tích là xong, không hỏi gì nữa.
  await expect(page.getByTestId('set-load-1')).toContainText('nấc 7');
  await tick(page, 1).click();
  await expect(tick(page, 1)).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('dialog', { name: /Mức tạ hiệp/ })).toHaveCount(0);
  // Sửa mức hiệp 3 bằng bảng số: đơn vị đã chọn, không còn kg | nấc.
  await page.getByTestId('set-load-2').click();
  const edit = page.getByRole('dialog', { name: 'Mức tạ · hiệp 3' });
  await expect(edit).toBeVisible();
  await expect(edit.getByRole('radiogroup', { name: 'Đơn vị mức tạ' })).toHaveCount(0);
  await expect(edit.getByTestId('value-step')).toHaveText('nấc · mỗi lần chạm 1');
  await page.keyboard.press('Escape');
  await expect(edit).toHaveCount(0);

  // Đã tích hiệp: Đổi bài mờ đi, kèm lý do.
  await page.getByTestId('session-menu').click();
  await expect(menu(page).getByTestId('menu-swap')).toBeDisabled();
  await expect(menu(page).getByTestId('menu-swap')).toContainText('Đã tích 2 hiệp');
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);

  // Tải lại: bài kho, đơn vị nấc và các hiệp đã tích vẫn nguyên (lịch đã lưu không đổi, D-120).
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await page.reload();
  // Hôm nay lúc đang tập dở: dòng bài kho có tên của kho và đề bài của chính nó, không phải mã kho kèm đề bài 30 kg của Đá đùi máy.
  const first = page.getByTestId('health-target').first();
  await expect(first).toContainText('Hack squat máy');
  await expect(first).not.toContainText('30 kg');
  await startSession(page);
  await expect(name(page)).toHaveText('Hack squat máy');
  await expect(page.getByTestId('set-load-1')).toContainText('nấc 7');
  await expect(tick(page, 1)).toHaveAttribute('aria-checked', 'true');
  const plans = await healthRows<{ plan: { exercises: { id: string }[] } }>(page, 'healthPlans');
  expect(plans[0].plan.exercises.some((e) => e.id === 'hack-squat-may')).toBe(false);

  // Lưu buổi: Tiến bộ có tên bài kho (không phải mã kho); lời nhờ Claude sửa lịch giữ đơn vị đã chọn (nấc, không phải kg).
  await page.getByTestId('session-seg').nth(5).click();
  await page.getByTestId('session-next').click();
  await page.getByRole('dialog', { name: 'Xong buổi tập' }).getByTestId('finish-save').click();
  await expect(page.getByTestId('health-status')).toHaveText('Đã xong');
  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
  await nav.getByRole('button', { name: 'Tiến bộ' }).click();
  await expect(page.getByTestId('health-exercises')).toContainText('Hack squat máy');
  await expect(page.getByTestId('health-exercises')).not.toContainText('hack-squat-may');
  await nav.getByRole('button', { name: 'Kế hoạch' }).click();
  // Bắt chữ được chép thay cho bộ nhớ tạm thật: WebKit không cấp quyền đọc bộ nhớ tạm (e2e/suc-khoe-nhap.spec.ts chỉ chạy Chromium).
  await page.evaluate(() => {
    const w = window as unknown as { copied?: string };
    navigator.clipboard.writeText = (t: string) => {
      w.copied = t;
      return Promise.resolve();
    };
  });
  await page.getByTestId('health-revise-open').click();
  const revise = page.getByRole('dialog', { name: 'Nhờ Claude sửa lịch' });
  await revise.getByTestId('health-revise-reason-lịch bận').click();
  await revise.getByTestId('health-revise-copy').click();
  await expect(revise.getByTestId('health-revise-copy')).toHaveText('Đã chép');
  expect(await page.evaluate(() => (window as unknown as { copied?: string }).copied)).toContain('- Hack squat máy (hack-squat-may, bài ngoài lịch, mã kho)\n  Số buổi tập: 1\n  Mức: nấc 7 (không đổi)');
});

test('ghi chú ghim: viết trong bảng Chỉnh máy hay ⋯ → Ghi chú bài này, hiện dưới tên bài và còn ở buổi sau', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  await expect(name(page)).toHaveText('Đá đùi máy');
  await expect(pinned(page)).toHaveCount(0);
  // Bài có số chỉnh máy: ghi chú ở bảng Chỉnh máy, menu ⋯ không có mục Ghi chú.
  await page.getByTestId('session-menu').click();
  await expect(menu(page).getByTestId('menu-rest')).toBeVisible();
  await expect(menu(page).getByTestId('menu-note')).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Số chỉnh máy và khối ghim nằm trong dòng gập (D-132): chạm mở một lần, đóng bảng thì dòng vẫn mở.
  await page.getByTestId('exercise-more').click();
  await page.getByTestId('setup-edit').click();
  const setup = page.getByRole('dialog', { name: 'Chỉnh máy' });
  await expect(setup.getByLabel('Tựa lưng')).toHaveValue('4');
  await expect(setup.getByTestId('setup-note-count')).toHaveText('0/120');
  await setup.getByLabel('Ghi chú bài này').fill('Hạ chậm, không bật gối');
  await expect(setup.getByTestId('setup-note-count')).toHaveText('22/120');
  await setup.getByTestId('setup-save').click();
  await expect(setup).toHaveCount(0);
  await expect(pinned(page)).toContainText('Hạ chậm, không bật gối');
  // Số chỉnh máy giữ nguyên: cùng một bản ghi.
  await expect(page.getByTestId('exercise-setup')).toContainText('Máy: tựa lưng 4 · đệm đùi 2');

  // Chạm khối ghim mở lại đúng bảng đó, chữ còn nguyên.
  await pinned(page).click();
  await expect(setup.getByLabel('Ghi chú bài này')).toHaveValue('Hạ chậm, không bật gối');
  await page.keyboard.press('Escape');
  await expect(setup).toHaveCount(0);

  // Bài không có số chỉnh máy (Hít đất): ⋯ → Ghi chú bài này; menu đóng trước, ô ghi chú nhận tiêu điểm ngay.
  await page.getByTestId('session-seg').nth(5).click();
  await expect(name(page)).toHaveText('Hít đất');
  await page.getByTestId('session-menu').click();
  await menu(page).getByTestId('menu-note').click();
  const noteSheet = page.getByRole('dialog', { name: 'Ghi chú bài này' });
  await expect(noteSheet).toBeVisible();
  await expect(menu(page)).toHaveCount(0);
  await expect(noteSheet.getByTestId('setup-note')).toBeFocused();
  await noteSheet.getByTestId('setup-note').fill('Hạ ngực gần sàn, siết bụng');
  await noteSheet.getByTestId('setup-save').click();
  await expect(noteSheet).toHaveCount(0);
  await expect(pinned(page)).toContainText('Hạ ngực gần sàn, siết bụng');

  const prefs = await healthRows<Pref>(page, 'exercisePrefs');
  expect(prefs.find((p) => p.exercise === 'da-dui-may')).toMatchObject({ values: { 'tựa lưng': '4', 'đệm đùi': '2' }, note: 'Hạ chậm, không bật gối' });
  expect(prefs.find((p) => p.exercise === 'hit-dat')?.note).toBe('Hạ ngực gần sàn, siết bụng');

  // Lưu buổi (một hiệp ở bài 1), sang buổi kế tiếp (Buổi C, "Tập sớm").
  await page.getByTestId('session-seg').first().click();
  await tick(page, 0).click();
  await expect(tick(page, 0)).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('session-seg').nth(5).click();
  await page.getByTestId('session-next').click();
  await page.getByRole('dialog', { name: 'Xong buổi tập' }).getByTestId('finish-save').click();
  await expect(page.getByRole('region', { name: 'Đang tập' })).toHaveCount(0);
  await page.getByTestId('health-early').click();
  await expect(page.getByTestId('health-day-name')).toHaveText('Buổi C');
  await startSession(page);
  await expect(name(page)).toHaveText('Đạp đùi máy');
  await expect(pinned(page)).toHaveCount(0);

  // Buổi C không có Đá đùi máy: đổi sang nó (bài thay thế lịch ghi cho Đạp đùi máy), ghi chú ghim hiện lại.
  const sheet = await openSwap(page);
  await sheet.getByRole('region', { name: 'Trong lịch' }).locator('[data-exercise="da-dui-may"]').click();
  await expect(name(page)).toHaveText('Đá đùi máy');
  await expect(pinned(page)).toContainText('Hạ chậm, không bật gối');

  // Xóa hết chữ rồi Lưu là bỏ ghim; số chỉnh máy vẫn còn. Bài vừa đổi mở ra với dòng gập đóng.
  await page.getByTestId('exercise-more').click();
  await pinned(page).click();
  await setup.getByLabel('Ghi chú bài này').fill('');
  await setup.getByTestId('setup-save').click();
  await expect(setup).toHaveCount(0);
  await expect(pinned(page)).toHaveCount(0);
  await expect(page.getByTestId('exercise-setup')).toContainText('Máy: tựa lưng 4 · đệm đùi 2');
  const after = await healthRows<Pref>(page, 'exercisePrefs');
  expect(after.find((p) => p.exercise === 'da-dui-may')?.note).toBeUndefined();
});
