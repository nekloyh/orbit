/**
 * Đồng hồ nghỉ (createRestTimer) với đồng hồ giả: đếm đúng, chỉ báo khi số giây hiện ra đổi (màn không vẽ lại 4 lần mỗi
 * giây), hết giờ thì rung và hiện "Hết giờ nghỉ" 3 giây, +30 giây, Bỏ qua, và kiểm bù khi màn hiện lại sau lúc khóa máy.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type RestEnv, createRestTimer } from './useRestTimer';

function fakeEnv() {
  let visible: (() => void) | null = null;
  const env = {
    makeAudio: () => null,
    beep: vi.fn<(ctx: AudioContext) => void>(),
    vibrate: vi.fn<(ms: number) => void>(),
    onVisible: (fn: () => void) => {
      visible = fn;
      return () => {
        visible = null;
      };
    },
  } satisfies RestEnv;
  return { env, showAgain: () => visible?.(), listening: () => visible !== null };
}

function setup() {
  const { env, showAgain, listening } = fakeEnv();
  const timer = createRestTimer(env);
  const detach = timer.attach();
  const notify = vi.fn();
  timer.subscribe(notify);
  return { timer, env, notify, showAgain, listening, detach };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-01T09:00:00+07:00'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('createRestTimer', () => {
  it('chưa đếm: không có số, không hết giờ', () => {
    const { timer } = setup();
    expect(timer.get()).toEqual({ remaining: null, over: false });
  });

  it('đếm theo giây; nhịp kiểm 250 ms nhưng chỉ báo khi số giây hiện ra đổi', () => {
    const { timer, notify } = setup();
    timer.begin(75);
    expect(timer.get()).toEqual({ remaining: 75, over: false });
    expect(notify).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(750);
    expect(timer.get().remaining).toBe(75);
    expect(notify).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(250);
    expect(timer.get().remaining).toBe(74);
    expect(notify).toHaveBeenCalledTimes(2);
    // 10 giây: 10 lần báo, không phải 40.
    vi.advanceTimersByTime(10_000);
    expect(timer.get().remaining).toBe(64);
    expect(notify).toHaveBeenCalledTimes(12);
  });

  it('get trả cùng một đối tượng khi không đổi (useSyncExternalStore không vẽ lại)', () => {
    const { timer } = setup();
    timer.begin(60);
    const a = timer.get();
    vi.advanceTimersByTime(500);
    expect(timer.get()).toBe(a);
  });

  it('hết giờ: rung 200 ms, "Hết giờ nghỉ" đúng 3 giây rồi tắt', () => {
    const { timer, env } = setup();
    timer.begin(75);
    vi.advanceTimersByTime(74_750);
    expect(timer.get()).toEqual({ remaining: 1, over: false });
    expect(env.vibrate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(250);
    expect(timer.get()).toEqual({ remaining: null, over: true });
    expect(env.vibrate).toHaveBeenCalledWith(200);
    vi.advanceTimersByTime(2_999);
    expect(timer.get().over).toBe(true);
    vi.advanceTimersByTime(1);
    expect(timer.get()).toEqual({ remaining: null, over: false });
    expect(env.vibrate).toHaveBeenCalledTimes(1);
  });

  it('không bao giờ hiện 0:00: giây cuối là 1 rồi sang "Hết giờ nghỉ"', () => {
    const { timer, notify } = setup();
    const seen: (number | null)[] = [];
    notify.mockImplementation(() => seen.push(timer.get().remaining));
    timer.begin(3);
    vi.advanceTimersByTime(3_000);
    expect(seen).toEqual([3, 2, 1, null]);
  });

  it('+30 giây cộng vào giờ kết thúc; Bỏ qua dừng hẳn, không rung về sau', () => {
    const { timer, env } = setup();
    timer.begin(75);
    vi.advanceTimersByTime(1_000);
    timer.add(30);
    expect(timer.get().remaining).toBe(104);
    timer.skip();
    expect(timer.get()).toEqual({ remaining: null, over: false });
    vi.advanceTimersByTime(200_000);
    expect(timer.get()).toEqual({ remaining: null, over: false });
    expect(env.vibrate).not.toHaveBeenCalled();
  });

  it('+30 giây khi không đếm thì không làm gì', () => {
    const { timer } = setup();
    timer.add(30);
    expect(timer.get()).toEqual({ remaining: null, over: false });
  });

  it('bắt đầu hiệp mới lúc đang hiện "Hết giờ nghỉ": tắt lời báo, hẹn tắt cũ không cắt đồng hồ mới', () => {
    const { timer } = setup();
    timer.begin(5);
    vi.advanceTimersByTime(5_000);
    expect(timer.get().over).toBe(true);
    vi.advanceTimersByTime(1_000);
    timer.begin(60);
    expect(timer.get()).toEqual({ remaining: 60, over: false });
    vi.advanceTimersByTime(2_500);
    expect(timer.get()).toEqual({ remaining: 58, over: false });
  });

  it('màn hiện lại sau khi khóa máy (nhịp kiểm bị treo): kiểm bù ngay, hết giờ thì báo', () => {
    const { timer, env, showAgain, listening } = setup();
    timer.begin(60);
    expect(listening()).toBe(true);
    // Giờ thật trôi 2 phút mà không nhịp nào chạy (trình duyệt treo trang khi khóa máy).
    vi.setSystemTime(Date.now() + 120_000);
    expect(timer.get().remaining).toBe(60);
    showAgain();
    expect(timer.get()).toEqual({ remaining: null, over: true });
    expect(env.vibrate).toHaveBeenCalledWith(200);
    // Hết đếm thì thôi nghe màn hiện lại.
    expect(listening()).toBe(false);
  });

  it('màn đóng (attach trả hàm dọn): dừng nhịp, không báo nữa', () => {
    const { timer, notify, detach } = setup();
    timer.begin(60);
    const calls = notify.mock.calls.length;
    detach();
    vi.advanceTimersByTime(120_000);
    expect(notify).toHaveBeenCalledTimes(calls);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('gắn lại (StrictMode, Fast Refresh) khi đang đếm: chạy tiếp từ giờ kết thúc cũ', () => {
    const { timer, detach } = setup();
    timer.begin(60);
    detach();
    vi.advanceTimersByTime(10_000);
    timer.attach();
    expect(timer.get().remaining).toBe(50);
    vi.advanceTimersByTime(1_000);
    expect(timer.get().remaining).toBe(49);
  });

  it('bỏ nghe thì thôi báo', () => {
    const { timer } = setup();
    const fn = vi.fn();
    const off = timer.subscribe(fn);
    off();
    timer.begin(10);
    expect(fn).not.toHaveBeenCalled();
  });
});
