/** v0.3 Q-01–Q-04 hỏi đáp chi tiêu, H-07 gợi ý thói quen bằng AI. OpenAI giả lập bằng page.route. */
import type { Page } from '@playwright/test';
import { mockOpenAI, saveFakeKey, schemaName } from './ai-mock';
import { back, expect, finishOnboarding, onboardWithPlan, openTab, openTrackerSheet, record, test } from './fixtures';

type Body = Record<string, unknown>;
const userOf = (body: Body) => (body.messages as { role: string; content: string }[]).find((m) => m.role === 'user')!.content;
const chats = (calls: { url: string; body: Body | null }[]) => calls.filter((c) => c.url.endsWith('/chat/completions'));

async function seed(page: Page) {
  await record(page, '45', 'Ăn uống', { note: 'phở với Hùng' });
  await record(page, '320', 'Mua sắm', { note: 'áo riêng tư' });
}

async function openAsk(page: Page) {
  await openTab(page, 'Thống kê');
  await page.getByTestId('open-ask').click();
  const region = page.getByRole('region', { name: 'Hỏi Orbit' });
  await expect(region).toBeVisible();
  return region;
}

const ROUTE = { fn: 'top_category', period: 'this_month', month: 0, category: '(không)', wallet: '(không)' };

test('Q-02 + Q-03 không có AI: câu mẫu trả lời đúng số, bảng số liệu, "Vì sao?"; câu lạ thì nói chưa hiểu', async ({ app: page }) => {
  const calls = await mockOpenAI(page);
  await finishOnboarding(page);
  await seed(page);
  const ask = await openAsk(page);
  await ask.getByRole('group', { name: 'Câu mẫu' }).getByRole('button', { name: 'Tháng này ăn uống bao nhiêu?' }).click();
  await expect(ask.getByTestId('ask-text')).toHaveText('Tháng này chi cho Ăn uống 45.000 ₫ (tính đến hôm nay).');
  await expect(ask.getByTestId('ask-big')).toHaveText('45.000');
  await expect(ask.getByTestId('ask-source')).toHaveText('Trả lời trên máy');
  await expect(ask.getByText('Tổng chi mọi danh mục')).toBeVisible();
  await ask.getByRole('button', { name: 'Vì sao?' }).click();
  const why = ask.getByTestId('ask-why');
  await expect(why).toContainText('total_expense');
  await expect(why).toContainText('tháng này: 2026-12-01 đến 2026-12-31');
  await expect(why).toContainText('Không gửi gì lên AI.');
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-hoi-orbit.png' });

  await ask.getByLabel('Hỏi về chi tiêu').fill('chi nhiều nhất vào đâu');
  await ask.getByTestId('ask-submit').click();
  await expect(ask.getByTestId('ask-text')).toHaveText('Tháng này chi nhiều nhất cho Mua sắm: 320.000 ₫, 88% tổng chi (tính đến hôm nay).');

  await ask.getByLabel('Hỏi về chi tiêu').fill('thời tiết hôm nay thế nào');
  await ask.getByLabel('Hỏi về chi tiêu').press('Enter');
  await expect(ask.getByTestId('ask-text')).toHaveText('Orbit chưa hiểu câu hỏi này. Thử hỏi theo một câu mẫu ở trên.');
  await expect(ask.getByTestId('ask-big')).toHaveCount(0);

  // Câu Orbit không trả lời được thì nói rõ vì sao, không trả lời bằng tổng chi.
  await ask.getByLabel('Hỏi về chi tiêu').fill('tuần này so với tháng trước');
  await ask.getByTestId('ask-submit').click();
  await expect(ask.getByTestId('ask-text')).toHaveText(
    'Orbit so được hai kỳ cùng loại, kỳ để so phải đã qua: ví dụ tháng 11 với tháng 9, tuần này với tuần trước, năm nay với năm ngoái.',
  );
  // Câu mẫu là nút bấm, không phải nút bật/tắt.
  await expect(ask.getByRole('group', { name: 'Câu mẫu' }).getByRole('button').first()).not.toHaveAttribute('aria-pressed');
  expect(chats(calls)).toHaveLength(0);
});

test('Q-04 có AI: model nhỏ chọn hàm (câu quy tắc trên máy không hiểu), app tính, AI diễn đạt; chỉ gửi câu hỏi, tên danh mục, số tổng hợp', async ({ app: page }) => {
  const calls = await mockOpenAI(page, {
    chat: (body) => (schemaName(body) === 'chon_ham' ? ROUTE : schemaName(body) === 'tra_loi' ? { answer: 'Bạn chi nhiều nhất cho Mua sắm: 320.000 ₫, chiếm 88%.' } : {}),
  });
  await finishOnboarding(page);
  await seed(page);
  await saveFakeKey(page);
  await expect(page.getByRole('switch', { name: 'Hỏi đáp chi tiêu' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('switch', { name: 'Gợi ý thói quen' })).toHaveAttribute('aria-checked', 'true');
  await back(page);
  await back(page);
  const ask = await openAsk(page);
  // Quy tắc trên máy không hiểu câu này: câu trả lời chỉ có thể đến từ lựa chọn của AI.
  await ask.getByLabel('Hỏi về chi tiêu').fill('khoản nào ngốn tiền nhất?');
  await ask.getByTestId('ask-submit').click();
  await expect(ask.getByTestId('ask-text')).toHaveText('Bạn chi nhiều nhất cho Mua sắm: 320.000 ₫, chiếm 88%.');
  await expect(ask.getByTestId('ask-big')).toHaveText('320.000');
  await expect(ask.getByTestId('ask-source')).toHaveText('Diễn đạt bằng AI · gpt-5.4-mini · 840 token');
  await ask.getByRole('button', { name: 'Vì sao?' }).click();
  const why = ask.getByTestId('ask-why');
  await expect(why).toContainText('top_category');
  await expect(why).toContainText('Hiểu câu hỏi bằngAI (gpt-5.4-mini)');
  await expect(why).toContainText('Token AI840 token');
  await expect(ask.getByTestId('ask-sent')).toHaveCount(2);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-hoi-orbit-ai.png' });

  const sent = chats(calls);
  expect(sent).toHaveLength(2);
  expect(sent.map((c) => c.body!.model)).toEqual(['gpt-5.4-mini', 'gpt-5.4-mini']);
  expect(userOf(sent[0]!.body!)).toBe(
    'Hôm nay: 2026-12-01\nDanh mục chi: Ăn uống; Cà phê/Đồ uống; Đi lại; Mua sắm; Hóa đơn & Nhà ở; Sức khỏe; Giải trí; Học tập; Hiếu hỉ/Quà; Khác\nDanh mục thu: Lương; Thưởng; Thu nhập phụ; Được cho/tặng; Khác\nCâu hỏi: khoản nào ngốn tiền nhất?',
  );
  expect(userOf(sent[1]!.body!)).toBe(
    'Câu hỏi: khoản nào ngốn tiền nhất?\nKỳ: tháng này (2026-12-01 đến 2026-12-31)\nSố liệu:\nTổng chi tháng này: 365.000 ₫\nChi Mua sắm: 320.000 ₫ · 88%\nChi Ăn uống: 45.000 ₫ · 12%\nSố chính: 320.000 ₫',
  );
  const all = JSON.stringify(sent.map((c) => c.body));
  expect(all).not.toContain('Hùng');
  expect(all).not.toContain('riêng tư');

  // Hỏi lại đúng câu đó: lấy từ lưu đệm, không gọi thêm, nói rõ không tốn token.
  await ask.getByTestId('ask-submit').click();
  await expect(ask.getByTestId('ask-source')).toHaveText('Diễn đạt bằng AI · gpt-5.4-mini · đã lưu, không tốn thêm token');
  expect(chats(calls)).toHaveLength(2);

  // Loại câu chỉ có trên máy (gói H): có key vẫn không gọi AI.
  await ask.getByLabel('Hỏi về chi tiêu').fill('7 ngày qua chi bao nhiêu');
  await ask.getByTestId('ask-submit').click();
  await expect(ask.getByTestId('ask-text')).toHaveText('7 ngày qua chi 365.000 ₫.');
  await expect(ask.getByTestId('ask-source')).toHaveText('Trả lời trên máy');
  expect(chats(calls)).toHaveLength(2);
});

test('Q-04: câu AI sai số, AI lỗi, câu hỏi có vay nợ: dùng câu trả lời trên máy và nói vì sao', async ({ app: page }) => {
  let mode: 'wrong' | 'fail' = 'wrong';
  const calls = await mockOpenAI(page, {
    status: () => (mode === 'fail' ? 500 : undefined),
    chat: (body) => (schemaName(body) === 'chon_ham' ? ROUTE : { answer: 'Bạn chi khoảng 300.000 ₫ cho Mua sắm.' }),
  });
  await finishOnboarding(page);
  await seed(page);
  await saveFakeKey(page);
  await back(page);
  await back(page);
  const ask = await openAsk(page);
  const offline = 'Tháng này chi nhiều nhất cho Mua sắm: 320.000 ₫, 88% tổng chi (tính đến hôm nay).';
  await ask.getByLabel('Hỏi về chi tiêu').fill('chi nhiều nhất vào đâu');
  await ask.getByTestId('ask-submit').click();
  await expect(ask.getByTestId('ask-note')).toHaveText('Câu AI không khớp số app tính, nên dùng câu trả lời trên máy.');
  await expect(ask.getByTestId('ask-text')).toHaveText(offline);
  await expect(ask.getByTestId('ask-source')).toHaveText('Trả lời trên máy');

  mode = 'fail';
  await ask.getByLabel('Hỏi về chi tiêu').fill('chi gì nhiều nhất tháng này');
  await ask.getByTestId('ask-submit').click();
  await expect(ask.getByTestId('ask-note')).toHaveText('AI đang lỗi, đã dùng cách trên máy.');
  await expect(ask.getByTestId('ask-text')).toHaveText(offline);
  // Câu hỏi đã tới OpenAI (lỗi 500) thì "Vì sao?" không được nói "Không gửi gì".
  await ask.getByRole('button', { name: 'Vì sao?' }).click();
  await expect(ask.getByTestId('ask-why')).toContainText('Dữ liệu đã gửi cho AI');
  await expect(ask.getByTestId('ask-sent')).toHaveCount(1);

  const before = chats(calls).length;
  await ask.getByLabel('Hỏi về chi tiêu').fill('tháng này cho Minh vay bao nhiêu');
  await ask.getByTestId('ask-submit').click();
  await expect(ask.getByTestId('ask-text')).toContainText('Hỏi Orbit chưa trả lời về vay nợ');
  await expect(ask.getByTestId('ask-big')).toHaveCount(0);
  expect(chats(calls)).toHaveLength(before);
});

test('Gói H không có key: kỳ mới, so hai kỳ, theo ghi chú, ngân sách, quỹ, vay nợ trả lời trên máy; không gọi API', async ({ app: page }) => {
  const calls = await mockOpenAI(page);
  await onboardWithPlan(page, { income: '9300' });
  await record(page, '45', 'Ăn uống', { note: 'phở' });
  await record(page, '35', 'Cà phê/Đồ uống', { note: 'trà sữa' });
  const ask = await openAsk(page);
  const say = async (q: string, answer: string) => {
    await ask.getByLabel('Hỏi về chi tiêu').fill(q);
    await ask.getByTestId('ask-submit').click();
    await expect(ask.getByTestId('ask-text')).toHaveText(answer);
    await expect(ask.getByTestId('ask-source')).toHaveText('Trả lời trên máy');
  };
  await say('tháng này uống trà sữa hết bao nhiêu', 'Tháng này chi 35.000 ₫ cho 1 khoản có ghi chú "trà sữa" (tính đến hôm nay).');
  await expect(ask.getByTestId('ask-big')).toHaveText('35.000');
  await say('tháng này nuôi mèo hết bao nhiêu', 'Tháng này không thấy khoản nào có ghi chú "nuôi mèo".');
  await expect(ask.getByTestId('ask-big')).toHaveCount(0);
  await say('7 ngay qua tieu bao nhieu', '7 ngày qua chi 80.000 ₫.');
  await say('tháng này so với tháng 9', 'Tháng này chi 80.000 ₫ (tính đến hôm nay); cùng kỳ tháng 9 chưa có khoản chi để so.');
  await ask.getByRole('button', { name: 'Vì sao?' }).click();
  await expect(ask.getByTestId('ask-why')).toContainText('Kỳ để sotháng 9: 2026-09-01 đến 2026-09-30');
  await expect(ask.getByTestId('ask-why')).toContainText('Không gửi gì lên AI.');
  // Ngày 1/12, tiền để tiêu 9.300.000 ÷ 31 ngày → 270k–300k; hôm nay đã tiêu 80k.
  await say('Hôm nay còn tiêu được bao nhiêu?', 'Hôm nay còn tiêu được 190k–220k.');
  await say('tháng này còn tiêu được bao nhiêu', 'Tháng này còn 9.220.000 ₫ để tiêu theo kế hoạch.');
  await say('Ai đang nợ tôi?', 'Hiện không ai nợ bạn.');
  await say('Tổng các quỹ', 'Chưa có quỹ nào.');
  expect(chats(calls)).toHaveLength(0);
});

test('H-07: gợi ý tuần bằng model lớn chỉ từ số liệu thói quen; "Vì sao?"; không có key thì gợi ý trên máy', async ({ app: page }) => {
  const calls = await mockOpenAI(page, {
    chat: (body) => (schemaName(body) === 'goi_y_thoi_quen' ? { tips: ['Đọc 5 trang ngay sau bữa tối.', 'Đặt sách cạnh gối.'] } : {}),
  });
  await finishOnboarding(page);
  await record(page, '45', 'Ăn uống', { note: 'riêng tư' });
  await openTrackerSheet(page);
  await page.getByRole('dialog', { name: 'Chọn tracker' }).getByRole('button', { name: /^Thói quen/ }).click();
  await page.getByTestId('fab-habit').click();
  const sheet = page.getByRole('dialog', { name: 'Thói quen mới' });
  await sheet.getByLabel('Tên thói quen').fill('Đọc sách');
  await sheet.getByTestId('habit-save').click();
  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });

  // Chưa có key: gợi ý trên máy và lời nhắc thêm key.
  await nav.getByRole('button', { name: /^Thống kê/ }).click();
  const tips = page.getByTestId('habit-tips');
  await expect(tips.getByTestId('habit-tip')).not.toHaveCount(0);
  await expect(tips.getByTestId('habit-tips-source')).toContainText('Gợi ý trên máy');
  await expect(tips.getByRole('button', { name: 'Cài đặt → AI' })).toBeVisible();
  await expect(tips.getByTestId('habit-tips-ai')).toHaveCount(0);

  await tips.getByRole('button', { name: 'Cài đặt → AI' }).click();
  await page.getByLabel('Dán key (bắt đầu bằng sk-)').fill('sk-test-0000000000000000000000000000abcd');
  await page.getByRole('button', { name: 'Lưu key' }).click();
  await expect(page.getByTestId('ai-key-mask')).toHaveText('sk-…abcd');
  await back(page);

  await tips.getByTestId('habit-tips-ai').click();
  await expect(tips.getByTestId('habit-tip')).toHaveText(['Đọc 5 trang ngay sau bữa tối.', 'Đặt sách cạnh gối.']);
  await expect(tips.getByTestId('habit-tips-source')).toHaveText('Gợi ý bằng AI · gpt-5 · 420 token');
  await tips.getByRole('button', { name: 'Vì sao?' }).click();
  await expect(tips.getByTestId('habit-tips-why')).toContainText('mục tiêu mỗi ngày, 7 ngày qua 0 lần, 7 ngày trước đó chưa bắt đầu, chuỗi hiện tại 0 ngày');
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-thoi-quen-goi-y-ai.png' });

  const sent = chats(calls);
  expect(sent).toHaveLength(1);
  expect(sent[0]!.body!.model).toBe('gpt-5');
  expect(userOf(sent[0]!.body!)).toBe('Đọc sách: mục tiêu mỗi ngày, 7 ngày qua 0 lần, 7 ngày trước đó chưa bắt đầu, chuỗi hiện tại 0 ngày');
  expect(JSON.stringify(sent[0]!.body)).not.toContain('riêng tư');

  // Viết lại gọi lại; mở lại trang lấy từ lưu đệm.
  await tips.getByRole('button', { name: 'Viết lại' }).click();
  await expect.poll(() => chats(calls).length).toBe(2);
  await nav.getByRole('button', { name: /^Hôm nay/ }).click();
  await nav.getByRole('button', { name: /^Thống kê/ }).click();
  await expect(page.getByTestId('habit-tips').getByTestId('habit-tips-source')).toContainText('(đã lưu)');
  expect(chats(calls)).toHaveLength(2);

  // Lưu đệm theo tuần: check-in làm số liệu đổi nhưng gợi ý AI vẫn giữ, không gọi lại; "Vì sao?" vẫn là dữ liệu đã gửi.
  await nav.getByRole('button', { name: /^Hôm nay/ }).click();
  await page.getByTestId('habit-row').filter({ hasText: 'Đọc sách' }).getByTestId('habit-check').click();
  await nav.getByRole('button', { name: /^Thống kê/ }).click();
  await expect(tips.getByTestId('habit-tips-source')).toContainText('(đã lưu)');
  await tips.getByRole('button', { name: 'Vì sao?' }).click();
  await expect(tips.getByTestId('habit-tips-why')).toContainText('7 ngày qua 0 lần');
  expect(chats(calls)).toHaveLength(2);
});

test('v0.16.3: đang chờ AI thì có nút Hủy; Hủy dừng lượt hỏi, nút Hỏi dùng lại được', async ({ app: page }) => {
  await mockOpenAI(page);
  await finishOnboarding(page);
  await seed(page);
  await saveFakeKey(page);
  await back(page);
  await back(page);
  // AI không trả lời (giữ yêu cầu): trang phải cho dừng, không bắt chờ 20 giây.
  const held: (() => Promise<void>)[] = [];
  await page.route('https://api.openai.com/v1/chat/completions', (route) => {
    held.push(() => route.abort().catch(() => {}));
  });
  const ask = await openAsk(page);
  await ask.getByLabel('Hỏi về chi tiêu').fill('khoản nào ngốn tiền nhất?');
  await ask.getByTestId('ask-submit').click();
  await expect(ask.getByTestId('ask-submit')).toHaveText('Đang tính…');
  await ask.getByTestId('ask-cancel').click();
  await expect(ask.getByTestId('ask-cancel')).toHaveCount(0);
  await expect(ask.getByTestId('ask-submit')).toHaveText('Hỏi');
  await expect(ask.getByTestId('ask-submit')).toBeEnabled();
  await expect(ask.getByTestId('ask-text')).toHaveCount(0);
  for (const abort of held) await abort();
});

test('v0.16.3: đọc dữ liệu lỗi thì báo lỗi, nút không kẹt ở "Đang tính…"', async ({ app: page }) => {
  await finishOnboarding(page);
  await seed(page);
  const ask = await openAsk(page);
  // Giả IndexedDB hỏng khi đọc: mọi lệnh đọc đều lỗi.
  await page.evaluate(() => {
    const fail = () => {
      throw new DOMException('hỏng', 'UnknownError');
    };
    for (const proto of [IDBIndex.prototype, IDBObjectStore.prototype] as unknown as Record<string, unknown>[]) {
      proto.getAll = fail;
      proto.openCursor = fail;
      proto.get = fail;
      proto.count = fail;
    }
  });
  await ask.getByLabel('Hỏi về chi tiêu').fill('tháng này chi bao nhiêu');
  await ask.getByTestId('ask-submit').click();
  await expect(ask.getByTestId('ask-text')).toHaveText('Không đọc được dữ liệu để trả lời. Thử hỏi lại.');
  await expect(ask.getByTestId('ask-submit')).toHaveText('Hỏi');
  await expect(ask.getByTestId('ask-big')).toHaveCount(0);
});
