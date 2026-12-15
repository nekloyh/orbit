/**
 * Đồng hồ nghỉ giữa hiệp. Lưu GIỜ KẾT THÚC (mốc thời gian), không lưu số giây còn lại: màn tắt, tab ngủ hay vẽ lại cũng không làm
 * đồng hồ lệch; quay lại màn thì kiểm ngay. Hết giờ: ba tiếng bíp dưới 1 giây (WebAudio, tạo ngay trong cú chạm ✓ để qua luật tự phát của
 * trình duyệt), rung 200 ms, dải "Hết giờ nghỉ" 3 giây, rồi lặng thành viên "Nghỉ quá 0:12" đếm giờ nghỉ quá tới khi người dùng
 * tích hiệp (begin), sang bài (dismiss) hay chạm để ẩn. Mọi bước âm thanh nằm trong try/catch.
 *
 * Đồng hồ là một kho nhỏ ngoài React (createRestTimer): kiểm giờ 4 lần mỗi giây nhưng chỉ báo khi số giây hiện ra đổi, và chỉ
 * viên nghỉ (RestPill, qua useRestState) nghe kho. Màn Đang tập giữ đồng hồ (useRestTimer) mà không vẽ lại theo từng nhịp.
 *
 * Tải lại trang không mất giờ nghỉ (M-34): iOS hay tắt app web đang chạy nền (chuyển sang nghe nhạc lúc nghỉ). Lần nghỉ đang
 * chạy được nhớ ở `orbit.healthRest` (`{ sessionId, endsAt, total }`, ngoài kho Sức khỏe, không vào file xuất, Xóa toàn bộ dữ
 * liệu thì xóa). Màn Đang tập mở lại cho đúng buổi đó: còn giờ thì đếm tiếp; đã hết dưới 10 phút thì vào thẳng viên "Nghỉ quá"
 * (không nháy, không bíp, không đọc: người dùng đang không nhìn); lâu hơn thì quên. Quên khi ẩn lời báo, Bỏ qua, xong hay bỏ
 * buổi; tích hiệp mới thì ghi đè.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { UI_KEYS } from '../store';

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

/**
 * Ba tiếng bíp báo hết giờ nghỉ (v0.17.4): `at` giây tính từ lúc phát, dài `dur` giây, tần số `hz`. Hai tiếng 1.320 Hz rồi một
 * tiếng 1.760 Hz dài hơn, như "sẵn sàng, đi". Cao hơn 880 Hz cũ và dùng sóng tam giác (thêm họa âm lẻ nhỏ) nên sáng hơn, nghe rõ
 * hơn giữa nhạc phòng tập vốn nặng âm trầm. Các tiếng không chồng nhau, nên mức to nhất là `BEEP_GAIN`, không vượt 1 (không vỡ
 * tiếng). Tổng cộng dưới 1 giây.
 */
export const BEEPS = [
  { at: 0, dur: 0.16, hz: 1320 },
  { at: 0.24, dur: 0.16, hz: 1320 },
  { at: 0.48, dur: 0.3, hz: 1760 },
] as const;
/** Mức to của mỗi tiếng (cũ 0,25). Sóng tam giác của Web Audio có đỉnh 1, nên đỉnh tín hiệu là 0,7. */
export const BEEP_GAIN = 0.7;
/** Lên tiếng trong 10 ms, tắt dần trong 60 ms cuối: không có tiếng lách cách ở đầu và cuối mỗi tiếng bíp. */
const BEEP_ATTACK = 0.01;
const BEEP_RELEASE = 0.06;

/**
 * Phát ba tiếng bíp. Chỉ dùng Web Audio thường như trước, không đụng `navigator.audioSession`: không xin quyền phát riêng nên
 * không làm dừng nhạc người dùng đang nghe.
 */
export function beep(ctx: AudioContext): void {
  try {
    void ctx.resume();
    const t0 = ctx.currentTime;
    for (const { at, dur, hz } of BEEPS) {
      const start = t0 + at;
      const end = start + dur;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(BEEP_GAIN, start + BEEP_ATTACK);
      gain.gain.setValueAtTime(BEEP_GAIN, end - BEEP_RELEASE);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(end + 0.02);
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
  /** Bắt đầu đếm `sec` giây. Gọi trong cú chạm ✓ để mở khóa âm thanh, hoặc gọi `unlock` trong cú chạm rồi `begin` sau. */
  begin: (sec: number) => void;
  /**
   * Chỉ mở khóa âm thanh (tạo và resume AudioContext), không đếm. Gọi trong cú chạm ✓ khi phải chờ lưu xong mới biết có đếm
   * hay không: iOS chỉ cho phát tiếng từ AudioContext được resume ngay trong cú chạm.
   */
  unlock: () => void;
  /**
   * Cộng (hay trừ, số âm) vào lần nghỉ đang chạy: −15, +15 trên viên nghỉ. Trừ quá giờ thì hết giờ ngay (dải, rung). Không đếm
   * thì không làm gì.
   */
  add: (sec: number) => void;
  /**
   * Đổi độ dài của lần nghỉ đang chạy thành `sec` giây, tính từ lúc bắt đầu nghỉ (bảng Giờ nghỉ: số mới áp ngay). Đã nghỉ quá
   * `sec` thì hết giờ ngay. Không đếm thì không làm gì.
   */
  retarget: (sec: number) => void;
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

/** Lần nghỉ đang chạy, nhớ qua lần tải lại trang. `total`: số giây của lần nghỉ (kể cả −15, +15), để nhận ra số hỏng. */
export interface SavedRest {
  sessionId: string;
  endsAt: number;
  total: number;
}

/** Nơi nhớ lần nghỉ; test thay bằng bản giả. `read` trả thứ đã ghi (chưa kiểm), `write(null)` là quên. */
export interface RestMemory {
  read: () => unknown;
  write: (rest: SavedRest | null) => void;
}

/** Hết giờ đã lâu hơn chừng này lúc mở lại màn thì quên luôn, không hiện "Nghỉ quá". */
export const RESTORE_OVERTIME_MS = 10 * 60_000;
/** Lần nghỉ dài nhất chấp nhận khi đọc lại (lịch cho nghỉ tới 600 giây): số lớn hơn là dữ liệu hỏng. */
const MAX_SAVED_REST_SEC = 3600;

/**
 * Lần nghỉ đã nhớ còn dùng được cho buổi `sessionId` lúc `now` không: `count` (còn giờ, đếm tiếp tới `endsAt`), `over` (đã hết
 * dưới 10 phút: vào thẳng "Nghỉ quá") hay null (khác buổi, hỏng, hết quá lâu, hay còn nhiều giờ hơn chính lần nghỉ đó: giờ máy
 * bị chỉnh lùi). Thuần, không đọc giờ hay bộ nhớ.
 */
export function restoreRest(saved: unknown, sessionId: string, now: number): { kind: 'count' | 'over'; rest: SavedRest } | null {
  if (typeof saved !== 'object' || saved === null) return null;
  const { sessionId: id, endsAt, total } = saved as Record<string, unknown>;
  if (id !== sessionId || typeof endsAt !== 'number' || !Number.isFinite(endsAt) || typeof total !== 'number' || !Number.isFinite(total) || total <= 0 || total > MAX_SAVED_REST_SEC) return null;
  const rest: SavedRest = { sessionId, endsAt, total };
  if (now < endsAt) return endsAt - now <= total * 1000 ? { kind: 'count', rest } : null;
  return now - endsAt < RESTORE_OVERTIME_MS ? { kind: 'over', rest } : null;
}

/** Nhớ ở localStorage (`UI_KEYS.rest`). Trình duyệt chặn lưu trữ thì thôi: đồng hồ vẫn chạy trong lần mở này. */
export const localRestMemory: RestMemory = {
  read() {
    try {
      const raw = localStorage.getItem(UI_KEYS.rest);
      return raw === null ? null : (JSON.parse(raw) as unknown);
    } catch {
      return null;
    }
  },
  write(rest) {
    try {
      if (rest) localStorage.setItem(UI_KEYS.rest, JSON.stringify(rest));
      else localStorage.removeItem(UI_KEYS.rest);
    } catch {
      /* bị chặn hay đầy: không nhớ được qua lần tải lại, vậy thôi */
    }
  },
};

/** Đồng hồ nhớ lần nghỉ của một buổi: `memory` là nơi nhớ, `sessionId` là buổi đang mở. */
export interface RestPersist {
  sessionId: string;
  memory: RestMemory;
}

export function createRestTimer(env: RestEnv = { makeAudio, beep, vibrate, onVisible }, persist?: RestPersist): RestTimer {
  let endAt: number | null = null;
  /** Số giây của lần nghỉ đang đếm (kể cả −15, +15), để ghi nhớ và để đổi độ dài (`retarget`) tính từ lúc bắt đầu nghỉ. */
  let total = 0;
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
  const remember = () => {
    if (persist && endAt !== null) persist.memory.write({ sessionId: persist.sessionId, endsAt: endAt, total });
  };
  const forget = () => persist?.memory.write(null);
  /**
   * Màn vừa mở mà không có gì đang đếm hay đang báo: lấy lại lần nghỉ đã nhớ của buổi này (tải lại trang, mở lại màn). Đã hết
   * giờ thì vào thẳng "Nghỉ quá": `calmAt` 0 nên không có dải, không bíp, không rung, vùng đọc không nhận chữ.
   */
  const restore = () => {
    if (!persist || endAt !== null || endedAt !== null) return;
    const saved = persist.memory.read();
    if (saved === null || saved === undefined) return;
    const r = restoreRest(saved, persist.sessionId, Date.now());
    if (!r) {
      forget();
      return;
    }
    if (r.kind === 'count') {
      endAt = r.rest.endsAt;
      total = r.rest.total;
      // Bíp lúc hết giờ cần âm thanh tạo sau một cú chạm; Chrome cho dùng nếu trang đã được chạm (Tiếp tục buổi), iOS thì
      // không phát được và còn rung, dải chữ.
      if (!audio) audio = env.makeAudio();
    } else {
      endedAt = r.rest.endsAt;
      calmAt = 0;
    }
    check();
    startTicking();
  };

  const unlock = () => {
    if (!audio) audio = env.makeAudio();
    try {
      void audio?.resume();
    } catch {
      /* bỏ qua */
    }
  };

  return {
    unlock,
    begin(sec) {
      unlock();
      clearEnded();
      total = Math.max(1, sec);
      endAt = Date.now() + total * 1000;
      remember();
      check();
      startTicking();
    },
    add(sec) {
      if (endAt === null) return;
      endAt += sec * 1000;
      // `total` không xuống dưới 1 giây: bộ đọc lại (restoreRest) coi lần nghỉ 0 giây là số hỏng.
      total = Math.max(1, total + sec);
      remember();
      check();
    },
    retarget(sec) {
      if (endAt === null) return;
      const startedAt = endAt - total * 1000;
      total = Math.max(1, sec);
      endAt = startedAt + total * 1000;
      remember();
      check();
    },
    skip() {
      endAt = null;
      clearEnded();
      stopTicking();
      forget();
      set(IDLE);
    },
    dismiss() {
      if (endAt !== null || endedAt === null) return;
      clearEnded();
      stopTicking();
      forget();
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
      } else restore();
      // Màn đóng không quên lần nghỉ: đóng bằng ✕ rồi mở lại (hay StrictMode gắn hai lần) thì lấy lại từ chỗ nhớ.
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

/**
 * Đồng hồ nghỉ của màn Đang tập cho buổi `sessionId`: một đối tượng cố định suốt đời màn, gọi begin/add/skip không làm màn vẽ
 * lại. Lần nghỉ nhớ ở localStorage; buổi khác mở màn thì lần nghỉ cũ bị quên.
 */
export function useRestTimer(sessionId: string): RestTimer {
  const [timer] = useState(() => createRestTimer(undefined, { sessionId, memory: localRestMemory }));
  useEffect(() => timer.attach(), [timer]);
  return timer;
}

/** Trạng thái để vẽ (số giây, "Hết giờ nghỉ", "Nghỉ quá"): chỉ thành phần gọi hook này vẽ lại theo nhịp. */
export function useRestState(timer: RestTimer): RestState {
  return useSyncExternalStore(timer.subscribe, timer.get, timer.get);
}
