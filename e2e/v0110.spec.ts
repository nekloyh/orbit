/** v0.11 (SPEC-v0.10 mục 3, D-77): Nhập nhanh bằng ảnh và giọng nói. OpenAI giả lập bằng page.route; micro giả lập. */
import { mockOpenAI, saveFakeKey, schemaName } from './ai-mock';
import { back, expect, finishOnboarding, onboardWithPlan, openAdd, openTab, record, test } from './fixtures';

// Ảnh PNG 2 × 2 thật (trình duyệt giải mã được để thu nhỏ).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');

test('D-77: ảnh và giọng nói tắt sẵn; bật ngay trong bảng; ảnh chuyển khoản thành một khoản gắn khoản cố định; câu nói có số bằng chữ được tách', async ({ app: page }) => {
  test.setTimeout(90_000);
  // Micro giả: MediaRecorder ghi audio/mp4, dừng thì trả một khúc âm thanh.
  await page.addInitScript(() => {
    const track = { stop: () => ((window as unknown as { micOff: number }).micOff = ((window as unknown as { micOff?: number }).micOff ?? 0) + 1) };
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
  const calls = await mockOpenAI(page, {
    chat: (body) =>
      schemaName(body) === 'doc_anh'
        ? { type: 'transfer', amount: 2_000_000, kind: 'expense', date: '2026-12-01', note: 'tiền nhà tháng 12', category: 'Hóa đơn & Nhà ở' }
        : {
            items: [
              { note: 'ăn phở', amount: 45_000, kind: 'expense', category: 'Ăn uống', dayOffset: 0 },
              { note: 'đi grab', amount: 60_000, kind: 'expense', category: 'Đi lại', dayOffset: 0 },
            ],
          },
  });
  const heard: { model: string | null; language: string | null; file: string | null }[] = [];
  // Đăng ký sau mockOpenAI nên được ưu tiên: thân yêu cầu là multipart, không phải JSON.
  await page.route('https://api.openai.com/v1/audio/transcriptions', async (route) => {
    const raw = route.request().postData() ?? '';
    const field = (name: string) => new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)`).exec(raw)?.[1] ?? null;
    heard.push({ model: field('model'), language: field('language'), file: /filename="([^"]+)"/.exec(raw)?.[1] ?? null });
    await route.fulfill({ json: { text: 'Sáng ăn phở, bốn mươi lăm nghìn, đi grab sáu chục.', usage: { total_tokens: 116 } } });
  });

  await onboardWithPlan(page, { income: '6200', fixed: { name: 'Tiền nhà', amount: '2KK' } });
  await saveFakeKey(page);
  // Lưu key bật sẵn các tính năng cũ, nhưng không bật đọc ảnh và giọng nói.
  await expect(page.getByRole('switch', { name: 'Nhập bằng câu' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('switch', { name: 'Đọc ảnh hóa đơn' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('switch', { name: 'Nhập bằng giọng nói' })).toHaveAttribute('aria-checked', 'false');
  await back(page);
  await back(page);

  await expect(page.locator('[data-date="2026-12-05"]')).toHaveAttribute('aria-label', /có hóa đơn tới hạn/);
  // Ảnh: bấm Chọn ảnh thì hỏi bật trước; "Bật và chọn ảnh" mở ngay ô chọn tệp.
  let add = await openAdd(page);
  await add.getByRole('button', { name: 'Nhập nhanh' }).click();
  let sheet = page.getByRole('dialog', { name: 'Nhập nhanh' });
  await sheet.getByTestId('quick-pick').click();
  await expect(sheet.getByTestId('quick-consent')).toContainText('Ảnh sẽ được gửi tới OpenAI');
  const chooser = page.waitForEvent('filechooser');
  await sheet.getByTestId('quick-allow').click();
  await (await chooser).setFiles({ name: 'chuyen-khoan.png', mimeType: 'image/png', buffer: PNG });
  const item = sheet.getByTestId('sentence-item');
  await expect(item).toHaveCount(1);
  await expect(item).toContainText('−2.000.000');
  await expect(item.getByLabel('Ghi chú khoản 1')).toHaveValue('tiền nhà tháng 12');
  await expect(sheet.getByTestId('sentence-bill')).toHaveText('Trả khoản cố định "Tiền nhà"Bỏ liên kết');
  await expect(sheet.getByTestId('sentence-source')).toHaveText('Đọc ảnh bằng AI · gpt-5.4-mini · 420 token · ảnh không được lưu');
  const photo = calls.find((c) => c.body && schemaName(c.body) === 'doc_anh')!;
  expect(photo.body!.model).toBe('gpt-5.4-mini');
  const content = (photo.body!.messages as { content: unknown }[])[1]!.content as { type: string; image_url?: { url: string } }[];
  expect(content[1]!.image_url!.url).toMatch(/^data:image\/jpeg;base64,/);
  await sheet.getByTestId('sentence-save').click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 1 khoản, chi 2.000.000 ₫');
  // Khoản đã gắn khoản cố định: "Còn để tiêu" không đổi (tiền nhà vốn đã nằm ngoài tiền để tiêu).
  await expect(page.getByTestId('overview-left')).toHaveText('4.200.000');
  // Hóa đơn ngày 5 đã trả: ô lịch không còn báo hóa đơn tới hạn.
  await expect(page.locator('[data-date="2026-12-05"]')).not.toHaveAttribute('aria-label', /có hóa đơn tới hạn/);

  // Giọng nói: hỏi bật, ghi âm, Dừng, chữ có số bằng chữ được đổi sang số viết rồi tách.
  add = await openAdd(page);
  await add.getByRole('button', { name: 'Nhập nhanh' }).click();
  sheet = page.getByRole('dialog', { name: 'Nhập nhanh' });
  await sheet.getByTestId('quick-voice').click();
  await expect(sheet.getByTestId('quick-consent')).toContainText('Đoạn ghi âm sẽ được gửi tới OpenAI');
  await sheet.getByTestId('quick-allow').click();
  await expect(sheet.getByTestId('quick-status')).toHaveText('Đang nghe… nói như khi gõ: phở 45, grab 60');
  await sheet.getByTestId('quick-stop').click();
  await expect(sheet.getByLabel('Gõ một câu, nhiều khoản')).toHaveValue('Sáng ăn phở 45.000, đi grab 60.');
  await expect(sheet.getByTestId('sentence-item')).toHaveCount(2);
  await expect(sheet.getByTestId('sentence-source')).toHaveText('Nghe bằng AI · 116 token · Tách bằng AI · gpt-5.4-mini · 420 token');
  expect(heard).toEqual([{ model: 'gpt-4o-mini-transcribe', language: 'vi', file: 'noi.m4a' }]);
  // Micro được trả lại ngay khi dừng.
  expect(await page.evaluate(() => (window as unknown as { micOff?: number }).micOff)).toBe(1);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-nhap-nhanh-v0110.png' });
});

test('D-78: chọn giọng Cà khịa ở Cài đặt → AI; Hỏi Orbit gửi đúng giọng, số liệu và bước kiểm số như cũ', async ({ app: page }) => {
  const ROUTE = { fn: 'top_category', period: 'this_month', month: 0, category: '(không)', wallet: '(không)' };
  const calls = await mockOpenAI(page, {
    chat: (body) => (schemaName(body) === 'chon_ham' ? ROUTE : { answer: 'Mua sắm ngốn nhất: 320.000 ₫, chiếm 100%. Ví đang giảm cân thay bạn.' }),
  });
  await finishOnboarding(page);
  await record(page, '320', 'Mua sắm');
  await saveFakeKey(page);
  const tone = page.getByLabel('Giọng nhận xét');
  await expect(tone).toHaveValue('diu');
  await expect(page.getByTestId('ai-tone-sample')).toContainText('Tuần tới thử bớt vài ly xem sao.');
  await tone.selectOption('khia');
  await expect(page.getByTestId('ai-tone-sample')).toContainText('Quán sắp khắc tên bạn lên ghế rồi.');
  await back(page);
  await back(page);

  await openTab(page, 'Thống kê');
  await page.getByTestId('open-ask').click();
  const ask = page.getByRole('region', { name: 'Hỏi Orbit' });
  await ask.getByLabel('Hỏi về chi tiêu').fill('khoản nào ngốn tiền nhất?');
  await ask.getByTestId('ask-submit').click();
  await expect(ask.getByTestId('ask-text')).toHaveText('Mua sắm ngốn nhất: 320.000 ₫, chiếm 100%. Ví đang giảm cân thay bạn.');
  const sent = calls.find((c) => c.body && schemaName(c.body) === 'tra_loi')!.body!;
  const system = (sent.messages as { role: string; content: string }[])[0]!.content;
  expect(system).toContain('cà khịa');
  expect(system).toContain('Chỉ dùng số liệu được cho');
});
