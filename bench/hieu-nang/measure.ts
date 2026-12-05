/**
 * Đo trong trình duyệt thật, dùng chung cho e2e/perf.spec.ts (cổng CI) và bench/hieu-nang/perf.bench.ts (`pnpm perf`).
 *
 * - Bộ đếm dòng: bọc các API đọc IndexedDB mà Dexie dùng (`getAll`, `getAllKeys`, `get`, `openCursor`, `openKeyCursor`,
 *   mỗi lần `continue` của con trỏ là một dòng) và cộng số dòng trả về theo từng bảng. `count` không tính.
 * - "Yên" (settled): không còn yêu cầu đọc nào đang chờ và trong `quietMs` gần nhất không có sự kiện IndexedDB hay
 *   long task nào kết thúc. Thời điểm yên = lúc kết thúc của sự kiện cuối cùng đó (đồng hồ của trang, gốc là lúc điều hướng).
 * - Mốc: `overview` lúc số ở vòng Tổng quan hiện ra, `toast` lúc thông báo hiện sau khi bấm Lưu.
 */
import type { Page } from '@playwright/test';

export interface ReadLog {
  /** Lúc gọi (ms, đồng hồ của trang). */
  t0: number;
  /** Lúc trả dòng cuối. */
  t1: number;
  store: string;
  /** Tên chỉ mục, `null` = khóa chính. */
  index: string | null;
  op: string;
  rows: number;
}

export interface PerfState {
  rows: Record<string, number>;
  log: ReadLog[];
  pending: number;
  last: number;
  lt: [number, number][];
  marks: { overview?: number; toast?: number; t0?: number };
}

declare global {
  interface Window {
    __perf: PerfState;
  }
}

/**
 * Init script (addInitScript): phải tự chứa. `now`: giả giờ bắt đầu (ms) chỉ bằng cách dời Date; không dùng
 * `page.clock` vì nó thay cả setTimeout và performance.now (đồng hồ chạy tiếp qua các lần điều hướng), làm sai số đo.
 */
export function instrument(opts?: { now?: number }): void {
  if (opts?.now !== undefined) {
    const RealDate = Date;
    const offset = opts.now - RealDate.now();
    class ShiftedDate extends RealDate {
      constructor(...a: unknown[]) {
        if (a.length === 0) super(RealDate.now() + offset);
        else super(...(a as [string]));
      }
      static override now() {
        return RealDate.now() + offset;
      }
    }
    window.Date = ShiftedDate as DateConstructor;
  }
  Object.defineProperty(navigator, 'standalone', { get: () => true, configurable: true });
  const perf: PerfState = { rows: {}, log: [], pending: 0, last: 0, lt: [], marks: {} };
  window.__perf = perf;
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        perf.lt.push([e.startTime, e.duration]);
        perf.last = Math.max(perf.last, e.startTime + e.duration);
      }
    }).observe({ type: 'longtask', buffered: true });
  } catch {
    /* WebKit không có long task */
  }
  const add = (entry: ReadLog, n: number) => {
    if (n <= 0) return;
    entry.rows += n;
    entry.t1 = performance.now();
    perf.rows[entry.store] = (perf.rows[entry.store] ?? 0) + n;
  };
  const wrap = (P: typeof IDBObjectStore.prototype | typeof IDBIndex.prototype, isIndex: boolean) => {
    const target = P as unknown as Record<string, (...a: unknown[]) => IDBRequest>;
    for (const op of ['getAll', 'getAllKeys', 'get', 'openCursor', 'openKeyCursor']) {
      const orig = target[op];
      if (typeof orig !== 'function') continue;
      const cursor = op.startsWith('open');
      target[op] = function (this: IDBObjectStore | IDBIndex, ...a: unknown[]) {
        const req = orig.apply(this, a);
        const store = isIndex ? (this as IDBIndex).objectStore.name : this.name;
        const now = performance.now();
        const entry: ReadLog = { t0: now, t1: now, store, index: isIndex ? this.name : null, op, rows: 0 };
        perf.log.push(entry);
        perf.last = now;
        if (!cursor) perf.pending++;
        req.addEventListener('success', () => {
          perf.last = performance.now();
          const r = req.result;
          if (cursor) add(entry, r ? 1 : 0);
          else {
            perf.pending--;
            add(entry, Array.isArray(r) ? r.length : r === undefined ? 0 : 1);
          }
        });
        req.addEventListener('error', () => {
          perf.last = performance.now();
          if (!cursor) perf.pending--;
        });
        return req;
      };
    }
  };
  wrap(IDBObjectStore.prototype, false);
  wrap(IDBIndex.prototype, true);
  const mo = new MutationObserver(() => {
    const m = perf.marks;
    if (!m.overview) {
      const el = document.querySelector('[data-testid="overview-left"]');
      const sub = document.querySelector('[data-testid="overview-sub"]');
      if (el && sub?.textContent) m.overview = performance.now();
    }
    if (m.t0 !== undefined && m.toast === undefined && document.querySelector('[data-testid="toast"]')) m.toast = performance.now();
  });
  document.addEventListener('DOMContentLoaded', () => mo.observe(document.body, { childList: true, subtree: true, characterData: true }));
}

/** Chờ trang yên (xem đầu file). Trả thời điểm yên theo đồng hồ của trang. */
export async function waitSettled(page: Page, quietMs = 1200, timeoutMs = 60_000): Promise<number> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const r = await page.evaluate((q) => {
      const p = window.__perf;
      return { done: p.pending === 0 && performance.now() - p.last > q, last: p.last };
    }, quietMs);
    if (r.done) return r.last;
    if (Date.now() > deadline) throw new Error('Trang không yên');
    await page.waitForTimeout(150);
  }
}

export function perfState(page: Page): Promise<PerfState> {
  return page.evaluate(() => JSON.parse(JSON.stringify(window.__perf)) as PerfState);
}

/** Số dòng đã đọc từ một bảng kể từ lúc điều hướng (hoặc lần `resetRows` gần nhất). */
export async function rowsOf(page: Page, store: string): Promise<number> {
  return page.evaluate((s) => window.__perf.rows[s] ?? 0, store);
}

/** Các lần đọc có dòng của một bảng, để biết truy vấn nào đọc nhiều. */
export function describeReads(state: PerfState, store: string, since = 0): string {
  return state.log
    .filter((e) => e.store === store && e.rows > 0 && e.t0 >= since)
    .map((e) => `${e.index ?? 'khóa chính'}.${e.op}=${e.rows}@${Math.round(e.t0)}`)
    .join(', ');
}

/** Mở app (điều hướng mới) và chờ số ở Tổng quan hiện. Trả mốc overview. */
export async function openApp(page: Page, timeout = 60_000): Promise<number> {
  await page.goto('./');
  const h = await page.waitForFunction(() => window.__perf?.marks.overview, null, { timeout, polling: 50 });
  return (await h.jsonValue()) as number;
}

/** Đệm Kỷ lục của hôm nay đã ghi (lần kiểm mỗi ngày đã chạy xong). */
export async function waitRecordsCache(page: Page, timeout = 60_000): Promise<void> {
  await page.waitForFunction(() => localStorage.getItem('orbit.records.cache') !== null, null, { timeout, polling: 100 });
}

/**
 * Ghi một khoản chi 35.000 ₫ qua màn Ghi. Đếm lại từ 0 và đặt mốc ngay lúc bấm Lưu (trong trang), chờ thông báo rồi chờ
 * yên. Trả số ms từ lúc bấm tới thông báo và tới lúc yên.
 */
export async function saveExpense(page: Page, quietMs = 1200): Promise<{ toast: number; settled: number; t0: number }> {
  await page.getByTestId('fab-add').click();
  const pad = page.getByRole('group', { name: 'Bàn phím số' });
  await pad.waitFor();
  await waitSettled(page, 400);
  await pad.getByRole('button', { name: '3', exact: true }).click();
  await pad.getByRole('button', { name: '5', exact: true }).click();
  await waitSettled(page, 400);
  const btn = page.getByTestId('add-save');
  if (await btn.isDisabled()) {
    await page.getByRole('group', { name: 'Danh mục' }).getByRole('button', { name: 'Ăn uống', exact: true }).click();
  }
  const t0 = await btn.evaluate((b) => {
    const p = window.__perf;
    p.rows = {};
    p.marks.toast = undefined;
    p.marks.t0 = performance.now();
    (b as HTMLButtonElement).click();
    return p.marks.t0;
  });
  const h = await page.waitForFunction(() => window.__perf.marks.toast, null, { timeout: 60_000, polling: 20 });
  const toast = ((await h.jsonValue()) as number) - t0;
  const last = await waitSettled(page, quietMs);
  return { toast, settled: Math.max(last - t0, toast), t0 };
}

export async function setCpuRate(page: Page, rate: number): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
}
