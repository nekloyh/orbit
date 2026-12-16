/** v0.8 (SPEC-v0.8): Tổng quan soft (D-70). Khung nền đất, núm, hốc kiểm ở v070.spec.ts (D-69). */
import { addScreen, expect, fillAmount, onboardingStep, pickCategory, record, test, typeKeys } from './fixtures';

const TRONG = 'rgb(248, 227, 160)';
const VUOT = 'rgb(246, 189, 138)';

test('D-70: Tổng quan — vòng lớn phẳng, số ở giữa vòng, một dòng về hôm nay; hàng tuần mặc định, chạm tên tháng mở cả tháng', async ({ app: page }) => {
  test.setTimeout(60_000);
  // Thu 6,2tr, Tiền nhà 2tr đến hạn ngày 5 → để tiêu 4,2tr; hạn mức hôm nay 110k–130k, mức ngày của lịch ≈ 135k.
  await page.goto('./');
  await (await onboardingStep(page, 'onboarding-plan')).click();
  await fillAmount(page, page.getByTestId('plan-income'), '6200');
  await page.getByRole('button', { name: 'Thêm khoản cố định' }).click();
  await page.getByLabel('Tên khoản cố định').last().fill('Tiền nhà');
  await fillAmount(page, page.getByRole('button', { name: /^Số tiền/ }).last(), '2KK');
  await page.getByLabel('Đến hạn').last().selectOption('5');
  await page.getByTestId('plan-save').click();
  await (await onboardingStep(page, 'onboarding-start')).click();

  // Khối Trăng: hàng đầu chung (D-129: ba vòng nhỏ, tên tháng, nút tài khoản), vòng tràn bề ngang với số ở giữa (không ₫),
  // một dòng về hôm nay.
  const month = page.getByRole('button', { name: 'Tháng 12', exact: true });
  await expect(month).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('overview-scroll').getByRole('group', { name: 'Đổi tracker, đang chọn Tài chính' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tài khoản và cài đặt' })).toBeVisible();
  const left = page.getByTestId('overview-left');
  await expect(left).toHaveText('4.200.000');
  await expect(left).toHaveCSS('font-size', '64px');
  expect(await page.getByTestId('overview-scroll').getByTestId('tab-band').innerText()).not.toContain('₫');
  await expect(page.getByTestId('overview-sub')).toHaveText('Hôm nay còn tiêu được 110k–130k');
  const pace = page.getByTestId('overview-pace');
  const ring = pace.getByTestId('hero-orbit');
  await expect(ring).toHaveAttribute('data-state', 'on');
  const rb = (await ring.boundingBox())!;
  const lb = (await left.boundingBox())!;
  expect(Math.round(rb.width)).toBe(375);
  expect(Math.abs(lb.y + lb.height / 2 - (rb.y + rb.height / 2))).toBeLessThan(24); // số nằm giữa vòng
  // Vòng phẳng: không bóng, không lớp lọc.
  expect(await ring.evaluate((el) => [getComputedStyle(el).filter, el.querySelectorAll('filter, linearGradient, radialGradient').length])).toEqual(['none', 0]);

  // Hàng tuần có hôm nay (1/12 là thứ Ba: ô thứ Hai trống), chưa có ngày 7.
  const cal = page.getByTestId('calendar');
  await expect(cal.getByRole('button')).toHaveCount(6);
  await expect(page.locator('[data-date="2026-12-07"]')).toHaveCount(0);
  const todayCell = page.locator('[data-date="2026-12-01"]');
  await expect(todayCell).toHaveAttribute('aria-current', 'date');
  await expect(todayCell).toHaveCSS('background-color', 'rgb(23, 23, 43)');
  const cb = (await todayCell.boundingBox())!;
  expect([Math.round(cb.width), Math.round(cb.height)]).toEqual([44, 44]);
  // Mỗi ô một tín hiệu: không số tiền, không dấu; VoiceOver vẫn nghe hóa đơn tới hạn.
  const due = page.locator('[data-date="2026-12-05"]');
  await expect(due).toHaveText('5');
  await expect(due).toHaveAttribute('aria-label', /có hóa đơn tới hạn/);

  // Dòng hôm nay trừ dần phần đã tiêu; chạm vòng thì dòng đó nói nhịp tiêu, chạm lần nữa thì trở lại.
  await record(page, '100', 'Ăn uống');
  await expect(todayCell).toHaveAttribute('data-level', '1');
  await expect(page.getByTestId('overview-sub')).toHaveText('Hôm nay còn tiêu được 10k–30k');
  await pace.click();
  await expect(pace).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('overview-sub')).toHaveText('Đã tiêu 2% khi tháng qua 3%.');
  await pace.click();
  await expect(page.getByTestId('overview-sub')).toHaveText('Hôm nay còn tiêu được 10k–30k');

  await record(page, '60', 'Đi lại');
  await expect(todayCell).toHaveAttribute('data-level', '2');
  await expect(page.getByTestId('overview-sub')).toHaveText('Hôm nay đã tiêu quá 30k');
  await record(page, '80', 'Ăn uống');
  await expect(todayCell).toHaveAttribute('data-level', '3');
  await expect(todayCell).toHaveAttribute('aria-label', '1/12, hôm nay: chi 240.000 ₫, hơn 1,5 lần mức ngày');
  await expect(ring).toHaveAttribute('data-state', 'fast');
  await expect(page.getByTestId('overview-sub')).toHaveText('Hôm nay đã tiêu quá 110k');

  await record(page, '500', 'Lương', { side: 'Thu nhập' });
  await expect(todayCell).toHaveText('1');
  await expect(todayCell).toHaveAttribute('aria-label', /có tiền vào/);

  // Danh sách của ngày trên nền đất: dòng 56 có núm danh mục 40.
  const section = page.getByTestId('day-section');
  await expect(section.getByRole('heading', { level: 2 })).toContainText('Hôm nay');
  await expect(page.getByTestId('day-total')).toHaveText('+260.000');
  const row = page.getByTestId('day-row').first();
  expect(Math.round((await row.boundingBox())!.height)).toBe(56);
  await expect(row.locator('span[aria-hidden="true"]').first()).toHaveCSS('width', '40px');
  await expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 12_000 });
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-tong-quan-v080.png' });

  // Chạm tên tháng: hàng tuần nở ra tại chỗ thành cả tháng.
  await month.click();
  await expect(month).toHaveAttribute('aria-expanded', 'true');
  await expect(cal.getByRole('button')).toHaveCount(31);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-tong-quan-mo-thang-v080.png' });

  // Đổi tháng: vuốt ngang, hoặc nút "Tháng trước" cho VoiceOver (ẩn với mắt). Tháng khác luôn mở cả tháng.
  await page.getByRole('button', { name: 'Tháng trước' }).dispatchEvent('click');
  const nov = page.getByRole('button', { name: 'Tháng 11', exact: true });
  await expect(nov).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: 'Tháng sau' })).toHaveCount(1);
  const nov30 = page.locator('[data-date="2026-11-30"]');
  await nov30.click();
  await expect(nov30).toHaveAttribute('aria-pressed', 'true');
  expect(await nov30.evaluate((el) => getComputedStyle(el).boxShadow)).toContain('1.5px');
  await expect(section).toContainText('Thứ Hai 30/11 chưa có khoản nào');
  // Ô đã tiêu: nền Nắng nhạt khi trong mức ngày, cam nhạt khi vượt.
  await section.getByRole('button', { name: 'Thêm giao dịch' }).click();
  const add = addScreen(page);
  await typeKeys(add, '50');
  await pickCategory(add, 'Đi lại');
  await add.getByTestId('add-save').click();
  await expect(nov30).not.toHaveAttribute('data-level', '0');
  const level = await nov30.getAttribute('data-level');
  await expect(nov30).toHaveCSS('background-color', level === '1' ? TRONG : VUOT);

  // "Tháng sau" về tháng này: lịch vẫn mở cả tháng, nút còn đó nhưng tắt (tiêu điểm VoiceOver không rơi mất).
  const nextMonth = page.getByRole('button', { name: 'Tháng sau' });
  await nextMonth.dispatchEvent('click');
  await expect(month).toHaveAttribute('aria-expanded', 'true');
  await expect(cal.getByRole('button')).toHaveCount(31);
  await expect(nextMonth).toHaveAttribute('aria-disabled', 'true');

  // Thu lịch từ tháng khác là về hàng tuần của tháng này.
  await page.getByRole('button', { name: 'Tháng trước' }).dispatchEvent('click');
  await nov.click();
  await expect(month).toHaveAttribute('aria-expanded', 'false');
  await expect(cal.getByRole('button')).toHaveCount(6);
  await expect(left).toHaveText('3.960.000');
});
