/**
 * D-131 (chặng 3 "Vòng"): vòng chu kỳ ở tab Lịch của Sức khỏe (một cung, một chấm, chữ "Tuần 2/6 · Đúng quỹ đạo · tuần 6 tập
 * nhẹ" dưới vòng) và khoảnh khắc "Hết vòng chu kỳ": hiện một lần khi lưu buổi cuối, nút "Gửi nhật ký cho Claude" mở bảng Chép
 * nhật ký sẵn có, mở lại được từ vòng ở tab Lịch. Dữ liệu mẫu `?suckhoe-demo=1`: 4/18, buổi đầu CN 22/11, hôm nay 01/12.
 */
import type { Page } from '@playwright/test';
import { editHealthRows, expect, healthRows, openHealth, test } from './fixtures';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Điều hướng chính' });
const goTab = (page: Page, name: 'Lịch' | 'Hôm nay') => nav(page).getByRole('button', { name: new RegExp(`^${name}`) }).click();
const moment = (page: Page) => page.getByRole('dialog', { name: 'Hết vòng chu kỳ' });

test('vòng chu kỳ: một cung, một chấm, không vạch tuần; chữ dưới vòng nói tuần, nhịp, tuần nhẹ; thiếu buổi thì lệch quỹ đạo', async ({ app: page }) => {
  await openHealth(page, { demo: true, rest: true });
  await goTab(page, 'Lịch');
  const ring = page.getByTestId('cycle-orbit');
  await expect(ring).toHaveAttribute('data-done', '4');
  await expect(ring.getByTestId('cycle-orbit-arc')).toHaveCount(1);
  await expect(ring.getByTestId('cycle-orbit-dot')).toHaveCount(1);
  await expect(page.getByTestId('health-week-bar')).toHaveCount(0);
  await expect(page.getByTestId('health-week-line')).toHaveText('Tuần 2/6 · Đúng quỹ đạo · tuần 6 tập nhẹ');
  await expect(page.getByTestId('health-cycle-count')).toHaveAccessibleName('Đã tập 4 trên 18 buổi');
  // Chưa hết chu kỳ: vòng không phải nút.
  await expect(page.getByTestId('health-cycle-ring')).toHaveCount(0);
  // Khối đầu không quá 400 điểm (D-129).
  expect((await page.getByTestId('tab-band').boundingBox())!.height).toBeLessThanOrEqual(400);

  // Chỉ còn buổi đầu (CN 22/11): một tuần trọn đã qua đòi 3 buổi, mới tập 1.
  await editHealthRows<{ startedAt: number }>(page, 'workouts', (rows) => [...rows].sort((a, b) => a.startedAt - b.startedAt).slice(0, 1));
  await goTab(page, 'Lịch');
  await expect(page.getByTestId('health-cycle-count')).toHaveText('1/18');
  await expect(page.getByTestId('health-week-line')).toHaveText('Tuần 1/6 · Lệch quỹ đạo · thiếu 2 buổi · tuần 6 tập nhẹ');
});

test('Hết vòng chu kỳ: lưu buổi cuối thì hiện một lần; Gửi nhật ký mở bảng chép sẵn có; mở lại từ vòng ở Lịch', async ({ app: page, browserName }, testInfo) => {
  const clip = browserName === 'chromium';
  if (clip) await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openHealth(page, { demo: true, rest: true });
  // 17 buổi đã tập (nhân 4 buổi mẫu), còn buổi 18/18.
  await editHealthRows<Record<string, unknown> & { startedAt: number }>(page, 'workouts', (rows) => {
    const by = [...rows].sort((a, b) => a.startedAt - b.startedAt);
    return Array.from({ length: 17 }, (_, i) => ({ ...by[i % by.length], id: `them-${i}`, index: i }));
  });
  await expect(page.getByTestId('health-status')).toHaveText('Nghỉ');
  await expect(moment(page)).toHaveCount(0);
  await page.getByTestId('health-early').click();
  await expect(page.getByTestId('health-today-line')).toContainText('buổi 18/18');

  // Buổi cuối: một hiệp, sang bài cuối, Xong buổi, Lưu.
  await page.getByTestId('health-start').click();
  await expect(page.getByRole('region', { name: 'Đang tập' })).toBeVisible();
  await page.getByTestId('set-tick-0').click();
  await page.getByTestId('session-seg').last().click();
  await expect(page.getByTestId('session-next')).toHaveText('Xong buổi');
  await page.getByTestId('session-next').click();
  await page.getByRole('dialog', { name: 'Xong buổi tập' }).getByTestId('finish-save').click();
  await expect(page.getByRole('region', { name: 'Đang tập' })).toHaveCount(0);

  const end = moment(page);
  await expect(end).toBeVisible();
  await expect(end.getByRole('heading', { level: 1 })).toHaveText('Hết vòng chu kỳ');
  await expect(end.getByTestId('cycle-end-count')).toHaveText('18/18');
  await expect(end).toContainText('6 tuần · tuần 6 tập nhẹ');
  // Một câu có số: bài tăng mức nhiều nhất, hay số bài giữ mức.
  await expect(end.getByTestId('cycle-end-gain')).toHaveText(/\d.*(mức tăng nhiều nhất)|^\d+ bài giữ nguyên mức cả chu kỳ$/);
  await expect(end).toHaveAccessibleDescription(/^Hết vòng chu kỳ Toàn thân 3 buổi, chủ yếu trên máy: đã tập 18 trên 18 buổi trong 6 tuần\. /);
  // Vòng khép: không còn chấm.
  await expect(end.getByTestId('big-orbit-dot')).toHaveCount(0);
  // Che cả màn, kể cả thanh tab.
  const box = (await end.boundingBox())!;
  expect(box.y).toBe(0);
  expect(box.height).toBeGreaterThanOrEqual(page.viewportSize()!.height - 1);

  // Gửi nhật ký: đóng khoảnh khắc, mở bảng Chép nhật ký sẵn có (không có hộp thư).
  await end.getByTestId('cycle-end-send').click();
  await expect(end).toHaveCount(0);
  const sheet = page.getByRole('dialog', { name: 'Chép nhật ký cho Claude' });
  await expect(sheet).toBeVisible();
  if (clip) {
    await sheet.getByTestId('health-log-copy').click();
    await expect(sheet.getByTestId('health-log-copy')).toHaveText('Đã chép');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Số buổi đã tập: 18 / 18');
  }
  const planId = (await healthRows<{ id: string; active: boolean }>(page, 'healthPlans')).find((p) => p.active)!.id;
  expect(await page.evaluate(() => localStorage.getItem('orbit.healthCycleEnd'))).toBe(planId);

  // Mở lại app: không hiện lần nữa.
  await page.reload();
  await expect(page.getByTestId('health-done-count')).toHaveText('18/18');
  await expect(moment(page)).toHaveCount(0);

  // Tab Lịch: vòng khép (không chấm), chạm vòng mở lại; "Để sau" đóng lặng lẽ.
  await goTab(page, 'Lịch');
  await expect(page.getByTestId('health-week-line')).toHaveText('Hết chu kỳ');
  await expect(page.getByTestId('cycle-orbit')).toHaveAttribute('data-full', 'true');
  await expect(page.getByTestId('cycle-orbit-dot')).toHaveCount(0);
  await page.getByRole('button', { name: 'Xem lại Hết vòng chu kỳ' }).click();
  await expect(moment(page)).toBeVisible();
  await moment(page).getByTestId('cycle-end-close').click();
  await expect(moment(page)).toHaveCount(0);
  await expect(nav(page).getByRole('button', { name: /^Lịch/ })).toHaveAttribute('aria-current', 'page');

  // Android: Quay lại đóng khoảnh khắc như "Để sau", vẫn ở tab Lịch (D-75).
  if (testInfo.project.name === 'galaxy-s9plus') {
    await page.getByRole('button', { name: 'Xem lại Hết vòng chu kỳ' }).click();
    await expect(moment(page)).toBeVisible();
    await page.goBack();
    await expect(moment(page)).toHaveCount(0);
    await expect(nav(page).getByRole('button', { name: /^Lịch/ })).toHaveAttribute('aria-current', 'page');
  }
});
