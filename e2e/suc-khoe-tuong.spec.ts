/**
 * v0.17.8 tracker Sức khỏe (D-130): tượng cơ thể và % hồi phục ở Tiến bộ, dòng hồi phục ở Hôm nay. Dữ liệu mẫu: buổi A xong
 * 18:50 Chủ nhật 29/11, bây giờ 9:00 thứ Ba 01/12 (38 giờ sau): vai 85%, buổi sắp tập là buổi B (có vai) nên vai được chọn sẵn.
 */
import type { Page } from '@playwright/test';
import { editHealthRows, expect, openHealth, settle, test } from './fixtures';

const goTab = (page: Page, name: 'Tiến bộ' | 'Hôm nay') => page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name: new RegExp(`^${name}`) }).click();

type Workout = { id: string; startedAt: number; finishedAt?: number; date: string };
const HOUR = 3_600_000;
const dateOf = (ms: number) => new Date(ms + 7 * HOUR).toISOString().slice(0, 10);

/** Lùi (số âm) hay tiến mọi buổi mẫu bấy nhiêu giờ, giữ ngày khớp giờ. */
async function shiftWorkouts(page: Page, hours: number, keep?: (w: Workout) => boolean) {
  await editHealthRows<Workout>(page, 'workouts', (rows) =>
    rows.filter((w) => !keep || keep(w)).map((w) => ({ ...w, startedAt: w.startedAt + hours * HOUR, finishedAt: (w.finishedAt ?? w.startedAt) + hours * HOUR, date: dateOf(w.startedAt + hours * HOUR) })),
  );
}

/** Máy không có WebGL (gọi trước lần mở đầu): tượng nhường chỗ cho danh sách mười nhóm. */
async function noWebGL(page: Page) {
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    // @ts-expect-error: ghi đè có chủ ý, trả null cho mọi ngữ cảnh WebGL
    HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
      return /webgl/.test(type) ? null : orig.call(this, type, ...(rest as []));
    };
  });
}

const readout = (page: Page) => page.getByTestId('health-recovery-readout');
const figure = (page: Page) => page.getByTestId('health-figure');

/** Tượng đã vẽ xong và đứng yên (hết vòng xoay lần đầu, hết lên màu). */
async function figureStill(page: Page) {
  await expect(figure(page)).toHaveAttribute('data-figure', 'ready');
  await expect(figure(page)).toHaveAttribute('data-moving', 'false');
}

test('Tiến bộ: tượng vẽ xong, vai chọn sẵn, số, chấm tuần, nút ‹ ›, bảng cách tính', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await goTab(page, 'Tiến bộ');
  await figureStill(page);
  await expect(page.getByRole('img', { name: 'Tượng cơ thể. Các nhóm đều từ 60% trở lên, thấp nhất vai 85%.' })).toBeVisible();
  await expect(page.getByTestId('health-recovery-auto')).toHaveText('Cần nghỉ nhất');
  await expect(page.getByTestId('health-recovery-name')).toHaveText('Vai');
  await expect(page.getByTestId('health-recovery-percent')).toHaveText('85');
  await expect(page.getByTestId('health-recovery-line')).toHaveText('Đủ sức lại sau 10 giờ');
  await expect(page.getByTestId('health-recovery-open')).toContainText('khoảng 19:00 hôm nay');
  await expect(page.getByTestId('health-recovery-week')).toContainText('Tuần này 0 trên 8 hiệp');
  // Khối "Hiệp theo nhóm cơ" của v0.17.7 đã vào bộ đọc số; số buổi nằm ở dòng buổi.
  await expect(page.getByTestId('health-muscles')).toHaveCount(0);
  await expect(page.getByTestId('health-sessions-line')).toHaveText('4 buổi đã tập2 tuần gần đây: 1/3 và 3/3 buổi');

  // Từ mệt nhất tới khỏe nhất: vai, tay sau (cùng 85%), rồi ngực.
  await page.getByRole('button', { name: 'Nhóm sau' }).click();
  await expect(page.getByTestId('health-recovery-name')).toHaveText('Tay sau');
  await expect(page.getByTestId('health-recovery-auto')).toHaveText('');
  await page.getByRole('button', { name: 'Nhóm sau' }).click();
  await expect(page.getByTestId('health-recovery-name')).toHaveText('Ngực');
  await expect(page.getByTestId('health-recovery-percent')).toHaveText('90');
  await page.getByRole('button', { name: 'Nhóm trước' }).click();
  await page.getByRole('button', { name: 'Nhóm trước' }).click();
  await expect(page.getByTestId('health-recovery-name')).toHaveText('Vai');
  await expect(page.getByTestId('health-recovery-auto')).toHaveText('Cần nghỉ nhất');

  await page.getByTestId('health-recovery-open').click();
  const sheet = page.getByRole('dialog', { name: 'Vai · cách tính' });
  await expect(sheet.getByTestId('health-recovery-reason')).toHaveCount(1);
  await expect(sheet.getByTestId('health-recovery-reason')).toHaveText('Buổi A, 38 giờ trướcNâng tạ ngang vai · 2 hiệpĐẩy ngực máy · 3 hiệp, tính nửa');
  await expect(sheet.getByTestId('health-recovery-last-week')).toContainText('Tuần trước 8 trên 8 hiệp');
  await expect(sheet.getByTestId('health-recovery-formula')).toContainText('Mỗi hiệp trừ 20%, nhóm phụ trừ nửa, thấp nhất 10%.');
  await expect(sheet.getByTestId('health-recovery-uncounted')).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Đóng' }).click();
  await expect(sheet).toHaveCount(0);
});

test('chạm tượng chọn nhóm; kéo ngang sang mặt sau; mất ngữ cảnh WebGL thì vẽ lại', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await goTab(page, 'Tiến bộ');
  await figureStill(page);
  const canvas = page.getByRole('img', { name: /^Tượng cơ thể/ });
  await expect(canvas).toHaveCSS('touch-action', 'pan-y');

  // Mặt trước: ngực ở (86, 81) và (114, 81) của canvas 200 × 340.
  await canvas.click({ position: { x: 86, y: 81 } });
  await expect(page.getByTestId('health-recovery-name')).toHaveText('Ngực');
  // Kéo ngang 120 pt (108°) rồi thả: tượng về mặt sau gần nhất; lưng ở (114, 94).
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 160, box.y + 200, { steps: 12 });
  await page.mouse.up();
  await figureStill(page);
  await canvas.click({ position: { x: 114, y: 94 } });
  await expect(page.getByTestId('health-recovery-name')).toHaveText('Lưng');
  // Phím ← → đổi mặt: về mặt trước, ngực lại chạm được. Lùi hai nhóm (tay sau, vai): tay sau ở mặt sau nên tượng tự quay ra
  // sau, vai có ở cả hai mặt nên tượng ở yên mặt sau.
  await canvas.focus();
  await page.keyboard.press('ArrowRight');
  await figureStill(page);
  await canvas.click({ position: { x: 86, y: 81 } });
  await expect(page.getByTestId('health-recovery-name')).toHaveText('Ngực');
  await page.getByRole('button', { name: 'Nhóm trước' }).click();
  await expect(page.getByTestId('health-recovery-name')).toHaveText('Tay sau');
  await page.getByRole('button', { name: 'Nhóm trước' }).click();
  await expect(page.getByTestId('health-recovery-name')).toHaveText('Vai');
  await figureStill(page);
  await settle(page);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const before = await canvas.screenshot();

  // Mất ngữ cảnh rồi được trả lại: tượng vẽ lại y như trước, vẫn chạm được.
  await page.evaluate(async () => {
    const c = document.querySelector<HTMLCanvasElement>('[data-testid="health-figure"] canvas')!;
    const ext = (c.getContext('webgl') as WebGLRenderingContext).getExtension('WEBGL_lose_context')!;
    const lost = new Promise((r) => c.addEventListener('webglcontextlost', r, { once: true }));
    ext.loseContext();
    await lost;
    // Chỉ trả lại được sau khi xong lượt phát sự kiện mất (lúc đó trình duyệt mới biết đã preventDefault); WebKit cần lâu hơn
    // một lượt, trả sớm thì không bao giờ có sự kiện trả.
    await new Promise((r) => setTimeout(r, 500));
    const back = new Promise((r) => c.addEventListener('webglcontextrestored', r, { once: true }));
    ext.restoreContext();
    await back;
  });
  await figureStill(page);
  await settle(page);
  // So bằng equals: toEqual của hai Buffer 270 kB khác nhau thì dựng bản khác biệt rất lâu.
  expect((await canvas.screenshot()).equals(before)).toBe(true);
  // Đang ở mặt sau: (125, 194) là đùi sau.
  await canvas.click({ position: { x: 125, y: 194 } });
  await expect(page.getByTestId('health-recovery-name')).toHaveText('Đùi sau');
});

test('không có WebGL: bộ đọc giãn hết bề ngang, mười nhóm thành danh sách chạm được', async ({ app: page }) => {
  await noWebGL(page);
  await openHealth(page, { demo: true });
  await goTab(page, 'Tiến bộ');
  const list = page.getByTestId('health-recovery-list');
  await expect(list.getByTestId('health-recovery-item')).toHaveCount(10);
  await expect(figure(page)).toHaveCount(0);
  await expect(page.getByTestId('health-recovery-name')).toHaveText('Vai');
  const vai = list.locator('[data-muscle="vai"]');
  await expect(vai).toHaveAttribute('aria-pressed', 'true');
  await expect(vai).toHaveText('Vai85%');
  await list.locator('[data-muscle="đùi trước"]').click();
  await expect(page.getByTestId('health-recovery-name')).toHaveText('Đùi trước');
  await expect(page.getByTestId('health-recovery-percent')).toHaveText('90');
  await expect(page.getByTestId('health-recovery-auto')).toHaveText('');
  await expect(vai).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Nhóm sau' }).click();
  await expect(page.getByTestId('health-recovery-name')).not.toHaveText('Đùi trước');
});

test('Hôm nay: nhóm chính của buổi dưới 60% thì có một dòng; chạm sang Tiến bộ ở đúng nhóm; đang tập dở thì ẩn', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await expect(page.getByTestId('health-recovery-today')).toHaveCount(0);
  // Buổi A dời sang 18:50 thứ Hai 30/11 (14 giờ trước): vai còn 50%, các nhóm khác của buổi B từ 60%.
  await editHealthRows<Workout>(page, 'workouts', (rows) =>
    rows.map((w) => (w.id === 'demo-4' ? { ...w, startedAt: w.startedAt + 24 * HOUR, finishedAt: (w.finishedAt ?? w.startedAt) + 24 * HOUR, date: dateOf(w.startedAt + 24 * HOUR) } : w)),
  );
  await expect(page.getByTestId('health-day-name')).toHaveText('Buổi B');
  const line = page.getByTestId('health-recovery-today');
  await expect(line).toHaveText('Vai mới hồi 50%');
  await expect(line).toHaveAccessibleName('Vai mới hồi 50 phần trăm. Xem trên tượng cơ thể.');
  // Nằm giữa số bài và câu hỏi sẵn sàng.
  const [summary, row, ask] = await Promise.all([page.getByTestId('health-summary'), line, page.locator('#health-ready-q')].map((l) => l.boundingBox()));
  expect(summary!.y).toBeLessThan(row!.y);
  expect(row!.y).toBeLessThan(ask!.y);
  expect(row!.height).toBeGreaterThanOrEqual(44);

  await line.click();
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('button', { name: 'Tiến bộ' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('health-recovery-name')).toHaveText('Vai');
  await expect(page.getByTestId('health-recovery-percent')).toHaveText('50');
  // Tay sau cũng 50% nhưng không có trong buổi B, nên dòng ở Hôm nay chỉ nói vai.
  await expect(page.getByRole('img', { name: 'Tượng cơ thể. Còn mệt: vai 50%, tay sau 50%. Các nhóm khác từ 60% trở lên.' })).toBeVisible();

  await goTab(page, 'Hôm nay');
  await page.getByTestId('health-start').click();
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await expect(page.getByTestId('health-start')).toHaveText('Tiếp tục buổi');
  await expect(page.getByTestId('health-recovery-today')).toHaveCount(0);
});

test('Đủ sức: không số, nút ‹ › vẫn chọn được nhóm và nói lần tập cuối', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await shiftWorkouts(page, -72);
  await goTab(page, 'Tiến bộ');
  await figureStill(page);
  await expect(page.getByTestId('health-recovery-name')).toHaveText('Đủ sức');
  await expect(readout(page)).toContainText('Cả 10 nhóm đã hồi.');
  await expect(readout(page)).toContainText('Hôm nay: Buổi B · đùi, vai');
  await expect(page.getByTestId('health-recovery-percent')).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'Tượng cơ thể. Cả 10 nhóm đã hồi.' })).toBeVisible();
  await page.getByRole('button', { name: 'Nhóm sau' }).click();
  await expect(page.getByTestId('health-recovery-percent')).toHaveText('100');
  await expect(page.getByTestId('health-recovery-line')).toHaveText(/^Tập lần cuối \d ngày trước$/);
  await expect(page.getByTestId('health-recovery-auto')).toHaveText('');
});

test('Giảm chuyển động, tuần đầu: không xoay vòng, tượng đứng yên ngay; có "Kéo để xoay" và "Càng đậm, càng cần nghỉ"', async ({ app: page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHealth(page, { demo: true });
  await shiftWorkouts(page, 0, (w) => w.id === 'demo-3' || w.id === 'demo-4');
  await goTab(page, 'Tiến bộ');
  await expect(figure(page)).toHaveAttribute('data-figure', 'ready');
  // Không vòng xoay, không lên màu dần: đứng yên ngay khi vẽ xong. Lần vẽ lại sau đổi mặt hay vẽ xong chiếm đúng một khung
  // (`data-moving` true một khung), nên chờ tối đa 250 ms thay vì đọc một lần; xoay thật chạy 480 ms nên vẫn bị bắt.
  await expect(figure(page)).toHaveAttribute('data-moving', 'false', { timeout: 250 });
  await expect(figure(page)).toContainText('Kéo để xoay');
  await expect(page.getByTestId('health-recovery-week')).toContainText('Càng đậm, càng cần nghỉ');
  // Tay sau ở mặt sau: tượng đổi mặt tức thì (không quay), chỉ có lần mờ vào 150 ms của tượng và dấu chọn; số không mờ vào,
  // vòng chọn không vẽ dần (bỏ qua chuyển tiếp nhấn nút của lớp press).
  await page.getByRole('button', { name: 'Nhóm sau' }).click();
  await expect(page.getByTestId('health-recovery-name')).toHaveText('Tay sau');
  await expect(figure(page)).toHaveAttribute('data-moving', 'false', { timeout: 250 });
  const running = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === 'running' && !(a instanceof CSSTransition))
      .map((a) => `${(a.effect as KeyframeEffect).target?.nodeName} ${a.effect?.getComputedTiming().duration}`),
  );
  expect(running.every((a) => /^(CANVAS|DIV) 150$/.test(a)), running.join(', ')).toBe(true);
});

test('có lịch, chưa tập buổi nào: tượng sứ trắng, không nút ‹ ›, lời mời; chạm tượng không chọn gì', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await editHealthRows(page, 'workouts', () => []);
  await goTab(page, 'Tiến bộ');
  await figureStill(page);
  await expect(page.getByTestId('health-recovery-name')).toHaveText('Chưa tập buổi nào');
  await expect(readout(page)).toContainText('Tập xong buổi đầu, cơ vừa tập sẽ lên màu.');
  await expect(page.getByRole('button', { name: 'Nhóm sau' })).toHaveCount(0);
  await expect(page.getByTestId('health-sessions-line')).toHaveCount(0);
  await page.getByRole('img', { name: 'Tượng cơ thể. Chưa tập buổi nào.' }).click({ position: { x: 86, y: 81 } });
  await expect(page.getByTestId('health-recovery-name')).toHaveText('Chưa tập buổi nào');
});
