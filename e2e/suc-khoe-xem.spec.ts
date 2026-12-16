/** v0.17.7 tracker Sức khỏe, trang phác mục 11: hiệp theo nhóm cơ, lịch sử bài qua mọi chu kỳ, vòng eo. */
import type { Page } from '@playwright/test';
import { editHealthRows, expect, healthRows, openHealth, setHealthRows, test } from './fixtures';

const goTab = (page: Page, name: 'Lịch' | 'Tiến bộ' | 'Hôm nay') => page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name: new RegExp(`^${name}`) }).click();
const muscle = (page: Page, name: string) => page.locator(`[data-testid="health-muscle"][data-muscle="${name}"]`);

type Row = Record<string, unknown> & { id: string; planId: string };
interface PlanRow {
  id: string;
  active: boolean;
  importedAt: number;
  plan: { title: string; startDate: string; exercises: { id: string; name: string }[]; days: { items: { exercise: string }[] }[] };
}

/**
 * Thêm một lịch cũ có hai buổi tháng 10 (chép buổi A và B mẫu, mức thấp hơn), trước lịch mẫu. Lịch cũ khác lịch mẫu ở hai bài:
 * Đạp đùi máy mang mã khác (Claude đổi mã, vẫn là một bài) và Kéo xô máy là một bài lịch mới không còn.
 */
async function addOldCycle(page: Page, keep: 'cả hai' | 'chỉ lịch cũ' = 'cả hai') {
  const [cur] = await healthRows<PlanRow>(page, 'healthPlans');
  const idOf = (id: string) => (id === 'dap-dui-may' ? 'dap-dui' : id === 'keo-xo-may' ? 'keo-xo-cu' : id);
  const plan = {
    ...cur.plan,
    title: 'Làm quen máy',
    startDate: '2026-10-01',
    exercises: cur.plan.exercises.map((e) => ({ ...e, id: idOf(e.id), name: e.id === 'keo-xo-may' ? 'Kéo xô phòng cũ' : e.name })),
    days: cur.plan.days.map((d) => ({ ...d, items: d.items.map((i) => ({ ...i, exercise: idOf(i.exercise) })) })),
  };
  await setHealthRows(page, 'healthPlans', [{ ...cur, id: 'cu', active: false, importedAt: cur.importedAt - 60 * 86_400_000, plan }, cur], { reload: false });
  await editHealthRows<Row & { exercises: { exercise: string; planned: string; sets: { load: number | null }[] }[] }>(page, 'workouts', (rows) => {
    const old = ['2026-10-05', '2026-10-12'].map((date, i) => {
      const src = rows.find((r) => r.id === `demo-${i + 1}`)!;
      const at = new Date(`${date}T18:00:00`).getTime();
      return { ...src, id: `cu-${i}`, planId: 'cu', date, startedAt: at, finishedAt: at + 45 * 60_000, exercises: src.exercises.map((l) => ({ ...l, exercise: idOf(l.exercise), planned: idOf(l.planned), sets: l.sets.map((s) => ({ ...s, load: s.load === null ? null : s.load - 5 })) })) };
    });
    return keep === 'cả hai' ? [...old, ...rows] : old;
  });
}

test('Hiệp theo nhóm cơ: tuần này toàn vòng rỗng, tuần trước đủ chấm đặc, nhóm lịch không có được nêu tên', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await goTab(page, 'Tiến bộ');
  const section = page.getByTestId('health-muscles');
  // Tuần này (30/11 – 6/12) chưa tập: còn đủ ba buổi B, C, A của lịch.
  await expect(section.getByTestId('health-muscle')).toHaveCount(8);
  await expect(muscle(page, 'ngực').getByTestId('health-muscle-count')).toContainText('0 trên 9 hiệp');
  await expect(muscle(page, 'tay sau').getByTestId('health-muscle-count')).toContainText('0 trên 2 hiệp');
  await expect(section.getByTestId('health-muscle-missing')).toHaveText('Lịch không có bài chính cho: mông, bắp chân');

  await section.getByRole('radio', { name: 'Tuần trước' }).click();
  await expect(muscle(page, 'ngực').getByTestId('health-muscle-count')).toContainText('9 trên 9 hiệp');
  await expect(muscle(page, 'đùi sau').getByTestId('health-muscle-count')).toContainText('3 trên 3 hiệp');
  await expect(section.getByTestId('health-muscle-missing')).toHaveCount(0);
});

test('lịch sử bài qua hai chu kỳ (Claude đã đổi mã bài): mức từ chu kỳ trước, kỷ lục, hai khúc có tiêu đề, đường có vạch ngăn', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await addOldCycle(page);
  await goTab(page, 'Tiến bộ');
  const row = page.getByTestId('health-ex-row').first();
  await expect(row.getByTestId('health-ex-trend')).toHaveText('45 → 55 kg');
  await expect(row).toContainText('4 buổi');
  // Số buổi của chu kỳ không đổi: vẫn chỉ đếm lịch đang dùng.
  await expect(page.getByTestId('health-done-total')).toHaveText('4');

  await row.click();
  const sheet = page.getByRole('dialog', { name: 'Từng buổi tập' });
  await expect(sheet.getByTestId('health-ex-sheet-trend')).toHaveText('45 → 55 kg · 4 buổi · 2 lịch');
  await expect(sheet.getByTestId('health-ex-record')).toHaveText('Kỷ lục: 55 kg × 12 · Chủ nhật, 29/11');
  const segments = sheet.getByTestId('health-ex-segment');
  await expect(segments).toHaveCount(2);
  await expect(segments.first().getByRole('heading')).toHaveText('Chu kỳ này · từ 22/11');
  await expect(segments.last().getByRole('heading')).toHaveText('Làm quen máy · 5/10 – 12/10');
  await expect(segments.last().getByTestId('health-ex-session')).toHaveText(/T2 5\/10.*45 kg × 12, 12, 12/);
  await expect(sheet.getByTestId('health-history-chart').locator('circle')).toHaveCount(4);
  await expect(sheet.getByTestId('health-history-chart').locator('line')).toHaveCount(1);
});

test('lịch mới chưa tập buổi nào: bài còn trong lịch hiện ngay, bài lịch mới đã bỏ gập ở "Bài của chu kỳ trước"', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await addOldCycle(page, 'chỉ lịch cũ');
  await goTab(page, 'Tiến bộ');
  await expect(page.getByTestId('health-done-total')).toHaveText('0');
  await expect(page.getByRole('heading', { name: 'Tập xong buổi đầu, số liệu sẽ hiện ở đây' })).toHaveCount(0);
  await expect(page.locator('[data-testid="health-ex-row"]:visible')).toHaveCount(11);
  await expect(page.getByTestId('health-exercises').getByRole('button', { name: /^Đạp đùi máy/ })).toContainText('45 kg');
  const toggle = page.getByTestId('health-past-toggle');
  await expect(toggle).toHaveText('Bài của chu kỳ trước (1)');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await page.getByTestId('health-past').getByRole('button', { name: /^Kéo xô phòng cũ/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Từng buổi tập' });
  await expect(sheet.getByTestId('health-ex-sheet-name')).toHaveText('Kéo xô phòng cũ');
  await sheet.getByRole('button', { name: 'Đóng' }).click();

  // Đang tập buổi đầu của lịch mới: lịch sử bài này đã có từ lịch trước, dù mã bài khác.
  await goTab(page, 'Hôm nay');
  await page.getByTestId('health-start').click();
  await page.getByRole('button', { name: 'Tùy chọn bài này' }).click();
  await page.getByTestId('menu-history').click();
  await expect(sheet.getByTestId('health-ex-sheet-name')).toHaveText('Đạp đùi máy');
  await expect(sheet.getByTestId('health-ex-session')).toHaveCount(1);
});

test('đang tập: ⋯ → Lịch sử bài này; bài chưa tập buổi nào thì mục mờ, kèm lý do', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await page.getByTestId('health-start').click();
  await page.getByRole('button', { name: 'Tùy chọn bài này' }).click();
  await page.getByTestId('menu-history').click();
  const sheet = page.getByRole('dialog', { name: 'Từng buổi tập' });
  await expect(sheet.getByTestId('health-ex-sheet-name')).toHaveText('Đá đùi máy');
  await expect(sheet.getByTestId('health-ex-session')).toHaveCount(1);
  await sheet.getByRole('button', { name: 'Đóng' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('set-stepper-0')).toBeVisible();

  await page.getByRole('button', { name: 'Quay lại' }).click();
  await setHealthRows(page, 'workouts', []);
  await page.getByTestId('health-start').click();
  await page.getByRole('button', { name: 'Tùy chọn bài này' }).click();
  await expect(page.getByTestId('menu-history')).toBeDisabled();
  await expect(page.getByTestId('menu-history')).toContainText('Chưa có buổi nào trước buổi này');
});

test('vòng eo: mở ô từ "+ Vòng eo", kiểm khoảng, lưu cùng cân nặng, hiện ở Tiến bộ; lần sau ô mở sẵn; hoàn tác trả số cũ', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await goTab(page, 'Tiến bộ');
  await expect(page.getByTestId('health-waist')).toHaveCount(0);
  await page.getByTestId('health-weight-add').click();
  const sheet = page.getByRole('dialog', { name: 'Ghi nhanh' });
  await expect(sheet.getByLabel('Vòng eo (cm)')).toHaveCount(0);
  await sheet.getByTestId('health-waist-add').click();
  await expect(sheet.getByLabel('Vòng eo (cm)')).toBeFocused();
  // Ngày chưa cân mà chỉ nhập vòng eo: nói rõ phải có cả cân nặng.
  await sheet.getByLabel('Vòng eo (cm)').fill('84');
  await sheet.getByTestId('health-kg-save').click();
  await expect(sheet).toContainText('Nhập cả cân nặng: ngày này chưa cân.');
  await sheet.getByLabel('Cân nặng (kg)').fill('71,5');
  await sheet.getByLabel('Vòng eo (cm)').fill('8');
  await sheet.getByTestId('health-kg-save').click();
  await expect(sheet).toContainText('Vòng eo từ 30 đến 250 cm.');
  await sheet.getByLabel('Vòng eo (cm)').fill('84');
  await sheet.getByTestId('health-kg-save').click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã ghi 71,5 kg · 84 cm');
  await expect(page.getByTestId('health-waist')).toContainText('Vòng eo 84 cm');

  // Hôm nay đã có số cân: chỉ nhập vòng eo cũng lưu được, số cân giữ nguyên.
  await page.getByTestId('health-weight-add').click();
  await expect(sheet.getByLabel('Vòng eo (cm)')).toBeVisible();
  await expect(sheet.getByLabel('Cân nặng (kg)')).toHaveAttribute('placeholder', 'Đã ghi 71,5 kg');
  await sheet.getByLabel('Vòng eo (cm)').fill('83,5');
  await sheet.getByTestId('health-kg-save').click();
  await expect(page.getByTestId('toast')).toContainText('Đã ghi 71,5 kg · 83,5 cm');
  const today = async () => (await healthRows<{ date: string; kg: number; waistCm?: number }>(page, 'bodyMetrics')).find((m) => m.date === '2026-12-01');
  expect(await today()).toMatchObject({ kg: 71.5, waistCm: 83.5 });
  await page.getByTestId('toast').getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(page.getByTestId('health-waist')).toContainText('Vòng eo 84 cm');
  expect(await today()).toMatchObject({ kg: 71.5, waistCm: 84 });
});

test('vòng eo: hoàn tác lần ghi eo đầu tiên của một ngày đã cân thì bỏ hẳn số eo; xóa rồi hoàn tác giữ đủ cả hai số', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await goTab(page, 'Tiến bộ');
  const sheet = page.getByRole('dialog', { name: 'Ghi nhanh' });
  const yesterday = async () => (await healthRows<{ date: string; waistCm?: number }>(page, 'bodyMetrics')).find((m) => m.date === '2026-11-30');
  const addWaist = async () => {
    await page.getByTestId('health-weight-add').click();
    await sheet.getByLabel('Ngày', { exact: true }).fill('2026-11-30');
    await sheet.getByTestId('health-waist-add').click();
    await sheet.getByLabel('Vòng eo (cm)').fill('85');
    await sheet.getByTestId('health-kg-save').click();
    await expect(page.getByTestId('toast')).toContainText('Đã ghi 71,8 kg · 85 cm');
  };
  await addWaist();
  await page.getByTestId('toast').getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(page.getByTestId('health-waist')).toHaveCount(0);
  expect(await yesterday()).toEqual({ id: 'demo-kg-3', date: '2026-11-30', kg: 71.8 });

  await addWaist();
  await page.getByTestId('health-weight-add').click();
  await sheet.getByRole('button', { name: /^Xóa 71,8 kg · 85 cm/ }).click();
  await page.getByTestId('toast').getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(sheet.getByTestId('health-kg-row')).toHaveCount(3);
  expect(await yesterday()).toMatchObject({ kg: 71.8, waistCm: 85 });
});
