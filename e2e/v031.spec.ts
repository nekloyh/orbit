/** v0.3.1: dải trên cùng đứng yên thay cho vùng mờ (D-39), thu nhập dự kiến có ngày nhận và "Đã nhận" (D-40), bước tiền đang có (D-41). */
import type { Page } from '@playwright/test';
import { addScreen, expect, expectWallets, fab, fillAmount, onboardWithPlan, openTab, openTrackerSheet, record, test, typeKeys } from './fixtures';

const TOP = 50 + 44;

/** Dải trên cùng của một vùng cuộn: cao đúng 94pt, nằm ngoài phần cuộn; cuộn xuống thì không chữ nào lọt vào dải. */
async function bandHolds(page: Page, testId: string) {
  const scroll = page.getByTestId(testId);
  await expect(scroll).toBeVisible();
  const r = await scroll.evaluate((el) => {
    el.scrollTop = 400;
    const x = el.getBoundingClientRect().left + el.clientWidth / 2;
    const inBand = document.elementFromPoint(x, 70);
    const below = document.elementFromPoint(x, 100);
    return { band: el.clientTop, scrolled: el.scrollTop, inBandIsBand: inBand === el, belowIsContent: !!below && below !== el && el.contains(below) };
  });
  expect(r.band).toBe(TOP);
  expect(r.inBandIsBand).toBe(true);
  return r;
}

test('D-41 + D-40: bắt đầu bằng tiền đang có ở các ví; thu nhập dự kiến có ngày nhận, ví nhận; tới ngày thì nhắc "Đã nhận" và cộng đúng ví', async ({
  app: page,
}) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Chào mừng đến Orbit' })).toBeVisible();
  // Bước 2: nhập số tiền đang có thật ở từng ví (D-72: màn chào chỉ hiện bước đang làm).
  await expect(page.getByTestId('onboarding-step')).toContainText('Bước 2 trên 4.');
  await expect(page.getByTestId('onboarding-wallets')).toHaveText('Tiền đang có');
  await page.getByTestId('onboarding-wallets').click();
  await page.getByTestId('wallet-row-cash').click();
  const cash = page.getByRole('dialog', { name: 'Tiền mặt bây giờ' });
  await typeKeys(cash, 'C500');
  await cash.getByRole('button', { name: 'Lưu số dư' }).click();
  await page.getByTestId('wallet-row-bank').click();
  const bank = page.getByRole('dialog', { name: 'Ngân hàng bây giờ' });
  await typeKeys(bank, 'C10KK');
  await bank.getByRole('button', { name: 'Lưu số dư' }).click();
  await expect(page.getByTestId('wallet-row-bank')).toContainText('10.000.000 ₫');
  await page.getByRole('button', { name: 'Quay lại' }).last().click();
  // Ví đã có số: bước 2 xong (điểm Cực quang trên vòng), màn chào sang bước 3.
  await expect(page.getByTestId('onboarding-step')).toContainText('Bước 3 trên 4.');
  await expect(page.getByTestId('big-orbit').locator('[data-node="done"]')).toHaveCount(2);

  // Bước 3: ngân sách với thu nhập dự kiến nhận ngày 1 vào Tiền mặt.
  await page.getByTestId('onboarding-plan').click();
  await expect(page.getByTestId('plan-income')).toBeVisible();
  await expect(page.getByLabel('Ngày nhận')).toHaveCount(0); // chưa có thu nhập thì chưa hỏi ngày
  await fillAmount(page, page.getByTestId('plan-income'), '15KK');
  await expect(page.getByLabel('Vào ví')).toHaveValue('bank'); // mặc định Ngân hàng
  await page.getByLabel('Ngày nhận').selectOption('1');
  await page.getByLabel('Vào ví').selectOption('cash');
  await page.getByTestId('plan-save').click();
  await page.getByTestId('onboarding-start').click();
  await expect(fab(page)).toBeVisible();

  // Đúng ngày nhận: thẻ Lưu ý ở Ngân sách nhắc (mỗi ngày một lần), không tự cộng tiền.
  await openTab(page, 'Ngân sách');
  const card = page.getByTestId('insight-card');
  await expect(card).toHaveAttribute('data-rule', 'W-10');
  await expect(card).toContainText('Hôm nay là ngày nhận thu nhập dự kiến 15tr');
  const income = page.getByTestId('income-section');
  // D-66: số tiền ở dòng chính, dòng phụ là ngày nhận và ví nhận (không bị cắt cạnh nút "Đã nhận").
  await expect(income).toContainText('Thu nhập 15tr');
  await expect(page.getByTestId('income-when')).toHaveText('nhận hôm nay · Tiền mặt');
  await expect(page.getByTestId('tile-wallets')).toHaveAttribute('aria-label', 'Ví: 10.500.000 đồng');
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-thu-nhap-du-kien.png' });

  // "Đã nhận" mở màn Thêm (D-58): số dự kiến và ví nhận điền sẵn; sửa số thực nhận, chạm ví để đổi.
  await income.getByRole('button', { name: 'Đã nhận', exact: true }).click();
  const sheet = addScreen(page);
  await expect(sheet.getByRole('group', { name: 'Thu nhập dự kiến' }).getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet.getByTestId('amount-preview')).toHaveText('15.000.000');
  await expect(sheet.getByTestId('add-wallet')).toHaveText('Tiền mặt');
  await typeKeys(sheet, '14800K');
  await sheet.getByTestId('add-wallet').click();
  await expect(sheet.getByTestId('add-wallet')).toHaveText('Ngân hàng');
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-da-nhan-thu-nhap.png' });
  await sheet.getByRole('button', { name: 'Lưu đã nhận' }).click();
  await expect(page.getByTestId('toast')).toContainText('Thu nhập tháng 12');
  // D-74: đã nhận thì thu nhập vào dòng "Đã xong" cuối nhóm Sắp tới, kèm số thực nhận.
  await expect(page.getByTestId('upcoming-done')).toContainText('Thu nhập 14,8tr');
  await expect(income).toHaveCount(0);
  await expectWallets(page, { bank: '24.800.000 ₫' });
  // Thẻ nhắc của tháng này tắt, không còn nút "Đã nhận" thứ hai để ghi trùng.
  await expect(page.locator('[data-testid="insight-card"][data-rule="W-10"]')).toHaveCount(0);

  // Hoàn tác thì lại chưa nhận.
  await page.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(income.getByRole('button', { name: 'Đã nhận', exact: true })).toBeVisible();
  await expectWallets(page, { bank: '10.000.000 ₫' });

  // Gõ tay khoản lương 12tr (≥ 80% dự kiến) ở màn Thêm: mục Thu nhập coi là đã ghi, không mời ghi trùng.
  await record(page, '12KK', 'Lương', { side: 'Thu nhập' });
  await expect(page.getByTestId('upcoming-done')).toContainText('Thu nhập 12tr');
  await expect(income.getByRole('button', { name: 'Đã nhận', exact: true })).toHaveCount(0);
});

test('D-39: mọi tab có dải trên cùng đứng yên 94pt; cuộn thì nội dung bị cắt dưới dải, không lọt vào vùng mờ của iOS', async ({ app: page }) => {
  await onboardWithPlan(page, { income: '15KK', fixed: { name: 'Tiền nhà', amount: '5KK' }, saving: '2KK' });
  const overview = await bandHolds(page, 'overview-scroll');
  expect(overview.belowIsContent).toBe(true);
  await openTab(page, 'Ngân sách');
  // D-74: Ngân sách ngắn lại (ba núm, mục gập được) nên có thể không cần cuộn; dải trên vẫn đứng yên.
  const budget = await bandHolds(page, 'budget-scroll');
  expect(budget.belowIsContent).toBe(true);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-ngan-sach-cuon.png' });
  await openTab(page, 'Thống kê');
  await bandHolds(page, 'stats-scroll');

  // Tracker Thói quen: Hôm nay (dải Hoàng hôn nhạt, D-129), Lịch, Thống kê, danh sách.
  await openTab(page, 'Tổng quan');
  await openTrackerSheet(page);
  await page.getByRole('dialog', { name: 'Chọn tracker' }).getByRole('button', { name: /^Thói quen/ }).click();
  await bandHolds(page, 'habit-today-scroll');
  const color = await page.getByTestId('habit-today-scroll').evaluate((el) => getComputedStyle(el).borderTopColor);
  expect(color).toBe(HOANG_HON);
  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
  for (const [tab, id] of [
    ['Lịch', 'habit-calendar-scroll'],
    ['Thống kê', 'habit-stats-scroll'],
    ['Thói quen', 'habit-list-scroll'],
  ] as const) {
    await nav.getByRole('button', { name: new RegExp(`^${tab}`) }).click();
    await bandHolds(page, id);
  }
});

const VANG = 'rgb(255, 240, 191)';
/** D-129: màu trời của tracker Thói quen (Hoàng hôn nhạt), thay Trăng. */
const HOANG_HON = 'rgb(253, 235, 220)';
const TRANG = 'rgb(255, 255, 255)';
/** D-69: nền đất ấm dưới khối Trăng ở các tab và khung app. */
const NEN = 'rgb(236, 234, 228)';

/** D-52: màu nền trang (iOS 26 lấy màu vùng thanh trạng thái từ đây) và theme-color. */
async function pageColor(page: Page) {
  return page.evaluate(() => {
    const body = getComputedStyle(document.body).backgroundColor;
    const html = getComputedStyle(document.documentElement).backgroundColor;
    const meta = document.querySelector('meta[name="theme-color"]')?.getAttribute('content');
    return body === html ? `${body} ${meta}` : `body ${body} khác html ${html}`;
  });
}

/** Vùng cuộn có khối Vàng trên cùng: nền dự phòng Vàng/nền dưới, khối Vàng rồi phần nền dưới (nền đất ở các tab) phủ kín tới đáy kể cả khi nội dung ngắn. */
async function yellowScrollerCovered(scroll: ReturnType<Page['getByTestId']>, ground = NEN, top = VANG) {
  const r = await scroll.evaluate((el) => {
    const kids = [...el.children].map((c) => ({ bg: getComputedStyle(c).backgroundColor, bottom: c.getBoundingClientRect().bottom }));
    const box = el.getBoundingClientRect();
    const padBottom = parseFloat(getComputedStyle(el).paddingBottom);
    return {
      image: getComputedStyle(el).backgroundImage,
      first: kids[0]?.bg,
      rest: [...new Set(kids.slice(1).map((k) => k.bg))],
      gap: el.scrollHeight <= el.clientHeight ? Math.round(box.bottom - padBottom - Math.max(...kids.map((k) => k.bottom))) : 0,
    };
  });
  expect(r.image).toContain('linear-gradient');
  expect(r.first).toBe(top);
  expect(r.rest).toEqual([ground]);
  expect(r.gap).toBeLessThanOrEqual(0);
}

test('D-52/D-63: nền trang đổi theo màu dải trên (Vàng ở mọi tab, Thêm, Chào mừng; trắng ở trang chồng), khung app luôn nền đất', async ({
  app: page,
}) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Chào mừng đến Orbit' })).toBeVisible();
  await expect.poll(() => pageColor(page)).toBe(`${VANG} #fff0bf`);
  await yellowScrollerCovered(page.getByTestId('onboarding-scroll'));
  await page.getByTestId('onboarding-wallets').click();
  await expect.poll(() => pageColor(page)).toBe(`${TRANG} #ffffff`);
  // Màn Thêm mở từ trang trắng (Chuyển tiền giữa ví) vẫn có đầu Vàng; đóng thì về trắng.
  await page.getByRole('button', { name: 'Chuyển tiền giữa ví' }).click();
  await expect.poll(() => pageColor(page)).toBe(`${VANG} #fff0bf`);
  await page.getByRole('dialog', { name: 'Thêm giao dịch' }).getByRole('button', { name: 'Đóng' }).click();
  await expect.poll(() => pageColor(page)).toBe(`${TRANG} #ffffff`);
  await page.getByRole('button', { name: 'Quay lại' }).last().click();
  await expect.poll(() => pageColor(page)).toBe(`${VANG} #fff0bf`);

  await onboardWithPlan(page, { income: '15KK' });
  await expect(page.locator('#root > div').first()).toHaveCSS('background-color', NEN);
  await expect(page.locator('html')).toHaveCSS('overscroll-behavior-y', 'none'); // cả trang không nảy để lộ nền Vàng
  await expect.poll(() => pageColor(page)).toBe(`${VANG} #fff0bf`);
  await yellowScrollerCovered(page.getByTestId('overview-scroll')); // chưa có giao dịch: nội dung ngắn
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-tong-quan-nen-vang.png' });

  await fab(page).click();
  const add = page.getByRole('dialog', { name: 'Thêm giao dịch' });
  await expect(add.getByTestId('add-hero')).toHaveCSS('background-color', VANG); // D-71: khối Trăng ở đầu, nền đất bên dưới
  await expect.poll(() => pageColor(page)).toBe(`${VANG} #fff0bf`);
  await add.getByRole('button', { name: 'Đóng' }).click();
  await expect(add).toHaveCount(0);

  // D-63: tab nào cũng mở đầu bằng dải Trăng; chỉ trang chồng (nền trắng) đổi thanh trạng thái sang trắng.
  await openTab(page, 'Ngân sách');
  await expect.poll(() => pageColor(page)).toBe(`${VANG} #fff0bf`);
  await yellowScrollerCovered(page.getByTestId('budget-scroll'));
  await fab(page).click();
  await expect.poll(() => pageColor(page)).toBe(`${VANG} #fff0bf`);
  await add.getByRole('button', { name: 'Đóng' }).click();
  await expect.poll(() => pageColor(page)).toBe(`${VANG} #fff0bf`);
  await openTab(page, 'Tổng quan');
  await page.getByRole('button', { name: 'Tài khoản và cài đặt' }).click();
  await expect.poll(() => pageColor(page)).toBe(`${TRANG} #ffffff`);
  await page.getByRole('button', { name: 'Quay lại' }).last().click();
  await expect.poll(() => pageColor(page)).toBe(`${VANG} #fff0bf`);

  // D-129: Thói quen mở đầu bằng khối Hoàng hôn nhạt, thanh trạng thái theo màu đó.
  await openTrackerSheet(page);
  await page.getByRole('dialog', { name: 'Chọn tracker' }).getByRole('button', { name: /^Thói quen/ }).click();
  await expect(page.getByTestId('habit-today-scroll')).toBeVisible();
  await expect.poll(() => pageColor(page)).toBe(`${HOANG_HON} #fdebdc`);
  await yellowScrollerCovered(page.getByTestId('habit-today-scroll'), NEN, HOANG_HON);
  await page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name: /^Lịch/ }).click();
  await expect.poll(() => pageColor(page)).toBe(`${HOANG_HON} #fdebdc`);
  await yellowScrollerCovered(page.getByTestId('habit-calendar-scroll'), NEN, HOANG_HON);
});
