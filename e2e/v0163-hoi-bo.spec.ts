/**
 * v0.16.3 đợt 5: không mất dữ liệu đang nhập vì một cú chạm nhầm, nút xám nói vì sao.
 * Bảng và trang có ô nhập hỏi "Bỏ thay đổi?" trước khi đóng mà chưa lưu; trang Kiểm tra hỏi "Bỏ N khoản chưa lưu?"
 * và vuốt xóa có Hoàn tác; nút Lưu xám ở màn Ghi có dòng nói còn thiếu gì; danh mục vừa thêm được chọn sẵn.
 */
import type { Locator, Page } from '@playwright/test';
import { addScreen, back, expect, fillAmount, finishOnboarding, onboardWithPlan, openAdd, openTab, pickType, settle, tapSplit, test, typeKeys } from './fixtures';

const splitSheet = (page: Page) => page.getByRole('dialog', { name: 'Chia tiền' });
const askDiscard = (page: Page, name = 'Bỏ thay đổi?') => page.getByRole('dialog', { name });

/** Chạm vào nền tối phía trên bảng trượt (bảng cao nhất cũng chừa lại phần trên cùng của màn). */
async function tapBackdrop(page: Page) {
  await settle(page);
  await page.mouse.click(187, 20);
}

async function drag(page: Page, from: Locator, dx: number, dy: number, at: 'center' | 'left' = 'center') {
  const b = (await from.boundingBox())!;
  const x = at === 'left' ? b.x + 4 : b.x + b.width / 2;
  const y = b.y + Math.min(b.height / 2, 30);
  await page.mouse.move(x, y);
  await page.mouse.down();
  // Bước nhỏ như ngón tay: bước đầu phải còn trong vùng kéo (tay nắm cao 60) thì bảng mới bắt cú kéo.
  await page.mouse.move(x + dx, y + dy, { steps: Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 20) });
  await page.mouse.up();
}

test('v0.16.3: bảng Chia tiền đã gõ thì chạm nền, kéo xuống, ✕ đều hỏi "Bỏ thay đổi?"; chưa gõ gì thì đóng ngay', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  await typeKeys(add, '120');
  await tapSplit(add);
  const sheet = splitSheet(page);
  await expect(sheet).toBeVisible();

  // Chưa đổi gì so với lúc mở: chạm nền là đóng, không hỏi.
  await tapBackdrop(page);
  await expect(sheet).toHaveCount(0);
  await expect(askDiscard(page)).toHaveCount(0);

  // Đã gõ tên: chạm nền thì hỏi; "Tiếp tục sửa" giữ nguyên bảng và chữ đã gõ.
  await tapSplit(add);
  await sheet.getByLabel('Tên người 2').fill('Minh');
  await tapBackdrop(page);
  const ask = askDiscard(page);
  await expect(ask).toBeVisible();
  await expect(ask.getByRole('button', { name: 'Tiếp tục sửa' })).toBeVisible();
  await ask.getByRole('button', { name: 'Tiếp tục sửa' }).click();
  await expect(ask).toHaveCount(0);
  await expect(sheet.getByLabel('Tên người 2')).toHaveValue('Minh');

  // Kéo xuống: bảng bật về chỗ cũ và hỏi, không trượt mất.
  await settle(page);
  await drag(page, sheet.getByTestId('sheet-grab'), 0, 400);
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Tiếp tục sửa' }).click();
  await settle(page);
  await expect(sheet.getByTestId('split-save')).toBeInViewport();

  // Xóa chữ về như lúc mở: không còn gì để mất, ✕ đóng ngay.
  await sheet.getByLabel('Tên người 2').fill('');
  await sheet.getByRole('button', { name: 'Đóng' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(ask).toHaveCount(0);

  // "Bỏ" thì đóng bảng, màn Ghi vẫn mở với số đã gõ.
  await tapSplit(add);
  await sheet.getByLabel('Tên người 2').fill('Lan');
  await sheet.getByRole('button', { name: 'Đóng' }).click();
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Bỏ', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(ask).toHaveCount(0);
  await expect(add.getByTestId('amount-preview')).toHaveText('120.000');
});

test('v0.16.3: Kế hoạch tháng đã sửa thì Quay lại và vuốt mép hỏi trước; "Bỏ" không lưu gì', async ({ app: page }) => {
  await onboardWithPlan(page, { income: '6200' });
  await openTab(page, 'Ngân sách');
  const flex = await page.getByTestId('budget-plan-flex').textContent();
  const plan = page.getByRole('region', { name: 'Ngân sách tháng 12' });

  // Mở rồi quay lại khi chưa sửa: đóng ngay.
  await page.getByTestId('plan-row').click();
  await expect(plan.getByTestId('plan-income')).toBeVisible();
  await back(page);
  await expect(plan).toHaveCount(0);

  await page.getByTestId('plan-row').click();
  await fillAmount(page, plan.getByTestId('plan-income'), '9000');
  // Vuốt mép trái: trang ở lại và hỏi.
  await settle(page);
  await drag(page, plan.getByTestId('page-edge'), 220, 0, 'left');
  const ask = askDiscard(page);
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Tiếp tục sửa' }).click();
  await settle(page);
  await expect(plan.getByTestId('plan-save')).toBeVisible();
  await expect(plan.getByTestId('plan-income')).toContainText('9.000.000');

  // Nút Quay lại cũng hỏi; "Bỏ" đóng trang và kế hoạch giữ như cũ.
  await back(page);
  await ask.getByRole('button', { name: 'Bỏ', exact: true }).click();
  await expect(plan).toHaveCount(0);
  await expect(page.getByTestId('budget-plan-flex')).toHaveText(flex!);
});

test('v0.16.3: trang Kiểm tra — vuốt xóa có Hoàn tác về đúng chỗ; Quay lại hỏi "Bỏ N khoản chưa lưu?"', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  await add.getByTestId('open-type').click();
  const typed = page.getByRole('dialog', { name: 'Gõ câu' });
  await typed.getByTestId('type-text').fill('phở 45, grab 60, cà phê 30');
  await typed.getByTestId('type-split').click();
  const review = page.getByTestId('review');
  await expect(review.getByTestId('review-title')).toHaveText('Kiểm tra 3 khoản');
  const rows = review.getByTestId('review-item');
  await expect(rows.nth(1)).toContainText('grab');

  // Vuốt trái dòng giữa rồi Xóa: còn 2 khoản; Hoàn tác đưa "grab" về đúng chỗ thứ hai.
  await settle(page);
  const box = (await rows.nth(1).boundingBox())!;
  await page.mouse.move(box.x + box.width - 20, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 200, box.y + box.height / 2, { steps: 12 });
  await page.mouse.up();
  await review.getByRole('button', { name: 'Xóa' }).click();
  await expect(review.getByTestId('review-title')).toHaveText('Kiểm tra 2 khoản');
  await expect(page.getByTestId('toast')).toContainText('Đã xóa grab 60.000 ₫');
  await page.getByTestId('toast').getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(review.getByTestId('review-title')).toHaveText('Kiểm tra 3 khoản');
  await expect(rows.nth(0)).toContainText('phở');
  await expect(rows.nth(1)).toContainText('grab');
  await expect(rows.nth(2)).toContainText('cà phê');

  // Quay lại khi còn khoản chưa lưu: hỏi; "Tiếp tục sửa" giữ trang; "Bỏ" về màn Ghi.
  await review.getByRole('button', { name: 'Quay lại màn Ghi' }).click();
  const ask = askDiscard(page, 'Bỏ 3 khoản chưa lưu?');
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Tiếp tục sửa' }).click();
  await expect(ask).toHaveCount(0);
  await expect(rows).toHaveCount(3);
  await review.getByRole('button', { name: 'Quay lại màn Ghi' }).click();
  await ask.getByRole('button', { name: 'Bỏ', exact: true }).click();
  await expect(review).toHaveCount(0);
  await expect(addScreen(page)).toBeVisible();
});

test('v0.16.3: nút Lưu xám ở màn Ghi nói còn thiếu gì; chưa có số tiền thì không nói', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  const why = add.getByTestId('save-missing');
  const save = add.getByTestId('add-save');

  await pickType(add, 'Quỹ');
  await expect(why).toHaveCount(0); // chưa gõ số
  await typeKeys(add, '50');
  await expect(save).toBeDisabled();
  await expect(why).toHaveText('Tạo quỹ mới');
  await add.getByRole('radio', { name: 'Chi từ quỹ' }).click();
  await expect(save).toBeDisabled();
  await expect(why).toHaveText('Chưa có quỹ nào. Tạo quỹ ở Ngân sách → Quỹ');

  await pickType(add, 'Vay nợ');
  await expect(save).toBeDisabled();
  await expect(why).toHaveText('Chọn người');
  await add.getByRole('button', { name: '+ Người mới' }).click();
  await add.getByPlaceholder('Tên người').fill('Minh');
  await add.getByPlaceholder('Tên người').press('Enter');
  await expect(why).toHaveCount(0);
  await expect(save).toBeEnabled();

  await pickType(add, 'Chi');
  await expect(why).toHaveCount(0);
  await expect(save).toBeEnabled();
});

test('v0.16.3: thêm danh mục từ bảng "Tất cả" ở màn Ghi thì danh mục mới được chọn sẵn', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  await typeKeys(add, '80');
  await add.getByRole('group', { name: 'Danh mục' }).getByRole('button', { name: 'Tất cả danh mục' }).click();
  await page.getByRole('dialog', { name: 'Chọn danh mục' }).getByRole('button', { name: 'Thêm danh mục' }).click();
  const create = page.getByRole('dialog', { name: 'Thêm danh mục chi' });
  await create.getByLabel('Tên').fill('Thú cưng');
  await create.getByRole('button', { name: 'Lưu' }).click();
  await expect(create).toHaveCount(0);
  await expect(add.getByRole('group', { name: 'Danh mục' }).getByRole('button', { name: 'Thú cưng' })).toHaveAttribute('aria-pressed', 'true');
  await add.getByTestId('add-save').click();
  await expect(addScreen(page)).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Thú cưng');
});
