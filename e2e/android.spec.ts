/**
 * Galaxy S9+ (D-75): Chromium khổ 412 × 774 (app đã cài, sau thanh trạng thái và ba nút Android), không tai thỏ.
 * Chạy trong project `galaxy-s9plus` của playwright.config.ts; project iPhone bỏ qua file này.
 */
import { test as base, expect, type Download, type Page } from '@playwright/test';
import { mockOpenAI, saveFakeKey } from './ai-mock';
import { NOW, addScreen, back, finishOnboarding, onboardWithPlan, openAdd, openBackupPage, openTab, settle, tapSplit, typeKeys } from './fixtures';

const test = base.extend<{ app: Page }>({
  /** App đã cài trên Android: display-mode standalone (giả lập qua navigator.standalone), không vùng an toàn, giờ cố định. */
  app: async ({ page }, use) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true, configurable: true }));
    await page.clock.setFixedTime(NOW);
    await use(page);
  },
});

async function noSideScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

test('D-75: khổ 412 × 774 — bốn tab và màn Ghi không tràn ngang; thanh tab, số chính, ba núm Ngân sách nằm gọn', async ({ app: page }) => {
  await onboardWithPlan(page, { income: '6200', fixed: { name: 'Tiền nhà', amount: '2KK' } });
  await expect(page.getByTestId('overview-left')).toHaveText('4.200.000');
  const bar = (await page.getByTestId('tab-bar').boundingBox())!;
  expect(bar.y + bar.height).toBeLessThanOrEqual(774);
  expect(Math.round(bar.width)).toBe(412 - 32);
  await noSideScroll(page);
  await page.screenshot({ path: 'test-results/screens/galaxy-s9plus-tong-quan.png' });
  for (const [tab, shot] of [['Giao dịch', 'giao-dich'], ['Thống kê', 'thong-ke'], ['Ngân sách', 'ngan-sach']] as const) {
    await openTab(page, tab);
    // Ngân sách tải riêng từ v0.16.3: chờ khối đầu vẽ xong rồi mới đo và chụp.
    if (tab === 'Ngân sách') await expect(page.getByTestId('tile-wallets')).toBeVisible();
    await noSideScroll(page);
    await page.screenshot({ path: `test-results/screens/galaxy-s9plus-${shot}.png` });
  }
  const tiles = await page.locator('[data-testid^="tile-"]').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tiles).size).toBe(1); // ba núm một hàng
  const add = await openAdd(page);
  await expect(add.getByTestId('add-save')).toBeInViewport();
  await noSideScroll(page);
  await page.screenshot({ path: 'test-results/screens/galaxy-s9plus-ghi.png' });
});

test('D-75: nút Quay lại của Android đóng lớp trên cùng (thẻ chọn, màn Ghi, bảng, trang), ở tab khác thì về Tổng quan', async ({ app: page }) => {
  await onboardWithPlan(page, { income: '6200' });
  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
  const current = (name: string) => expect(nav.getByRole('button', { name: new RegExp(`^${name}`) })).toHaveAttribute('aria-current', 'page');

  // Màn Ghi có thẻ loại khoản đang mở: lần đầu đóng thẻ, lần sau đóng màn Ghi.
  const add = await openAdd(page);
  await add.getByTestId('add-type').click();
  await expect(add.getByTestId('type-menu')).toBeVisible();
  await page.goBack();
  await expect(add.getByTestId('type-menu')).toHaveCount(0);
  await expect(addScreen(page)).toBeVisible();
  await page.goBack();
  await expect(addScreen(page)).toHaveCount(0);
  await current('Tổng quan');

  // Tab Ngân sách → trang Ví → bảng Thêm ví: lùi từng lớp, rồi về Tổng quan.
  await openTab(page, 'Ngân sách');
  await page.getByTestId('tile-wallets').click();
  const wallets = page.getByRole('region', { name: 'Ví' });
  await page.getByTestId('wallet-add').click();
  const sheet = page.getByRole('dialog', { name: 'Thêm ví' });
  await expect(sheet).toBeVisible();
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(wallets).toBeVisible();
  await page.goBack();
  await expect(wallets).toHaveCount(0);
  await current('Ngân sách');
  await page.goBack();
  await current('Tổng quan');
  await expect(page).toHaveURL(/\/orbit\/$/);

  // Đóng bằng nút trong app thì lịch sử cũng lùi theo: không còn mục thừa, Quay lại tiếp theo là thoát app.
  await page.getByRole('button', { name: 'Tài khoản và cài đặt' }).click();
  await page.getByRole('button', { name: 'Kiểm tra thiết bị' }).click();
  await expect(page.getByTestId('diag-viewport')).toContainText('Khổ màn 412 × 774 điểm');
  await page.getByRole('button', { name: 'Quay lại' }).last().click();
  await page.getByRole('button', { name: 'Quay lại' }).last().click();
  await expect(page.getByRole('region', { name: 'Cài đặt' })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (history.state as { orbit?: number } | null)?.orbit ?? 0)).toBe(0);
});

test('D-81: Nhập nhanh trên khổ 412 — Nói, Ảnh vừa một hàng; Quay lại lùi từng lớp: đang nghe → màn Ghi, sửa khoản → Kiểm tra → (hỏi bỏ) → màn Ghi → đóng', async ({ app: page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => undefined }] }) }, configurable: true });
    class FakeRecorder {
      static isTypeSupported = (m: string) => m === 'audio/webm';
      state = 'inactive';
      mimeType = 'audio/webm';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: (() => void) | null = null;
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob([new Uint8Array([0, 1, 2, 3])], { type: 'audio/webm' }) });
        this.onstop?.();
      }
    }
    (window as unknown as { MediaRecorder: unknown }).MediaRecorder = FakeRecorder;
  });
  await mockOpenAI(page, {
    chat: () => ({
      items: [
        { note: 'ăn phở', amount: 45_000, kind: 'expense', category: 'Ăn uống', dayOffset: 0 },
        { note: 'đi grab', amount: 60_000, kind: 'expense', category: 'Đi lại', dayOffset: -1 },
      ],
    }),
  });
  await page.route('https://api.openai.com/v1/audio/transcriptions', (route) => route.fulfill({ json: { text: 'ăn phở 45 nghìn, hôm qua đi grab 60 nghìn', usage: { total_tokens: 90 } } }));
  await onboardWithPlan(page, { income: '6200' });
  await saveFakeKey(page);
  await page.getByRole('switch', { name: 'Nhập bằng giọng nói' }).click();
  await back(page);
  await back(page);

  const add = await openAdd(page);
  await expect(add.getByTestId('quick-voice')).toBeInViewport();
  await expect(add.getByTestId('quick-photo')).toBeInViewport();
  await noSideScroll(page);
  await page.screenshot({ path: 'test-results/screens/galaxy-s9plus-ghi-noi-anh.png' });

  // Đang nghe: Quay lại hủy nghe, màn Ghi vẫn mở.
  await add.getByTestId('quick-voice').click();
  await expect(add.getByTestId('quick-hero')).toHaveAttribute('data-step', 'listen');
  await page.goBack();
  await expect(add.getByTestId('quick-hero')).toHaveCount(0);
  await expect(add.getByTestId('quick-voice')).toBeVisible();

  // Nghe xong: trang Kiểm tra; sửa khoản → Quay lại về danh sách → Quay lại về màn Ghi → Quay lại đóng màn Ghi.
  await add.getByTestId('quick-voice').click();
  await add.getByTestId('quick-done').click();
  const review = page.getByTestId('review');
  await expect(review.getByTestId('review-title')).toHaveText('Kiểm tra 2 khoản');
  await noSideScroll(page);
  await settle(page);
  await page.screenshot({ path: 'test-results/screens/galaxy-s9plus-kiem-tra.png' });
  await review.getByTestId('review-item').first().click();
  const edit = page.getByRole('dialog', { name: 'Sửa khoản' });
  await expect(edit.getByTestId('add-save')).toBeInViewport();
  await page.goBack();
  await expect(edit).toHaveCount(0);
  await expect(review).toBeVisible();
  // v0.16.3: còn 2 khoản chưa lưu thì Quay lại hỏi trước; Quay lại lần nữa là "Tiếp tục sửa"; "Bỏ" mới về màn Ghi.
  await page.goBack();
  const ask = page.getByRole('dialog', { name: 'Bỏ 2 khoản chưa lưu?' });
  await expect(ask).toBeVisible();
  await page.goBack();
  await expect(ask).toHaveCount(0);
  await expect(review.getByTestId('review-item')).toHaveCount(2);
  await page.goBack();
  await ask.getByRole('button', { name: 'Bỏ', exact: true }).click();
  await expect(review).toHaveCount(0);
  await expect(addScreen(page)).toBeVisible();
  await page.goBack();
  await expect(addScreen(page)).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (history.state as { orbit?: number } | null)?.orbit ?? 0)).toBe(0);
});

test('v0.16.3: Quay lại ở bảng Chia tiền đã gõ thì hỏi, Quay lại lần nữa giữ bảng; ô tìm ở Giao dịch đóng trước khi về Tổng quan', async ({ app: page }) => {
  await finishOnboarding(page);
  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
  const current = (name: string) => expect(nav.getByRole('button', { name: new RegExp(`^${name}`) })).toHaveAttribute('aria-current', 'page');
  const orbitState = () => page.evaluate(() => (history.state as { orbit?: number } | null)?.orbit ?? 0);

  const add = await openAdd(page);
  await typeKeys(add, '120');
  await tapSplit(add);
  const sheet = page.getByRole('dialog', { name: 'Chia tiền' });
  await sheet.getByLabel('Tên người 2').fill('Minh');
  await page.goBack();
  const ask = page.getByRole('dialog', { name: 'Bỏ thay đổi?' });
  await expect(ask).toBeVisible();
  // Đang hỏi mà bấm Quay lại: là "Tiếp tục sửa", bảng và chữ đã gõ còn nguyên.
  await page.goBack();
  await expect(ask).toHaveCount(0);
  await expect(sheet.getByLabel('Tên người 2')).toHaveValue('Minh');
  // "Bỏ": bảng đóng, màn Ghi còn; Quay lại tiếp đóng màn Ghi, lịch sử không còn mục thừa.
  await page.goBack();
  await ask.getByRole('button', { name: 'Bỏ', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(addScreen(page)).toBeVisible();
  await page.goBack();
  await expect(addScreen(page)).toHaveCount(0);
  await expect.poll(orbitState).toBe(0);

  // Ô tìm đang mở: Quay lại đóng ô tìm (vẫn ở Giao dịch), lần sau mới về Tổng quan.
  await openTab(page, 'Giao dịch');
  await page.getByRole('button', { name: 'Tìm giao dịch' }).click();
  const search = page.getByRole('textbox', { name: 'Tìm theo ghi chú' });
  await search.fill('phở');
  await page.goBack();
  await expect(search).toHaveCount(0);
  await current('Giao dịch');
  await expect(page.getByRole('button', { name: 'Tìm giao dịch' })).toBeVisible();
  await page.goBack();
  await current('Tổng quan');
  await expect.poll(orbitState).toBe(0);
});

test('U-02 v0.16.3: Chrome Android không chia sẻ được file .json — lời hướng dẫn nói tải về Tải xuống; bấm hai lần chỉ tải một lần', async ({ app: page }) => {
  await page.addInitScript(() => {
    // Như Chrome Android: chia sẻ được .csv (text/*), không chia sẻ được .json.
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: (d: ShareData) => !(d.files ?? []).some((f) => f.name.endsWith('.json')),
    });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async () => undefined });
  });
  await finishOnboarding(page);
  await openBackupPage(page);
  await expect(page.getByTestId('backup-where')).toContainText('Hai file tải về thư mục Tải xuống của máy. Muốn giữ ở nơi khác thì tải lên Drive.');
  await expect(page.getByTestId('backup-where')).not.toContainText('bảng chia sẻ');
  const downloads: Download[] = [];
  page.on('download', (d) => downloads.push(d));
  await page.getByTestId('backup-now').dblclick();
  await expect(page.getByTestId('toast')).toHaveText('Đã tải file sao lưu vào thư mục Tải xuống');
  await expect.poll(() => downloads.length).toBe(2);
  await page.waitForTimeout(500);
  expect(downloads.map((d) => d.suggestedFilename())).toEqual(['orbit-sao-luu-2026-12-01-0900.json', 'orbit-giao-dich-2026-12-01-0900.csv']);
});

test('v0.16.3: "+ Khoản vay" mở màn Ghi ở Vay nợ, Quay lại đóng màn Ghi và vẫn ở trang Vay nợ; núm Vay nợ kèm "được nợ" vừa khổ 412', async ({ app: page }) => {
  await finishOnboarding(page);
  await openTab(page, 'Ngân sách');
  await page.getByTestId('tile-debts').click();
  const debts = page.getByRole('region', { name: 'Vay nợ' });
  await expect(debts).toBeVisible();
  await page.getByTestId('debts-add').click();
  const add = addScreen(page);
  await expect(add.getByTestId('add-type')).toHaveText('Vay nợ');
  await page.goBack();
  await expect(addScreen(page)).toHaveCount(0);
  await expect(debts).toBeVisible();

  // Ghi xong cũng về trang Vay nợ, khoản mới có trong danh sách.
  await page.getByTestId('debts-add').click();
  await typeKeys(add, '12KK');
  await add.getByRole('button', { name: '+ Người mới' }).click();
  await add.getByLabel('Tên người').fill('Minh');
  await add.getByLabel('Tên người').press('Enter');
  await add.getByRole('button', { name: 'Lưu khoản cho vay' }).click();
  await expect(addScreen(page)).toHaveCount(0);
  await expect(debts.getByRole('button', { name: /Cho vay · Minh/ })).toContainText('còn 12tr');

  // Quay lại đóng trang Vay nợ: núm "Vay nợ 0 · được nợ 12tr" nằm trọn trong núm, ba núm một hàng, không tràn ngang.
  await page.goBack();
  await expect(debts).toHaveCount(0);
  const note = page.getByTestId('tile-debts-note');
  await expect(note).toHaveText('được nợ 12tr');
  expect(await note.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  expect(Math.round((await note.boundingBox())!.height)).toBe(16); // một dòng
  const tiles = await page.locator('[data-testid^="tile-"][aria-label]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
  expect(new Set(tiles.map((r) => Math.round(r.top))).size).toBe(1);
  for (const r of tiles) expect(r.right).toBeLessThanOrEqual(412);
  await noSideScroll(page);
  await expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 8_000 });
  await settle(page);
  await page.screenshot({ path: 'test-results/screens/galaxy-s9plus-ngan-sach-vay-no.png' });
});
