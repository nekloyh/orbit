/** v0.7 chặng Nền: thang chữ sáu bậc (D-61), màu ấm và không viền đen (D-62). */
import { expect, finishOnboarding, openAdd, openTab, record, test } from './fixtures';

test('D-61/D-62: tên mục gập là chữ thường 15 đậm; nút phụ ở trang Ví nền nhạt, không viền', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '45', 'Ăn uống');
  await openTab(page, 'Ngân sách', { keepFolded: true });
  const head = page.getByTestId('wallets-section').getByRole('button', { name: /^Ví/ });
  // Big Shoulders chỉ cho số và tên màn; tên mục là Be Vietnam Pro 15/600.
  const title = head.locator('span').first();
  await expect(title).toHaveCSS('font-size', '15px');
  await expect(title).toHaveCSS('font-weight', '600');
  expect(await title.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^"?Be Vietnam Pro/);

  await head.click();
  await page.getByRole('button', { name: 'Sửa ví', exact: true }).click();
  const addWallet = page.getByTestId('wallet-add');
  await expect(addWallet).toBeVisible();
  await expect(addWallet).toHaveCSS('border-top-width', '0px');
  // Tailwind 4 trộn màu trong oklab: Đêm với độ đục 6%.
  expect(await addWallet.evaluate((el) => getComputedStyle(el).backgroundColor)).toMatch(/[\s/,]0\.06\)$/);
  expect(Math.round((await addWallet.boundingBox())!.height)).toBeGreaterThanOrEqual(40);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-vi-v070.png' });
});

test('D-62: màn Thêm có chip xám ấm, ô ghi chú kẻ nhạt; Tổng quan dùng chữ đúng thang', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  const note = add.getByLabel('Ghi chú');
  const row = note.locator('xpath=..');
  await expect(row).toHaveCSS('border-bottom-color', 'rgb(230, 228, 221)');
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-them-v070.png' });
  await add.getByRole('button', { name: 'Đóng' }).click();
  // Không còn cỡ chữ ngoài thang trên Tổng quan.
  const sizes = await page.evaluate(() => {
    const out = new Set<string>();
    for (const el of document.querySelectorAll('body *')) {
      if (!(el instanceof HTMLElement) || !el.offsetParent || !el.childNodes.length) continue;
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) continue;
      out.add(getComputedStyle(el).fontSize);
    }
    return [...out].sort();
  });
  // 18 là ký hiệu ₫ cạnh số chính (đơn vị), không phải một bậc chữ.
  expect(sizes.filter((x) => !['11px', '13px', '15px', '16px', '18px', '20px', '28px', '56px'].includes(x))).toEqual([]);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-tong-quan-v070.png' });
});

test('Rời ô ghi chú rồi quay lại ngay: nút lưu trong hàng ghi chú không bị tắt bởi hẹn giờ cũ (lỗi CI Sprint 25)', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  const note = add.getByLabel('Ghi chú');
  const save = add.getByTestId('keyboard-save');
  await note.fill('grab về nhà');
  await save.click(); // "Xong": rời ô, hẹn ẩn nút sau 150 ms
  await note.focus(); // quay lại trước hạn
  // Chờ quá hạn hẹn cũ: đây là lỗi về thời gian nên phải chờ thật.
  await page.waitForTimeout(400);
  await expect(note).toBeFocused();
  await expect(save).toBeVisible();
});

