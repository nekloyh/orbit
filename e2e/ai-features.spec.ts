/** A-03 nhập bằng câu, A-04 AI đoán danh mục, A-05 nhận xét tổng kết, A-06 dự phòng. OpenAI giả lập bằng page.route. */
import type { Page } from '@playwright/test';
import { mockOpenAI, openAiPage, saveFakeKey, schemaName } from './ai-mock';
import { addScreen, back, expect, finishOnboarding, openAdd, openBackupPage, openTab, test, typeKeys } from './fixtures';

const SENTENCE = 'sáng phở 45, grab 60, tối siêu thị 320';

/** D-81: Gõ câu ở góc trên màn Ghi. Một khoản điền vào màn Ghi, nhiều khoản sang trang Kiểm tra. */
async function splitText(page: Page, text: string) {
  const add = await openAdd(page);
  await add.getByTestId('open-type').click();
  const typed = page.getByRole('dialog', { name: 'Gõ câu' });
  await typed.getByTestId('type-text').fill(text);
  await typed.getByTestId('type-split').click();
  await expect(typed).toHaveCount(0);
  return add;
}

const review = (page: Page) => page.getByTestId('review');
const items = (page: Page) => review(page).getByTestId('review-item');

test('A-03 không có AI: câu mẫu ra 3 khoản, sửa, bỏ, "Lưu N khoản" và hoàn tác đủ', async ({ app: page }) => {
  const calls = await mockOpenAI(page);
  await finishOnboarding(page);
  await splitText(page, SENTENCE);
  const sheet = review(page);
  await expect(sheet.getByTestId('review-source')).toHaveText('Tách trên máy');
  await expect(items(page)).toHaveCount(3);
  await expect(items(page).nth(0)).toContainText('phở');
  await expect(items(page).nth(0)).toContainText('45.000');
  await expect(items(page).nth(1)).toContainText('Đi lại');
  await expect(items(page).nth(2)).toContainText('320.000');

  // Sửa số tiền khoản 3 bằng màn Ghi, đổi danh mục khoản 1 bằng núm, bỏ khoản 2.
  await items(page).nth(2).click();
  const edit = page.getByRole('dialog', { name: 'Sửa khoản' });
  await expect(edit.getByTestId('add-context')).toHaveText('Khoản 3 / 3');
  await typeKeys(edit, 'C350');
  await edit.getByTestId('add-save').click();
  await expect(items(page).nth(2)).toContainText('350.000');
  await items(page).nth(0).getByTestId('review-knob').click();
  await page.getByRole('dialog', { name: 'Chọn danh mục' }).getByRole('group', { name: 'Tất cả danh mục' }).getByRole('button', { name: 'Mua sắm', exact: true }).click();
  await expect(items(page).nth(0)).toContainText('Mua sắm');
  await items(page).nth(1).click();
  await edit.getByTestId('draft-remove').click();
  await expect(items(page)).toHaveCount(2);

  await sheet.getByTestId('review-save').click();
  await expect(addScreen(page)).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 2 khoản, chi 395.000 ₫');
  await openTab(page, 'Giao dịch');
  await expect(page.getByTestId('tx-row')).toHaveCount(2);
  // D-62/D-69: hình danh mục thay cho tên danh mục; Mua sắm vẽ bằng icon nét túi trong núm.
  await expect(page.getByTestId('tx-row').filter({ hasText: 'phở' }).locator('svg[data-icon="bag"]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(page.getByTestId('tx-row')).toHaveCount(0);
  expect(calls).toHaveLength(0); // chưa có key: không gọi mạng
});

test('A-03 có AI: dùng kết quả AI, chỉ gửi câu và tên danh mục, cộng token', async ({ app: page }) => {
  const calls = await mockOpenAI(page, {
    chat: (body) =>
      schemaName(body) === 'tach_cau'
        ? {
            items: [
              { note: 'phở', amount: 45000, kind: 'expense', category: 'Ăn uống', dayOffset: 0 },
              { note: 'grab', amount: 60000, kind: 'expense', category: 'Đi lại', dayOffset: 0 },
              { note: 'siêu thị', amount: 320000, kind: 'expense', category: 'Mua sắm', dayOffset: -1 },
              { note: 'thưởng', amount: 2000000, kind: 'income', category: 'Thưởng', dayOffset: 0 },
            ],
          }
        : {},
  });
  await finishOnboarding(page);
  await saveFakeKey(page);
  await back(page);
  await back(page);
  await splitText(page, `${SENTENCE}, được thưởng 2tr`);
  const sheet = review(page);
  await expect(sheet.getByTestId('review-source')).toHaveText('Tách bằng AI · gpt-5.4-mini · 420 token');
  await expect(items(page)).toHaveCount(4);
  // Chia theo ngày: siêu thị nằm ở nhóm Hôm qua.
  await expect(sheet.getByRole('region', { name: 'Hôm qua, 30/11' })).toContainText('siêu thịMua sắm');
  await expect(items(page).filter({ hasText: 'thưởng' })).toContainText('+2.000.000');
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-nhap-bang-cau.png' });

  const chat = calls.filter((c) => c.url.endsWith('/chat/completions'));
  expect(chat).toHaveLength(1);
  const body = chat[0]!.body!;
  expect(body.model).toBe('gpt-5.4-mini');
  const user = (body.messages as { role: string; content: string }[]).find((m) => m.role === 'user')!.content;
  // Đúng và chỉ đúng: ngày, tên danh mục, câu đã gõ. Không có ghi chú cũ, không có tên người.
  expect(body.messages as unknown[]).toHaveLength(2);
  expect(user).toBe(
    `Hôm nay: 2026-12-01\nDanh mục chi: Ăn uống; Cà phê/Đồ uống; Đi lại; Mua sắm; Hóa đơn & Nhà ở; Sức khỏe; Giải trí; Học tập; Hiếu hỉ/Quà; Khác\nDanh mục thu: Lương; Thưởng; Thu nhập phụ; Được cho/tặng; Khác\nCâu: ${SENTENCE}, được thưởng 2tr`,
  );

  await expect(sheet.getByTestId('review-save')).toHaveText('Lưu 4 khoản');
  await sheet.getByTestId('review-save').click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 4 khoản');
  await openAiPage(page);
  await expect(page.getByTestId('ai-usage-small')).toHaveText('420 / 300.000 token');
});

test('A-06: AI lỗi hoặc mất mạng thì dùng kết quả trên máy và nói vì sao', async ({ app: page }) => {
  await mockOpenAI(page, { status: 500 });
  await finishOnboarding(page);
  await saveFakeKey(page);
  await back(page);
  await back(page);
  await splitText(page, SENTENCE);
  await expect(review(page).getByTestId('review-note')).toHaveText('AI đang lỗi, đã dùng cách trên máy. Kiểm lại từng khoản.');
  await expect(review(page).getByTestId('review-source')).toHaveText('Tách trên máy');
  await expect(items(page)).toHaveCount(3);
  await review(page).getByRole('button', { name: 'Quay lại màn Ghi' }).click();
  // v0.16.3: còn khoản chưa lưu thì hỏi trước khi bỏ.
  await page.getByRole('dialog', { name: 'Bỏ 3 khoản chưa lưu?' }).getByRole('button', { name: 'Bỏ', exact: true }).click();
  await addScreen(page).getByRole('button', { name: 'Đóng' }).click();

  await page.context().setOffline(true);
  await splitText(page, SENTENCE);
  await expect(review(page).getByTestId('review-note')).toHaveText('Đang mất mạng, đã dùng cách trên máy. Kiểm lại từng khoản.');
  await review(page).getByTestId('review-save').click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 3 khoản');
  await page.context().setOffline(false);
});

test('A-06: hết hạn mức ngày thì không gọi nữa', async ({ app: page }) => {
  const calls = await mockOpenAI(page, { tokens: 60_000, chat: () => ({ items: [{ note: 'phở', amount: 45000, kind: 'expense', category: 'Ăn uống', dayOffset: 0 }] }) });
  await finishOnboarding(page);
  await saveFakeKey(page);
  await page.getByLabel('Giới hạn model nhỏ mỗi ngày').selectOption({ label: '50.000 token' });
  await back(page);
  await back(page);
  let add = await splitText(page, 'phở 45');
  await expect(add.getByTestId('quick-filled')).toHaveText('AI điền');
  await add.getByRole('button', { name: 'Đóng' }).click();
  add = await splitText(page, 'cơm 50');
  // Một khoản: điền vào màn Ghi, lý do nằm dưới các núm.
  await expect(add.getByTestId('amount-preview')).toHaveText('50.000');
  await expect(add.getByTestId('quick-filled')).toHaveText('Tách trên máy');
  await expect(add.getByTestId('ai-note')).toHaveText('Đã hết hạn mức token hôm nay, đã dùng cách trên máy. Kiểm lại từng khoản.');
  expect(calls.filter((c) => c.url.endsWith('/chat/completions'))).toHaveLength(1);
});

test('A-03: câu có vay nợ không gửi lên AI', async ({ app: page }) => {
  const calls = await mockOpenAI(page);
  await finishOnboarding(page);
  await saveFakeKey(page);
  await back(page);
  await back(page);
  let add = await splitText(page, 'cho Minh vay 500, phở 45');
  // Khoản vay không lưu thành khoản chi thường: còn một khoản, điền vào màn Ghi.
  await expect(add.getByTestId('amount-preview')).toHaveText('45.000');
  await expect(add.getByTestId('ai-note')).toContainText('Câu có vay nợ nên chỉ tách trên máy');
  await expect(add.getByTestId('ai-note')).toContainText('Chưa lưu ở đây: cho Minh vay');
  await expect(add.getByTestId('add-save')).toBeEnabled();
  await add.getByRole('button', { name: 'Đóng' }).click();

  // A-04: ghi chú có vay nợ cũng không gửi lên AI.
  add = await openAdd(page);
  await add.getByLabel('Ghi chú').fill('cho Minh mượn');
  await add.getByLabel('Ghi chú').blur();
  await expect(add.getByTestId('ai-note')).toHaveText('Ghi chú có vay nợ nên chỉ đoán trên máy.');
  expect(calls.filter((c) => c.url.endsWith('/chat/completions'))).toHaveLength(0);
});

test('A-06 đoán danh mục: AI lỗi thì nói vì sao, gõ lại thì dòng báo mất, vẫn lưu được', async ({ app: page }) => {
  await mockOpenAI(page, { status: 500 });
  await finishOnboarding(page);
  await saveFakeKey(page);
  await back(page);
  await back(page);
  const add = await openAdd(page);
  await typeKeys(add, '45');
  await add.getByLabel('Ghi chú').fill('lego');
  await add.getByLabel('Ghi chú').blur();
  await expect(add.getByTestId('ai-note')).toHaveText('AI đang lỗi, đã dùng cách trên máy.');
  await expect(add.getByTestId('ai-guess')).toHaveCount(0);
  await add.getByLabel('Ghi chú').fill('legoo');
  await expect(add.getByTestId('ai-note')).toHaveCount(0);
  await add.getByTestId('add-save').click();
  await expect(addScreen(page)).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã lưu');
});

test('A-04: ghi chú lạ thì AI đoán danh mục, có nhãn "AI đoán", không hỏi lại cùng ghi chú', async ({ app: page }) => {
  const calls = await mockOpenAI(page, { chat: (body) => (schemaName(body) === 'doan_danh_muc' ? { category: 'Mua sắm' } : {}) });
  await finishOnboarding(page);
  await saveFakeKey(page);
  await back(page);
  await back(page);
  for (let round = 0; round < 2; round++) {
    const add = await openAdd(page);
    await add.getByLabel('Ghi chú').fill('lego');
    await add.getByLabel('Ghi chú').blur();
    await expect(add.getByRole('button', { name: /^Mua sắm/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(add.getByTestId('ai-guess')).toHaveText('AI đoán');
    if (round === 0) await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-ai-doan.png' });
    await add.getByRole('button', { name: 'Đóng' }).click();
  }
  const chat = calls.filter((c) => c.url.endsWith('/chat/completions'));
  expect(chat).toHaveLength(1); // lần hai lấy từ lưu đệm
  const user = (chat[0]!.body!.messages as { role: string; content: string }[]).find((m) => m.role === 'user')!.content;
  expect(user).toBe('Loại: chi\nDanh mục: Ăn uống; Cà phê/Đồ uống; Đi lại; Mua sắm; Hóa đơn & Nhà ở; Sức khỏe; Giải trí; Học tập; Hiếu hỉ/Quà; Khác\nGhi chú: lego');

  // Tự chọn danh mục thì AI không đè.
  const add = await openAdd(page);
  await add.getByRole('button', { name: 'Đi lại', exact: true }).click();
  await add.getByLabel('Ghi chú').fill('lego');
  await add.getByLabel('Ghi chú').blur();
  await expect(add.getByRole('button', { name: 'Đi lại', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(add.getByTestId('ai-guess')).toHaveCount(0);
});

test('A-05: nhận xét tháng bằng AI, "Vì sao?" hiện số đã gửi, "Viết lại" gọi lại; không gửi ghi chú', async ({ app: page }) => {
  const calls = await mockOpenAI(page, {
    tokens: 1_234,
    chat: (body) =>
      schemaName(body) === 'nhan_xet'
        ? { title: 'Tháng 11 chi gọn', points: ['Ăn uống là khoản chính.', 'Chưa ghi thu nhập.'], suggestion: 'Đặt hạn mức cho Ăn uống, bằng 45.000 ₫ của tháng này.' }
        : {},
  });
  await finishOnboarding(page);
  // Một khoản ngày 30/11 có ghi chú riêng tư, để kiểm tra ghi chú không bị gửi.
  const add = await splitText(page, 'hôm qua phở bò đặc biệt 45');
  await add.getByTestId('add-save').click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 45.000 ₫');
  await saveFakeKey(page);
  await back(page);
  await back(page);

  await openTab(page, 'Ngân sách');
  await page.getByRole('button', { name: /^Tổng kết tháng 11/ }).click();
  const region = page.getByRole('region', { name: 'Tổng kết tháng 11' });
  await expect(region.getByTestId('summary-expense')).toContainText('45.000');
  await region.getByRole('button', { name: 'Nhận xét bằng AI' }).click();
  await expect(region.getByTestId('ai-review-title')).toHaveText('Tháng 11 chi gọn');
  await expect(region.getByTestId('ai-review-suggestion')).toHaveText('Đặt hạn mức cho Ăn uống, bằng 45.000 ₫ của tháng này.');
  await region.getByRole('button', { name: 'Vì sao?' }).click();
  const why = region.getByTestId('ai-review-why');
  await expect(why).toContainText('gpt-5 (1.234 token)');
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-tong-ket-ai.png' });
  await why.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-tong-ket-ai-vi-sao.png' });
  await expect(why).toContainText('Tổng chi45.000 ₫');
  await expect(why).toContainText('Chi Ăn uống45.000 ₫ (tháng trước 0 ₫)');

  const chat = calls.filter((c) => c.url.endsWith('/chat/completions'));
  expect(chat).toHaveLength(1);
  expect(chat[0]!.body!.model).toBe('gpt-5');
  expect(JSON.stringify(chat[0]!.body)).not.toContain('phở');

  await region.getByRole('button', { name: 'Viết lại' }).click();
  await expect.poll(() => calls.filter((c) => c.url.endsWith('/chat/completions')).length).toBe(2);

  // Mở lại trang: hiện ngay kết quả đã lưu, không gọi thêm.
  await back(page);
  await page.getByRole('button', { name: /^Tổng kết tháng 11/ }).click();
  await expect(page.getByRole('region', { name: 'Tổng kết tháng 11' }).getByTestId('ai-review-title')).toHaveText('Tháng 11 chi gọn');
  expect(calls.filter((c) => c.url.endsWith('/chat/completions'))).toHaveLength(2);
});

test('G1 v0.16: không có key, trang Tổng kết vẫn có nhận xét trên máy; đổi giọng ở Cài đặt thì câu đổi', async ({ app: page }) => {
  const calls = await mockOpenAI(page);
  await finishOnboarding(page);
  const add = await splitText(page, 'hôm qua phở bò 45');
  await add.getByTestId('add-save').click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 45.000 ₫');

  const openSummary = async () => {
    await openTab(page, 'Ngân sách');
    await page.getByRole('button', { name: /^Tổng kết tháng 11/ }).click();
    return page.getByRole('region', { name: 'Tổng kết tháng 11' });
  };
  let region = await openSummary();
  const review = region.getByTestId('ai-review');
  await expect(review.getByTestId('local-review-title')).toContainText('45.000 ₫');
  await expect(review.getByTestId('local-review-point').first()).toBeVisible();
  await expect(review.getByTestId('local-review-suggestion')).not.toHaveText('');
  await expect(review.getByTestId('review-source')).toHaveText('Nhận xét trên máy');
  await expect(review.getByRole('button', { name: 'Cài đặt → AI' })).toBeVisible();
  await expect(review.getByRole('button', { name: 'Nhận xét bằng AI' })).toHaveCount(0);
  const before = [await review.getByTestId('local-review-title').textContent(), await review.getByTestId('local-review-suggestion').textContent()].join('|');
  await back(page);

  // Chưa có key vẫn chọn được giọng.
  await openAiPage(page);
  await page.getByLabel('Giọng nhận xét').selectOption('khia');
  await back(page);
  await back(page);
  region = await openSummary();
  await expect(region.getByTestId('local-review-title')).toContainText('45.000 ₫');
  const after = [await region.getByTestId('local-review-title').textContent(), await region.getByTestId('local-review-suggestion').textContent()].join('|');
  expect(after).not.toBe(before);
  expect(calls).toHaveLength(0);
});

/** Bản sao lưu nhỏ: cài từ đầu tháng 11, chi trong hai tuần 16–22/11 và 23–29/11 để có trang xem lại tuần. */
function weekBackup() {
  const tx = (id: string, date: string, amount: number, categoryId: string, note: string) => ({
    id, kind: 'expense', amount, categoryId, walletId: 'cash', note, date, createdAt: 1_795_000_000_000, updatedAt: 1_795_000_000_000,
  });
  const cats = [
    ['an-uong', 'Ăn uống', '🍜'],
    ['di-lai', 'Đi lại', '🛵'],
  ].map(([id, name, icon], order) => ({ id, name, icon, type: 'expense', order, archived: false }));
  return {
    app: 'orbit',
    version: 1,
    exportedAt: 1_796_000_000_000,
    data: {
      transactions: [
        tx('a', '2026-11-18', 100_000, 'an-uong', 'bún riêng tư'),
        tx('b', '2026-11-24', 150_000, 'an-uong', 'lẩu riêng tư'),
        tx('c', '2026-11-26', 40_000, 'di-lai', 'grab riêng tư'),
        tx('d', '2026-11-30', 30_000, 'di-lai', 'xe riêng tư'), // hôm qua có ghi: không hiện nhắc ghi bù
      ],
      categories: cats,
      monthPlans: [],
      dayMarks: [],
      quickAdds: [],
      recurrings: [],
      debts: [],
      goals: [],
      insightLogs: [],
      settings: [{ id: 'app', installedAt: 1_793_000_000_000, mutedRules: [], onboardingDone: true, lastKind: 'expense', schemaVersion: 1, lastBackupAt: 1_796_000_000_000 }],
    },
  };
}

// Trang được mở lại (reload) nên chặn service worker: lời gọi qua service worker không đi qua page.route.
test.describe(() => {
test.use({ serviceWorkers: 'block' });
test('A-05 tuần + A-06: nhận xét tuần chỉ gửi số tổng hợp; AI lỗi thì nói vì sao, thử lại được', async ({ app: page }) => {
  let failing = true;
  const calls = await mockOpenAI(page, {
    status: () => (failing ? 500 : undefined),
    chat: (body) => (schemaName(body) === 'nhan_xet' ? { title: 'Tuần chi vừa phải', points: ['Ăn uống tăng.'], suggestion: 'Nấu ăn 2 bữa.' } : {}),
  });
  await finishOnboarding(page);
  await openBackupPage(page);
  await page.getByTestId('restore-input').setInputFiles({ name: 'orbit-tuan.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(weekBackup())) });
  await page.getByTestId('restore-confirm').click();
  await expect(page.getByTestId('toast')).toContainText('Đã khôi phục');
  await back(page);
  await back(page);
  await saveFakeKey(page);
  await page.reload(); // mở lại app để có thông điệp xem lại tuần

  await openTab(page, 'Ngân sách');
  const card = page.getByTestId('budget-scroll').getByTestId('insight-card').filter({ hasText: 'Tuần 23/11–29/11' });
  await card.getByRole('button', { name: 'Xem lại tuần' }).click();
  const region = page.getByRole('region', { name: 'Tuần 23/11–29/11' });
  await expect(region.getByTestId('week-expense')).toContainText('190.000');

  await region.getByRole('button', { name: 'Nhận xét bằng AI' }).click();
  await expect(region.getByTestId('ai-review-fail')).toHaveText('AI đang lỗi.');
  await expect(region.getByTestId('ai-review-title')).toHaveCount(0);

  failing = false;
  await region.getByRole('button', { name: 'Nhận xét bằng AI' }).click();
  await expect(region.getByTestId('ai-review-title')).toHaveText('Tuần chi vừa phải');
  await expect(region.getByTestId('ai-review-fail')).toHaveCount(0);
  await region.getByRole('button', { name: 'Vì sao?' }).click();
  await expect(region.getByTestId('ai-review-why')).toContainText('Tổng chi190.000 ₫');

  const chat = calls.filter((c) => c.url.endsWith('/chat/completions'));
  expect(chat).toHaveLength(2);
  const sent = JSON.stringify(chat[1]!.body);
  expect(sent).not.toContain('riêng tư');
  expect(sent).toContain('Tuần 23/11–29/11');
});
});
