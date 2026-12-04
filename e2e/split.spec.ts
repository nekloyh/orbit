/** G-10 Chia tiền nhanh: chia 3, người khác trả, gộp ròng, nhắc qua Web Share, trả hết, hoàn tác; làm tròn; nhóm. */
import type { Page } from '@playwright/test';
import { mockOpenAI, saveFakeKey } from './ai-mock';
import { addScreen, back, expect, expectWallets, finishOnboarding, openAdd, openTab, pickCategory, settle, tapSplit, test, typeKeys } from './fixtures';

const splitSheet = (page: Page) => page.getByRole('dialog', { name: 'Chia tiền' });

/** Màn Thêm: gõ số, chọn danh mục, ghi chú, bấm Chia. */
async function openSplit(page: Page, keys: string, category: string, note: string) {
  const add = await openAdd(page);
  await typeKeys(add, keys);
  await pickCategory(add, category);
  await add.getByLabel('Ghi chú').fill(note);
  await add.getByLabel('Ghi chú').blur();
  await tapSplit(add);
  await expect(splitSheet(page)).toBeVisible();
  return splitSheet(page);
}

/** Bảng Chia: điền tên cho các dòng người (thêm dòng khi thiếu). */
async function fillPeople(page: Page, names: string[]) {
  const sheet = splitSheet(page);
  for (const [i, name] of names.entries()) {
    const field = sheet.getByLabel(`Tên người ${i + 2}`);
    if ((await field.count()) === 0) await sheet.getByTestId('split-add-person').click();
    await field.fill(name);
  }
}

/** D-74: trang Chia tiền mở từ trang Vay nợ (núm Đang nợ trên khối Trăng của Ngân sách). */
async function openSplits(page: Page) {
  await page.getByTestId('tile-debts').click();
  await page.getByTestId('debts-open-splits').click();
}

/** Từ trang Chia tiền về tab Ngân sách: qua trang Vay nợ. */
async function closeSplits(page: Page) {
  await back(page);
  await back(page);
}

test('G-10 chia 3, mình trả: chỉ phần mình vào chi tiêu và thống kê, ví trừ đủ hóa đơn; một lần hoàn tác xóa cả', async ({ app: page }) => {
  await finishOnboarding(page);
  const sheet = await openSplit(page, '120', 'Cà phê/Đồ uống', 'Trà sữa');
  await expect(sheet.getByTestId('split-total')).toHaveText('120.000');
  await expect(sheet.getByRole('group', { name: 'Ai trả' }).getByRole('button', { name: 'Mình' })).toHaveAttribute('aria-pressed', 'true');
  await fillPeople(page, ['Minh', 'Lan']);
  const summary = sheet.getByTestId('split-summary');
  await expect(summary).toContainText('Phần mình, tính vào chi tiêu40.000 ₫');
  await expect(summary).toContainText('Minh nợ mình40.000 ₫');
  await expect(summary).toContainText('Lan nợ mình40.000 ₫');
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-chia-tien.png' });
  await sheet.getByTestId('split-save').click();
  await expect(addScreen(page)).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã chia 120.000 ₫ · phần mình 40.000 ₫');

  // Chi tiêu chỉ có phần mình; ví Tiền mặt trừ đủ 120k (80k là khoản cho vay).
  await openTab(page, 'Thống kê');
  await expect(page.getByTestId('stats-total')).toContainText('40.000');
  await openTab(page, 'Ngân sách');
  await expectWallets(page, { cash: '−120.000 ₫' });
  await openSplits(page);
  const people = page.getByTestId('split-person');
  await expect(people).toHaveCount(2);
  await expect(page.getByTestId('split-owed-to-me')).toHaveText('80.000 ₫');
  await closeSplits(page);

  // Một lần hoàn tác xóa khoản chi và cả hai khoản cho vay.
  await openSplit(page, '90', 'Đi lại', 'Grab').then(async (s) => {
    await fillPeople(page, ['Minh']);
    await s.getByTestId('split-save').click();
  });
  await page.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(page.getByTestId('toast')).toHaveText('Đã hoàn tác');
  await expect(page.getByTestId('tile-wallets')).toHaveAttribute('aria-label', 'Ví: −120.000 đồng');
  await openSplits(page);
  await expect(page.getByTestId('split-owed-to-me')).toHaveText('80.000 ₫');
  await expect(page.getByRole('region', { name: 'Chia tiền' }).getByTestId('split-item')).toHaveCount(2);
});

test('G-10 người khác trả (gõ câu), gộp ròng hai chiều, nhắc qua Web Share, "Trả hết" chọn ví, hoàn tác', async ({ app: page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __shared: string[] };
    w.__shared = [];
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (d: { text: string }) => {
        w.__shared.push(d.text);
      },
    });
  });
  const calls = await mockOpenAI(page);
  await finishOnboarding(page);
  await saveFakeKey(page); // AI bật: câu chia tiền vẫn không được gửi đi
  await back(page);
  await back(page);

  // Lần 1: mình trả trà sữa 120k chia 3 với Minh, Lan.
  await openSplit(page, '120', 'Cà phê/Đồ uống', 'Trà sữa');
  await fillPeople(page, ['Minh', 'Lan']);
  await splitSheet(page).getByTestId('split-save').click();
  await expect(addScreen(page)).toHaveCount(0);

  // Lần 2 bằng câu: "Lan trả cơm 150 chia 3" tách trên máy, mở bảng Chia điền sẵn người trả.
  const before = calls.length;
  const add = await openAdd(page);
  await add.getByTestId('open-type').click();
  const typed = page.getByRole('dialog', { name: 'Gõ câu' });
  await typed.getByTestId('type-text').fill('Lan trả cơm 150 chia 3, phở 45');
  await typed.getByTestId('type-split').click();
  // D-81: có dòng chia tiền thì sang trang Kiểm tra, dù chỉ có một khoản thường.
  const sentence = page.getByTestId('review');
  await expect(sentence.getByTestId('review-note')).toContainText('Câu có chia tiền nên chỉ tách trên máy (không gửi tên người lên AI).');
  await expect(sentence.getByTestId('review-split')).toContainText('cơm150.000 ₫ · 3 người · Lan trả');
  await expect(sentence.getByTestId('review-item')).toHaveCount(1);
  await sentence.getByTestId('review-split').getByRole('button', { name: 'Chia' }).click();
  const sheet = splitSheet(page);
  await expect(sheet.getByRole('group', { name: 'Ai trả' }).getByRole('button', { name: 'Lan' })).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet.getByLabel('Tên người 2')).toHaveValue('Lan');
  await expect(sheet.getByLabel('Tên người 3')).toHaveValue('');
  await expect(sheet.getByTestId('split-summary')).toContainText('Phần mình, tính vào chi tiêu50.000 ₫');
  await expect(sheet.getByTestId('split-summary')).toContainText('Mình nợ Lan50.000 ₫');
  await sheet.getByTestId('split-save').click();
  await expect(sentence.getByTestId('review-split')).toContainText('Đã chia');
  await sentence.getByTestId('review-save').click();
  await expect(addScreen(page)).toHaveCount(0);
  expect(calls.slice(before)).toEqual([]); // không lời gọi AI nào cho câu có chia tiền

  // Chi tiêu: 40k + 50k (phần mình) + phở 45k.
  await openTab(page, 'Thống kê');
  await expect(page.getByTestId('stats-total')).toContainText('135.000');

  // Trang Chia tiền: Minh nợ mình 40k; với Lan bù trừ còn mình nợ 10k.
  await openTab(page, 'Ngân sách');
  await expectWallets(page, { cash: '−165.000 ₫', bank: '0 ₫' });
  await openSplits(page);
  const minh = page.getByRole('region', { name: 'Minh' });
  const lan = page.getByRole('region', { name: 'Lan' });
  await expect(minh.getByTestId('split-net')).toHaveText('nợ mình 40.000 ₫');
  await expect(lan.getByTestId('split-net')).toHaveText('mình nợ 10.000 ₫');
  // Giờ cố định trong test nên hai lần chia cùng thời điểm: không so thứ tự.
  await expect(lan.getByTestId('split-item')).toHaveCount(2);
  await expect(lan.getByTestId('split-item').filter({ hasText: 'Trà sữa' })).toHaveText('01/12Trà sữa+40.000');
  await expect(lan.getByTestId('split-item').filter({ hasText: 'cơm' })).toHaveText('01/12cơm · Lan trả−50.000');
  await expect(page.getByTestId('split-owed-to-me')).toHaveText('40.000 ₫');
  await expect(page.getByTestId('split-i-owe')).toHaveText('10.000 ₫');
  await expect(lan.getByTestId('split-remind')).toHaveCount(0); // mình đang nợ thì không có nút nhắc
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-trang-chia-tien.png' });

  // Nhắc Minh: tin nhắn có tổng và các khoản lẻ, gửi qua Web Share.
  await minh.getByTestId('split-remind').click();
  const remind = page.getByRole('dialog', { name: 'Nhắc Minh' });
  const message = 'Minh ơi, mình gửi lại mấy khoản chia tiền nhé:\n• 01/12 Trà sữa: 40.000 ₫\nTổng: 40.000 ₫. Khi nào tiện thì chuyển mình nha, cảm ơn nhiều!';
  await expect(remind.getByTestId('split-reminder')).toHaveValue(message);
  await settle(page); // chờ bảng trượt lên xong rồi mới chụp
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-nhac-chia-tien.png' });
  await remind.getByTestId('split-share').click();
  await expect(remind).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __shared: string[] }).__shared)).toEqual([message]);

  // Trả hết cho Lan từ Ngân hàng: ghi thu 40k và trả 50k cùng ví, ví chỉ đổi 10k.
  await lan.getByTestId('split-settle').click();
  const payOff = page.getByRole('dialog', { name: 'Trả hết cho Lan' });
  await expect(payOff).toContainText('Tiền ra khỏi ví10.000 ₫');
  await payOff.getByRole('button', { name: 'Ngân hàng' }).click();
  await payOff.getByTestId('split-settle-save').click();
  await expect(page.getByTestId('toast')).toContainText('Đã trả Lan 10.000 ₫ từ Ngân hàng');
  await expect(page.getByRole('region', { name: 'Lan' })).toHaveCount(0);
  await expect(page.getByTestId('split-i-owe')).toHaveText('0 ₫');
  await closeSplits(page);
  await expect(page.getByTestId('tile-wallets')).toHaveAttribute('aria-label', 'Ví: −175.000 đồng');

  // Hoàn tác: Lan quay lại, ví về như cũ.
  await page.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(page.getByTestId('tile-wallets')).toHaveAttribute('aria-label', 'Ví: −165.000 đồng');
  await openSplits(page);
  await expect(page.getByRole('region', { name: 'Lan' }).getByTestId('split-net')).toHaveText('mình nợ 10.000 ₫');
});

test('G-10 làm tròn (phần lẻ mình chịu), chia theo phần, nhóm gợi ý sau 2 lần, đặt tên và dùng lại', async ({ app: page }) => {
  await finishOnboarding(page);
  for (const note of ['Cà phê sáng', 'Cà phê chiều']) {
    const sheet = await openSplit(page, '100', 'Cà phê/Đồ uống', note);
    await fillPeople(page, ['Minh', 'Lan']);
    await expect(sheet.getByTestId('split-row')).toHaveText(['33.000', '33.000']);
    await expect(sheet.getByTestId('split-row-me')).toContainText('34.000');
    await expect(sheet.getByTestId('split-rounding')).toHaveText('Làm tròn tới 1.000 ₫, phần lẻ 667 ₫ mình chịu.');
    await sheet.getByTestId('split-save').click();
    await expect(addScreen(page)).toHaveCount(0);
  }

  // Lần 3: nhóm Minh, Lan được gợi ý; chạm là điền đủ người; đặt tên nhóm.
  const sheet = await openSplit(page, '300', 'Ăn uống', 'Lẩu');
  await settle(page);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-chia-tien-mo.png' });
  await sheet.getByTestId('split-suggested-chip').filter({ hasText: 'Minh, Lan' }).click();
  await expect(sheet.getByLabel('Tên người 2')).toHaveValue('Minh');
  await expect(sheet.getByLabel('Tên người 3')).toHaveValue('Lan');
  await sheet.getByRole('button', { name: 'Lưu thành nhóm' }).click();
  await sheet.getByLabel('Tên nhóm').fill('Hội cà phê');
  await sheet.getByRole('button', { name: 'Lưu nhóm' }).click();
  await expect(sheet.getByTestId('split-group-chip')).toHaveText('Hội cà phê');
  await expect(sheet.getByTestId('split-suggested-chip')).toHaveCount(0);

  // Chia theo phần: Lan ăn gấp đôi → 300k = mình 75k, Minh 75k, Lan 150k.
  await sheet.getByRole('radio', { name: 'Theo phần' }).click();
  await sheet.getByRole('button', { name: 'Thêm một phần: Số phần của Lan' }).click();
  await expect(sheet.getByTestId('split-row')).toContainText(['75.000', '150.000']);
  await expect(sheet.getByTestId('split-row-me')).toContainText('75.000');
  await sheet.getByTestId('split-save').click();
  await expect(page.getByTestId('toast')).toContainText('phần mình 75.000 ₫');

  // Trang Chia tiền: nhóm sửa được (đổi tên, thêm người).
  await openTab(page, 'Ngân sách');
  await openSplits(page);
  await expect(page.getByRole('region', { name: 'Lan' }).getByTestId('split-net')).toHaveText('nợ mình 216.000 ₫');
  await page.getByTestId('split-group').click();
  const edit = page.getByRole('dialog', { name: 'Sửa nhóm' });
  await edit.getByLabel('Tên nhóm').fill('Hội lẩu');
  await edit.getByLabel('Người 3 trong nhóm').fill('Tú');
  await edit.getByTestId('split-group-save').click();
  await expect(page.getByTestId('split-group')).toContainText('Hội lẩu');
  await expect(page.getByTestId('split-group')).toContainText('Minh, Lan, Tú');
});

test('G-10 riêng tư: ghi chú hay câu có chia tiền không gửi lên AI; "Đã chia" theo dữ liệu, hoàn tác mở lại, đã lưu một phần thì không tách lại', async ({ app: page }) => {
  const calls = await mockOpenAI(page);
  await finishOnboarding(page);
  await saveFakeKey(page);
  await back(page);
  await back(page);
  const before = calls.length;

  // Câu chia tiền gõ ở ô ghi chú màn Thêm: không có "Điền" lấy nhầm số, AI không đoán danh mục, bấm Chia là đọc cả câu.
  const add = await openAdd(page);
  await add.getByLabel('Ghi chú').fill('vé bowling 400 chia với Hoàng');
  await expect(add.getByTestId('note-suggestions')).toHaveCount(0);
  await add.getByLabel('Ghi chú').blur();
  await expect(add.getByTestId('ai-note')).toHaveText('Ghi chú có chia tiền nên chỉ đoán trên máy.');
  await tapSplit(add);
  const sheet = splitSheet(page);
  await expect(sheet.getByTestId('split-total')).toHaveText('400.000');
  await expect(sheet.getByLabel('Ghi chú')).toHaveValue('vé bowling');
  await expect(sheet.getByLabel('Tên người 2')).toHaveValue('Hoàng');
  await expect(sheet.getByTestId('split-summary')).toContainText('Hoàng nợ mình200.000 ₫');
  await sheet.getByTestId('split-save').click();
  await expect(addScreen(page)).toHaveCount(0);

  // Câu nhiều khoản: "Lưu 1 khoản" không đóng bảng khi còn dòng chia tiền chưa chia.
  const add2 = await openAdd(page);
  await add2.getByTestId('open-type').click();
  const typed = page.getByRole('dialog', { name: 'Gõ câu' });
  await typed.getByTestId('type-text').fill('phở 45, lẩu 600 chia với Minh, Lan trả');
  await typed.getByTestId('type-split').click();
  const sentence = page.getByTestId('review');
  const row = sentence.getByTestId('review-split');
  await expect(row).toContainText('lẩu600.000 ₫ · 3 người · Lan trả');
  await expect(sentence.getByTestId('review-item')).toHaveCount(1);
  await sentence.getByTestId('review-save').click();
  await expect(sentence.getByTestId('review-save')).toHaveText('Còn 1 dòng chia tiền chưa chia');
  await expect(sentence.getByTestId('review-save')).toBeDisabled();

  // Chia, rồi hoàn tác lần chia: dòng mở lại nút Chia.
  await row.getByRole('button', { name: 'Chia' }).click();
  await expect(splitSheet(page).getByTestId('split-summary')).toContainText('Mình nợ Lan200.000 ₫');
  await splitSheet(page).getByTestId('split-save').click();
  await expect(row).toContainText('Đã chia');
  await page.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(row.getByRole('button', { name: 'Chia' })).toBeVisible();
  await row.getByRole('button', { name: 'Chia' }).click();
  await splitSheet(page).getByTestId('split-save').click();
  await expect(row).toContainText('Đã chia');
  // Đã lưu một phần của câu: không sửa câu, không thêm khoản (tránh lưu trùng phở hay chia lẩu lần nữa).
  await expect(sentence.getByTestId('review-retype')).toHaveCount(0);
  await expect(sentence.getByTestId('review-add')).toHaveCount(0);
  await expect(sentence.getByTestId('review-save')).toHaveText('Xong');
  await expect(sentence.getByTestId('review-note')).toContainText('Câu có chia tiền nên chỉ tách trên máy');
  expect(calls.slice(before)).toEqual([]);
  await sentence.getByRole('button', { name: 'Quay lại màn Ghi' }).click();
  await addScreen(page).getByRole('button', { name: 'Đóng' }).click();

  // Chi tiêu: phở 45k + phần mình bowling 200k + phần mình lẩu 200k (một lần, không trùng).
  await openTab(page, 'Thống kê');
  await expect(page.getByTestId('stats-total')).toContainText('445.000');
});
