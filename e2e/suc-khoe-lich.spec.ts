/** v0.17 tracker Sức khỏe (D-120): tab Lịch (theo tuần, Nhật ký buổi) và tab Tiến bộ (cân nặng, mức tạ từng bài, kỷ lục). */
import type { Page } from '@playwright/test';
import { editHealthRows, expect, healthRows, openHealth, setHealthRows, test } from './fixtures';

const goTab = (page: Page, name: 'Lịch' | 'Tiến bộ' | 'Hôm nay') => page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name: new RegExp(`^${name}`) }).click();
const week = (page: Page, n: number) => page.locator(`[data-testid="health-week"][data-week="${n}"]`);

test('Lịch với dữ liệu mẫu: 4/18, tuần 2 mở sẵn, tuần 1 gập, buổi kế tiếp có thứ gợi ý, tuần nhẹ có nhãn', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await goTab(page, 'Lịch');
  await expect(page.getByTestId('health-cycle-title')).toHaveText('Chu kỳ: Toàn thân 3 buổi, chủ yếu trên máy');
  await expect(page.getByTestId('health-cycle-count')).toHaveText('4/18');
  // D-131: vòng chu kỳ (một cung, một chấm) thay thanh chia tuần; tuần, nhịp và tuần nhẹ nói bằng chữ dưới vòng.
  await expect(page.getByTestId('health-week-line')).toHaveText('Tuần 2/6 · Đúng quỹ đạo · tuần 6 tập nhẹ');
  await expect(page.getByTestId('cycle-orbit')).toHaveAttribute('data-done', '4');
  await expect(page.getByTestId('cycle-orbit')).toHaveAttribute('data-total', '18');
  await expect(page.getByTestId('health-week')).toHaveCount(6);

  await expect(week(page, 2)).toHaveAttribute('data-current', 'true');
  await expect(week(page, 2)).toHaveAttribute('data-open', 'true');
  await expect(week(page, 1)).toHaveAttribute('data-open', 'false');
  await expect(week(page, 1).getByRole('button', { name: /^Tuần 1/ })).toContainText('3/3 buổi');
  await expect(week(page, 2).getByRole('button', { name: /^Tuần 2/ })).toContainText('1/3 buổi');
  await expect(week(page, 6)).toContainText('Tuần nhẹ');

  const next = page.getByTestId('health-slot-next');
  await expect(next).toHaveCount(1);
  await expect(next).toContainText('Buổi kế tiếp');
  await expect(next).toContainText('Buổi B');
  await expect(next).toContainText('gợi ý T4');
  await expect(week(page, 2).getByTestId('health-slot-later')).toHaveText('Buổi C');
  await expect(page.getByTestId('health-break')).toHaveCount(0);

  // Mở tuần 1: ba buổi đã tập, mỗi buổi có ngày, tên buổi và tóm tắt.
  await week(page, 1).getByRole('button', { name: /^Tuần 1/ }).click();
  await expect(week(page, 1)).toHaveAttribute('data-open', 'true');
  const done = week(page, 1).getByTestId('health-slot-done');
  await expect(done).toHaveCount(3);
  await expect(done.first()).toContainText('CN 22/11');
  await expect(done.first()).toContainText('Buổi A');
  await expect(done.first()).toContainText(/6 bài · \d+\/\d+ hiệp · \d+ phút/);
});

test('chạm buổi đã tập mở Nhật ký buổi: ngày, từng bài với các hiệp và còn sức', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await goTab(page, 'Lịch');
  await page.locator('[data-testid="health-slot-done"]:visible').first().click();
  const sheet = page.getByRole('dialog', { name: 'Nhật ký buổi' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId('health-log-head')).toContainText('Chủ nhật 29/11');
  await expect(sheet.getByTestId('health-log-head')).toContainText('Buổi A · 4/18');
  const lines = sheet.getByTestId('health-log-line');
  await expect(lines).toHaveCount(6);
  await expect(lines.first()).toContainText('Đạp đùi máy');
  await expect(lines.first()).toContainText('55 kg × 12, 12, 12');
  await expect(lines.first()).toContainText('còn 1–2 lần');
  await expect(lines.last()).toContainText('Plank');
  await expect(lines.last()).toContainText('30 giây × 3');
  await sheet.getByRole('button', { name: 'Đóng' }).click();
  await expect(sheet).toHaveCount(0);
});

test('xóa buổi đã tập từ Nhật ký buổi: hỏi lại nói tiến độ lùi, rồi 3/18 và Hôm nay quay về buổi 4', async ({ app: page }, testInfo) => {
  await openHealth(page, { demo: true });
  await goTab(page, 'Lịch');
  await page.locator('[data-testid="health-slot-done"]:visible').first().click();
  const sheet = page.getByRole('dialog', { name: 'Nhật ký buổi' });
  await sheet.getByTestId('health-log-delete').click();
  const ask = page.getByRole('dialog', { name: 'Xóa buổi này?' });
  await expect(ask).toContainText('Buổi kế tiếp lùi về Buổi A (số 4)');
  // Quay lại của Android (D-75; iPhone không có nút này) đóng lớp hỏi trước, Nhật ký buổi còn nguyên.
  if (testInfo.project.name === 'galaxy-s9plus') {
    await page.goBack();
    await expect(ask).toHaveCount(0);
    await expect(sheet).toBeVisible();
    await sheet.getByTestId('health-log-delete').click();
  }
  await ask.getByTestId('health-log-delete-confirm').click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã xóa buổi 4');
  await expect(page.getByTestId('health-cycle-count')).toHaveText('3/18');
  await goTab(page, 'Hôm nay');
  await expect(page.getByTestId('health-today-line')).toContainText('buổi 4/18');
  await expect(page.getByTestId('health-day-name')).toHaveText('Buổi A');
});

test('xóa buổi đã tập rồi Hoàn tác: buổi về đúng chỗ, tiến độ và nhật ký như trước', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await goTab(page, 'Lịch');
  const stored = () => healthRows(page, 'workouts');
  const before = await stored();
  await page.locator('[data-testid="health-slot-done"]:visible').first().click();
  const sheet = page.getByRole('dialog', { name: 'Nhật ký buổi' });
  await sheet.getByTestId('health-log-delete').click();
  const ask = page.getByRole('dialog', { name: 'Xóa buổi này?' });
  // Hỏi lại vẫn nói tiến độ đổi thế nào, nhưng không còn hứa "Không hoàn tác được".
  await expect(ask).toContainText('Buổi kế tiếp lùi về Buổi A (số 4)');
  await expect(ask).not.toContainText('Không hoàn tác được');
  await ask.getByTestId('health-log-delete-confirm').click();
  await expect(page.getByTestId('health-cycle-count')).toHaveText('3/18');

  const toast = page.getByTestId('toast');
  await expect(toast).toContainText('Đã xóa buổi 4');
  await toast.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(toast).toContainText('Đã hoàn tác');
  await expect(page.getByTestId('health-cycle-count')).toHaveText('4/18');
  // Kho y như trước khi xóa (cùng buổi, cùng thứ tự trong danh sách).
  expect(await stored()).toEqual(before);

  await page.locator('[data-testid="health-slot-done"]:visible').first().click();
  await expect(sheet.getByTestId('health-log-head')).toContainText('Buổi A · 4/18');
  await expect(sheet.getByTestId('health-log-line').first()).toContainText('55 kg × 12, 12, 12');
  await sheet.getByRole('button', { name: 'Đóng' }).click();
  // "Tập sớm" của openHealth còn hiệu lực hôm nay: Hôm nay mở thẳng buổi kế tiếp, lại là buổi 5.
  await goTab(page, 'Hôm nay');
  await expect(page.getByTestId('health-today-line')).toContainText('buổi 5/18');
  await expect(page.getByTestId('health-day-name')).toHaveText('Buổi B');
});

test('Tiến bộ với dữ liệu mẫu: số buổi, độ đều, cân nặng, mức tạ từng bài, kỷ lục', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await goTab(page, 'Tiến bộ');
  await expect(page.getByTestId('health-done-total')).toHaveText('4');
  await expect(page.getByTestId('health-steady')).toHaveText('2 tuần gần đây: 1/3 và 3/3 buổi');
  // Một tuần đủ buổi chưa phải chuỗi (v0.17.2).
  await expect(page.getByTestId('health-streak')).toHaveCount(0);

  await expect(page.getByTestId('health-weight-latest')).toHaveText('71,8 kg');
  await expect(page.getByTestId('health-weight-change')).toHaveText('−0,6 kg từ 22/11');
  await expect(page.getByTestId('health-weight-chart').locator('svg circle')).toHaveCount(3);

  const rows = page.getByTestId('health-ex-row');
  await expect(rows.first()).toContainText('Đạp đùi máy');
  await expect(rows.first().getByTestId('health-ex-trend')).toHaveText('50 → 55 kg');
  await expect(rows.first()).toContainText('3 buổi');
  await expect(rows.first().getByTestId('health-spark')).toBeVisible();
  expect(await rows.count()).toBeGreaterThan(5);

  await expect(page.getByTestId('health-record').first()).toContainText('Đạp đùi máy: 55 kg × 12 (29/11)');
  expect(await page.getByTestId('health-record').count()).toBeLessThanOrEqual(3);
});

test('Tiến bộ: ba tuần liền đủ buổi thì có thẻ chuỗi tuần, thay cho dòng đều đặn', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  // 7 buổi: 16, 18, 20/11 · 23, 25, 27/11 · 30/11. Tuần này mới 1 buổi: chưa tính, cũng không làm đứt chuỗi (tuần chưa hết).
  await editHealthRows<Record<string, unknown> & { startedAt: number }>(page, 'workouts', (rows) => {
    const by = [...rows].sort((a, b) => a.startedAt - b.startedAt);
    const dates = ['2026-11-16', '2026-11-18', '2026-11-20', '2026-11-23', '2026-11-25', '2026-11-27', '2026-11-30'];
    return dates.map((date, i) => ({ ...by[i % by.length], id: `chuoi-${i}`, index: i, date, startedAt: new Date(`${date}T18:00:00`).getTime(), finishedAt: new Date(`${date}T18:50:00`).getTime() }));
  });
  await goTab(page, 'Tiến bộ');
  await expect(page.getByTestId('health-streak')).toHaveText('2 tuần liền đủ buổi');
  await expect(page.getByTestId('health-steady')).toHaveCount(0);

  // Thêm hai buổi hôm nay: tuần này đủ 3 buổi nên được tính, chuỗi thành 3.
  await editHealthRows<Record<string, unknown> & { id: string }>(page, 'workouts', (rows) => {
    const first = rows.find((r) => r.id === 'chuoi-0')!;
    rows.push({ ...first, id: 'chuoi-7', index: 7, date: '2026-12-01', startedAt: new Date('2026-12-01T07:00:00').getTime(), finishedAt: new Date('2026-12-01T07:50:00').getTime() });
    rows.push({ ...first, id: 'chuoi-8', index: 8, date: '2026-12-01', startedAt: new Date('2026-12-01T08:00:00').getTime(), finishedAt: new Date('2026-12-01T08:50:00').getTime() });
  });
  await goTab(page, 'Tiến bộ');
  await expect(page.getByTestId('health-streak')).toHaveText('3 tuần liền đủ buổi');
});

test('chạm một bài ở Tiến bộ liệt kê từng buổi, mới nhất trước', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await goTab(page, 'Tiến bộ');
  await page.getByTestId('health-ex-row').first().click();
  const sheet = page.getByRole('dialog', { name: 'Từng buổi tập' });
  await expect(sheet.getByTestId('health-ex-sheet-name')).toHaveText('Đạp đùi máy');
  const sessions = sheet.getByTestId('health-ex-session');
  await expect(sessions).toHaveCount(3);
  await expect(sessions.first()).toContainText('CN 29/11');
  await expect(sessions.first()).toContainText('55 kg × 12, 12, 12');
  await expect(sessions.last()).toContainText('CN 22/11');
  await expect(sessions.last()).toContainText('50 kg × 12, 12, 12');
  await sheet.getByRole('button', { name: 'Đóng' }).click();
  await expect(sheet).toHaveCount(0);
});

test('Ghi cân nặng từ Tiến bộ thêm một lần cân: số mới nhất và thay đổi cập nhật', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await goTab(page, 'Tiến bộ');
  await expect(page.getByTestId('health-weight-latest')).toHaveText('71,8 kg');
  await page.getByRole('button', { name: 'Ghi cân nặng' }).click();
  const sheet = page.getByRole('dialog', { name: 'Ghi nhanh' });
  await sheet.getByLabel('Cân nặng (kg)').fill('70,5');
  await sheet.getByTestId('health-kg-save').click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('health-weight-latest')).toHaveText('70,5 kg');
  await expect(page.getByTestId('health-weight-change')).toHaveText('−1,9 kg từ 22/11');
  await expect(page.getByTestId('health-weight-chart').locator('svg circle')).toHaveCount(4);
});

test('có lịch mà chưa tập xong buổi nào: Lịch 0/18, Tiến bộ mời tập buổi đầu', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await setHealthRows(page, 'workouts', []);
  await expect(page.getByTestId('health-day-name')).toHaveText('Buổi A');
  await goTab(page, 'Lịch');
  await expect(page.getByTestId('health-cycle-count')).toHaveText('0/18');
  await expect(page.getByTestId('health-week-line')).toHaveText('Tuần 1/6 · Đúng quỹ đạo · tuần 6 tập nhẹ');
  await expect(page.getByTestId('health-slot-next')).toContainText('Buổi A');
  await expect(page.getByTestId('health-slot-done')).toHaveCount(0);
  await goTab(page, 'Tiến bộ');
  // D-130: tượng sứ trắng và lời mời thay cho dòng "0 buổi đã tập · Chưa đủ dữ liệu".
  await expect(page.getByTestId('health-recovery-name')).toHaveText('Chưa tập buổi nào');
  await expect(page.getByTestId('health-sessions-line')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Tập xong buổi đầu, số liệu sẽ hiện ở đây' })).toBeVisible();
  await expect(page.getByTestId('health-ex-row')).toHaveCount(0);
  // Cân nặng vẫn có, không phụ thuộc buổi tập.
  await expect(page.getByTestId('health-weight-latest')).toHaveText('71,8 kg');
});

test('chưa có lịch: Lịch và Tiến bộ chỉ đường sang Kế hoạch; cân nặng chưa có thì một dòng và nút ghi', async ({ app: page }) => {
  await openHealth(page);

  await goTab(page, 'Lịch');
  await expect(page.getByRole('heading', { name: 'Chưa có lịch tập' })).toBeVisible();
  await expect(page.getByTestId('health-week')).toHaveCount(0);
  await page.getByRole('button', { name: 'Tạo lịch với Claude' }).click();
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name: 'Kế hoạch' })).toHaveAttribute('aria-current', 'page');

  await goTab(page, 'Tiến bộ');
  await expect(page.getByRole('heading', { name: 'Chưa có lịch tập' })).toBeVisible();
  await expect(page.getByTestId('health-weight')).toContainText('Chưa có lần cân nào');
  await page.getByRole('button', { name: 'Ghi cân nặng' }).click();
  const sheet = page.getByRole('dialog', { name: 'Ghi nhanh' });
  await sheet.getByLabel('Cân nặng (kg)').fill('67,4');
  await sheet.getByTestId('health-kg-save').click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('health-weight-latest')).toHaveText('67,4 kg');
  await expect(page.getByTestId('health-weight-more')).toHaveText('Ghi thêm để thấy xu hướng');
});
