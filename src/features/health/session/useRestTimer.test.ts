/**
 * Đồng hồ nghỉ (createRestTimer) với đồng hồ giả: đếm đúng, chỉ báo khi số giây hiện ra đổi (màn không vẽ lại 4 lần mỗi
 * giây), hết giờ thì rung, dải "Hết giờ nghỉ" 3 giây rồi "Nghỉ quá" đếm tiếp tới khi tích hiệp, sang bài hay chạm để ẩn,
 * −15, +15, đổi độ dài lần nghỉ đang chạy (bảng Giờ nghỉ), Bỏ qua, kiểm bù khi màn hiện lại sau lúc khóa máy, và nhớ lần nghỉ
 * qua lần tải lại trang (M-34).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BEEPS, BEEP_GAIN, RESTORE_OVERTIME_MS, type RestEnv, type RestMemory, type RestState, type SavedRest, beep, createRestTimer, restoreRest } from './useRestTimer';

const IDLE: RestState = { remaining: null, over: false, overtime: null };
const counting = (remaining: number): RestState => ({ remaining, over: false, overtime: null });
const BAND: RestState = { remaining: null, over: true, overtime: null };
const overtime = (sec: number): RestState => ({ remaining: null, over: false, overtime: sec });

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
    expect(timer.get()).toEqual(IDLE);
  });

  it('đếm theo giây; nhịp kiểm 250 ms nhưng chỉ báo khi số giây hiện ra đổi', () => {
    const { timer, notify } = setup();
    timer.begin(75);
    expect(timer.get()).toEqual(counting(75));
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

  it('hết giờ: rung 200 ms, dải "Hết giờ nghỉ" đúng 3 giây rồi thành "Nghỉ quá" đếm tiếp theo giây, không rung lại', () => {
    const { timer, env, notify } = setup();
    timer.begin(75);
    vi.advanceTimersByTime(74_750);
    expect(timer.get()).toEqual(counting(1));
    expect(env.vibrate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(250);
    expect(timer.get()).toEqual(BAND);
    expect(env.vibrate).toHaveBeenCalledWith(200);
    const calls = notify.mock.calls.length;
    vi.advanceTimersByTime(2_999);
    expect(timer.get()).toEqual(BAND);
    // Trong dải không báo lại (vùng đọc chỉ nhận chữ một lần).
    expect(notify).toHaveBeenCalledTimes(calls);
    vi.advanceTimersByTime(1);
    expect(timer.get()).toEqual(overtime(3));
    vi.advanceTimersByTime(9_000);
    expect(timer.get()).toEqual(overtime(12));
    // Mỗi giây một lần báo, không phải 4.
    expect(notify).toHaveBeenCalledTimes(calls + 10);
    vi.advanceTimersByTime(600_000);
    expect(timer.get()).toEqual(overtime(612));
    expect(env.vibrate).toHaveBeenCalledTimes(1);
  });

  it('ẩn lời báo (sang bài, chạm viên): "Nghỉ quá" và dải đều tắt hẳn, nhịp kiểm dừng; đang đếm thì không làm gì', () => {
    const { timer, listening } = setup();
    timer.begin(5);
    vi.advanceTimersByTime(5_000);
    expect(timer.get()).toEqual(BAND);
    timer.dismiss();
    expect(timer.get()).toEqual(IDLE);
    expect(listening()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(10_000);
    expect(timer.get()).toEqual(IDLE);

    timer.begin(5);
    vi.advanceTimersByTime(9_000);
    expect(timer.get()).toEqual(overtime(4));
    timer.dismiss();
    expect(timer.get()).toEqual(IDLE);

    // Sang bài lúc đang đếm nghỉ: đồng hồ vẫn chạy.
    timer.begin(60);
    timer.dismiss();
    expect(timer.get()).toEqual(counting(60));
    vi.advanceTimersByTime(1_000);
    expect(timer.get()).toEqual(counting(59));
  });

  it('Bỏ qua lúc đang hiện "Nghỉ quá" cũng tắt hẳn', () => {
    const { timer } = setup();
    timer.begin(5);
    vi.advanceTimersByTime(20_000);
    expect(timer.get()).toEqual(overtime(15));
    timer.skip();
    expect(timer.get()).toEqual(IDLE);
    vi.advanceTimersByTime(5_000);
    expect(timer.get()).toEqual(IDLE);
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
    expect(timer.get()).toEqual(IDLE);
    vi.advanceTimersByTime(200_000);
    expect(timer.get()).toEqual(IDLE);
    expect(env.vibrate).not.toHaveBeenCalled();
  });

  it('+30 giây khi không đếm thì không làm gì', () => {
    const { timer } = setup();
    timer.add(30);
    expect(timer.get()).toEqual(IDLE);
  });

  it('−15 trừ vào giờ kết thúc; trừ quá giờ còn lại thì hết giờ ngay: dải "Hết giờ nghỉ", rung', () => {
    const { timer, env } = setup();
    timer.begin(60);
    vi.advanceTimersByTime(10_000);
    timer.add(-15);
    expect(timer.get()).toEqual(counting(35));
    timer.add(15);
    expect(timer.get()).toEqual(counting(50));
    vi.advanceTimersByTime(40_000);
    expect(timer.get()).toEqual(counting(10));
    timer.add(-15);
    expect(timer.get()).toEqual(BAND);
    expect(env.vibrate).toHaveBeenCalledWith(200);
  });

  it('đổi độ dài (retarget) tính từ lúc bắt đầu nghỉ, kể cả khi đã ±15; đã nghỉ quá số mới thì hết giờ ngay; không đếm thì thôi', () => {
    const { timer, env } = setup();
    timer.retarget(120);
    expect(timer.get()).toEqual(IDLE);
    timer.begin(90);
    timer.add(15);
    vi.advanceTimersByTime(20_000);
    expect(timer.get()).toEqual(counting(85));
    // Bảng Giờ nghỉ chọn 2:00: còn 120 − 20 = 100 giây.
    timer.retarget(120);
    expect(timer.get()).toEqual(counting(100));
    // Chọn 1:00 sau 70 giây nghỉ: đã quá, hết giờ ngay.
    vi.advanceTimersByTime(50_000);
    timer.retarget(60);
    expect(timer.get()).toEqual(BAND);
    expect(env.vibrate).toHaveBeenCalledTimes(1);
  });

  it('tích hiệp mới (begin) lúc đang hiện "Hết giờ nghỉ" hay "Nghỉ quá": tắt lời báo, hẹn lặng cũ không cắt đồng hồ mới', () => {
    const { timer } = setup();
    timer.begin(5);
    vi.advanceTimersByTime(5_000);
    expect(timer.get().over).toBe(true);
    vi.advanceTimersByTime(1_000);
    timer.begin(60);
    expect(timer.get()).toEqual(counting(60));
    vi.advanceTimersByTime(2_500);
    expect(timer.get()).toEqual(counting(58));

    vi.advanceTimersByTime(70_000);
    expect(timer.get().overtime).not.toBeNull();
    timer.begin(45);
    expect(timer.get()).toEqual(counting(45));
  });

  it('màn hiện lại sau khi khóa máy (nhịp kiểm bị treo): kiểm bù ngay, dải 3 giây kể từ lúc thấy, "Nghỉ quá" tính từ giờ kết thúc', () => {
    const { timer, env, showAgain, listening } = setup();
    timer.begin(60);
    expect(listening()).toBe(true);
    // Giờ thật trôi 2 phút mà không nhịp nào chạy (trình duyệt treo trang khi khóa máy).
    vi.setSystemTime(Date.now() + 120_000);
    expect(timer.get().remaining).toBe(60);
    showAgain();
    expect(timer.get()).toEqual(BAND);
    expect(env.vibrate).toHaveBeenCalledWith(200);
    vi.advanceTimersByTime(3_000);
    expect(timer.get()).toEqual(overtime(63));
    // Còn đếm "Nghỉ quá" nên còn nghe màn hiện lại; ẩn rồi thì thôi.
    expect(listening()).toBe(true);
    timer.dismiss();
    expect(listening()).toBe(false);
  });

  it('màn đóng lúc đang hiện "Nghỉ quá": tắt lời báo, không còn hẹn giờ nào', () => {
    const { timer, detach } = setup();
    timer.begin(5);
    vi.advanceTimersByTime(10_000);
    expect(timer.get().overtime).toBe(5);
    detach();
    expect(timer.get()).toEqual(IDLE);
    expect(vi.getTimerCount()).toBe(0);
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

describe('restoreRest: lần nghỉ đã nhớ còn dùng được không', () => {
  const at = 1_000_000;
  const rest = (p: Partial<SavedRest> = {}): SavedRest => ({ sessionId: 's1', endsAt: at + 30_000, total: 75, ...p });

  it('còn giờ: đếm tiếp; đã hết dưới 10 phút: "Nghỉ quá"; từ 10 phút: quên', () => {
    expect(restoreRest(rest(), 's1', at)).toEqual({ kind: 'count', rest: rest() });
    expect(restoreRest(rest(), 's1', at + 30_000)).toEqual({ kind: 'over', rest: rest() });
    expect(restoreRest(rest(), 's1', at + 30_000 + RESTORE_OVERTIME_MS - 1)?.kind).toBe('over');
    expect(restoreRest(rest(), 's1', at + 30_000 + RESTORE_OVERTIME_MS)).toBeNull();
  });

  it('khác buổi, hỏng, hay còn nhiều giờ hơn chính lần nghỉ (giờ máy chỉnh lùi): quên', () => {
    expect(restoreRest(rest(), 's2', at)).toBeNull();
    expect(restoreRest(rest({ total: 20 }), 's1', at)).toBeNull();
    for (const bad of [null, undefined, 'x', 42, [], {}, { ...rest(), endsAt: '1' }, { ...rest(), total: 0 }, { ...rest(), endsAt: Number.NaN }, { ...rest(), sessionId: 1 }, { ...rest(), endsAt: at + 1e12, total: 1e10 }]) {
      expect(restoreRest(bad, 's1', at)).toBeNull();
    }
  });
});

describe('đồng hồ nghỉ nhớ qua lần tải lại trang', () => {
  /** Bộ nhớ giả: giữ đúng thứ đã ghi qua JSON, như localStorage. */
  function memory(initial: unknown = null) {
    let raw: string | null = initial === null ? null : JSON.stringify(initial);
    const write = vi.fn((r: SavedRest | null) => {
      raw = r === null ? null : JSON.stringify(r);
    });
    return { memory: { read: () => (raw === null ? null : (JSON.parse(raw) as unknown)), write } satisfies RestMemory, saved: () => (raw === null ? null : (JSON.parse(raw) as SavedRest)), write };
  }
  /** Một lần mở màn Đang tập của buổi `sessionId`: đồng hồ mới (như sau khi tải lại trang), gắn ngay. */
  function open(mem: ReturnType<typeof memory>, sessionId = 's1') {
    const { env, showAgain } = fakeEnv();
    const timer = createRestTimer(env, { sessionId, memory: mem.memory });
    const notify = vi.fn();
    timer.subscribe(notify);
    const detach = timer.attach();
    return { timer, env, notify, detach, showAgain };
  }

  it('tích hiệp nhớ giờ kết thúc; +30 giây ghi lại; tải lại giữa giờ nghỉ thì đếm tiếp theo giờ thật', () => {
    const mem = memory();
    const first = open(mem);
    first.timer.begin(75);
    expect(mem.saved()).toEqual({ sessionId: 's1', endsAt: Date.now() + 75_000, total: 75 });
    first.timer.add(30);
    expect(mem.saved()).toEqual({ sessionId: 's1', endsAt: Date.now() + 105_000, total: 105 });
    first.timer.add(-15);
    expect(mem.saved()).toEqual({ sessionId: 's1', endsAt: Date.now() + 90_000, total: 90 });
    first.timer.retarget(105);
    expect(mem.saved()).toEqual({ sessionId: 's1', endsAt: Date.now() + 105_000, total: 105 });
    vi.advanceTimersByTime(40_000);

    // Trang bị tắt (không chạy hàm dọn nào), 20 giây sau mở lại.
    vi.setSystemTime(Date.now() + 20_000);
    const again = open(mem);
    expect(again.timer.get()).toEqual(counting(45));
    vi.advanceTimersByTime(1_000);
    expect(again.timer.get()).toEqual(counting(44));
    // Hết giờ khi đang nhìn: như thường lệ, dải rồi rung.
    vi.advanceTimersByTime(44_000);
    expect(again.timer.get()).toEqual(BAND);
    expect(again.env.vibrate).toHaveBeenCalledWith(200);
  });

  it('tải lại sau khi đã hết giờ (dưới 10 phút): vào thẳng "Nghỉ quá", không dải, không rung, không bíp, đếm tiếp', () => {
    const mem = memory();
    open(mem).timer.begin(60);
    vi.setSystemTime(Date.now() + 60_000 + 95_000);
    const again = open(mem);
    expect(again.timer.get()).toEqual(overtime(95));
    const seen: RestState[] = [];
    again.notify.mockImplementation(() => seen.push(again.timer.get()));
    vi.advanceTimersByTime(5_000);
    expect(again.timer.get()).toEqual(overtime(100));
    expect(seen.every((s) => !s.over)).toBe(true);
    expect(again.env.vibrate).not.toHaveBeenCalled();
    expect(again.env.beep).not.toHaveBeenCalled();
    // Màn hiện lại (mở khóa máy) cũng không bật dải.
    again.showAgain();
    expect(again.timer.get().over).toBe(false);
    // Chạm viên: ẩn và quên.
    again.timer.dismiss();
    expect(again.timer.get()).toEqual(IDLE);
    expect(mem.saved()).toBeNull();
    expect(open(mem).timer.get()).toEqual(IDLE);
  });

  it('tải lại lúc đang hiện dải "Hết giờ nghỉ": vào thẳng "Nghỉ quá"', () => {
    const mem = memory();
    const first = open(mem);
    first.timer.begin(5);
    vi.advanceTimersByTime(6_000);
    expect(first.timer.get()).toEqual(BAND);
    const again = open(mem);
    expect(again.timer.get()).toEqual(overtime(1));
  });

  it('hết giờ từ 10 phút trở lên, hay lần nghỉ của buổi khác: quên, không hiện gì', () => {
    const mem = memory();
    open(mem).timer.begin(60);
    vi.setSystemTime(Date.now() + 60_000 + RESTORE_OVERTIME_MS);
    expect(open(mem).timer.get()).toEqual(IDLE);
    expect(mem.saved()).toBeNull();

    open(mem).timer.begin(60);
    const other = open(mem, 's2');
    expect(other.timer.get()).toEqual(IDLE);
    expect(mem.saved()).toBeNull();
  });

  it('Bỏ qua quên; ẩn lời báo lúc đang đếm (sang bài) vẫn nhớ; tích hiệp mới ghi đè', () => {
    const mem = memory();
    const { timer } = open(mem);
    timer.begin(60);
    timer.skip();
    expect(mem.saved()).toBeNull();

    timer.begin(60);
    timer.dismiss();
    expect(mem.saved()?.endsAt).toBe(Date.now() + 60_000);

    vi.advanceTimersByTime(70_000);
    expect(timer.get().overtime).not.toBeNull();
    timer.begin(90);
    expect(mem.saved()).toEqual({ sessionId: 's1', endsAt: Date.now() + 90_000, total: 90 });
  });

  it('đóng màn (✕) rồi mở lại, hay StrictMode gắn hai lần: không quên, lấy lại từ chỗ nhớ', () => {
    const mem = memory();
    const first = open(mem);
    first.timer.begin(60);
    first.detach();
    vi.advanceTimersByTime(10_000);
    expect(mem.saved()).not.toBeNull();
    expect(open(mem).timer.get()).toEqual(counting(50));

    // StrictMode: gắn, dọn, gắn lại trên cùng một đồng hồ đang ở "Nghỉ quá" đã lấy lại.
    vi.advanceTimersByTime(80_000);
    const strict = open(mem);
    expect(strict.timer.get()).toEqual(overtime(30));
    strict.detach();
    expect(strict.timer.get()).toEqual(IDLE);
    strict.timer.attach();
    expect(strict.timer.get()).toEqual(overtime(30));
  });

  it('không có gì đã nhớ: mở màn không ghi gì vào bộ nhớ', () => {
    const mem = memory();
    open(mem);
    expect(mem.write).not.toHaveBeenCalled();
  });
});

describe('tiếng bíp hết giờ nghỉ (v0.17.4): ba tiếng, to hơn, sáng hơn, dưới 1 giây, không vỡ tiếng', () => {
  /** AudioContext giả: ghi lại mọi bộ dao động, mọi lệnh đặt mức to và lúc bắt đầu, dừng. */
  function fakeAudio() {
    const oscs: { type: string; hz: number; start: number; stop: number; gain: { at: number; v: number }[] }[] = [];
    const ctx = {
      currentTime: 10,
      destination: {},
      resume: vi.fn(() => Promise.resolve()),
      createGain() {
        const steps: { at: number; v: number }[] = [];
        const param = {
          setValueAtTime: (v: number, at: number) => steps.push({ at, v }),
          exponentialRampToValueAtTime: (v: number, at: number) => steps.push({ at, v }),
        };
        return { gain: param, steps, connect: () => undefined };
      },
      createOscillator() {
        const o = { type: 'sine', hz: 0, start: -1, stop: -1, gain: [] as { at: number; v: number }[] };
        oscs.push(o);
        return {
          set type(t: string) {
            o.type = t;
          },
          frequency: {
            set value(v: number) {
              o.hz = v;
            },
          },
          connect: (g: { steps: { at: number; v: number }[] }) => {
            o.gain = g.steps;
          },
          start: (t: number) => {
            o.start = t;
          },
          stop: (t: number) => {
            o.stop = t;
          },
        };
      },
    };
    return { ctx: ctx as unknown as AudioContext, oscs, resume: ctx.resume };
  }

  it('ba tiếng, cao hơn 880 Hz, sóng tam giác, mức to 0,6–0,8; tiếng cuối cao nhất', () => {
    const { ctx, oscs, resume } = fakeAudio();
    beep(ctx);
    expect(resume).toHaveBeenCalled();
    expect(oscs).toHaveLength(3);
    expect(BEEP_GAIN).toBeGreaterThanOrEqual(0.6);
    expect(BEEP_GAIN).toBeLessThanOrEqual(0.8);
    for (const o of oscs) {
      expect(o.type).toBe('triangle');
      expect(o.hz).toBeGreaterThan(880);
      expect(Math.max(...o.gain.map((g) => g.v))).toBe(BEEP_GAIN);
    }
    expect(oscs[2].hz).toBe(Math.max(...oscs.map((o) => o.hz)));
  });

  it('các tiếng không chồng nhau (mức to cộng lại không vượt 1), lên và tắt dần, xong trong dưới 1 giây', () => {
    const { ctx, oscs } = fakeAudio();
    beep(ctx);
    for (let i = 1; i < oscs.length; i++) expect(oscs[i].start).toBeGreaterThanOrEqual(oscs[i - 1].stop);
    expect(BEEP_GAIN).toBeLessThanOrEqual(1);
    expect(Math.max(...oscs.map((o) => o.stop)) - ctx.currentTime).toBeLessThan(1);
    for (const o of oscs) {
      // Bắt đầu và kết thúc gần như im lặng: không có tiếng lách cách.
      expect(o.gain[0]).toEqual({ at: o.start, v: 0.0001 });
      expect(o.gain[o.gain.length - 1].v).toBe(0.0001);
      expect(o.gain[o.gain.length - 1].at).toBeLessThanOrEqual(o.stop);
    }
    oscs.forEach((o, i) => expect(o.start - ctx.currentTime).toBeCloseTo(BEEPS[i].at, 9));
  });

  it('trình duyệt ném lỗi khi phát: nuốt lỗi, không làm hỏng đồng hồ', () => {
    const ctx = { currentTime: 0, resume: () => Promise.resolve(), createOscillator: () => { throw new Error('không có loa'); } } as unknown as AudioContext;
    expect(() => beep(ctx)).not.toThrow();
  });

  it('hết giờ: phát bíp một lần trên âm thanh đã tạo lúc tích hiệp, kèm rung 200 ms', () => {
    const { env } = fakeEnv();
    const audio = { resume: () => Promise.resolve(), close: () => Promise.resolve() } as unknown as AudioContext;
    const timer = createRestTimer({ ...env, makeAudio: () => audio });
    timer.attach();
    timer.begin(5);
    vi.advanceTimersByTime(5_000);
    expect(env.beep).toHaveBeenCalledTimes(1);
    expect(env.beep).toHaveBeenCalledWith(audio);
    expect(env.vibrate).toHaveBeenCalledWith(200);
    vi.advanceTimersByTime(30_000);
    expect(env.beep).toHaveBeenCalledTimes(1);
  });

  it('unlock: tạo và resume âm thanh trong cú chạm mà không đếm; begin sau đó (lưu xong) dùng lại đúng âm thanh đó', () => {
    const { env } = fakeEnv();
    const resume = vi.fn(() => Promise.resolve());
    const audio = { resume, close: () => Promise.resolve() } as unknown as AudioContext;
    const makeAudio = vi.fn(() => audio);
    const timer = createRestTimer({ ...env, makeAudio });
    timer.attach();
    timer.unlock();
    expect(makeAudio).toHaveBeenCalledTimes(1);
    expect(resume).toHaveBeenCalledTimes(1);
    expect(timer.get()).toEqual(IDLE);
    vi.advanceTimersByTime(60_000);
    expect(timer.get()).toEqual(IDLE);
    expect(env.beep).not.toHaveBeenCalled();
    timer.begin(5);
    expect(makeAudio).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5_000);
    expect(env.beep).toHaveBeenCalledWith(audio);
  });
});
