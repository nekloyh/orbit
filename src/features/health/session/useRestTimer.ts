/**
 * Đồng hồ nghỉ giữa hiệp. Lưu GIỜ KẾT THÚC (mốc thời gian), không lưu số giây còn lại: màn tắt, tab ngủ hay vẽ lại cũng không làm
 * đồng hồ lệch; quay lại màn thì kiểm ngay. Hết giờ: bíp ngắn (WebAudio, tạo ngay trong cú chạm ✓ để qua luật tự phát của
 * trình duyệt), rung 200 ms, dải "Hết giờ nghỉ" 3 giây, rồi lặng thành viên "Nghỉ quá 0:12" đếm giờ nghỉ quá tới khi người dùng
 * tích hiệp (begin), sang bài (dismiss) hay chạm để ẩn. Mọi bước âm thanh nằm trong try/catch.
 *
 * Đồng hồ là một kho nhỏ ngoài React (createRestTimer): kiểm giờ 4 lần mỗi giây nhưng chỉ báo khi số giây hiện ra đổi, và chỉ
 * viên nghỉ (RestPill, qua useRestState) nghe kho. Màn Đang tập giữ đồng hồ (useRestTimer) mà không vẽ lại theo từng nhịp.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';

type AudioCtor = typeof AudioContext;

function makeAudio(): AudioContext | null {
  try {
    const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
    const Ctor = w.AudioContext ?? w.webkitAudioContext;
    return Ctor ? new Ctor() : null;
  } catch {
    return null;
  }
}

/** Hai tiếng bíp 880 Hz, mỗi tiếng 0,18 giây. */
function beep(ctx: AudioContext): void {
  try {
    void ctx.resume();
    const t0 = ctx.currentTime;
    for (const off of [0, 0.25]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, t0 + off);
      gain.gain.exponentialRampToValueAtTime(0.25, t0 + off + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + off + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0 + off);
      osc.stop(t0 + off + 0.2);
    }
  } catch {
    /* không phát được thì thôi: còn rung và chữ */
  }
}

function vibrate(ms: number): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* máy không rung được */
  }
}

/** Gọi `fn` mỗi khi màn hiện lại (mở khóa máy, quay lại app). */
function onVisible(fn: () => void): () => void {
  if (typeof document === 'undefined') return () => undefined;
  const h = () => document.visibilityState === 'visible' && fn();
  document.addEventListener('visibilitychange', h);
  return () => document.removeEventListener('visibilitychange', h);
}

export interface RestState {
  /** Số giây còn lại (làm tròn lên), null khi không đếm. */
  remaining: number | null;
  /** Vừa hết giờ: dải "Hết giờ nghỉ" trong 3 giây. */
  over: boolean;
  /** Sau dải: số giây đã nghỉ quá giờ (làm tròn xuống, tính từ giờ kết thúc), null khi không hiện. */
  overtime: number | null;
}

export interface RestTimer {
  /** Bắt đầu đếm `sec` giây. Gọi trong cú chạm ✓ để mở khóa âm thanh. */
  begin: (sec: number) => void;
  add: (sec: number) => void;
  /** Dừng hẳn: thôi đếm, thôi báo hết giờ. */
  skip: () => void;
  /** Ẩn lời báo hết giờ (dải hay viên "Nghỉ quá"); đang đếm thì không làm gì. Gọi khi sang bài. */
  dismiss: () => void;
  /** Cho useSyncExternalStore: chỉ báo khi số giây hiện ra, `over` hoặc số giây nghỉ quá đổi. */
  subscribe: (fn: () => void) => () => void;
  get: () => RestState;
  /** Màn mở: chạy lại nhịp kiểm nếu đang đếm. Trả hàm gọi lúc màn đóng: dừng nhịp, hẹn giờ, đóng âm thanh. */
  attach: () => () => void;
}

/** Thứ đồng hồ cần từ trình duyệt; test thay bằng bản giả. */
export interface RestEnv {
  makeAudio: () => AudioContext | null;
  beep: (ctx: AudioContext) => void;
  vibrate: (ms: number) => void;
  onVisible: (fn: () => void) => () => void;
}

const IDLE: RestState = { remaining: null, over: false, overtime: null };
const TICK_MS = 250;
/** Dải "Hết giờ nghỉ" (nhấp nháy 3 lần) dài bấy nhiêu, rồi thành viên "Nghỉ quá". */
const OVER_MS = 3000;

export function createRestTimer(env: RestEnv = { makeAudio, beep, vibrate, onVisible }): RestTimer {
  let endAt: number | null = null;
  /** Giờ kết thúc của lần nghỉ vừa hết, còn giữ khi đang báo hết giờ (dải hay "Nghỉ quá"); null khi không báo. */
  let endedAt: number | null = null;
  /** Lúc dải "Hết giờ nghỉ" lặng thành "Nghỉ quá" (tính từ lúc app thấy hết giờ, kể cả khi màn vừa mở khóa). */
  let calmAt = 0;
  let state = IDLE;
  let tick: ReturnType<typeof setInterval> | undefined;
  let calm: ReturnType<typeof setTimeout> | undefined;
  let offVisible: (() => void) | null = null;
  let audio: AudioContext | null = null;
  const listeners = new Set<() => void>();

  const set = (next: RestState) => {
    if (next.remaining === state.remaining && next.over === state.over && next.overtime === state.overtime) return;
    state = next;
    for (const fn of listeners) fn();
  };
  const stopTicking = () => {
    if (tick !== undefined) clearInterval(tick);
    tick = undefined;
    offVisible?.();
    offVisible = null;
  };
  const stopCalm = () => {
    if (calm !== undefined) clearTimeout(calm);
    calm = undefined;
  };
  /** Thôi báo hết giờ: không đổi đồng hồ đang đếm (nếu có). */
  const clearEnded = () => {
    endedAt = null;
    stopCalm();
  };
  const check = () => {
    const t = Date.now();
    if (endAt !== null) {
      if (t < endAt) {
        set({ remaining: Math.ceil((endAt - t) / 1000), over: false, overtime: null });
        return;
      }
      endedAt = endAt;
      endAt = null;
      calmAt = t + OVER_MS;
      set({ remaining: null, over: true, overtime: null });
      if (audio) env.beep(audio);
      env.vibrate(200);
      stopCalm();
      calm = setTimeout(() => {
        calm = undefined;
        check();
      }, OVER_MS);
      return;
    }
    if (endedAt === null) return;
    if (t < calmAt) set({ remaining: null, over: true, overtime: null });
    else set({ remaining: null, over: false, overtime: Math.max(0, Math.floor((t - endedAt) / 1000)) });
  };
  const startTicking = () => {
    if (tick === undefined) tick = setInterval(check, TICK_MS);
    if (!offVisible) offVisible = env.onVisible(check);
  };

  return {
    begin(sec) {
      if (!audio) audio = env.makeAudio();
      try {
        void audio?.resume();
      } catch {
        /* bỏ qua */
      }
      clearEnded();
      endAt = Date.now() + Math.max(1, sec) * 1000;
      check();
      startTicking();
    },
    add(sec) {
      if (endAt === null) return;
      endAt += sec * 1000;
      check();
    },
    skip() {
      endAt = null;
      clearEnded();
      stopTicking();
      set(IDLE);
    },
    dismiss() {
      if (endAt !== null || endedAt === null) return;
      clearEnded();
      stopTicking();
      set(IDLE);
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    get: () => state,
    attach() {
      if (endAt !== null) {
        check();
        startTicking();
      }
      return () => {
        stopTicking();
        clearEnded();
        if (state.over || state.overtime !== null) set(IDLE);
        void audio?.close().catch(() => undefined);
        audio = null;
      };
    },
  };
}

/** Đồng hồ nghỉ của màn Đang tập: một đối tượng cố định suốt đời màn, gọi begin/add/skip không làm màn vẽ lại. */
export function useRestTimer(): RestTimer {
  const [timer] = useState(() => createRestTimer());
  useEffect(() => timer.attach(), [timer]);
  return timer;
}

/** Trạng thái để vẽ (số giây, "Hết giờ nghỉ", "Nghỉ quá"): chỉ thành phần gọi hook này vẽ lại theo nhịp. */
export function useRestState(timer: RestTimer): RestState {
  return useSyncExternalStore(timer.subscribe, timer.get, timer.get);
}
