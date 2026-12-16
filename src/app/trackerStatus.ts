/**
 * Ba dòng trạng thái của vòng nhỏ ở hàng đầu (D-129) trong localStorage: `orbit.status.finance`, `orbit.status.habits`,
 * `orbit.status.health`. Mỗi tracker ghi dòng của mình khi dữ liệu đổi (Tài chính ở Main, luôn chạy; Thói quen ở HabitShell;
 * Sức khỏe ở HealthShell), hàng đầu đọc cả ba. Nhờ vậy gói chính không nhập mã Thói quen, Sức khỏe để vẽ vòng của hai tracker đó.
 * Dòng của Thói quen, Sức khỏe còn thiếu cho hôm nay (mở app, sang ngày mới, vừa khôi phục) thì vỏ app tính lúc rảnh bằng gói
 * tải sau (./statusRefresh.ts, useStatusRefresh), để hai vòng đó có số mà không phải mở tracker.
 * Khóa không mang tiền tố `orbit.health.` (dữ liệu Sức khỏe cũ, M-32): đây là số tính lại được, không vào file sao lưu.
 * Trình duyệt chặn lưu trữ thì dòng chỉ sống trong bộ nhớ của lần mở này.
 */
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { browserStorage } from '../db/healthKeys';
import { encodeStatus, readStatus, type TrackerStatus } from '../domain/trackerStatus';
import type { TrackerId } from '../domain/types';

export const STATUS_KEYS: Record<TrackerId, string> = {
  finance: 'orbit.status.finance',
  habits: 'orbit.status.habits',
  health: 'orbit.status.health',
};

const IDS: readonly TrackerId[] = ['finance', 'habits', 'health'];

type Raw = Readonly<Record<TrackerId, string | null>>;

function readRaw(id: TrackerId): string | null {
  try {
    return browserStorage()?.getItem(STATUS_KEYS[id]) ?? null;
  } catch {
    return null;
  }
}

const readAll = (): Raw => ({ finance: readRaw('finance'), habits: readRaw('habits'), health: readRaw('health') });

let raw: Raw = readAll();
const listeners = new Set<() => void>();

function set(next: Raw): void {
  if (IDS.every((id) => next[id] === raw[id])) return;
  raw = next;
  listeners.forEach((l) => l());
}

if (typeof window !== 'undefined') {
  // Cửa sổ khác (hai thẻ, hay app đã cài và thẻ trình duyệt) ghi dòng của nó: cửa sổ này vẽ lại theo.
  window.addEventListener('storage', (e) => {
    if (e.key === null || IDS.some((id) => STATUS_KEYS[id] === e.key)) set(readAll());
  });
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

const snapshot = () => raw;

/** Ghi dòng của một tracker (trùng thì thôi). */
export function writeTrackerStatus(id: TrackerId, status: TrackerStatus): void {
  writeRaw(id, encodeStatus(status));
}

function writeRaw(id: TrackerId, value: string): void {
  if (raw[id] === value) return;
  try {
    browserStorage()?.setItem(STATUS_KEYS[id], value);
  } catch {
    /* bộ nhớ đầy, chế độ riêng tư: giữ trong bộ nhớ của lần mở này */
  }
  set({ ...raw, [id]: value });
}

/** Số lần bỏ dòng (clearTrackerStatuses): lượt tính lúc rảnh bắt đầu trước lần bỏ thì không ghi số của dữ liệu cũ. */
let epoch = 0;

/**
 * Lượt tính lúc rảnh ghi dòng của `id`: chỉ khi dòng của ngày đó vẫn còn thiếu và không có lần bỏ dòng nào từ lúc bắt đầu tính
 * (`since` = statusEpoch() lúc bắt đầu). Tracker đã tự ghi trong lúc chờ thì giữ dòng của tracker: nó đọc dữ liệu mới hơn.
 */
export function fillTrackerStatus(id: TrackerId, status: TrackerStatus, since: number): boolean {
  if (since !== epoch || trackerStatusOf(id, status.day) !== null) return false;
  writeRaw(id, encodeStatus(status));
  return true;
}

export const statusEpoch = (): number => epoch;

/**
 * Bỏ cả ba dòng (Xóa toàn bộ dữ liệu, khôi phục file sao lưu): số cũ không còn đúng với dữ liệu mới. Tracker đang chạy ghi lại
 * dòng của nó ngay (useTrackerStatusWriter); Thói quen, Sức khỏe đang đóng thì useStatusRefresh tính lại lúc rảnh.
 */
export function clearTrackerStatuses(): void {
  epoch++;
  for (const id of IDS) {
    try {
      browserStorage()?.removeItem(STATUS_KEYS[id]);
    } catch {
      /* như trên */
    }
  }
  set({ finance: null, habits: null, health: null });
}

/** Dòng của `id` cho ngày `today` (null: thiếu, hay của ngày khác), đọc ngay không qua React. */
export function trackerStatusOf(id: TrackerId, today: string): TrackerStatus | null {
  return readStatus(raw[id], today);
}

/** Dòng của hôm nay của ba tracker; dòng của ngày khác là null (vòng trống, không chấm báo). */
export function useTrackerStatuses(today: string): Record<TrackerId, TrackerStatus | null> {
  const r = useSyncExternalStore(subscribe, snapshot, snapshot);
  return useMemo(() => ({ finance: readStatus(r.finance, today), habits: readStatus(r.habits, today), health: readStatus(r.health, today) }), [r, today]);
}

/**
 * Ghi dòng của tracker `id` mỗi khi nó đổi; `status` null là chưa tải xong (không ghi). Dòng vừa bị bỏ (clearTrackerStatuses)
 * thì ghi lại ngay. Dòng do cửa sổ khác ghi khác dòng ở đây thì không ghi đè ngay, để hai cửa sổ không giành nhau.
 */
export function useTrackerStatusWriter(id: TrackerId, status: TrackerStatus | null): void {
  const r = useSyncExternalStore(subscribe, snapshot, snapshot);
  const value = status ? encodeStatus(status) : null;
  const missing = r[id] === null;
  useEffect(() => {
    if (value !== null) writeRaw(id, value);
  }, [id, value, missing]);
}

/** Chạy `run` lúc trình duyệt rảnh (Safari chưa có requestIdleCallback: đợi 1,5 giây). Trả hàm hủy. */
function whenIdle(run: () => void): () => void {
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(run, { timeout: 3000 });
    return () => cancelIdleCallback(id);
  }
  const id = window.setTimeout(run, 1500);
  return () => window.clearTimeout(id);
}

/**
 * Vòng Thói quen, Sức khỏe không trống chỉ vì chưa mở tracker đó hôm nay (D-129): dòng của hôm nay còn thiếu (mở app, sang ngày
 * mới hay mở lại app vào ngày mới, vừa bỏ dòng) thì lúc rảnh tải gói ./statusRefresh.ts và tính từ IndexedDB bằng đúng hàm của
 * tracker. Gói chính chỉ có phần hẹn giờ này. Tính hỏng (IndexedDB lỗi) thì thôi: vòng trống, lần sau thử lại.
 */
export function useStatusRefresh(today: string): void {
  const r = useSyncExternalStore(subscribe, snapshot, snapshot);
  const habits = readStatus(r.habits, today) === null;
  const health = readStatus(r.health, today) === null;
  useEffect(() => {
    if (!habits && !health) return;
    return whenIdle(() => {
      const since = epoch;
      void import('./statusRefresh')
        .then((m) => m.refreshStatuses(today, { habits, health }, since))
        .catch((e: unknown) => console.error('Orbit: chưa tính được vòng nhỏ của tracker đang đóng', e));
    });
  }, [today, habits, health]);
}
