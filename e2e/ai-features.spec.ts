/** A-03 nhập bằng câu, A-04 AI đoán danh mục, A-05 nhận xét tổng kết, A-06 dự phòng. OpenAI giả lập bằng page.route. */
import type { Page } from '@playwright/test';
import { mockOpenAI, openAiPage, saveFakeKey, schemaName } from './ai-mock';
import { addScreen, back, expect, finishOnboarding, openAdd, openBackupPage, openTab, test, typeKeys } from './fixtures';

const SENTENCE = 'sáng phở 45, grab 60, tối siêu thị 320';

async function openSentence(page: Page) {
  const add = await openAdd(page);
  await add.getByRole('button', { name: 'Nhập bằng câu' }).click();
  return page.getByRole('dialog', { name: 'Nhập bằng câu' });
}

async function splitText(page: Page, text: string) {
  const sheet = await openSentence(page);
  await sheet.getByLabel('Gõ một câu, nhiều khoản').fill(text);
  await sheet.getByRole('button', { name: 'Tách', exact: true }).click();
  return sheet;
}

const items = (page: Page) => page.getByRole('dialog', { name: 'Nhập bằng câu' }).getByTestId('sentence-item');

test('A-03 không có AI: câu mẫu ra 3 khoản, sửa, bỏ, "Lưu N khoản" và hoàn tác đủ', async ({ app: page }) => {
  const calls = await mockOpenAI(page);
  await finishOnboarding(page);
  const sheet = await splitText(page, SENTENCE);
  await expect(sheet.getByTestId('sentence-source')).toHaveText('Tách trên máy');
  await expect(items(page)).toHaveCount(3);
  await expect(items(page).nth(0)).toContainText('−45.000');
  await expect(items(page).nth(1)).toContainText('−60.000');
  await expect(items(page).nth(2)).toContainText('−320.000');
  await expect(sheet.getByLabel('Ghi chú khoản 1')).toHaveValue('phở');
  await expect(sheet.getByLabel('Danh mục khoản 2')).toHaveValue('di-lai');

  // Sửa số tiền khoản 3, đổi danh mục khoản 1, bỏ khoản 2.
  await sheet.getByRole('button', { name: /^Số tiền khoản 3/ }).click();
  const amount = page.getByRole('dialog').last();
  await amount.getByRole('button', { name: 'Xóa một số' }).dispatchEvent('pointerdown');
  await page.waitForTimeout(600);
  await amount.getByRole('button', { name: 'Xóa một số' }).dispatchEvent('pointerup');
  for (const k of ['3', '5', '0']) await amount.getByRole('button', { name: k, exact: true }).click();
  await amount.getByRole('button', { name: 'Xong', exact: true }).click();
  await expect(items(page).nth(2)).toContainText('−350.000');
  await sheet.getByLabel('Danh mục khoản 1').selectOption('mua-sam');
  await sheet.getByRole('button', { name: 'Bỏ khoản 2' }).click();
  await expect(items(page)).toHaveCount(2);

  await sheet.getByRole('button', { name: 'Lưu 2 khoản' }).click();
  await expect(addScreen(page)).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 2 khoản, chi 395.000 ₫');
  await openTab(page, 'Giao dịch');
  await expect(page.getByTestId('tx-row')).toHaveCount(2);
  await expect(page.getByTestId('tx-row').filter({ hasText: 'phở' })).toContainText('Mua sắm');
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
  const sheet = await splitText(page, `${SENTENCE}, được thưởng 2tr`);
  await expect(sheet.getByTestId('sentence-source')).toHaveText('Tách bằng AI · gpt-5-mini · 420 token');
  await expect(items(page)).toHaveCount(4);
  await expect(sheet.getByLabel('Danh mục khoản 3')).toHaveValue('mua-sam');
  await expect(items(page).nth(2)).toContainText('Hôm qua');
  await expect(items(page).nth(3)).toContainText('+2.000.000');
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-nhap-bang-cau.png' });

  const chat = calls.filter((c) => c.url.endsWith('/chat/completions'));
  expect(chat).toHaveLength(1);
  const body = chat[0]!.body!;
  expect(body.model).toBe('gpt-5-mini');
  const user = (body.messages as { role: string; content: string }[]).find((m) => m.role === 'user')!.content;
  // Đúng và chỉ đúng: ngày, tên danh mục, câu đã gõ. Không có ghi chú cũ, không có tên người.
  expect(body.messages as unknown[]).toHaveLength(2);
  expect(user).toBe(
    `Hôm nay: 2026-12-01\nDanh mục chi: Ăn uống; Cà phê/Đồ uống; Đi lại; Mua sắm; Hóa đơn & Nhà ở; Sức khỏe; Giải trí; Học tập; Hiếu hỉ/Quà; Khác\nDanh mục thu: Lương; Thưởng; Thu nhập phụ; Được cho/tặng; Khác\nCâu: ${SENTENCE}, được thưởng 2tr`,
  );

  await sheet.getByRole('button', { name: 'Lưu 4 khoản' }).click();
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
  let sheet = await splitText(page, SENTENCE);
  await expect(sheet.getByTestId('sentence-note')).toHaveText('AI đang lỗi, đã dùng cách trên máy.');
  await expect(sheet.getByTestId('sentence-source')).toHaveText('Tách trên máy');
  await expect(items(page)).toHaveCount(3);
  await sheet.getByRole('button', { name: 'Đóng' }).click();
  await addScreen(page).getByRole('button', { name: 'Đóng' }).click();

  await page.context().setOffline(true);
  sheet = await splitText(page, SENTENCE);
  await expect(sheet.getByTestId('sentence-note')).toHaveText('Đang mất mạng, đã dùng cách trên máy.');
  await sheet.getByRole('button', { name: 'Lưu 3 khoản' }).click();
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
  let sheet = await splitText(page, 'phở 45');
  await expect(sheet.getByTestId('sentence-source')).toContainText('Tách bằng AI');
  await sheet.getByRole('button', { name: 'Đóng' }).click();
  await addScreen(page).getByRole('button', { name: 'Đóng' }).click();
  sheet = await splitText(page, 'cơm 50');
  await expect(sheet.getByTestId('sentence-note')).toHaveText('Đã hết hạn mức token hôm nay, đã dùng cách trên máy.');
  await expect(items(page)).toHaveCount(1);
  expect(calls.filter((c) => c.url.endsWith('/chat/completions'))).toHaveLength(1);
});

test('A-03: câu có vay nợ không gửi lên AI', async ({ app: page }) => {
  const calls = await mockOpenAI(page);
  await finishOnboarding(page);
  await saveFakeKey(page);
  await back(page);
  await back(page);
  const sheet = await splitText(page, 'cho Minh vay 500, phở 45');
  await expect(sheet.getByTestId('sentence-note')).toContainText('Câu có vay nợ nên chỉ tách trên máy');
  await expect(sheet.getByTestId('sentence-note')).toContainText('Chưa lưu ở đây: cho Minh vay');
  await expect(items(page)).toHaveCount(1); // khoản vay không lưu thành khoản chi thường
  await expect(sheet.getByRole('button', { name: 'Lưu 1 khoản' })).toBeEnabled();
  await sheet.getByRole('button', { name: 'Đóng' }).click();

  // A-04: ghi chú có vay nợ cũng không gửi lên AI.
  const add = addScreen(page);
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
  await add.getByRole('button', { name: /^Lưu / }).click();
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
    await expect(add.getByTestId('ai-guess')).toHaveText('· AI đoán');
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
        ? { title: 'Tháng 11 chi gọn', points: ['Ăn uống là khoản chính.', 'Chưa ghi thu nhập.'], suggestion: 'Đặt hạn mức Ăn uống 2 triệu.' }
        : {},
  });
  await finishOnboarding(page);
  // Một khoản ngày 30/11 có ghi chú riêng tư, để kiểm tra ghi chú không bị gửi.
  const sheet = await splitText(page, 'hôm qua phở bò đặc biệt 45');
  await sheet.getByRole('button', { name: 'Lưu 1 khoản' }).click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 1 khoản');
  await saveFakeKey(page);
  await back(page);
  await back(page);

  await openTab(page, 'Ngân sách');
  await page.getByRole('button', { name: /^Tổng kết tháng 11/ }).click();
  const region = page.getByRole('region', { name: 'Tổng kết tháng 11' });
  await expect(region.getByTestId('summary-expense')).toContainText('45.000');
  await region.getByRole('button', { name: 'Nhận xét bằng AI' }).click();
  await expect(region.getByTestId('ai-review-title')).toHaveText('Tháng 11 chi gọn');
  await expect(region.getByTestId('ai-review-suggestion')).toHaveText('Đặt hạn mức Ăn uống 2 triệu.');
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
