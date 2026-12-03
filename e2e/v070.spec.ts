/** v0.7 chặng Nền: thang chữ sáu bậc (D-61), màu ấm và không viền đen (D-62). Chặng Khung: thanh tab kính, dải Trăng, thông báo nổi (D-63). */
import type { Page } from '@playwright/test';
import { addScreen, expect, fab, fillAmount, finishOnboarding, onboardWithPlan, openAdd, openTab, record, rowValue, settle, test, typeKeys } from './fixtures';

test('D-61/D-62/D-66/D-69: tiêu đề nhóm là chữ 13 đậm; nút phụ ở trang Ví là núm nổi, không viền', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '45', 'Ăn uống');
  await openTab(page, 'Ngân sách');
  // Big Shoulders chỉ cho số và tên màn; tiêu đề nhóm trong tờ giấy là Be Vietnam Pro 13/600.
  const title = page.getByTestId('wallets-section').getByRole('heading', { name: 'Ví', exact: true }).locator('span').first();
  await expect(title).toHaveCSS('font-size', '13px');
  await expect(title).toHaveCSS('font-weight', '600');
  expect(await title.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^"?Be Vietnam Pro/);

  await page.getByRole('button', { name: 'Sửa ví', exact: true }).click();
  const addWallet = page.getByTestId('wallet-add');
  await expect(addWallet).toBeVisible();
  await expect(addWallet).toHaveCSS('border-top-width', '0px');
  // D-69: nút phụ là núm (nổi = chạm được): nền trắng chuyển nhẹ và bóng nhiều lớp.
  expect(await addWallet.evaluate((el) => getComputedStyle(el).backgroundImage)).toMatch(/^linear-gradient/);
  expect(await addWallet.evaluate((el) => getComputedStyle(el).boxShadow.split('rgba').length - 1)).toBeGreaterThanOrEqual(4);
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
  expect(sizes.filter((x) => !['11px', '13px', '15px', '16px', '18px', '20px', '28px', '64px'].includes(x))).toEqual([]);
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

test('D-63/D-69: thanh tab chỉ có icon, năm ô đều có tên cho VoiceOver và vùng chạm từ 44 pt; tab đang chọn nằm trong hốc lõm', async ({ app: page }) => {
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
  // Ô Ghi: ô Nắng 48 × 40 bo 14 ở giữa.
  const honey = page.getByTestId('fab-add').locator('span').first();
  const hb = (await honey.boundingBox())!;
  expect([Math.round(hb.width), Math.round(hb.height)]).toEqual([48, 40]);
  await expect(honey).toHaveCSS('background-color', 'rgb(242, 201, 76)');
  // D-69: mọi icon tab là nét; tab đang chọn màu Đêm trong hốc lõm tròn 42 (lõm = đang ở đây), tab khác màu Bụi sao.
  const overview = nav(page).getByRole('button', { name: 'Tổng quan' });
  await expect(overview).toHaveAttribute('aria-current', 'page');
  await expect(bar.locator('svg[data-on="true"]')).toHaveCount(0);
  const well = overview.locator('[data-active]');
  await expect(well).toHaveCSS('background-color', 'rgb(223, 220, 212)');
  expect(await well.evaluate((el) => getComputedStyle(el).boxShadow)).toContain('inset');
  expect(Math.round((await well.boundingBox())!.width)).toBe(42);
  await expect(overview).toHaveCSS('color', 'rgb(23, 23, 43)');
  const stats = nav(page).getByRole('button', { name: 'Thống kê' });
  await expect(stats.locator('[data-active]')).toHaveCount(0);
  await expect(stats).toHaveCSS('color', 'rgb(85, 86, 107)');
  await openTab(page, 'Thống kê');
  await expect(stats.locator('[data-active]')).toHaveCount(1);
  await expect(overview.locator('[data-active]')).toHaveCount(0);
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

test('D-63/D-69: mọi tab mở đầu bằng khối Trăng bo đáy 36 trên nền đất; cuộn hết thì nội dung cuối dừng trên thanh tab 24 pt', async ({ app: page }) => {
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
    const band = page.locator('[data-testid="tab-band"]:visible');
    await expect(band).toHaveCSS('border-bottom-left-radius', '36px');
    await expect(band).toHaveCSS('border-top-left-radius', '0px');
    // Nội dung nằm trên nền đất ấm, không còn tờ giấy trắng.
    await expect(page.locator('[data-testid="tab-paper"]:visible').locator('..')).toHaveCSS('background-color', 'rgb(236, 234, 228)');
    await page.screenshot({ path: `test-results/screens/iphone-12-mini-light-${tab.shot}-v070.png` });
    await scroll.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
    await page.waitForTimeout(100);
    const lastBottom = await scroll.getByTestId('nav-spacer').evaluate((el) => el.previousElementSibling!.getBoundingClientRect().bottom);
    expect(lastBottom).toBeLessThanOrEqual(barTop - 23);
    await page.screenshot({ path: `test-results/screens/iphone-12-mini-light-${tab.shot}-cuoi-v070.png` });
  }
});

test('D-64: Tổng quan — lịch ba mức theo mức ngày, hôm nay nền Đêm, hai dấu; vòng nhịp tiêu đổi màu và nói bằng số khi chạm', async ({ app: page }) => {
  test.setTimeout(60_000);
  // Thu 6,2tr, Tiền nhà 2tr đến hạn ngày 5 → để tiêu 4,2tr, mức ngày ≈ 135k.
  await page.goto('./');
  await page.getByTestId('onboarding-plan').click();
  await fillAmount(page, page.getByTestId('plan-income'), '6200');
  await page.getByRole('button', { name: 'Thêm khoản cố định' }).click();
  await page.getByLabel('Tên khoản cố định').last().fill('Tiền nhà');
  await fillAmount(page, page.getByRole('button', { name: /^Số tiền/ }).last(), '2KK');
  await page.getByLabel('Đến hạn').last().selectOption('5');
  await page.getByTestId('plan-save').click();
  await page.getByTestId('onboarding-start').click();

  // Dải Trăng: tên tháng là tên màn, số "Còn để tiêu", dòng "Hôm nay nên tiêu".
  await expect(page.getByRole('heading', { level: 1 }).filter({ hasText: 'Tháng 12' })).toBeVisible();
  await expect(page.getByTestId('overview-left')).toHaveText('4.200.000');
  await expect(page.getByTestId('overview-sub')).toContainText('Hôm nay nên tiêu');

  const todayCell = page.locator('[data-date="2026-12-01"]');
  await expect(todayCell).toHaveAttribute('aria-current', 'date');
  await expect(todayCell).toHaveCSS('background-color', 'rgb(23, 23, 43)');
  const cb = (await todayCell.boundingBox())!;
  expect(cb.height).toBeGreaterThanOrEqual(44);
  expect(cb.width).toBeGreaterThanOrEqual(44);
  // Hóa đơn chưa trả: hình thoi ở ngày tới hạn; ngày chưa tới không có viền đứt.
  const due = page.locator('[data-date="2026-12-05"]');
  await expect(due.locator('[data-mark="bill"]')).toHaveCount(1);
  await expect(due).toHaveCSS('border-top-width', '0px');

  await record(page, '100', 'Ăn uống');
  await expect(todayCell).toHaveAttribute('data-level', '1'); // tới mức ngày
  const pace = page.getByTestId('overview-pace');
  await expect(pace.locator('svg')).toHaveAttribute('data-state', 'on');
  await pace.click();
  await expect(page.getByTestId('overview-pace-text')).toHaveText('Đúng quỹ đạo · Đã tiêu 2% khi tháng qua 3%.');
  await expect(pace).toHaveAttribute('aria-expanded', 'true');

  await record(page, '60', 'Đi lại');
  await expect(todayCell).toHaveAttribute('data-level', '2'); // 160k: tới 1,5 lần
  await record(page, '80', 'Ăn uống');
  await expect(todayCell).toHaveAttribute('data-level', '3'); // 240k: hơn 1,5 lần
  // VoiceOver đọc được mức mà màu ô cho thấy.
  await expect(todayCell).toHaveAttribute('aria-label', '1/12, hôm nay: chi 240.000 ₫, hơn 1,5 lần mức ngày');
  await expect(pace.locator('svg')).toHaveAttribute('data-state', 'fast');
  await expect(page.getByTestId('overview-pace-text')).toHaveText('Lệch quỹ đạo · Đã tiêu 6% khi tháng mới qua 3%.');

  // Có tiền vào: chấm Cực quang ở góc ô.
  await record(page, '500', 'Lương', { side: 'Thu nhập' });
  await expect(todayCell.locator('[data-mark="income"]')).toHaveCount(1);

  // Danh sách của ngày: tiêu đề trên nền đất, dòng cao 56 có núm danh mục 40, số tiền chữ thường.
  const section = page.getByTestId('day-section');
  await expect(section.getByRole('heading', { level: 2 })).toContainText('Hôm nay');
  await expect(page.getByTestId('day-total')).toHaveText('+260.000');
  const row = page.getByTestId('day-row').first();
  expect(Math.round((await row.boundingBox())!.height)).toBe(56);
  await expect(row.locator('span[aria-hidden="true"]').first()).toHaveCSS('width', '40px');
  await expect(page.getByTestId('day-row').filter({ hasText: 'Đi lại' })).toContainText('−60.000');
  await expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 12_000 });
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-tong-quan-s27.png' });

  // Chọn một ngày khác hôm nay: viền Đêm 1,5, danh sách đổi theo ngày đó.
  await page.getByRole('button', { name: /^Chọn tháng/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Tháng 11\/2026/ }).click();
  const nov = page.locator('[data-date="2026-11-30"]');
  await nov.click();
  await expect(nov).toHaveAttribute('aria-pressed', 'true');
  expect(await nov.evaluate((el) => getComputedStyle(el).boxShadow)).toContain('1.5px');
  await expect(section).toContainText('Thứ Hai 30/11 chưa có khoản nào');
});

test('D-66: Giao dịch, Thống kê, Ngân sách trên tờ giấy — tiêu đề nhóm, dòng 56 có hình, cột Nắng, Thực có và Sắp tới', async ({ app: page }) => {
  test.setTimeout(60_000);
  await onboardWithPlan(page, { income: '6200', fixed: { name: 'Tiền nhà', amount: '2KK' } });
  await record(page, '55', 'Ăn uống', { note: 'Ăn trưa' });
  await record(page, '40', 'Đi lại');

  // Giao dịch: tiêu đề ngày như Tổng quan; dòng 56, núm 40; các dòng tách nhau bằng khoảng trống, không kẻ ngang (D-69).
  await openTab(page, 'Giao dịch');
  const header = page.getByTestId('day-header').first();
  await expect(header).toContainText('Hôm nay · thứ Ba 1/12');
  await expect(header).toContainText('−95.000');
  await expect(header.getByRole('heading').locator('span').first()).toHaveCSS('font-size', '13px');
  const rows = page.getByTestId('tx-row');
  await expect(rows).toHaveCount(2);
  expect(Math.round((await rows.first().boundingBox())!.height)).toBe(56);
  await expect(rows.first().locator('span[aria-hidden="true"]').first()).toHaveCSS('width', '40px');
  expect(await rows.evaluateAll((els) => els.map((el) => getComputedStyle(el, '::before').content))).toEqual(['none', 'none']);
  await expect(rowValue(rows.filter({ hasText: 'Ăn trưa' }))).toHaveText('−55.000');

  // Thống kê: cột bo 7, tháng đang xem màu Nắng và chỉ cột đó có số; danh mục là dòng 56 có hình, rãnh thanh dài bằng nhau.
  await openTab(page, 'Thống kê');
  const bars = page.getByTestId('stats-bars');
  const now = bars.locator('[data-current]');
  await expect(now).toHaveCSS('background-color', 'rgb(242, 201, 76)');
  await expect(now).toHaveCSS('border-top-left-radius', '7px');
  await expect(bars.locator('span.font-semibold.tabular')).toHaveText(['95k']);
  const shares = page.getByTestId('share-row');
  await expect(shares).toHaveCount(2);
  expect(Math.round((await shares.first().boundingBox())!.height)).toBe(56);
  await expect(shares.first()).toHaveAccessibleName('Ăn uống 55.000 ₫, 58%, xem giao dịch');
  const tracks = await shares.locator('[role="progressbar"]').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
  expect(new Set(tracks).size).toBe(1);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-thong-ke-s28.png' });

  // Ngân sách: dải Trăng là Thực có; Sắp tới có hình thoi như ô lịch và nút "Đã trả" mở màn Thêm điền sẵn.
  await openTab(page, 'Ngân sách');
  await expect(page.getByTestId('budget-real')).toHaveText('−95.000');
  const bill = page.getByTestId('bill-row').filter({ hasText: 'Tiền nhà' });
  await expect(bill.locator('[data-mark="bill"]')).toHaveAttribute('width', '12');
  await expect(page.getByTestId('wallets-section').getByRole('heading', { name: 'Ví', exact: true }).locator('..')).toContainText('−95.000');
  const plan = page.getByTestId('plan-section');
  await expect(rowValue(plan.getByRole('button', { name: /^Để tiêu/ }))).toHaveText('4.200.000');
  await expect(plan.getByTestId('budget-left')).toHaveText('4.105.000');
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-ngan-sach-s28.png' });
  await bill.getByRole('button', { name: 'Đã trả' }).click();
  await expect(addScreen(page).getByRole('button', { name: 'Lưu đã trả' })).toBeVisible();
});

test('D-66: lọc ra cùng số dòng mà khác thứ tự tiêu đề ngày và dòng: dòng vẫn cao 56, tiêu đề 42 (cuộn ảo khóa theo dòng)', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '30', 'Ăn uống');
  for (const k of ['40', '41', '42']) await record(page, k, 'Đi lại');
  const add = await openAdd(page);
  await add.getByRole('button', { name: 'Hôm qua', exact: true }).click();
  await typeKeys(add, '50');
  await add.getByRole('group', { name: 'Danh mục' }).getByRole('button', { name: 'Ăn uống', exact: true }).click();
  await add.getByTestId('add-save').click();
  await openTab(page, 'Giao dịch');
  const chips = page.getByRole('group', { name: 'Lọc giao dịch' });
  const heights = async (id: string) => (await page.getByTestId(id).evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height))));
  // Ăn uống: hai ngày, mỗi ngày một khoản (ngày, dòng, ngày, dòng). Đi lại: một ngày ba khoản (ngày, dòng, dòng, dòng).
  await chips.getByRole('button', { name: 'Ăn uống', exact: true }).click();
  await expect(page.getByTestId('day-header')).toHaveCount(2);
  await chips.getByRole('button', { name: 'Đi lại', exact: true }).click();
  await expect(page.getByTestId('day-header')).toHaveCount(1);
  await expect(page.getByTestId('tx-row')).toHaveCount(3);
  expect(await heights('tx-row')).toEqual([56, 56, 56]);
  expect(await heights('day-header')).toEqual([42]);
});

/** Kế hoạch tháng 11 (tiền để tiêu 4,2tr) và ba khoản ghi bù hôm qua 30/11, tổng 3,56tr. */
async function novemberRound(page: Page) {
  await finishOnboarding(page);
  await openTab(page, 'Ngân sách');
  await page.getByRole('button', { name: /^Chọn tháng/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Tháng 11\/2026/ }).click();
  await page.getByRole('button', { name: 'Lập ngân sách tháng 11' }).click();
  await fillAmount(page, page.getByTestId('plan-income'), '4200');
  await page.getByTestId('plan-save').click();
  for (const [k, c] of [['420', 'Ăn uống'], ['2900', 'Mua sắm'], ['240', 'Đi lại']] as const) {
    const add = await openAdd(page);
    const yesterday = add.getByRole('button', { name: 'Hôm qua', exact: true });
    if (await yesterday.isVisible()) await yesterday.click();
    await typeKeys(add, k);
    await add.getByRole('group', { name: 'Danh mục' }).getByRole('button', { name: c, exact: true }).click();
    await add.getByTestId('add-save').click();
    await expect(addScreen(page)).toHaveCount(0);
  }
}

test('D-67: Hết vòng — lần mở đầu của tháng mới, vòng lớn khép lại, số còn dư ở giữa, ba dòng tóm tắt; xem rồi thì không hiện lại', async ({ app: page }) => {
  test.setTimeout(60_000);
  await novemberRound(page);
  // Chưa mở lại app thì chưa có khoảnh khắc (kế hoạch tháng 11 vừa lập trong phiên này).
  await expect(page.getByTestId('round-screen')).toHaveCount(0);
  await page.reload();
  const round = page.getByRole('dialog', { name: 'Hết vòng tháng 11' });
  await expect(round).toBeVisible();
  // Từ thương hiệu luôn đi cùng một câu có số.
  await expect(round).toHaveAccessibleDescription('Tháng 11 dư 640.000 ₫.');
  await expect(round.getByTestId('round-left')).toHaveText('640.000');
  // Ngày không chi tính từ ngày bắt đầu dùng Orbit (khoản ghi bù sớm nhất 30/11), không tính 29 ngày trước đó.
  await expect(round.getByRole('listitem')).toHaveText([/Đã tiêu\s*3\.560\.000/, /Ngày tiêu nhiều nhất\s*30\/11 · 3,6tr/, /Ngày không chi\s*0/]);
  // Vòng lớn: cung Nắng dày 6 vẽ một lần trong 900 ms, chấm Nắng viền Trăng.
  const arc = round.locator('[data-testid="big-orbit"] path.orbit-draw');
  await expect(arc).toHaveAttribute('stroke', 'var(--color-vang-dam)');
  expect(await arc.evaluate((el) => getComputedStyle(el).animationDuration)).toBe('0.9s');
  await settle(page);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-het-vong.png' });
  // Trình duyệt máy tính (D-60): vòng giữ khung 375 ở giữa, màn cuộn được nên luôn tới được nút.
  await page.setViewportSize({ width: 1366, height: 600 });
  expect(Math.round((await round.getByTestId('big-orbit').boundingBox())!.width)).toBe(375);
  await round.getByRole('button', { name: 'Sang tháng 12' }).click();
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(round).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' })).toBeVisible();
  await page.reload();
  await expect(fab(page)).toBeVisible();
  await expect(page.getByTestId('round-screen')).toHaveCount(0);
});

test('D-67: máy bật Giảm chuyển động thì vòng lớn chỉ hiện mờ dần 150 ms', async ({ app: page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  const track = page.getByTestId('big-orbit').locator('path.orbit-draw');
  await expect(track).toBeVisible();
  expect(await track.evaluate((el) => [getComputedStyle(el).animationName, getComputedStyle(el).animationDuration])).toEqual(['orbit-fade-in', '0.15s']);
});

test('D-67: lần mở đầu có vòng trống, chấm Nắng ở vạch xuất phát; màn Ghi có tờ giấy bo 28 và chip danh mục có emoji', async ({ app: page }) => {
  await page.goto('./');
  const orbit = page.getByTestId('big-orbit');
  await expect(orbit).toBeVisible();
  // Vòng trống: không có cung, chính đường vòng được vẽ ra; chấm nằm ở vạch xuất phát (mép trái).
  await expect(orbit.locator('path')).toHaveCount(1);
  await expect(orbit.locator('path')).toHaveClass('orbit-draw');
  const box = (await orbit.boundingBox())!;
  const dot = (await page.getByTestId('big-orbit-dot').boundingBox())!;
  expect(dot.x - box.x).toBeLessThan(box.width * 0.1);
  await settle(page);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-lan-mo-dau.png' });

  await page.getByTestId('onboarding-start').click();
  const add = await openAdd(page);
  const paper = add.getByTestId('add-paper');
  await expect(paper).toHaveCSS('border-top-left-radius', '28px');
  // Tờ giấy gối lên dải Trăng: mép trên tờ nằm trên mép dưới khối số tiền + 28.
  const amountBottom = await add.getByTestId('amount-preview').evaluate((el) => el.getBoundingClientRect().bottom);
  expect((await paper.boundingBox())!.y).toBeLessThan(amountBottom + 28);
  const chip = add.getByRole('group', { name: 'Danh mục' }).getByRole('button', { name: 'Ăn uống', exact: true });
  await expect(chip).toContainText('🍜');
  await expect(chip.locator('span[aria-hidden="true"]')).toHaveText('🍜');
});
