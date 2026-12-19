/**
 * M-32 (v0.17.5): dữ liệu Sức khỏe chuyển từ localStorage sang IndexedDB và vào file sao lưu bản 4. Chủ dự án có dữ liệu tập thật
 * trên iPhone (app đã cài): các ca ở đây là bằng chứng dữ liệu đó còn nguyên.
 * - Nâng cấp: máy đang dùng v0.17.4 (e2e/du-lieu/v0174-may.json, do chính bản build v0.17.4 ghi khi tập qua giao diện) mở bản
 *   mới: mọi màn hiện y như v0.17.4 hiện (e2e/du-lieu/v0174-man-hinh.json), bảng khớp từng dòng với localStorage, khóa cũ còn
 *   nguyên, tải lại không nhân đôi. Dữ liệu cũ có một buổi hỏng: giữ phần lành, báo, giữ chuỗi gốc.
 * - Ghi: tích rồi tải lại ngay; xong buổi rồi tải lại.
 * - Sao lưu: file chính có Sức khỏe; khôi phục sau khi xóa sạch; file bản 3 không đụng Sức khỏe; bản 4 rồi Hoàn tác; file
 *   Sức khỏe riêng của v0.17.1 – v0.17.4 vẫn nhập được.
 * - Xóa toàn bộ dữ liệu: tải lại hai lần, kể cả khi khóa cũ còn sót, không gì quay lại.
 */
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { Download, Page } from '@playwright/test';
import {
  type HealthTable,
  V0174_LOCAL,
  dbRows,
  expect,
  finishOnboarding,
  healthRows,
  legacyHealthKeys,
  openHealth,
  switchTracker,
  test,
  v0174State,
} from './fixtures';

const PARTS = ['plans', 'sessions', 'current', 'metrics', 'setups'] as const;
const DATA_TABLES: HealthTable[] = ['healthPlans', 'workouts', 'healthCurrent', 'bodyMetrics', 'exercisePrefs', 'healthBroken'];
type Row = Record<string, unknown>;

/** Phần dữ liệu trong một khóa cũ (phong bì `{ v: 1, data }`). */
const legacy = (part: (typeof PARTS)[number], local: Readonly<Record<string, string>> = V0174_LOCAL) =>
  (JSON.parse(local[`orbit.health.${part}`]) as { data: unknown }).data;
const byKey = (key: string) => (a: Row, b: Row) => (String(a[key]) < String(b[key]) ? -1 : String(a[key]) > String(b[key]) ? 1 : 0);

/** Chữ trên các màn của v0.17.4 với cùng dữ liệu, lúc 9:00 01/12 (e2e/du-lieu/sinh-v0174.spec.ts.txt). */
const SCREENS = JSON.parse(readFileSync(new URL('./du-lieu/v0174-man-hinh.json', import.meta.url), 'utf8')) as Record<
  'homNay' | 'lich' | 'tienBo' | 'keHoach',
  Record<string, string[]>
> & { dangTap: (Record<string, string[]> & { ticks: (string | null)[]; art: string | null })[] };

const nav = (page: Page) => page.getByRole('navigation', { name: 'Điều hướng chính' });
const goTab = (page: Page, name: 'Hôm nay' | 'Lịch' | 'Tiến bộ' | 'Kế hoạch') => nav(page).getByRole('button', { name: new RegExp(`^${name}`) }).click();
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();

/**
 * Phần chữ các bản sau v0.17.4 cố ý thêm vào, bỏ ra trước khi so: D-131 thêm nhịp ("Đúng quỹ đạo", "Lệch quỹ đạo · thiếu N buổi")
 * và tuần nhẹ kế tiếp ("tuần 6 tập nhẹ") vào dòng tuần của Lịch; phần v0.17.4 có ("Tuần 3/6", "· tuần nhẹ") vẫn phải y nguyên.
 * D-132 thêm dấu "×" giữa mức và số lần ở hàng hiệp phẳng và chữ "Xong" trong vùng tích của hiệp hiện tại; số hiệp, lần trước,
 * mức và số lần vẫn phải y nguyên.
 */
const ADDED: Record<string, (s: string) => string> = {
  'health-week-line': (s) => s.replace(/ · (Đúng quỹ đạo|Lệch quỹ đạo · thiếu \d+ buổi)/, '').replace(/ · tuần \d+ tập nhẹ$/, ''),
  'set-row': (s) => s.replace(/ Xong$/, '').replace(/ × (\d+)$/, ' $1'),
};

/** Chữ đang hiện của từng testid (chỉ phần tử đang thấy), gộp khoảng trắng: WebKit và Chromium xuống dòng innerText khác nhau. */
async function texts(page: Page, want: Record<string, string[]>) {
  const out: Record<string, string[]> = {};
  for (const id of Object.keys(want)) out[id] = (await page.locator(`[data-testid="${id}"]:visible`).allInnerTexts()).map(flat).map(ADDED[id] ?? ((x) => x));
  return out;
}
const same = (want: Record<string, string[]>) => Object.fromEntries(Object.entries(want).map(([k, v]) => [k, v.map(flat)]));

/** Bốn tab và màn Đang tập hiện đúng như v0.17.4. */
async function expectSameScreens(page: Page) {
  for (const [tab, key] of [
    ['Hôm nay', 'homNay'],
    ['Lịch', 'lich'],
    ['Tiến bộ', 'tienBo'],
    ['Kế hoạch', 'keHoach'],
  ] as const) {
    await goTab(page, tab);
    await expect.poll(() => texts(page, SCREENS[key]), { message: `tab ${tab}` }).toEqual(same(SCREENS[key]));
  }
  await goTab(page, 'Hôm nay');
  await page.getByTestId('health-start').click();
  await expect(page.getByRole('region', { name: 'Đang tập' })).toBeVisible();
  const segs = page.getByTestId('session-seg');
  await expect(segs).toHaveCount(SCREENS.dangTap.length);
  for (const [i, want] of SCREENS.dangTap.entries()) {
    await segs.nth(i).click();
    const { ticks, art, ...shown } = want;
    // D-132: dòng Máy nằm trong dòng gập của bài, mở ra rồi mới so (bài nào cũng có dòng gập: ít nhất có cách làm).
    await expect(page.getByTestId('exercise-name')).toHaveText(shown['exercise-name'][0]);
    await page.getByTestId('exercise-more').click();
    await expect.poll(() => texts(page, shown), { message: `bài ${i + 1}` }).toEqual(same(shown));
    for (const [j, t] of ticks.entries()) await expect(page.getByTestId(`set-tick-${j}`)).toHaveAttribute('aria-checked', t!);
    await expect(page.getByTestId('exercise-art').locator('img')).toHaveAttribute('src', art!);
  }
  await page.getByRole('region', { name: 'Đang tập' }).getByRole('button', { name: 'Quay lại' }).click();
  await expect(page.getByRole('region', { name: 'Đang tập' })).toHaveCount(0);
}

/** Các bảng Sức khỏe khớp từng dòng với localStorage cũ (`local`); `drop`: vị trí các buổi hỏng không được chép. */
async function expectTablesMatch(page: Page, local: Readonly<Record<string, string>> = V0174_LOCAL, drop: number[] = []) {
  const sessions = (legacy('sessions', local) as Row[]).filter((_, i) => !drop.includes(i));
  expect(await healthRows(page, 'healthPlans')).toEqual([...(legacy('plans', local) as Row[])].sort(byKey('id')));
  expect(await healthRows(page, 'workouts')).toEqual([...sessions].sort(byKey('id')));
  expect(await healthRows(page, 'healthCurrent')).toEqual([legacy('current', local)]);
  expect(await healthRows(page, 'bodyMetrics')).toEqual([...(legacy('metrics', local) as Row[])].sort(byKey('id')));
  expect(await healthRows(page, 'exercisePrefs')).toEqual([...(legacy('setups', local) as Row[])].sort(byKey('exercise')));
}

const migration = async (page: Page) => (await healthRows(page, 'healthMeta')).find((m) => m.key === 'migration');

test.describe('máy đang dùng v0.17.4 mở bản mới', () => {
  test.use({ storageState: v0174State() });

  test('mọi màn hiện y như v0.17.4, buổi đang tập còn đủ hiệp đã tích; bảng khớp từng dòng; khóa cũ còn nguyên; tải lại không nhân đôi', async ({
    app: page,
  }) => {
    await noShareSheet(page);
    await page.goto('./');
    await expect(page.getByTestId('health-start')).toHaveText('Tiếp tục buổi');
    await expect(page.getByTestId('health-storage-error')).toHaveCount(0);
    await expectTablesMatch(page);
    // Không có gì bị coi là hỏng: lịch có hình SVG, trường của bản cũ đều được bộ đọc mới nhận nguyên vẹn.
    expect(await healthRows(page, 'healthBroken')).toEqual([]);
    expect(await migration(page)).toMatchObject({
      state: 'done',
      counts: { healthPlans: 1, workouts: 6, healthCurrent: 1, bodyMetrics: 3, exercisePrefs: 1, healthBroken: 0 },
      broken: 0,
    });
    // Khóa cũ ở nguyên tới lần sao lưu đầu tiên sau lúc chép (M-32, D-134): năm phần dữ liệu và hai cờ giao diện y như trước.
    const keys = await legacyHealthKeys(page);
    for (const part of PARTS) expect(keys[`orbit.health.${part}`]).toBe(V0174_LOCAL[`orbit.health.${part}`]);
    expect(await page.evaluate(() => [localStorage.getItem('orbit.healthRest'), localStorage.getItem('orbit.healthEarly')])).toEqual([
      V0174_LOCAL['orbit.healthRest'],
      V0174_LOCAL['orbit.healthEarly'],
    ]);
    // Cờ tracker cũ đã chuyển vào cài đặt (có trong file sao lưu) rồi mới bỏ.
    expect(keys['orbit.tracker.health']).toBeUndefined();
    expect((await dbRows(page, 'settings'))[0]).toMatchObject({ activeTracker: 'health', onboardingDone: true });

    await expectSameScreens(page);

    // Tải lại: không chép lần hai, không dòng nào nhân đôi, vẫn ở Sức khỏe.
    const marker = await migration(page);
    await page.reload();
    await expect(page.getByTestId('health-start')).toHaveText('Tiếp tục buổi');
    await expectTablesMatch(page);
    expect(await migration(page)).toEqual(marker);
    await goTab(page, 'Tiến bộ');
    await expect(page.getByTestId('health-done-total')).toHaveText('6');
    await goTab(page, 'Lịch');
    await expect(page.getByTestId('health-cycle-count')).toHaveText('6/18');

    // Dữ liệu tập thật vào file sao lưu chính; nút xuất file Sức khỏe riêng không còn cần.
    await openBackupFromHealth(page);
    await expect(page.getByTestId('health-backup-note')).toHaveText('Lịch tập, buổi tập và cân nặng đã có trong file sao lưu ở trên.');
    await expect(page.getByTestId('health-backup-counts')).toHaveText('Trên máy: 1 lịch · 6 buổi đã tập · 3 lần cân · 1 buổi đang tập dở');
    await expect(page.getByTestId('health-export')).toHaveCount(0);
    const { json } = await backupNow(page);
    expect(json.version).toBe(4);
    for (const t of DATA_TABLES) expect(json.data[t], t).toEqual(await healthRows(page, t));
    expect(json.data.workouts).toHaveLength(6);
    expect(json.data.healthCurrent).toEqual([legacy('current')]);
    // D-134: file vừa xuất mang dữ liệu đã chép, nên khóa `orbit.health.*` cũ bị xóa; cờ giao diện giữ nguyên.
    await expect.poll(async () => Object.keys(await legacyHealthKeys(page))).toEqual([]);
    // (`orbit.healthRest` của bản mẫu đã hết giờ nên màn Đang tập tự xóa nó lúc so màn; không liên quan việc dọn.)
    expect(await page.evaluate(() => localStorage.getItem('orbit.healthEarly'))).toBe(V0174_LOCAL['orbit.healthEarly']);
    expect(await migration(page)).toMatchObject({ state: 'done', backedUpAt: json.exportedAt, cleanedAt: expect.any(Number) });
    for (const t of DATA_TABLES) expect(await healthRows(page, t), t).toEqual(json.data[t]);
    await page.getByRole('button', { name: 'Quay lại' }).last().click();
    await page.getByRole('button', { name: /Kiểm tra thiết bị/ }).click();
    await expect(page.getByTestId('diag-health-migration')).toContainText('đã chuyển từ localStorage sang IndexedDB');
    await expect(page.getByTestId('diag-health-migration')).toContainText('đã xóa dữ liệu cũ ở localStorage');

    // Tải lại sau khi xóa khóa cũ: dữ liệu vẫn đủ, không chép lại, không báo lỗi.
    await page.reload();
    await expect(page.getByTestId('health-start')).toHaveText('Tiếp tục buổi');
    await expect(page.getByTestId('health-storage-error')).toHaveCount(0);
    for (const t of DATA_TABLES) expect(await healthRows(page, t), t).toEqual(json.data[t]);
  });

  test('"Xóa toàn bộ dữ liệu" rồi tải lại hai lần: không gì quay lại, kể cả khi khóa cũ còn sót', async ({ app: page }) => {
    await page.goto('./');
    await expect(page.getByTestId('health-start')).toHaveText('Tiếp tục buổi');
    const marker = await migration(page);
    expect(marker).toMatchObject({ state: 'done' });
    await page.getByRole('button', { name: 'Tài khoản và cài đặt' }).click();
    await page.getByRole('button', { name: /Xóa toàn bộ dữ liệu/ }).click();
    await page.getByLabel('Gõ “xóa dữ liệu” để xác nhận').fill('xóa dữ liệu');
    await page.getByTestId('wipe-confirm').click();
    await expect(page.getByTestId('onboarding-step')).toBeVisible();

    for (const t of DATA_TABLES) expect(await healthRows(page, t), t).toEqual([]);
    // Dấu chuyển dữ liệu giữ nguyên (chặn chép lại); ngoài nó chỉ còn `rev` của lần xóa (cửa sổ khác thấy mà đọc lại).
    expect(await migration(page)).toEqual(marker);
    for (const m of await healthRows(page, 'healthMeta')) if (m.key !== 'migration') expect(m).toMatchObject({ key: 'rev', by: 'wipe' });
    expect(await legacyHealthKeys(page)).toEqual({});
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('orbit.health')))).toEqual([]);

    // Trình duyệt không xóa được khóa cũ (hay bản cũ ở cửa sổ khác ghi lại): vẫn không được chép lại.
    await page.evaluate((local) => {
      for (const part of ['plans', 'sessions', 'current', 'metrics', 'setups']) localStorage.setItem(`orbit.health.${part}`, local[`orbit.health.${part}`]);
    }, V0174_LOCAL);
    for (let i = 0; i < 2; i++) {
      await page.reload();
      await expect(page.getByTestId('onboarding-step')).toBeVisible();
      for (const t of DATA_TABLES) expect(await healthRows(page, t), t).toEqual([]);
      expect(await migration(page)).toEqual(marker);
    }
    await finishOnboarding(page);
    await switchTracker(page, 'Sức khỏe');
    await expect(page.getByRole('heading', { name: 'Chưa có lịch tập' })).toBeVisible();
    for (const t of DATA_TABLES) expect(await healthRows(page, t), t).toEqual([]);
  });
});

/** Buổi thứ 3 (vị trí 2) trong khóa cũ có ngày hỏng: bộ đọc bỏ buổi này, các buổi khác lành. */
const BAD_SESSIONS = (() => {
  const env = JSON.parse(V0174_LOCAL['orbit.health.sessions']) as { v: number; data: Row[] };
  env.data[2].date = 'hôm qua';
  return JSON.stringify(env);
})();
const BAD_LOCAL = { ...V0174_LOCAL, 'orbit.health.sessions': BAD_SESSIONS };

test.describe('máy v0.17.4 có một buổi hỏng trong localStorage', () => {
  test.use({ storageState: v0174State((local) => (local['orbit.health.sessions'] = BAD_SESSIONS)) });

  test('chép các buổi lành, báo đã bỏ một phần, chuỗi gốc vào healthBroken; khóa cũ không đổi', async ({ app: page }) => {
    await page.goto('./');
    await expect(page.getByTestId('health-start')).toHaveText('Tiếp tục buổi');
    await expect(page.getByTestId('health-storage-error')).toHaveText('Một phần dữ liệu Sức khỏe đọc không được nên đã bỏ qua.');
    await expectTablesMatch(page, BAD_LOCAL, [2]);
    const broken = new Map((await healthRows<{ key: string; raw: string }>(page, 'healthBroken')).map((b) => [b.key, b.raw]));
    expect([...broken.keys()].sort()).toEqual(['orbit.health.sessions', 'orbit.health.sessions#2']);
    expect(broken.get('orbit.health.sessions')).toBe(BAD_SESSIONS);
    expect(JSON.parse(broken.get('orbit.health.sessions#2')!)).toEqual((legacy('sessions', BAD_LOCAL) as Row[])[2]);
    expect(await migration(page)).toMatchObject({ state: 'done', broken: 2, counts: { workouts: 5 } });
    expect((await legacyHealthKeys(page))['orbit.health.sessions']).toBe(BAD_SESSIONS);
    await goTab(page, 'Tiến bộ');
    await expect(page.getByTestId('health-done-total')).toHaveText('5');

    // Lời báo của lần chép chỉ hiện trong lần mở đó; dữ liệu và bản gốc giữ nguyên.
    await page.reload();
    await expect(page.getByTestId('health-start')).toHaveText('Tiếp tục buổi');
    await expect(page.getByTestId('health-storage-error')).toHaveCount(0);
    await expectTablesMatch(page, BAD_LOCAL, [2]);
    expect((await healthRows(page, 'healthBroken')).length).toBe(2);
  });
});

test('tích một hiệp rồi tải lại ngay: hiệp vẫn tích; hai cú chạm liền nhau đều được lưu', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await page.getByTestId('health-start').click();
  await expect(page.getByRole('region', { name: 'Đang tập' })).toBeVisible();
  // Hai cú chạm liền nhau, không chờ: hàng đợi ghi giữ cả hai.
  await page.getByTestId('set-tick-0').click();
  await page.getByTestId('set-tick-1').click();
  await expect(page.getByTestId('set-tick-1')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('set-tick-0')).toHaveAttribute('aria-checked', 'true');
  // Màn đã hiện là đã lưu: tải lại ngay (như iOS tắt app web) vẫn còn.
  await page.reload();
  await expect(page.getByTestId('health-start')).toHaveText('Tiếp tục buổi');
  const [current] = await healthRows<{ exercises: { sets: { done: boolean }[] }[] }>(page, 'healthCurrent');
  expect(current.exercises[0].sets.map((s) => s.done)).toEqual([true, true, false]);
  await page.getByTestId('health-start').click();
  await expect(page.getByTestId('set-tick-0')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('set-tick-1')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('set-tick-2')).toHaveAttribute('aria-checked', 'false');

  // Tích hiệp cuối của bài rồi tải lại ngay khi màn vừa đổi. Mở lại thì màn Đang tập vào bài kế (bài 1 đã xong): về bài 1 để xem.
  await page.getByTestId('set-tick-2').click();
  await expect(page.getByTestId('set-tick-2')).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await page.getByTestId('health-start').click();
  await page.getByTestId('session-seg').first().click();
  for (const j of [0, 1, 2]) await expect(page.getByTestId(`set-tick-${j}`)).toHaveAttribute('aria-checked', 'true');
  const [after] = await healthRows<{ exercises: { sets: { done: boolean }[] }[] }>(page, 'healthCurrent');
  expect(after.exercises[0].sets.map((s) => s.done)).toEqual([true, true, true]);
});

test('xong buổi rồi tải lại: buổi có ở Lịch đúng một lần, không còn buổi đang tập dở', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await page.getByTestId('health-start').click();
  for (const j of [0, 1, 2]) {
    await page.getByTestId(`set-tick-${j}`).click();
    await expect(page.getByTestId(`set-tick-${j}`)).toHaveAttribute('aria-checked', 'true');
  }
  await page.getByTestId('session-seg').nth(5).click();
  await page.getByTestId('session-next').click();
  await page.getByRole('dialog', { name: 'Xong buổi tập' }).getByTestId('finish-save').click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu buổi tập');
  await page.reload();
  await expect(page.getByTestId('health-status')).toHaveText('Đã xong');
  await expect(page.getByRole('button', { name: 'Tiếp tục buổi' })).toHaveCount(0);
  expect(await healthRows(page, 'healthCurrent')).toEqual([]);
  const ids = (await healthRows(page, 'workouts')).map((w) => w.id);
  expect(ids).toHaveLength(5);
  expect(new Set(ids).size).toBe(5);
  await goTab(page, 'Lịch');
  await expect(page.getByTestId('health-cycle-count')).toHaveText('5/18');
  await goTab(page, 'Tiến bộ');
  await expect(page.getByTestId('health-done-total')).toHaveText('5');
});

/** Ép nhánh "tải file" (máy test không có bảng chia sẻ). */
async function noShareSheet(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  });
}

async function openBackupFromHealth(page: Page) {
  await page.getByRole('button', { name: 'Tài khoản và cài đặt' }).click();
  await page.getByRole('button', { name: /Sao lưu và khôi phục/ }).click();
  await expect(page.getByRole('region', { name: 'Sao lưu' })).toBeVisible();
}

/** Từ trang Sao lưu về lại tracker Sức khỏe (đóng Sao lưu rồi Cài đặt). */
async function backToHealth(page: Page) {
  await page.getByRole('button', { name: 'Quay lại' }).last().click();
  await page.getByRole('button', { name: 'Quay lại' }).last().click();
  await expect(page.getByTestId('health-shell')).toBeVisible();
}

async function backupNow(page: Page): Promise<{ file: Download; json: { version: number; exportedAt: number; data: Record<string, Row[]> } }> {
  const downloads: Download[] = [];
  page.on('download', (d) => downloads.push(d));
  await page.getByTestId('backup-now').click();
  await expect.poll(() => downloads.length).toBe(2);
  const file = downloads.find((d) => d.suggestedFilename().endsWith('.json'))!;
  return { file, json: JSON.parse(await readFile((await file.path())!, 'utf8')) };
}

/** Mọi bảng Sức khỏe (để so trước và sau). */
async function allHealth(page: Page) {
  return Object.fromEntries(await Promise.all(DATA_TABLES.map(async (t) => [t, await healthRows(page, t)] as const)));
}

async function finishOneSession(page: Page) {
  await page.getByTestId('health-start').click();
  await page.getByTestId('set-tick-0').click();
  await expect(page.getByTestId('set-tick-0')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('session-seg').nth(5).click();
  await page.getByTestId('session-next').click();
  await page.getByRole('dialog', { name: 'Xong buổi tập' }).getByTestId('finish-save').click();
  await expect(page.getByTestId('toast')).toContainText('Đã lưu buổi tập');
}

test('file sao lưu chính có Sức khỏe: xuất, xóa sạch, khôi phục đủ; khóa cũ còn sót không làm sống lại gì', async ({ app: page }, info) => {
  await noShareSheet(page);
  await openHealth(page, { demo: true });
  await page.getByTestId('health-start').click();
  await page.getByTestId('set-tick-0').click();
  await expect(page.getByTestId('set-tick-0')).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('region', { name: 'Đang tập' }).getByRole('button', { name: 'Quay lại' }).click();
  const before = await allHealth(page);

  await openBackupFromHealth(page);
  await expect(page.getByTestId('health-backup-note')).toHaveText('Lịch tập, buổi tập và cân nặng đã có trong file sao lưu ở trên.');
  await expect(page.getByTestId('backup-where')).toContainText('đủ mọi dữ liệu');
  const { file, json } = await backupNow(page);
  const path = info.outputPath('sao-luu.json');
  await file.saveAs(path);
  expect(json.version).toBe(4);
  for (const t of DATA_TABLES) expect(json.data[t], t).toEqual(before[t]);
  expect(json.data.healthMeta).toBeUndefined();
  expect((json.data.healthCurrent[0] as { exercises: { sets: { done: boolean }[] }[] }).exercises[0].sets[0].done).toBe(true);
  expect(json.data.settings[0]).toMatchObject({ activeTracker: 'health' });

  await backToHealth(page);
  await page.getByRole('button', { name: 'Tài khoản và cài đặt' }).click();
  await page.getByRole('button', { name: /Xóa toàn bộ dữ liệu/ }).click();
  await page.getByLabel('Gõ “xóa dữ liệu” để xác nhận').fill('xóa dữ liệu');
  await page.getByTestId('wipe-confirm').click();
  await expect(page.getByTestId('onboarding-step')).toBeVisible();
  for (const t of DATA_TABLES) expect(await healthRows(page, t), t).toEqual([]);
  // Khóa cũ của một máy khác còn sót ở localStorage: khôi phục và tải lại không được chép chúng vào.
  await page.evaluate((local) => {
    for (const part of ['plans', 'sessions', 'current', 'metrics', 'setups']) localStorage.setItem(`orbit.health.${part}`, local[`orbit.health.${part}`]);
  }, V0174_LOCAL);

  await page.getByTestId('onboarding-restore').click();
  await page.getByTestId('restore-input').setInputFiles(path);
  await expect(page.getByTestId('restore-health-file')).toHaveText('Sức khỏe: 1 lịch · 4 buổi đã tập · 3 lần cân · 1 buổi đang tập dở');
  await expect(page.getByTestId('restore-health-kept')).toHaveCount(0);
  await expect(page.getByTestId('restore-confirm')).toHaveText('Thay toàn bộ dữ liệu hiện tại');
  await page.getByTestId('restore-confirm').click();
  await expect(page.getByTestId('toast')).toContainText('Đã khôi phục');
  await page.getByRole('button', { name: 'Quay lại' }).last().click();
  // Cài đặt trong file chọn Sức khỏe: mở thẳng vào buổi đang tập dở.
  await expect(page.getByTestId('health-start')).toHaveText('Tiếp tục buổi');
  expect(await allHealth(page)).toEqual(before);
  for (let i = 0; i < 2; i++) {
    await page.reload();
    await expect(page.getByTestId('health-start')).toHaveText('Tiếp tục buổi');
    expect(await allHealth(page)).toEqual(before);
  }
  await page.getByTestId('health-start').click();
  await expect(page.getByTestId('set-tick-0')).toHaveAttribute('aria-checked', 'true');
});

test('khôi phục file bản 3 (chưa có Sức khỏe): Sức khỏe giữ nguyên, vẫn ở Sức khỏe; Hoàn tác cũng không đụng Sức khỏe', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await page.getByTestId('health-start').click();
  await page.getByTestId('set-tick-0').click();
  await expect(page.getByTestId('set-tick-0')).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('region', { name: 'Đang tập' }).getByRole('button', { name: 'Quay lại' }).click();
  const before = await allHealth(page);

  await openBackupFromHealth(page);
  await page.getByTestId('restore-input').setInputFiles(new URL('../src/db/fixtures/backup-v3.json', import.meta.url).pathname);
  await expect(page.getByTestId('restore-health-kept')).toHaveText('File chưa có Sức khỏe; dữ liệu Sức khỏe giữ nguyên.');
  await expect(page.getByTestId('restore-health-file')).toHaveText('Sức khỏe: chưa có');
  await expect(page.getByTestId('restore-health-current')).toHaveText('Sức khỏe: 1 lịch · 4 buổi đã tập · 3 lần cân · 1 buổi đang tập dở');
  await expect(page.getByTestId('restore-health-lost')).toHaveCount(0);
  await expect(page.getByTestId('restore-confirm')).toHaveText('Thay dữ liệu Tài chính và Thói quen');
  await page.getByTestId('restore-confirm').click();
  await expect(page.getByTestId('toast')).toContainText('Đã khôi phục');
  await expect(page.getByTestId('backup-now')).toHaveText('Sao lưu ngay (11 giao dịch)');
  expect(await allHealth(page)).toEqual(before);
  // File chọn Thói quen, nhưng máy đang ở Sức khỏe: giữ Sức khỏe.
  expect((await dbRows(page, 'settings'))[0]).toMatchObject({ activeTracker: 'health' });

  await page.getByTestId('restore-undo').click();
  await expect(page.getByTestId('toast')).toContainText('Đã trở lại dữ liệu trước khi khôi phục');
  await expect(page.getByTestId('backup-now')).toHaveText('Sao lưu ngay (0 giao dịch)');
  expect(await allHealth(page)).toEqual(before);
  await backToHealth(page);
  await expect(page.getByTestId('health-start')).toHaveText('Tiếp tục buổi');
  await page.reload();
  await expect(page.getByTestId('health-start')).toHaveText('Tiếp tục buổi');
  expect(await allHealth(page)).toEqual(before);
});

test('khôi phục file bản 4 cũ hơn: báo buổi sẽ mất, Sức khỏe về như file; Hoàn tác thì về như trước', async ({ app: page }, info) => {
  await noShareSheet(page);
  await openHealth(page, { demo: true });
  await openBackupFromHealth(page);
  const { file } = await backupNow(page);
  const path = info.outputPath('sao-luu-4-buoi.json');
  await file.saveAs(path);
  const inFile = await allHealth(page);
  await backToHealth(page);

  // Sau lúc xuất file: thêm một buổi.
  await finishOneSession(page);
  const after = await allHealth(page);
  expect(after.workouts).toHaveLength(5);

  await openBackupFromHealth(page);
  await page.getByTestId('restore-input').setInputFiles(path);
  await expect(page.getByTestId('restore-health-file')).toHaveText('Sức khỏe: 1 lịch · 4 buổi đã tập · 3 lần cân');
  await expect(page.getByTestId('restore-health-current')).toHaveText('Sức khỏe: 1 lịch · 5 buổi đã tập · 3 lần cân');
  await expect(page.getByTestId('restore-health-lost')).toHaveText(/^1 buổi tập trên máy .*sẽ mất\.$/);
  await expect(page.getByTestId('restore-confirm')).toHaveText('Thay toàn bộ dữ liệu hiện tại');
  await page.getByTestId('restore-confirm').click();
  await expect(page.getByTestId('toast')).toContainText('Đã khôi phục');
  expect(await allHealth(page)).toEqual(inFile);
  await backToHealth(page);
  // Kho Sức khỏe đang mở đọc lại ngay (không cần tải lại trang).
  await goTab(page, 'Lịch');
  await expect(page.getByTestId('health-cycle-count')).toHaveText('4/18');

  await openBackupFromHealth(page);
  await page.getByTestId('restore-undo').click();
  await expect(page.getByTestId('toast')).toContainText('Đã trở lại dữ liệu trước khi khôi phục');
  expect(await allHealth(page)).toEqual(after);
  await backToHealth(page);
  await goTab(page, 'Lịch');
  await expect(page.getByTestId('health-cycle-count')).toHaveText('5/18');
  await page.reload();
  await goTab(page, 'Lịch');
  await expect(page.getByTestId('health-cycle-count')).toHaveText('5/18');
  expect(await allHealth(page)).toEqual(after);
});

test('file Sức khỏe riêng xuất từ v0.17.1 – v0.17.4 vẫn nhập được vào kho mới, rồi có trong file sao lưu chính', async ({ app: page }) => {
  await noShareSheet(page);
  const path = new URL('./du-lieu/v0174-suc-khoe-xuat.json', import.meta.url).pathname;
  const exported = JSON.parse(readFileSync(path, 'utf8')) as { format: string; version: number; plans: Row[]; sessions: Row[]; current: Row; metrics: Row[]; setups: Row[] };
  expect([exported.format, exported.version]).toEqual(['orbit.health', 1]);
  await openHealth(page);
  await openBackupFromHealth(page);
  await page.getByTestId('health-import-input').setInputFiles(path);
  const ask = page.getByRole('dialog', { name: 'Nhập dữ liệu Sức khỏe?' });
  await expect(ask.getByTestId('health-import-file-counts')).toHaveText('1 lịch · 6 buổi đã tập · 3 lần cân · 1 buổi đang tập dở');
  await ask.getByTestId('health-import-confirm').click();
  await expect(page.getByTestId('toast')).toContainText('Đã nhập dữ liệu Sức khỏe');
  await expect(page.getByTestId('health-backup-counts')).toHaveText('Trên máy: 1 lịch · 6 buổi đã tập · 3 lần cân · 1 buổi đang tập dở');
  expect(await healthRows(page, 'healthPlans')).toEqual([...exported.plans].sort(byKey('id')));
  expect(await healthRows(page, 'workouts')).toEqual([...exported.sessions].sort(byKey('id')));
  expect(await healthRows(page, 'healthCurrent')).toEqual([exported.current]);
  expect(await healthRows(page, 'bodyMetrics')).toEqual([...exported.metrics].sort(byKey('id')));
  expect(await healthRows(page, 'exercisePrefs')).toEqual([...exported.setups].sort(byKey('exercise')));

  const { json } = await backupNow(page);
  expect(json.version).toBe(4);
  expect(json.data.workouts).toHaveLength(6);
  expect(json.data.healthCurrent).toEqual([exported.current]);
  await backToHealth(page);
  await expect(page.getByTestId('health-start')).toHaveText('Tiếp tục buổi');
});
