/**
 * Chặng 1 mục 7 (D-120): sửa một buổi đã lưu bằng chính màn Đang tập ở chế độ sửa (src/features/health/EditSessionPage.tsx,
 * history/EditFlow.tsx). Lối vào: Nhật ký buổi ở Lịch (dòng bài, "Sửa buổi") và "Buổi vừa tập" ở Hôm nay. Lưu xong thì Nhật ký
 * buổi nói buổi sau đổi gì, kèm Hoàn tác. Thoát khi đã sửa thì hỏi; bỏ tích hết thì đề nghị xóa; lưu hỏng thì giữ số; đang tập dở
 * một buổi thì không sửa được.
 * Giờ cố định thứ Ba 01/12/2026; dữ liệu mẫu có 4 buổi (buổi 4 là Buổi A, Chủ nhật 29/11).
 */
import type { Page } from '@playwright/test';
import { editHealthRows, expect, healthRows, openHealth, test } from './fixtures';

const goTab = (page: Page, name: 'Lịch' | 'Hôm nay') => page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name: new RegExp(`^${name}`) }).click();
const editor = (page: Page) => page.getByRole('region', { name: 'Sửa buổi' });
const logSheet = (page: Page) => page.getByRole('dialog', { name: 'Nhật ký buổi' });

/** Lưu xong buổi 5 (Buổi B) hôm nay như e2e/suc-khoe.spec.ts, trừ hiệp 3 của Đá đùi máy chỉ 14 lần: chưa đủ đỉnh, chưa lên mức. */
async function saveTodayShort(page: Page) {
  type Item = { exercise: string; sets: number; reps?: [number, number]; sec?: number; load: number | null };
  const [plan] = await healthRows<{ id: string; plan: { days: { items: Item[] }[] } }>(page, 'healthPlans');
  const start = new Date('2026-12-01T07:10:00+07:00').getTime();
  await editHealthRows(page, 'workouts', (rows) => [
    ...rows,
    {
      id: 'hom-nay',
      planId: plan.id,
      index: 4,
      date: '2026-12-01',
      readiness: { kind: 'khỏe' },
      status: 'xong',
      startedAt: start,
      finishedAt: start + 48 * 60_000,
      exercises: plan.plan.days[1].items.map((it, row) => ({
        exercise: it.exercise,
        planned: it.exercise,
        row,
        effort: 1,
        sets: Array.from({ length: it.sets }, (_, j) => ({ reps: it.reps ? it.reps[1] - (row === 0 && j === it.sets - 1 ? 1 : 0) : it.sec, load: it.load, done: true })),
      })),
    },
  ]);
}

/** Mở Nhật ký buổi của buổi 4 (buổi đã tập mới nhất ở tuần đang mở của tab Lịch). */
async function openLastLog(page: Page) {
  await goTab(page, 'Lịch');
  await page.locator('[data-testid="health-slot-done"]:visible').first().click();
  await expect(logSheet(page)).toBeVisible();
  await expect(logSheet(page).getByTestId('health-log-head')).toContainText('Chủ nhật 29/11');
}

/** Từ đây mọi lần ghi vào IndexedDB báo hết chỗ (như e2e/suc-khoe-loi.spec.ts). */
async function fillDisk(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { realIdb?: [typeof IDBObjectStore.prototype.put, typeof IDBObjectStore.prototype.add] };
    w.realIdb ??= [IDBObjectStore.prototype.put, IDBObjectStore.prototype.add];
    const full = () => {
      throw new DOMException('đầy', 'QuotaExceededError');
    };
    IDBObjectStore.prototype.put = full;
    IDBObjectStore.prototype.add = full;
  });
}

async function freeDisk(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { realIdb: [typeof IDBObjectStore.prototype.put, typeof IDBObjectStore.prototype.add] };
    [IDBObjectStore.prototype.put, IDBObjectStore.prototype.add] = w.realIdb;
  });
}

test('Hôm nay, Đã xong: chạm một dòng "Buổi vừa tập" mở bộ sửa đúng bài đó; sửa một số rồi Lưu, Nhật ký buổi nói buổi sau đổi gì; Hoàn tác trả bản cũ', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await saveTodayShort(page);
  await expect(page.getByTestId('health-status')).toHaveText('Đã xong');
  await expect(page.getByTestId('health-done-summary')).toHaveText(/^Thứ Ba: buổi B · 6 bài · 48 phút · \d+ kỷ lục$/);
  await expect(page.getByTestId('health-raised')).toHaveCount(0);
  const before = await healthRows(page, 'workouts');

  // Chạm dòng 3: vào thẳng Đẩy vai máy, không hình to, không dòng Máy, không hiệp hiện tại.
  await page.getByTestId('health-done-open').nth(2).click();
  await expect(editor(page)).toBeVisible();
  await expect(page.getByTestId('session-title')).toHaveText('Sửa buổi 5');
  await expect(page.getByTestId('session-subtitle')).toHaveText('Hôm nay, thứ Ba 1/12');
  await expect(page.getByTestId('exercise-name')).toHaveText('Đẩy vai máy');
  await expect(page.getByTestId('exercise-art')).toHaveCount(0);
  await expect(page.getByTestId('exercise-setup')).toHaveCount(0);
  await expect(editor(page).locator('[data-testid="set-row"][aria-current="step"]')).toHaveCount(0);

  // Sang bài 1 bằng thanh tiến độ, sửa hiệp 3: 14 → 15. Ô đã sửa khác ô chưa sửa; kho chưa đổi gì tới khi Lưu.
  await page.getByTestId('session-seg').first().click();
  await expect(page.getByTestId('exercise-name')).toHaveText('Đá đùi máy');
  await page.getByTestId('set-reps-2').click();
  await page.getByTestId('value-plus').click();
  await page.getByTestId('value-done').click();
  await expect(page.getByTestId('set-reps-2')).toHaveText('15');
  // Tích, bỏ tích trong bộ sửa không bao giờ đếm nghỉ.
  await page.getByTestId('set-tick-0').click();
  await page.getByTestId('set-tick-0').click();
  await expect(page.getByTestId('set-tick-0')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('rest-pill')).toHaveCount(0);
  expect(await healthRows(page, 'workouts')).toEqual(before);

  await page.getByTestId('edit-save').click();
  await expect(editor(page)).toHaveCount(0);
  const sheet = logSheet(page);
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId('health-log-head')).toContainText('· đã sửa');
  await expect(sheet.getByTestId('health-edit-effects')).toContainText('Buổi sau đổi theo bản sửa');
  const effect = sheet.getByTestId('health-edit-effect');
  await expect(effect).toHaveCount(1);
  await expect(effect).toContainText('Đá đùi máy lên 35 kg');
  // Lý do là đúng chữ của luật.
  await expect(effect).toContainText('Tăng 5 kg');
  await expect(sheet.getByTestId('health-log-line').first()).toContainText('30 kg × 15, 15, 15');
  const saved = (await healthRows<{ id: string; editedAt?: number; exercises: { sets: { reps: number }[] }[] }>(page, 'workouts')).find((s) => s.id === 'hom-nay')!;
  expect(saved.editedAt).toBeGreaterThan(0);
  expect(saved.exercises[0].sets.map((s) => s.reps)).toEqual([15, 15, 15]);

  const toast = page.getByTestId('toast');
  await expect(toast).toContainText('Đã lưu bản sửa');
  // Thông báo đè đúng hàng nút chân bảng (đáy trùng đáy nút "Sửa buổi"), không che đầu bảng hay khối xanh: bảng gần cao kín màn,
  // nổi trên mép bảng là che ngày và số đếm. Đo lại tới khi bảng và thông báo trượt vào xong.
  const editButton = sheet.getByTestId('health-log-edit');
  await expect
    .poll(async () => {
      const [b, e] = [(await toast.boundingBox())!, (await editButton.boundingBox())!];
      return Math.abs(b.y + b.height - (e.y + e.height));
    })
    .toBeLessThanOrEqual(1);
  const [pill, edit] = [(await toast.boundingBox())!, (await editButton.boundingBox())!];
  expect(pill.y).toBeGreaterThanOrEqual(edit.y - 1);
  const effects = (await sheet.getByTestId('health-edit-effects').boundingBox())!;
  expect(pill.y).toBeGreaterThan(effects.y + effects.height);
  await toast.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(toast).toContainText('Đã hoàn tác');
  await expect(sheet.getByTestId('health-edit-effects')).toHaveCount(0);
  await expect(sheet.getByTestId('health-log-head')).not.toContainText('đã sửa');
  expect(await healthRows(page, 'workouts')).toEqual(before);
  await sheet.getByRole('button', { name: 'Đóng' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('health-status')).toHaveText('Đã xong');
  await expect(page.getByTestId('health-raised')).toHaveCount(0);
});

test('Lịch: dòng bài của Nhật ký buổi mở bộ sửa đúng bài, "Sửa buổi" mở bài đầu; thoát khi đã sửa thì hỏi "Bỏ thay đổi?"', async ({ app: page }, testInfo) => {
  await openHealth(page, { demo: true });
  const before = await healthRows(page, 'workouts');
  await openLastLog(page);
  const sheet = logSheet(page);
  await expect(sheet.getByTestId('health-log-open')).toHaveCount(6);

  // Bảng đóng khi bộ sửa mở (bảng nằm tầng trên trang); "Lần trước" là buổi trước buổi này.
  await sheet.getByTestId('health-log-open').nth(2).click();
  await expect(editor(page)).toBeVisible();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('session-title')).toHaveText('Sửa buổi 4');
  await expect(page.getByTestId('exercise-name')).toHaveText('Kéo xô máy');
  // Chưa sửa gì: ✕ về Nhật ký buổi ngay, không hỏi.
  await editor(page).getByRole('button', { name: 'Quay lại' }).click();
  await expect(editor(page)).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Bỏ thay đổi?' })).toHaveCount(0);

  await sheet.getByTestId('health-log-edit').click();
  await expect(page.getByTestId('exercise-name')).toHaveText('Đạp đùi máy');
  await expect(page.getByTestId('set-prev-1')).toHaveText(/^50\s*×\s*12$/);
  await expect(page.getByTestId('set-load-1')).toHaveText('55 kg');
  await page.getByTestId('edit-next').click();
  await expect(page.getByTestId('exercise-name')).toHaveText('Đẩy ngực máy');
  await page.getByTestId('set-tick-2').click();
  await expect(page.getByTestId('set-tick-2')).toHaveAttribute('aria-checked', 'false');

  const ask = page.getByRole('dialog', { name: 'Bỏ thay đổi?' });
  await editor(page).getByRole('button', { name: 'Quay lại' }).click();
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Tiếp tục sửa' }).click();
  await expect(ask).toHaveCount(0);
  await expect(page.getByTestId('set-tick-2')).toHaveAttribute('aria-checked', 'false');
  // Quay lại của Android (D-75) cũng hỏi, không bỏ ngay.
  if (testInfo.project.name === 'galaxy-s9plus') {
    await page.goBack();
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: 'Tiếp tục sửa' }).click();
    await expect(editor(page)).toBeVisible();
  }
  await editor(page).getByRole('button', { name: 'Quay lại' }).click();
  await ask.getByRole('button', { name: 'Bỏ', exact: true }).click();
  await expect(editor(page)).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId('health-edit-effects')).toHaveCount(0);
  expect(await healthRows(page, 'workouts')).toEqual(before);
});

test('Đổi ngày ở ⋯ của bộ sửa: chỉ trong khoảng sau buổi trước và không sau hôm nay; lưu thì buổi dời ngày, giờ dời theo, buổi sau không đổi', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  type Row = { id: string; index: number; date: string; startedAt: number; editedAt?: number };
  const old = (await healthRows<Row>(page, 'workouts')).find((s) => s.index === 3)!;
  await openLastLog(page);
  await logSheet(page).getByTestId('health-log-edit').click();
  await page.getByTestId('session-menu').click();
  const menu = page.getByRole('dialog', { name: 'Buổi này' });
  await expect(menu.getByTestId('menu-delete')).toHaveText('Xóa buổi này');
  await menu.getByTestId('menu-date').click();
  const date = page.getByRole('dialog', { name: 'Đổi ngày tập' });
  await expect(date).toBeVisible();
  await expect(menu).toHaveCount(0);
  await expect(date.getByTestId('date-input')).toHaveAttribute('max', '2026-12-01');
  await expect(date.getByTestId('date-range')).toContainText('sau buổi 3');
  await date.getByTestId('date-input').fill('2026-11-30');
  await date.getByTestId('date-done').click();
  await expect(page.getByTestId('session-subtitle')).toHaveText('Hôm qua, thứ Hai 30/11');

  await page.getByTestId('edit-save').click();
  const sheet = logSheet(page);
  await expect(sheet.getByTestId('health-log-head')).toContainText('Hôm qua, thứ Hai 30/11');
  await expect(sheet.getByTestId('health-log-head')).toContainText('· đã sửa');
  await expect(sheet.getByTestId('health-edit-effects')).toHaveText('Buổi sau không đổi');
  await expect(sheet.getByTestId('health-edit-effect')).toHaveCount(0);
  const moved = (await healthRows<Row>(page, 'workouts')).find((s) => s.id === old.id)!;
  expect(moved.date).toBe('2026-11-30');
  expect(moved.startedAt - old.startedAt).toBe(24 * 3600_000);
});

test('bỏ tích mọi hiệp rồi Lưu: hỏi "Buổi này không còn hiệp nào"; Tiếp tục sửa giữ số, Xóa buổi này xóa kèm Hoàn tác', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await openLastLog(page);
  await logSheet(page).getByTestId('health-log-edit').click();
  // Bộ sửa là gói tải sau: đợi màn có đủ 6 đoạn rồi mới đếm (count() không đợi; đếm sớm ra 0 là không bỏ tích gì cả).
  await expect(editor(page)).toBeVisible();
  const segs = page.getByTestId('session-seg');
  await expect(segs).toHaveCount(6);
  const ticked = editor(page).locator('[data-testid^="set-tick-"][aria-checked="true"]');
  for (let k = 0; k < 6; k++) {
    await segs.nth(k).click();
    await expect(segs.nth(k)).toHaveAttribute('aria-current', 'step');
    while ((await ticked.count()) > 0) await ticked.first().click();
    await expect(ticked).toHaveCount(0);
  }
  await page.getByTestId('edit-save').click();
  const empty = page.getByRole('dialog', { name: 'Buổi này không còn hiệp nào' });
  await expect(empty).toContainText('Lưu thế này thì buổi 4 không còn số nào');
  await empty.getByTestId('empty-edit-keep').click();
  await expect(empty).toHaveCount(0);
  await expect(editor(page)).toBeVisible();
  await expect(editor(page).locator('[data-testid^="set-tick-"][aria-checked="true"]')).toHaveCount(0);

  await page.getByTestId('edit-save').click();
  await empty.getByTestId('empty-edit-delete').click();
  await expect(editor(page)).toHaveCount(0);
  await expect(logSheet(page)).toHaveCount(0);
  const toast = page.getByTestId('toast');
  await expect(toast).toContainText('Đã xóa buổi 4');
  await expect(page.getByTestId('health-cycle-count')).toHaveText('3/18');
  await toast.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(page.getByTestId('health-cycle-count')).toHaveText('4/18');
});

test('lưu không được (bộ nhớ đầy): dòng đỏ, nút thành Thử lại, màn không đóng, số còn nguyên; hết đầy thì Thử lại lưu được', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await openLastLog(page);
  await logSheet(page).getByTestId('health-log-open').first().click();
  await page.getByTestId('set-reps-0').click();
  await page.getByTestId('value-plus').click();
  await page.getByTestId('value-done').click();
  await expect(page.getByTestId('set-reps-0')).toHaveText('13');

  await fillDisk(page);
  await page.getByTestId('edit-save').click();
  await expect(page.getByTestId('edit-error')).toHaveText('Chưa lưu được. Số vừa sửa vẫn ở đây.');
  await expect(page.getByTestId('edit-save')).toHaveText('Thử lại');
  await expect(editor(page)).toBeVisible();
  await expect(page.getByTestId('set-reps-0')).toHaveText('13');

  await freeDisk(page);
  await page.getByTestId('edit-save').click();
  await expect(editor(page)).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã lưu bản sửa');
  await expect(logSheet(page).getByTestId('health-log-line').first()).toContainText('55 kg × 13, 12, 12');
});

test('đang tập dở một buổi: "Sửa buổi" mờ kèm lý do, dòng bài không mở bộ sửa', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await page.getByTestId('health-start').click();
  const live = page.getByRole('region', { name: 'Đang tập' });
  await expect(live).toBeVisible();
  await live.getByRole('button', { name: 'Quay lại' }).click();
  await expect(live).toHaveCount(0);
  await openLastLog(page);
  const sheet = logSheet(page);
  await expect(sheet.getByTestId('health-log-edit')).toBeDisabled();
  await expect(sheet.getByTestId('health-log-blocked')).toHaveText('Xong buổi đang tập rồi sửa.');
  await expect(sheet.getByTestId('health-log-line')).toHaveCount(6);
  await expect(sheet.getByTestId('health-log-open')).toHaveCount(0);
  // Xóa buổi vẫn còn.
  await expect(sheet.getByTestId('health-log-delete')).toBeEnabled();
});
