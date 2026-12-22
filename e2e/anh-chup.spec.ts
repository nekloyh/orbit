/**
 * So ảnh chụp các màn chính với ảnh mẫu trong e2e/anh-mau/: mười bảy màn trên iPhone 12 mini và iPhone 15 Plus (WebKit, gồm năm màn Sức khỏe, Hôm nay
 * và Lịch của Thói quen), ba màn trên Galaxy S9+ (Chromium 412 × 774). Bắt đổi bố cục, khoảng cách, màu mà các test theo vai trò và chữ không thấy.
 *
 * Chỉ chạy trong container Playwright chính thức: `pnpm e2e:screens` (cần `pnpm build` trước). Đổi giao diện có chủ ý thì tạo lại
 * ảnh mẫu bằng `pnpm e2e:screens:update`, mở từng ảnh xem đúng ý rồi mới commit. Ba project `anh-chup-*` của playwright.config.ts
 * chỉ có khi E2E_SCREENS=1; thẻ @iphone, @galaxy chọn ca cho từng máy.
 *
 * Dữ liệu cố định: kế hoạch tháng 12 và năm khoản chi hôm nay, giờ cố định bằng page.clock (NOW, 9:00 ngày 01/12/2026), nên
 * ngày, giờ, lời chào trên màn không đổi theo giờ thật. Chỉ số phiên bản (đổi mỗi lần phát hành) bị che. Sức khỏe dùng dữ liệu mẫu
 * (`?suckhoe-demo=1`, bốn buổi đã tập tính lùi từ ngày cố định); thứ Ba 01/12 không có trong lịch mẫu nên Hôm nay là Nghỉ.
 */
import { test as base, type Locator, type Page } from '@playwright/test';
import {
  NOW,
  expect,
  fab,
  finishOnboarding,
  onboardWithPlan,
  openAdd,
  openBackupPage,
  openHealth,
  openSettings,
  openTab,
  pickCategory,
  record,
  settle,
  tapSplit,
  switchTracker,
  test as iphone,
  trackerRing,
  typeKeys,
} from './fixtures';

/** Galaxy S9+ (D-75): app đã cài, không tai thỏ, giờ cố định (như e2e/android.spec.ts). */
const galaxy = base.extend<{ app: Page }>({
  app: async ({ page }, use) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true, configurable: true }));
    await page.clock.setFixedTime(NOW);
    await use(page);
  },
});

/** Năm khoản chi hôm nay. Mỗi khoản lưu ở một giờ riêng: giờ trùng nhau thì thứ tự trong danh sách theo mã ngẫu nhiên, ảnh đổi mỗi lần. */
const SPENDING = [
  { at: '07:10', keys: '45', category: 'Ăn uống', note: 'Phở bò' },
  { at: '07:40', keys: '35', category: 'Cà phê/Đồ uống', note: 'Cà phê sữa' },
  { at: '08:05', keys: '120', category: 'Đi lại', note: 'Đổ xăng' },
  { at: '08:20', keys: '1200', category: 'Mua sắm', note: 'Giày chạy' },
  { at: '08:40', keys: '250', category: 'Sức khỏe', note: 'Thuốc' },
] as const;

/** Lập kế hoạch tháng, ghi năm khoản, rồi mở lại app để không còn thông báo "Đã lưu" và mọi màn bắt đầu từ Tổng quan. */
async function seed(page: Page) {
  await onboardWithPlan(page, { income: '15KK', fixed: { name: 'Tiền nhà', amount: '4KK' }, saving: '2KK' });
  for (const item of SPENDING) {
    await page.clock.setFixedTime(new Date(`2026-12-01T${item.at}:00+07:00`));
    await record(page, item.keys, item.category, { note: item.note });
  }
  await page.clock.setFixedTime(NOW);
  await page.reload();
  await expect(fab(page)).toBeVisible();
  await expect(page.getByTestId('overview-left')).toBeVisible();
}

/**
 * Bỏ tiêu điểm khỏi ô nhập (không còn viền tiêu điểm), đưa mọi vùng cuộn về đầu (gõ vào ô làm trình duyệt tự cuộn tới ô đó, mỗi
 * máy một khác), chờ hiệu ứng xong, rồi so với ảnh mẫu.
 */
async function matches(page: Page, name: string, options: { mask?: Locator[] } = {}) {
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    // Cả cuộn ngang: hàng câu mẫu của Hỏi Orbit tự cuộn tới chip vừa chạm, lúc chụp có khi chưa cuộn xong (lệch 15px, 06/12/2026).
    for (const el of document.querySelectorAll('*')) {
      if (el.scrollTop > 0) el.scrollTop = 0;
      if (el.scrollLeft > 0) el.scrollLeft = 0;
    }
    window.scrollTo(0, 0);
  });
  await settle(page);
  await expect(page).toHaveScreenshot(`${name}.png`, options);
}

/** Màn Ghi đang gõ một khoản: số, danh mục, ghi chú. */
async function fillAdd(page: Page) {
  const add = await openAdd(page);
  await typeKeys(add, '85');
  await pickCategory(add, 'Ăn uống');
  await add.getByLabel('Ghi chú').fill('Bún chả');
  return add;
}

async function openBudget(page: Page) {
  await openTab(page, 'Ngân sách');
  // Ngân sách tải riêng (v0.16.3): chờ khối đầu vẽ xong.
  await expect(page.getByTestId('tile-wallets')).toBeVisible();
}

iphone.describe('iPhone', () => {
  iphone('Tổng quan', { tag: '@iphone' }, async ({ app: page }) => {
    await seed(page);
    await matches(page, 'tong-quan');
  });

  iphone('Màn Ghi', { tag: '@iphone' }, async ({ app: page }) => {
    await seed(page);
    await fillAdd(page);
    await matches(page, 'ghi');
  });

  iphone('Giao dịch', { tag: '@iphone' }, async ({ app: page }) => {
    await seed(page);
    await openTab(page, 'Giao dịch');
    await expect(page.getByTestId('tx-row')).toHaveCount(SPENDING.length);
    await matches(page, 'giao-dich');
  });

  iphone('Thống kê', { tag: '@iphone' }, async ({ app: page }) => {
    await seed(page);
    await openTab(page, 'Thống kê');
    await expect(page.getByTestId('stats-total')).toContainText('1.650.000');
    await matches(page, 'thong-ke');
  });

  iphone('Ngân sách', { tag: '@iphone' }, async ({ app: page }) => {
    await seed(page);
    await openBudget(page);
    await matches(page, 'ngan-sach');
  });

  iphone('Kế hoạch tháng', { tag: '@iphone' }, async ({ app: page }) => {
    await seed(page);
    await openBudget(page);
    await page.getByTestId('plan-row').click();
    await expect(page.getByRole('region', { name: 'Kế hoạch tháng 12' }).locator('h1')).toBeVisible();
    await matches(page, 'ke-hoach-thang');
  });

  iphone('Sao lưu', { tag: '@iphone' }, async ({ app: page }) => {
    await seed(page);
    await openBackupPage(page);
    await expect(page.getByRole('region', { name: 'Sao lưu' }).locator('h1')).toBeVisible();
    await matches(page, 'sao-luu');
  });

  iphone('Hỏi Orbit', { tag: '@iphone' }, async ({ app: page }) => {
    await seed(page);
    await openTab(page, 'Thống kê');
    await page.getByTestId('open-ask').click();
    const ask = page.getByRole('region', { name: 'Hỏi Orbit' });
    await ask.getByRole('group', { name: 'Câu mẫu' }).getByRole('button', { name: 'Tháng này ăn uống bao nhiêu?' }).click();
    await expect(ask.getByTestId('ask-big')).toHaveText('45.000');
    await matches(page, 'hoi-orbit');
  });

  iphone('Chia tiền', { tag: '@iphone' }, async ({ app: page }) => {
    await seed(page);
    const add = await openAdd(page);
    await typeKeys(add, '360');
    await pickCategory(add, 'Ăn uống');
    await add.getByLabel('Ghi chú').fill('Lẩu');
    await tapSplit(add);
    const sheet = page.getByRole('dialog', { name: 'Chia tiền' });
    for (const [i, name] of ['Minh', 'Lan'].entries()) {
      const field = sheet.getByLabel(`Tên người ${i + 2}`);
      if ((await field.count()) === 0) await sheet.getByTestId('split-add-person').click();
      await field.fill(name);
    }
    await expect(sheet.getByTestId('split-summary')).toContainText('Lan nợ mình120.000 ₫');
    await matches(page, 'chia-tien');
  });

  iphone('Cài đặt', { tag: '@iphone' }, async ({ app: page }) => {
    await seed(page);
    await openSettings(page);
    const settings = page.getByRole('region', { name: 'Cài đặt' });
    await expect(settings.locator('h1')).toBeVisible();
    // Số phiên bản đổi mỗi lần phát hành: che đi.
    await matches(page, 'cai-dat', { mask: [settings.getByText(/^\d+\.\d+\.\d+$/)] });
  });

  // Sức khỏe (v0.17.2): ngày nghỉ có hàng 7 ngày; buổi kế tiếp sau "Tập sớm" có nút Bắt đầu trên dải nền; màn Đang tập có số gợi ý
  // màu xám và −/+ của hiệp hiện tại.
  iphone('Sức khỏe: ngày nghỉ', { tag: '@iphone' }, async ({ app: page }) => {
    await openHealth(page, { demo: true, rest: true });
    await expect(page.getByTestId('health-week-strip')).toBeVisible();
    await matches(page, 'suc-khoe-nghi');
  });

  iphone('Sức khỏe: bắt đầu buổi', { tag: '@iphone' }, async ({ app: page }) => {
    await openHealth(page, { demo: true });
    await expect(page.getByTestId('health-start')).toBeVisible();
    await matches(page, 'suc-khoe-bat-dau');
  });

  iphone('Sức khỏe: đang tập', { tag: '@iphone' }, async ({ app: page }) => {
    await openHealth(page, { demo: true });
    await page.getByTestId('health-start').click();
    await expect(page.getByTestId('set-stepper-0')).toBeVisible();
    await matches(page, 'suc-khoe-dang-tap');
  });

  // D-130: tượng cơ thể và bộ đọc số (vai 85%, chọn sẵn). Chờ tượng vẽ xong và đứng yên (hết vòng xoay lần đầu, hết lên màu).
  iphone('Sức khỏe: tiến bộ', { tag: '@iphone' }, async ({ app: page }) => {
    await openHealth(page, { demo: true });
    await page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name: /^Tiến bộ/ }).click();
    const figure = page.getByTestId('health-figure');
    await expect(figure).toHaveAttribute('data-figure', 'ready');
    await expect(figure).toHaveAttribute('data-moving', 'false');
    await expect(page.getByTestId('health-recovery-percent')).toHaveText('85');
    await matches(page, 'suc-khoe-tien-bo');
  });

  // D-129: trời Hoàng hôn nhạt của Thói quen, và hai vòng đang đóng có cung, chấm báo: Tài chính tiêu nhanh hơn ngày (dữ liệu của
  // seed), Sức khỏe có buổi hôm nay (lịch mẫu, "Tập sớm").
  iphone('Thói quen: hôm nay', { tag: '@iphone' }, async ({ app: page }) => {
    await seed(page);
    await switchTracker(page, 'Sức khỏe');
    await page.goto('./?suckhoe-demo=1');
    await expect(page.getByTestId('health-status')).toHaveText('Nghỉ');
    await page.getByTestId('health-early').click();
    await expect(page.getByTestId('health-day-name')).toHaveText('Buổi B');
    await switchTracker(page, 'Thói quen');
    for (const [name, perWeek] of [['Đọc sách', 0], ['Tập gym', 3], ['Ngủ trước 23h', 0]] as const) {
      await page.getByTestId('fab-habit').click();
      const sheet = page.getByRole('dialog', { name: 'Thói quen mới' });
      await sheet.getByLabel('Tên thói quen').fill(name);
      if (perWeek) {
        await sheet.getByRole('radio', { name: 'Mỗi tuần' }).click();
        await sheet.getByRole('button', { name: `${perWeek} ngày mỗi tuần` }).click();
      }
      await sheet.getByTestId('habit-save').click();
      await expect(sheet).toHaveCount(0);
    }
    await page.getByTestId('habit-row').filter({ hasText: 'Đọc sách' }).getByTestId('habit-check').click();
    // Mở lại app: không còn thông báo "Đã lưu" và tên tracker vừa đổi.
    await page.reload();
    await expect(page.getByTestId('habit-row')).toHaveCount(3);
    await expect(trackerRing(page, 'Thói quen')).toHaveAccessibleName('Thói quen: 1 trên 3, còn việc hôm nay');
    await expect(trackerRing(page, 'Tài chính')).toHaveAccessibleName(/, đang tiêu nhanh hơn ngày$/);
    await expect(trackerRing(page, 'Sức khỏe')).toHaveAccessibleName('Sức khỏe: 4 trên 18 buổi, hôm nay có buổi tập');
    await matches(page, 'thoi-quen-hom-nay');
  });

  // Chặng 3 "Vòng" (D-131): ảnh mẫu chụp trước khi đổi khối đầu, để thấy đúng phần đã đổi. Ba thói quen, một đã xong hôm nay.
  iphone('Thói quen: lịch', { tag: '@iphone' }, async ({ app: page }) => {
    await finishOnboarding(page);
    await switchTracker(page, 'Thói quen');
    for (const [name, perWeek] of [['Đọc sách', 0], ['Tập gym', 3], ['Ngủ trước 23h', 0]] as const) {
      await page.getByTestId('fab-habit').click();
      const sheet = page.getByRole('dialog', { name: 'Thói quen mới' });
      await sheet.getByLabel('Tên thói quen').fill(name);
      if (perWeek) {
        await sheet.getByRole('radio', { name: 'Mỗi tuần' }).click();
        await sheet.getByRole('button', { name: `${perWeek} ngày mỗi tuần` }).click();
      }
      await sheet.getByTestId('habit-save').click();
      await expect(sheet).toHaveCount(0);
    }
    await page.getByTestId('habit-row').filter({ hasText: 'Đọc sách' }).getByTestId('habit-check').click();
    await page.reload();
    await expect(page.getByTestId('habit-row')).toHaveCount(3);
    await page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name: /^Lịch/ }).click();
    await expect(page.getByTestId('habit-calendar').locator('[data-date="2026-12-01"]')).toHaveAttribute('aria-label', '1/12: xong 1/3');
    await expect(trackerRing(page, 'Tài chính')).toHaveAccessibleName('Tài chính: chưa có kế hoạch tháng');
    await expect(trackerRing(page, 'Sức khỏe')).toHaveAccessibleName('Sức khỏe: chưa có lịch tập');
    await matches(page, 'thoi-quen-lich');
  });

  // Lịch của Sức khỏe với lịch mẫu: 4/18 buổi, tuần 2/6.
  iphone('Sức khỏe: lịch', { tag: '@iphone' }, async ({ app: page }) => {
    await openHealth(page, { demo: true, rest: true });
    await page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name: /^Lịch/ }).click();
    await expect(page.getByTestId('health-cycle-count')).toHaveText('4/18');
    await expect(trackerRing(page, 'Tài chính')).toHaveAccessibleName('Tài chính: chưa có kế hoạch tháng');
    await expect(trackerRing(page, 'Thói quen')).toHaveAccessibleName('Thói quen: hôm nay không có việc');
    await matches(page, 'suc-khoe-lich');
  });
});

galaxy.describe('Galaxy S9+', () => {
  galaxy('Tổng quan', { tag: '@galaxy' }, async ({ app: page }) => {
    await seed(page);
    await matches(page, 'tong-quan');
  });

  galaxy('Màn Ghi', { tag: '@galaxy' }, async ({ app: page }) => {
    await seed(page);
    await fillAdd(page);
    await matches(page, 'ghi');
  });

  galaxy('Ngân sách', { tag: '@galaxy' }, async ({ app: page }) => {
    await seed(page);
    await openBudget(page);
    await matches(page, 'ngan-sach');
  });
});
