/** v0.11 (SPEC-v0.10): giọng của Orbit (D-78). Nhập nhanh bằng ảnh và giọng nói (D-77) nay ở e2e/v0130.spec.ts (D-81). */
import { mockOpenAI, saveFakeKey, schemaName } from './ai-mock';
import { back, expect, finishOnboarding, openTab, record, test } from './fixtures';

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
