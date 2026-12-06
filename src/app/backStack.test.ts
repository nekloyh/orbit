/**
 * Nút Quay lại trong vỏ native (bộ thử v0.17) cùng nhánh U-12 (lùi qua mục lịch sử cũ sau khi tải lại trang): Quay lại
 * trong giây đầu sau khi tải lại không được gọi history.back() (popstate của nó sẽ bị tính là của lần lùi qua mục cũ và
 * lệch số đếm), và sau đó mở / đóng lớp vẫn khớp số mục lịch sử. Lịch sử và window giả, không cần trình duyệt.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./nativeBack', () => ({ wireNativeBack: vi.fn() }));

type Listener = () => void;

/** Lịch sử phiên giả như Chromium: go() lùi / tiến bất đồng bộ rồi bắn popstate, ra ngoài phạm vi thì không làm gì. */
class FakeHistory {
  entries: unknown[];
  idx: number;
  backCalls = 0;
  constructor(
    states: unknown[],
    private fire: () => void,
  ) {
    this.entries = states;
    this.idx = states.length - 1;
  }
  get state() {
    return this.entries[this.idx];
  }
  pushState(s: unknown) {
    this.entries.splice(this.idx + 1);
    this.entries.push(s);
    this.idx += 1;
  }
  go(n: number) {
    const t = this.idx + n;
    if (n === 0 || t < 0 || t >= this.entries.length) return;
    setTimeout(() => {
      this.idx = t;
      this.fire();
    }, 0);
  }
  back() {
    this.backCalls += 1;
    this.go(-1);
  }
}

let hist: FakeHistory;

async function load(states: unknown[]) {
  vi.resetModules();
  const listeners: Listener[] = [];
  hist = new FakeHistory(states, () => listeners.forEach((l) => l()));
  vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Linux; Android 10; SM-G965F) wv', maxTouchPoints: 5 });
  vi.stubGlobal('history', hist);
  vi.stubGlobal('window', {
    Capacitor: { isNativePlatform: () => true },
    addEventListener: (type: string, fn: Listener) => type === 'popstate' && listeners.push(fn),
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
  });
  const m = await import('./backStack');
  m.initBackButton();
  return m;
}

/** Chờ microtask (sync) và setTimeout(0) (popstate giả) chạy hết. */
const flush = async () => {
  for (let i = 0; i < 3; i++) await vi.advanceTimersByTimeAsync(1);
};

/** Một lớp như useBackClose: Quay lại gọi close, close gỡ đăng ký. */
function layer(m: Awaited<ReturnType<typeof load>>) {
  const closed = vi.fn();
  const remove = m.addLayer(() => {
    closed();
    remove();
  });
  return { closed, remove };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('nút Quay lại của vỏ native sau khi tải lại trang (U-12)', () => {
  it('Quay lại trong lúc lùi qua mục cũ, không có lớp: thoát app, không gọi history.back()', async () => {
    const m = await load([null, { orbit: 1 }, { orbit: 2 }]);
    expect(m.nativeBack()).toBe(false);
    expect(hist.backCalls).toBe(0);
    await flush();
    expect(hist.idx).toBe(0);
  });

  it('mở lớp rồi Quay lại ngay trong lúc lùi qua mục cũ: đóng thẳng lớp; sau đó mở / đóng lớp vẫn khớp lịch sử', async () => {
    const m = await load([null, { orbit: 1 }, { orbit: 2 }, { orbit: 3 }]);
    const a = layer(m);
    expect(m.nativeBack()).toBe(true);
    expect(a.closed).toHaveBeenCalledTimes(1);
    expect(hist.backCalls).toBe(0);
    await flush();
    // Lùi xong: về mục đầu, không thêm mục nào cho lớp đã đóng.
    expect(hist.idx).toBe(0);
    expect(hist.entries.slice(0, hist.idx + 1)).toEqual([null]);

    const b = layer(m);
    await flush();
    expect(hist.idx).toBe(1);
    expect(m.nativeBack()).toBe(true);
    expect(hist.backCalls).toBe(1);
    await flush();
    expect(b.closed).toHaveBeenCalledTimes(1);
    expect(hist.idx).toBe(0);
    // Không còn lớp: Quay lại tiếp theo là thoát app.
    expect(m.nativeBack()).toBe(false);
  });

  it('state ghi nhiều mục hơn lịch sử thật (go() không làm gì): sau 1 giây thôi chờ, lớp mới vẫn thêm được mục', async () => {
    const m = await load([{ orbit: 5 }]);
    expect(m.nativeBack()).toBe(false);
    expect(hist.backCalls).toBe(0);
    await vi.advanceTimersByTimeAsync(1000);
    const a = layer(m);
    await flush();
    expect(hist.entries.length).toBe(2);
    expect(m.nativeBack()).toBe(true);
    await flush();
    expect(a.closed).toHaveBeenCalledTimes(1);
  });

  it('mở app bình thường (không có mục cũ): lớp chồng nhau đóng từng lớp rồi mới thoát', async () => {
    const m = await load([null]);
    const a = layer(m);
    const b = layer(m);
    await flush();
    expect(hist.idx).toBe(2);
    expect(m.nativeBack()).toBe(true);
    await flush();
    expect(b.closed).toHaveBeenCalledTimes(1);
    expect(a.closed).not.toHaveBeenCalled();
    expect(m.nativeBack()).toBe(true);
    await flush();
    expect(a.closed).toHaveBeenCalledTimes(1);
    expect(m.nativeBack()).toBe(false);
  });
});
