/** v0.10 (SPEC-v0.10, D-76): Quỹ đạo cuối tháng ở Tổng quan và dòng thử ở màn Ghi. */
import { expect, onboardWithPlan, openAdd, record, test, typeKeys } from './fixtures';

test('D-76: đủ 5 ngày có ghi thì vòng có điểm hạ cánh, chạm vòng ra câu dự báo; màn Ghi nói trước hậu quả của số đang gõ', async ({ app: page }) => {
  test.setTimeout(90_000);
  // Để tiêu 6,2tr, tháng 31 ngày: mức ngày 200k.
  await onboardWithPlan(page, { income: '6200' });
  await record(page, '170', 'Ăn uống');
  // Ngày đầu chưa có nhịp: không có điểm hạ cánh, chạm vòng vẫn là câu phần trăm; màn Ghi chỉ nói về hôm nay.
  await expect(page.getByTestId('hero-orbit-landing')).toHaveCount(0);
  await page.getByTestId('overview-pace').click();
  await expect(page.getByTestId('overview-sub')).toHaveText('Đã tiêu 3% khi tháng qua 3%.');
  let add = await openAdd(page);
  await typeKeys(add, '1300');
  await expect(add.getByTestId('add-try')).toHaveText('Bằng gần 7 ngày tiêu');
  await add.getByRole('button', { name: 'Đóng' }).click();

  for (let d = 2; d <= 5; d++) {
    await page.clock.setFixedTime(new Date(`2026-12-0${d}T09:00:00+07:00`));
    await page.goto('./');
    await record(page, '170', 'Ăn uống');
  }
  await page.clock.setFixedTime(new Date('2026-12-06T09:00:00+07:00'));
  await page.goto('./');

  // 5 ngày × 170k: nhịp 170k, dự báo 850k + 170k × 26 = 5.270.000, dư 930k (làm tròn xuống 900k).
  const pace = page.getByTestId('overview-pace');
  await expect(page.getByTestId('hero-orbit-landing')).toHaveCount(1);
  await expect(page.getByTestId('hero-orbit-ghost')).toHaveAttribute('stroke-dasharray', '1 8');
  await expect(page.getByTestId('overview-sub')).toHaveText('Hôm nay còn tiêu được 180k–200k');
  await pace.click();
  await expect(page.getByTestId('overview-sub')).toHaveText('Với nhịp này, cuối tháng dư khoảng 900k');
  await expect(pace).toHaveAttribute('aria-label', 'Dự báo: Với nhịp này, cuối tháng dư khoảng 900k');

  // Ghi là thử: trong phần hôm nay thì chỉ nói hôm nay; khoản lớn thì quy ra ngày tiêu và nói cuối tháng.
  add = await openAdd(page);
  await expect(add.getByTestId('add-try')).toHaveCount(0);
  await typeKeys(add, '65');
  // v0.16.3: đúng câu Tổng quan sẽ nói sau khi lưu (180k–200k trừ 65k là 110k–130k).
  await expect(add.getByTestId('add-try')).toHaveText('Lưu xong, hôm nay còn 110k–130k');
  await add.getByRole('button', { name: 'Xóa một số' }).click();
  await add.getByRole('button', { name: 'Xóa một số' }).click();
  await typeKeys(add, '1300');
  const line = add.getByTestId('add-try');
  await expect(line).toHaveText('Bằng gần 7 ngày tiêu · cuối tháng thiếu khoảng 200k');
  await expect(line.locator('b')).toHaveCSS('color', 'rgb(179, 48, 41)');
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-ghi-la-thu-v0100.png' });
  // Dòng thử không đẩy bàn phím hay nút Lưu ra khỏi màn.
  const save = (await add.getByTestId('add-save').boundingBox())!;
  expect(save.y + save.height).toBeLessThanOrEqual(812);
  await add.getByTestId('add-save').click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu');

  // Sau khoản 1,3tr: dự báo vượt, câu nói ngày hết tiền và lịch tháng viền ngày đó.
  await pace.click();
  await expect(page.getByTestId('overview-sub')).toHaveText('Với nhịp này, hết tiền khoảng 30/12');
  await page.getByRole('button', { name: 'Tháng 12', exact: true }).click();
  const out = page.locator('[data-date="2026-12-30"]');
  await expect(out).toHaveAttribute('data-run-out', 'true');
  await expect(out).toHaveAttribute('aria-label', /dự báo hết tiền để tiêu/);
  await expect(page.locator('[data-run-out]')).toHaveCount(1);
  await page.screenshot({ path: 'test-results/screens/iphone-12-mini-light-tong-quan-du-bao-v0100.png' });
});
