/** v0.7 chặng Nền: thang chữ sáu bậc (D-61), màu ấm và không viền đen (D-62). Chặng Khung: thanh tab kính, dải Trăng, thông báo nổi (D-63). */
import type { Page } from '@playwright/test';
import { addScreen, expect, finishOnboarding, onboardWithPlan, openAdd, openTab, record, test } from './fixtures';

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


const VH = 812;
const nav = (page: Page) => page.getByRole('navigation', { name: 'Điều hướng chính' });

test('D-63: thanh tab kính chỉ có icon, năm ô đều có tên cho VoiceOver và vùng chạm từ 44 pt; tab đang chọn là icon đặc', async ({ app: page }) => {
  await finishOnboarding(page);
  const bar = page.getByTestId('tab-bar');
  const box = (await bar.boundingBox())!;
  expect(Math.round(box.height)).toBe(56);
  expect(Math.round(box.x)).toBe(16);
  expect(Math.round(box.width)).toBe(375 - 32);
  expect(Math.round(box.y + box.height)).toBe(VH - 22);
  await expect(bar).toHaveCSS('border-radius', '28px');
  // Không có chữ hiện trên thanh, chỉ có tên đọc được.
  expect((await bar.innerText()).trim()).toBe('');
  const cells = bar.getByRole('button');
  await expect(cells).toHaveCount(5);
  const names = await cells.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  expect(names).toEqual(['Tổng quan', 'Giao dịch', 'Thêm giao dịch', 'Thống kê', 'Ngân sách']);
  for (const c of await cells.all()) {
    const b = (await c.boundingBox())!;
    expect(b.width).toBeGreaterThanOrEqual(44);
    expect(b.height).toBeGreaterThanOrEqual(44);
  }
  // Ô Ghi: ô vuông Nắng 46 × 38 bo 13 ở giữa.
  const honey = page.getByTestId('fab-add').locator('span').first();
  const hb = (await honey.boundingBox())!;
  expect([Math.round(hb.width), Math.round(hb.height)]).toEqual([46, 38]);
  await expect(honey).toHaveCSS('background-color', 'rgb(242, 201, 76)');
  // Đang ở Tổng quan: icon lịch đặc màu Đêm, các tab khác dạng nét màu Bụi sao.
  const overview = nav(page).getByRole('button', { name: 'Tổng quan' });
  await expect(overview).toHaveAttribute('aria-current', 'page');
  await expect(overview.locator('svg')).toHaveAttribute('data-on', 'true');
  await expect(overview).toHaveCSS('color', 'rgb(23, 23, 43)');
  const stats = nav(page).getByRole('button', { name: 'Thống kê' });
  await expect(stats.locator('svg')).toHaveAttribute('data-on', 'false');
  await expect(stats).toHaveCSS('color', 'rgb(85, 86, 107)');
  await openTab(page, 'Thống kê');
  await expect(stats.locator('svg')).toHaveAttribute('data-on', 'true');
  await expect(overview.locator('svg')).toHaveAttribute('data-on', 'false');
  // Mép cuộn mờ cao 128 pt ở đáy màn, không bắt chạm.
  const fade = page.getByTestId('edge-fade');
  const fb = (await fade.boundingBox())!;
  expect(Math.round(fb.height)).toBe(128);
  expect(Math.round(fb.y + fb.height)).toBe(VH);
  await expect(fade).toHaveCSS('pointer-events', 'none');
});

test('D-63: giữ ngón tay trên một ô thì hiện tên to phía trên thanh; thả ra không chuyển tab, chạm thường thì chuyển', async ({ app: page }) => {
  await finishOnboarding(page);
  const stats = nav(page).getByRole('button', { name: 'Thống kê' });
  const b = (await stats.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  const hud = page.getByTestId('nav-hud');
  await expect(hud).toBeVisible();
  await expect(hud).toHaveText('Thống kê');
  const hb = (await hud.boundingBox())!;
  expect(hb.y + hb.height).toBeLessThanOrEqual(b.y - 8); // nằm trên thanh, không che ngón tay
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-giu-ten-tab.png' });
  await page.mouse.up();
  await expect(hud).toHaveCount(0);
  await expect(nav(page).getByRole('button', { name: 'Tổng quan' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('stats-scroll')).toBeHidden();
  // Giữ trên ô Ghi cũng chỉ hiện tên, không mở màn Thêm.
  const plus = (await page.getByTestId('fab-add').boundingBox())!;
  await page.mouse.move(plus.x + plus.width / 2, plus.y + plus.height / 2);
  await page.mouse.down();
  await expect(hud).toHaveText('Thêm giao dịch');
  await page.mouse.up();
  await expect(addScreen(page)).toHaveCount(0);
  // Chạm thường vẫn chuyển tab.
  await stats.click();
  await expect(stats).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('stats-scroll')).toBeVisible();
});

test('D-63: thông báo là viên Đêm một dòng, nổi cách thanh tab 10 pt, không giao với thanh', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '45', 'Ăn uống');
  const toast = page.getByTestId('toast');
  await toast.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const t = (await toast.boundingBox())!;
  const bar = (await page.getByTestId('tab-bar').boundingBox())!;
  expect(Math.round(t.height)).toBe(48);
  expect(Math.round(bar.y - (t.y + t.height))).toBe(10);
  expect(Math.round(t.x)).toBe(16);
  await expect(toast).toHaveCSS('border-radius', '24px');
  await expect(toast).toHaveCSS('background-color', 'rgb(23, 23, 43)');
  await expect(toast.locator('span').first()).toHaveCSS('font-size', '13px');
  await expect(toast.locator('span').first()).toHaveCSS('color', 'rgb(255, 240, 191)');
  await expect(toast.getByRole('button', { name: 'Hoàn tác' })).toHaveCSS('color', 'rgb(242, 201, 76)');
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-thong-bao-v070.png' });
  // Giữ ngón tay khi thông báo đang hiện: tên nằm trên thông báo, không bị che; icon đặc khoét màu Đêm cho rõ chi tiết.
  const cal = (await nav(page).getByRole('button', { name: 'Tổng quan' }).boundingBox())!;
  await page.mouse.move(cal.x + cal.width / 2, cal.y + cal.height / 2);
  await page.mouse.down();
  const hud = page.getByTestId('nav-hud');
  await expect(hud).toHaveText('Tổng quan');
  const h = (await hud.boundingBox())!;
  expect(h.y + h.height).toBeLessThanOrEqual(t.y);
  await expect(hud.locator('rect[fill="var(--color-muc)"]')).toHaveCount(1);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-giu-ten-khi-co-thong-bao.png' });
  await page.mouse.up();
  await expect(toast).toBeVisible();
});

test('D-63: mọi tab mở đầu bằng dải Trăng và một tờ giấy bo 28; cuộn hết thì nội dung cuối dừng trên thanh tab 24 pt', async ({ app: page }) => {
  test.setTimeout(60_000);
  await onboardWithPlan(page, { income: '6200', fixed: { name: 'Tiền nhà', amount: '2KK' } });
  for (let i = 0; i < 8; i++) await record(page, String(30 + i), i % 2 ? 'Ăn uống' : 'Đi lại');
  await expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 12_000 });
  const barTop = (await page.getByTestId('tab-bar').boundingBox())!.y;
  const tabs = [
    { name: 'Tổng quan', scroll: 'overview-scroll', shot: 'tong-quan' },
    { name: 'Giao dịch', scroll: 'ledger-list', shot: 'giao-dich' },
    { name: 'Thống kê', scroll: 'stats-scroll', shot: 'thong-ke' },
    { name: 'Ngân sách', scroll: 'budget-scroll', shot: 'ngan-sach' },
  ] as const;
  for (const tab of tabs) {
    await openTab(page, tab.name);
    const scroll = page.getByTestId(tab.scroll);
    await expect(scroll).toBeVisible();
    // Tiêu điểm (VoiceOver, bàn phím) cuộn tới đâu cũng dừng trên thanh tab.
    await expect(scroll).toHaveCSS('scroll-padding-bottom', '102px');
    // Thanh trạng thái và nền trang theo dải Trăng ở mọi tab.
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(255, 240, 191)');
    const paper = page.locator('[data-testid="tab-paper"]:visible');
    await expect(paper).toHaveCSS('border-top-left-radius', '28px');
    await expect(paper).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await page.screenshot({ path: `test-results/screens/iphone-12-mini-light-${tab.shot}-v070.png` });
    await scroll.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
    await page.waitForTimeout(100);
    const lastBottom = await scroll.getByTestId('nav-spacer').evaluate((el) => el.previousElementSibling!.getBoundingClientRect().bottom);
    expect(lastBottom).toBeLessThanOrEqual(barTop - 23);
    await page.screenshot({ path: `test-results/screens/iphone-12-mini-light-${tab.shot}-cuoi-v070.png` });
  }
});
