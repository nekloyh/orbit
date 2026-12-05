/** v0.13 (D-81): Nhập nhanh trên màn Ghi. OpenAI giả lập bằng page.route; micro giả lập (MediaRecorder). */
import type { Page } from '@playwright/test';
import { mockOpenAI, saveFakeKey, schemaName } from './ai-mock';
import { addScreen, back, expect, finishOnboarding, onboardWithPlan, openAdd, settle, test, typeKeys } from './fixtures';

// Ảnh PNG 2 × 2 thật (trình duyệt giải mã được để thu nhỏ).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');

/** Micro giả: MediaRecorder ghi audio/mp4, dừng thì trả một khúc âm thanh; đếm số lần trả micro. */
async function fakeMic(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { micOff?: number };
    const track = { stop: () => (w.micOff = (w.micOff ?? 0) + 1) };
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => ({ getTracks: () => [track] }) }, configurable: true });
    class FakeRecorder {
      static isTypeSupported = (m: string) => m === 'audio/mp4';
      state = 'inactive';
      mimeType = 'audio/mp4';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: (() => void) | null = null;
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob([new Uint8Array([0, 1, 2, 3])], { type: 'audio/mp4' }) });
        this.onstop?.();
      }
    }
    (window as unknown as { MediaRecorder: unknown }).MediaRecorder = FakeRecorder;
  });
}

/** Chữ nghe được lần lượt theo từng lần ghi âm; hết danh sách thì lặp câu cuối. */
async function fakeTranscribe(page: Page, texts: string[]) {
  const heard: { model: string | null; language: string | null; file: string | null }[] = [];
  // Đăng ký sau mockOpenAI nên được ưu tiên: thân yêu cầu là multipart, không phải JSON.
  await page.route('https://api.openai.com/v1/audio/transcriptions', async (route) => {
    const raw = route.request().postData() ?? '';
    const field = (name: string) => new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)`).exec(raw)?.[1] ?? null;
    heard.push({ model: field('model'), language: field('language'), file: /filename="([^"]+)"/.exec(raw)?.[1] ?? null });
    await route.fulfill({ json: { text: texts[Math.min(heard.length - 1, texts.length - 1)], usage: { total_tokens: 116 } } });
  });
  return heard;
}

test('D-81: Nói ở chỗ nút Lưu; đang nghe chỉ là vòng tròn; nhiều khoản sang trang Kiểm tra, sửa khoản bằng màn Ghi, đổi danh mục khoản chưa chắc', async ({ app: page }) => {
  test.setTimeout(90_000);
  await fakeMic(page);
  const calls = await mockOpenAI(page, {
    chat: () => ({
      items: [
        { note: 'ăn phở', amount: 45_000, kind: 'expense', category: 'Ăn uống', dayOffset: 0 },
        { note: 'đi grab', amount: 60_000, kind: 'expense', category: 'Khác', dayOffset: 0 },
      ],
    }),
  });
  const heard = await fakeTranscribe(page, ['Sáng ăn phở, bốn mươi lăm nghìn, đi grab sáu chục.', '']);
  await finishOnboarding(page);
  await saveFakeKey(page);
  // Lưu key không bật đọc ảnh và giọng nói.
  await expect(page.getByRole('switch', { name: 'Nhập bằng giọng nói' })).toHaveAttribute('aria-checked', 'false');
  await back(page);
  await back(page);

  // Chưa gõ số: chỗ nút Lưu là Nói, núm Ảnh bên trái. Gõ một chữ số là về Lưu; xóa hết lại là Nói.
  const add = await openAdd(page);
  await expect(add.getByTestId('add-save')).toHaveCount(0);
  await expect(add.getByTestId('quick-photo')).toBeVisible();
  // Bàn phím đứng yên khi Nói + Ảnh đổi thành Lưu (núm Ảnh cao bằng nút Lưu).
  const pad = add.getByRole('group', { name: 'Bàn phím số' });
  await settle(page);
  const padBefore = await pad.boundingBox();
  await typeKeys(add, '3');
  await expect(add.getByTestId('quick-voice')).toHaveCount(0);
  await expect(add.getByTestId('add-save')).toHaveText('Lưu khoản chi');
  expect((await pad.boundingBox())?.y).toBe(padBefore?.y);
  await typeKeys(add, '<');
  await expect(add.getByTestId('quick-voice')).toBeVisible();
  await expect(add.getByTestId('open-type')).toHaveText('Gõ câu');
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-ghi-noi-anh.png' });

  // Lần đầu bấm Nói: hỏi bật ngay tại chỗ.
  await add.getByTestId('quick-voice').click();
  const consent = page.getByRole('dialog', { name: 'Nhập bằng giọng nói' });
  await expect(consent.getByTestId('quick-consent')).toContainText('Đoạn ghi âm sẽ được gửi tới OpenAI');
  await consent.getByTestId('quick-allow').click();
  // Đang nghe: một vòng tròn trên khối Trăng, không đếm giây; nút chính là Xong, ✕ để hủy.
  const hero = add.getByTestId('quick-hero');
  await expect(hero).toHaveAttribute('data-step', 'listen');
  await expect(hero).toHaveText('Nói tên món và số tiền, nhiều khoản cũng được');
  await expect(add.getByTestId('quick-done')).toHaveText('Xong');
  await expect(add.getByTestId('quick-cancel')).toBeVisible();
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-dang-nghe.png' });
  await add.getByTestId('quick-done').click();

  // Hai khoản: trang Kiểm tra, chữ nghe được đã đổi số bằng chữ thành số viết.
  const review = page.getByTestId('review');
  await expect(review.getByTestId('review-title')).toHaveText('Kiểm tra 2 khoản');
  await expect(review.getByTestId('review-heard')).toHaveText('“Sáng ăn phở 45.000, đi grab 60.”');
  await expect(review.getByTestId('review-total')).toHaveText('105.000 đồng');
  await expect(review.getByTestId('review-source')).toHaveText('Tách bằng AI · gpt-5.4-mini · 420 token');
  expect(heard[0]).toEqual({ model: 'gpt-4o-mini-transcribe', language: 'vi', file: 'noi.m4a' });
  expect(await page.evaluate(() => (window as unknown as { micOff?: number }).micOff)).toBe(1); // micro trả lại ngay khi dừng
  const tach = calls.filter((c) => c.body && schemaName(c.body) === 'tach_cau');
  expect(tach).toHaveLength(1);
  // Khoản rơi vào Khác có viền cam và chữ "kiểm lại".
  const rows = review.getByTestId('review-item');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toContainText('Khác · kiểm lại');
  await expect(review.locator('[data-unsure]')).toHaveCount(1);
  await settle(page);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-kiem-tra.png' });

  // Chạm núm để đổi danh mục: hết "kiểm lại".
  await rows.nth(1).getByTestId('review-knob').click();
  const cats = page.getByRole('dialog', { name: 'Chọn danh mục' });
  await cats.getByRole('group', { name: 'Tất cả danh mục' }).getByRole('button', { name: 'Đi lại', exact: true }).click();
  await expect(rows.nth(1)).toContainText('Đi lại');
  await expect(review.locator('[data-unsure]')).toHaveCount(0);

  // Chạm dòng: sửa khoản đó bằng chính màn Ghi (‹, "Khoản 1 / 2", Xong).
  await rows.nth(0).click();
  const edit = page.getByRole('dialog', { name: 'Sửa khoản' });
  await expect(edit.getByTestId('add-context')).toHaveText('Khoản 1 / 2');
  await expect(edit.getByTestId('amount-preview')).toHaveText('45.000');
  await expect(edit.getByTestId('quick-voice')).toHaveCount(0);
  await typeKeys(edit, '50');
  await edit.getByLabel('Ghi chú').fill('phở bò');
  await edit.getByLabel('Ghi chú').blur();
  await edit.getByTestId('add-save').click();
  await expect(edit).toHaveCount(0);
  await expect(rows.nth(0)).toContainText('phở bò');
  await expect(rows.nth(0)).toContainText('50.000');

  // Thêm khoản bằng màn Ghi, rồi bỏ nó.
  await review.getByTestId('review-add').click();
  await expect(edit.getByTestId('add-context')).toHaveText('Khoản mới');
  await edit.getByTestId('draft-remove').click();
  await expect(rows).toHaveCount(2);

  await review.getByTestId('review-save').click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 2 khoản, chi 110.000 ₫');
  await expect(addScreen(page)).toHaveCount(0);

  // Không nghe được chữ nào: câu (rỗng) sang Gõ câu kèm lời nhắc, không mất gì.
  const add2 = await openAdd(page);
  await add2.getByTestId('quick-voice').click();
  await add2.getByTestId('quick-done').click();
  const typed = page.getByRole('dialog', { name: 'Gõ câu' });
  await expect(typed.getByTestId('type-note')).toHaveText('Chưa nghe rõ. Nói lại, hoặc gõ câu ở đây.');
  await expect(typed.getByTestId('type-text')).toHaveValue('');
});

test('D-81: một ảnh chuyển khoản điền thẳng vào màn Ghi, gắn khoản cố định; ảnh tiền vào sang tab Thu; nhiều ảnh sang trang Kiểm tra', async ({ app: page }) => {
  test.setTimeout(90_000);
  let photo = 0;
  const reads = [
    { type: 'transfer', amount: 2_000_000, kind: 'expense', date: '2026-12-01', note: 'tiền nhà tháng 12', category: 'Hóa đơn & Nhà ở' },
    { type: 'transfer', amount: 500_000, kind: 'income', date: '2026-12-01', note: 'bạn trả tiền', category: 'Khác' },
    { type: 'receipt', amount: 128_000, kind: 'expense', date: '2026-12-01', note: 'quán cơm', category: 'Ăn uống' },
    { type: 'receipt', amount: 35_000, kind: 'expense', date: '2026-11-30', note: 'cà phê', category: 'Cà phê/Đồ uống' },
  ];
  const calls = await mockOpenAI(page, { chat: (body) => (schemaName(body) === 'doc_anh' ? reads[photo++] : {}) });
  await onboardWithPlan(page, { income: '6200', fixed: { name: 'Tiền nhà', amount: '2KK' } });
  await saveFakeKey(page);
  await back(page);
  await back(page);

  // Một ảnh: hỏi bật trước; "Bật và chọn ảnh" mở ngay ô chọn tệp; kết quả điền vào màn Ghi.
  let add = await openAdd(page);
  await add.getByTestId('quick-photo').click();
  const consent = page.getByRole('dialog', { name: 'Đọc ảnh hóa đơn' });
  await expect(consent.getByTestId('quick-consent')).toContainText('Ảnh sẽ được gửi tới OpenAI');
  let chooser = page.waitForEvent('filechooser');
  await consent.getByTestId('quick-allow').click();
  await (await chooser).setFiles({ name: 'chuyen-khoan.png', mimeType: 'image/png', buffer: PNG });
  await expect(add.getByTestId('amount-preview')).toHaveText('2.000.000');
  await expect(add.getByLabel('Ghi chú')).toHaveValue('tiền nhà tháng 12');
  await expect(add.getByTestId('quick-filled')).toHaveText('AI điền');
  await expect(add.getByRole('group', { name: 'Hóa đơn chưa trả' })).toContainText('Tiền nhà');
  const sent = calls.find((c) => c.body && schemaName(c.body) === 'doc_anh')!;
  const content = (sent.body!.messages as { content: unknown }[])[1]!.content as { type: string; image_url?: { url: string } }[];
  expect(content[1]!.image_url!.url).toMatch(/^data:image\/jpeg;base64,/);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-anh-dien-ghi.png' });
  await add.getByTestId('add-save').click();
  await expect(addScreen(page)).toHaveCount(0);
  // Đã gắn khoản cố định: "Còn để tiêu" không đổi.
  await expect(page.getByTestId('overview-left')).toHaveText('4.200.000');

  // Ảnh tiền vào: sang tab Thu, rơi vào Khác nên "kiểm lại".
  add = await openAdd(page);
  chooser = page.waitForEvent('filechooser');
  await add.getByTestId('quick-photo').click();
  await (await chooser).setFiles({ name: 'nhan-tien.png', mimeType: 'image/png', buffer: PNG });
  await expect(add.getByTestId('add-type')).toContainText('Thu');
  await expect(add.getByTestId('amount-preview')).toHaveText('500.000');
  await expect(add.getByTestId('quick-filled')).toHaveText('AI điền · kiểm lại');
  await add.getByRole('button', { name: 'Đóng' }).click();

  // Hai ảnh một lượt: trang Kiểm tra, chia theo ngày, có ảnh thu nhỏ.
  add = await openAdd(page);
  chooser = page.waitForEvent('filechooser');
  await add.getByTestId('quick-photo').click();
  await (await chooser).setFiles([
    { name: 'hoa-don-1.png', mimeType: 'image/png', buffer: PNG },
    { name: 'hoa-don-2.png', mimeType: 'image/png', buffer: PNG },
  ]);
  const review = page.getByTestId('review');
  await expect(review.getByTestId('review-title')).toHaveText('Kiểm tra 2 khoản');
  await expect(review.getByTestId('review-source')).toHaveText('Đọc 2 ảnh bằng AI · 840 token · ảnh không được lưu');
  await expect(review.getByRole('region')).toHaveCount(2); // hai ngày
  await expect(review.getByTestId('review-item').locator('img')).toHaveCount(2);
  await review.getByTestId('review-save').click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 2 khoản, chi 163.000 ₫');
});

test('D-81: Gõ câu một khoản điền vào màn Ghi; không có key thì không có Nói, Ảnh và vẫn tách trên máy', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  await expect(add.getByTestId('quick-voice')).toHaveCount(0);
  await expect(add.getByTestId('quick-photo')).toHaveCount(0);
  await expect(add.getByTestId('add-save')).toBeDisabled();
  await add.getByTestId('open-type').click();
  const typed = page.getByRole('dialog', { name: 'Gõ câu' });
  await typed.getByTestId('type-text').fill('hôm qua cà phê 35');
  await typed.getByTestId('type-split').click();
  await expect(typed).toHaveCount(0);
  await expect(add.getByTestId('amount-preview')).toHaveText('35.000');
  await expect(add.getByTestId('add-date')).toHaveText('Hôm qua, 30/11');
  await expect(add.getByLabel('Ghi chú')).toHaveValue('cà phê');
  await expect(add.getByRole('group', { name: 'Danh mục' }).getByRole('button', { name: 'Cà phê/Đồ uống' })).toHaveAttribute('aria-pressed', 'true');
  await expect(add.getByTestId('quick-filled')).toHaveText('Tách trên máy');
  await add.getByTestId('add-save').click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 35.000 ₫');
});
