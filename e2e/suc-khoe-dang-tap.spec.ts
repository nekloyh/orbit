/**
 * Chặng 4 "Đang tập" (D-132): màn đọc được ở tầm tay. Mức và số lần chữ 20, không chữ nào dưới 13; bốn tầng chữ phụ gập thành một
 * dòng cao 44, chạm mở đủ (lý do, máy kèm Sửa, khởi động, cách làm), mở thì hình thu nhỏ; vùng tích là phần phải của hàng, một chạm
 * một hiệp; không hai vùng chạm nào chồng nhau; cuộn hết cỡ thì mọi hàng hiệp và "+ Thêm hiệp" nằm trọn trên chân màn.
 * Dữ liệu mẫu `?suckhoe-demo=1`: buổi B, bài đầu Đá đùi máy 3 × 30 kg (lý do giữ mức, số chỉnh máy, khởi động, cách làm).
 */
import type { Page } from '@playwright/test';
import { expect, openHealth, settle, test } from './fixtures';

async function startSession(page: Page) {
  await page.getByTestId('health-start').click();
  await expect(page.getByRole('region', { name: 'Đang tập' })).toBeVisible();
  await expect(page.getByTestId('set-stepper-0')).toBeVisible();
  // Màn trượt vào từ phải (220 ms): đo khi đã đứng yên.
  await settle(page);
}

const more = (page: Page) => page.getByTestId('exercise-more');

/**
 * Vùng chạm thật của mọi thứ bấm được trong màn: hộp của nút nới tới ít nhất 44 × 44 quanh tâm, cộng lớp `::after` nới vùng chạm
 * (lớp `hit`) nếu có. Phần trong vùng cuộn bị cắt theo khung vùng cuộn (phần cuộn khuất không nhận chạm). Trả các cặp chồng nhau
 * quá nửa điểm ảnh.
 */
function overlappingHits(page: Page) {
  return page.evaluate(() => {
    const region = document.querySelector('[role="region"][aria-label="Đang tập"]')!;
    const scroll = region.querySelector('[data-testid="session-scroll"]')!.getBoundingClientRect();
    const els = [...region.querySelectorAll<HTMLElement>('button, [role="checkbox"], a[href], input, textarea, select')].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    });
    type Box = { id: string; x0: number; x1: number; y0: number; y1: number };
    const boxes: Box[] = [];
    for (const el of els) {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      let w = Math.max(r.width, 44);
      let h = Math.max(r.height, 44);
      const after = getComputedStyle(el, '::after');
      if (after.content !== 'none' && after.position === 'absolute') {
        w = Math.max(w, parseFloat(after.width) || 0);
        h = Math.max(h, parseFloat(after.height) || 0);
      }
      let b = { x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2, y1: cy + h / 2 };
      if (el.closest('[data-testid="session-scroll"]')) {
        b = { x0: Math.max(b.x0, scroll.left), x1: Math.min(b.x1, scroll.right), y0: Math.max(b.y0, scroll.top), y1: Math.min(b.y1, scroll.bottom) };
      }
      if (b.x1 - b.x0 <= 0 || b.y1 - b.y0 <= 0) continue;
      boxes.push({ id: el.dataset.testid ?? el.getAttribute('aria-label') ?? el.textContent ?? '?', ...b });
    }
    const bad: string[] = [];
    for (let i = 0; i < boxes.length; i++) {
      for (let k = i + 1; k < boxes.length; k++) {
        const a = boxes[i];
        const c = boxes[k];
        const ox = Math.min(a.x1, c.x1) - Math.max(a.x0, c.x0);
        const oy = Math.min(a.y1, c.y1) - Math.max(a.y0, c.y0);
        if (ox > 0.5 && oy > 0.5) bad.push(`${a.id} × ${c.id} (${ox.toFixed(1)} × ${oy.toFixed(1)})`);
      }
    }
    return { count: boxes.length, bad };
  });
}

async function expectNoOverlap(page: Page, state: string) {
  await settle(page);
  const { count, bad } = await overlappingHits(page);
  expect(count, state).toBeGreaterThan(10);
  expect(bad, state).toEqual([]);
}

/** Cuộn vùng cuộn hết cỡ xuống dưới, sau khi ô hình đã thôi đổi cỡ (220 ms khi mở, gập dòng gập). */
async function scrollToEnd(page: Page) {
  await settle(page);
  await page.getByTestId('session-scroll').evaluate((el) => (el.scrollTop = el.scrollHeight));
  await settle(page);
}

/**
 * Cuộn hết cỡ: nút dưới cùng của bảng và hàng cuối nằm trọn giữa đầu vùng cuộn và đỉnh chân màn; rồi từng hàng hiệp đưa vào khung
 * (cuộn vừa đủ) cũng nằm trọn trong đó, không hàng nào bị chân màn che.
 */
async function expectRowsClearOfFooter(page: Page, state: string) {
  await scrollToEnd(page);
  const footer = (await page.locator('[role="region"][aria-label="Đang tập"] footer').boundingBox())!;
  const scroll = (await page.getByTestId('session-scroll').boundingBox())!;
  const rows = page.getByTestId('set-row');
  const last = (await rows.last().boundingBox())!;
  const add = (await page.getByTestId('set-add').boundingBox())!;
  expect(add.y + add.height, `${state}: "+ Thêm hiệp" trên chân màn`).toBeLessThanOrEqual(footer.y + 0.5);
  expect(last.y + last.height, `${state}: hàng cuối trên chân màn`).toBeLessThanOrEqual(footer.y + 0.5);
  for (const row of await rows.all()) {
    await row.evaluate((el) => el.scrollIntoView({ block: 'nearest' }));
    const b = (await row.boundingBox())!;
    expect(b.y, state).toBeGreaterThanOrEqual(scroll.y - 0.5);
    expect(b.y + b.height, state).toBeLessThanOrEqual(footer.y + 0.5);
  }
}

test('mức và số lần chữ số 20, không chữ nào trong màn nhỏ hơn 13', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  await more(page).click();
  const size = (id: string, text: string) =>
    page
      .getByTestId(id)
      .getByText(text, { exact: true })
      .evaluate((el) => {
        const s = getComputedStyle(el);
        return { px: s.fontSize, font: s.fontFamily };
      });
  // Hiệp hiện tại (ô mức trong rãnh, số giữa bộ đếm) và hàng chưa tới.
  for (const [id, text] of [
    ['set-load-0', '30'],
    ['set-load-1', '30'],
  ] as const) {
    const s = await size(id, text);
    expect(s.px, id).toBe('20px');
    expect(s.font, id).toContain('Big Shoulders');
  }
  for (const id of ['set-reps-0', 'set-reps-1']) {
    const s = await page.getByTestId(id).evaluate((el) => ({ px: getComputedStyle(el).fontSize, font: getComputedStyle(el).fontFamily }));
    expect(s.px, id).toBe('20px');
    expect(s.font, id).toContain('Big Shoulders');
  }
  // Mọi chữ nhìn thấy trong màn (kể cả thẻ mở của dòng gập) từ 13 px trở lên.
  const small = await page.evaluate(() => {
    const region = document.querySelector('[role="region"][aria-label="Đang tập"]')!;
    const out: string[] = [];
    const walker = document.createTreeWalker(region, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement!;
      if (!n.textContent?.trim() || el.closest('.sr-only') || el.getClientRects().length === 0) continue;
      if (parseFloat(getComputedStyle(el).fontSize) < 13) out.push(`${n.textContent.trim()} (${getComputedStyle(el).fontSize})`);
    }
    return out;
  });
  expect(small).toEqual([]);
});

test('dòng gập: một dòng cao 44 thay bốn tầng chữ; chạm mở đủ lý do, máy kèm Sửa, khởi động, cách làm; mở thì hình thu nhỏ', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  const line = more(page);
  await expect(line).toHaveAttribute('aria-expanded', 'false');
  await expect(line).toContainText('Giữ 30 kg');
  await expect(line).toContainText('Máy tựa lưng 4 · đệm đùi 2');
  expect((await line.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // Gập: phần chi tiết không hiện, không có tầng chữ nào khác giữa tên bài và bảng hiệp.
  for (const id of ['session-reason', 'exercise-setup', 'exercise-warmup', 'exercise-cues']) await expect(page.getByTestId(id)).toBeHidden();
  const name = (await page.getByTestId('exercise-name').boundingBox())!;
  const table = (await page.getByTestId('set-table').boundingBox())!;
  expect(table.y - (name.y + name.height)).toBeLessThanOrEqual(56);
  const art = (await page.getByTestId('exercise-art').boundingBox())!.height;

  await line.click();
  await expect(line).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('session-reason')).toBeVisible();
  await expect(page.getByTestId('exercise-setup')).toBeVisible();
  await expect(page.getByTestId('setup-edit')).toBeVisible();
  await expect(page.getByTestId('exercise-warmup')).toBeVisible();
  await expect(page.getByTestId('exercise-cues')).toBeVisible();
  await settle(page);
  expect((await page.getByTestId('exercise-art').boundingBox())!.height).toBeLessThan(art);
  // Sửa số chỉnh máy vẫn một chạm từ thẻ mở.
  await page.getByTestId('setup-edit').click();
  await expect(page.getByRole('dialog', { name: 'Chỉnh máy' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(line).toHaveAttribute('aria-expanded', 'true');
  await line.click();
  await expect(page.getByTestId('session-reason')).toBeHidden();
  // Sang bài khác: dòng gập lại từ đầu.
  await line.click();
  await page.getByTestId('session-seg').nth(1).click();
  await expect(page.getByTestId('exercise-name')).toHaveText('Móc đùi máy ngồi');
  await expect(more(page)).toHaveAttribute('aria-expanded', 'false');
});

test('vùng tích: phần phải của hàng, hơn một phần ba bề ngang, vòng thẳng cột; một chạm ở mép trái vùng là xong hiệp', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  const row = (await page.getByTestId('set-row').nth(1).boundingBox())!;
  const quiet = (await page.getByTestId('set-tick-1').boundingBox())!;
  const current = (await page.getByTestId('set-tick-0').boundingBox())!;
  expect(quiet.height).toBeGreaterThanOrEqual(44);
  expect(quiet.width).toBeGreaterThanOrEqual(row.width * 0.3);
  // Vùng nằm sát mép phải của hàng.
  expect(row.x + row.width - (quiet.x + quiet.width)).toBeLessThanOrEqual(1);
  // Hiệp hiện tại: vùng to hơn.
  expect(current.height).toBeGreaterThan(quiet.height);
  expect(current.width * current.height).toBeGreaterThan(quiet.width * quiet.height);
  // Vòng tích của mọi hàng thẳng một cột (tâm lệch không quá 1 px).
  const centers = await page.getByTestId('set-table').evaluate((t) =>
    [...t.querySelectorAll('[role="checkbox"] > span:last-child')].map((s) => {
      const r = s.getBoundingClientRect();
      return r.left + r.width / 2;
    }),
  );
  expect(centers).toHaveLength(3);
  for (const c of centers) expect(Math.abs(c - centers[0])).toBeLessThanOrEqual(1);

  // Một chạm ở mép trái của vùng (xa vòng) là xong hiệp 1; hiệp 3 (hàng phẳng) cũng vậy.
  await page.getByTestId('set-tick-0').click({ position: { x: 6, y: current.height / 2 } });
  await expect(page.getByTestId('set-tick-0')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('session-subtitle')).toHaveText(/^1\/17 hiệp/);
  const third = (await page.getByTestId('set-tick-2').boundingBox())!;
  await page.getByTestId('set-tick-2').click({ position: { x: 6, y: third.height / 2 } });
  await expect(page.getByTestId('set-tick-2')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('session-subtitle')).toHaveText(/^2\/17 hiệp/);
});

test('không hai vùng chạm nào chồng nhau: đầu màn, dòng gập đóng và mở, viên nghỉ, hiệp thêm và Bớt, câu còn sức', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  await expectNoOverlap(page, 'mở màn, gập');
  await more(page).click();
  await expectNoOverlap(page, 'mở màn, mở');
  await scrollToEnd(page);
  await expectNoOverlap(page, 'mở, cuộn hết');
  await more(page).click();

  await page.getByTestId('set-tick-0').click();
  await expect(page.getByTestId('rest-pill')).toBeVisible();
  await expectNoOverlap(page, 'viên nghỉ, gập');
  await more(page).click();
  await expectNoOverlap(page, 'viên nghỉ, mở');
  await scrollToEnd(page);
  await expectNoOverlap(page, 'viên nghỉ, mở, cuộn hết');
  await more(page).click();

  for (const j of [1, 2]) await page.getByTestId(`set-tick-${j}`).click();
  await page.getByTestId('set-add').click();
  await expect(page.getByTestId('set-remove')).toBeVisible();
  await expect(page.getByTestId('effort')).toBeVisible();
  await scrollToEnd(page);
  await expectNoOverlap(page, 'hiệp thêm, Bớt, câu còn sức');
});

test('cuộn hết cỡ, dòng gập đóng hay mở, có hay không viên nghỉ: mọi hàng hiệp và "+ Thêm hiệp" nằm trọn trên chân màn', async ({ app: page }) => {
  await openHealth(page, { demo: true });
  await startSession(page);
  await expectRowsClearOfFooter(page, 'gập');
  await more(page).click();
  await expectRowsClearOfFooter(page, 'mở');
  await page.getByTestId('set-tick-0').click();
  await expect(page.getByTestId('rest-pill')).toBeVisible();
  await expectRowsClearOfFooter(page, 'mở, viên nghỉ');
  await more(page).click();
  await expectRowsClearOfFooter(page, 'gập, viên nghỉ');
  for (const j of [1, 2]) await page.getByTestId(`set-tick-${j}`).click();
  await page.getByTestId('set-add').click();
  await expect(page.getByTestId('set-remove')).toBeVisible();
  await more(page).click();
  await expectRowsClearOfFooter(page, 'mở, hiệp thêm');
});
