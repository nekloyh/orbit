/**
 * Tracker đang mở (H-01) cho cả app, lưu trong cài đặt (`settings.activeTracker`, có trong file sao lưu).
 * v0.17.0 – v0.17.4 lưu lựa chọn Sức khỏe bằng một cờ ở localStorage (`orbit.tracker.health`, đè lên cài đặt) vì file sao lưu
 * chưa nhận 'health'. Từ v0.17.5 (M-32): cờ cũ còn thì vẫn là Sức khỏe; mở app thì chuyển cờ vào cài đặt
 * (promoteLegacyHealthFlag) rồi bỏ cờ. Chọn tracker luôn ghi cài đặt và bỏ cờ.
 * File này nằm trong gói chính nên không nhập gì của tính năng Sức khỏe.
 */
import { createContext, useContext, useSyncExternalStore } from 'react';
import { browserStorage, type StorageLike } from '../db/healthKeys';
import { setActiveTracker } from '../db/repo';
import type { Settings, TrackerId } from '../domain/types';
import { useSettings } from './hooks';

/** Cờ của v0.17.0 – v0.17.4. */
export const LEGACY_HEALTH_FLAG = 'orbit.tracker.health';

export const TRACKER_NAMES: Record<TrackerId, string> = { finance: 'Tài chính', habits: 'Thói quen', health: 'Sức khỏe' };

const listeners = new Set<() => void>();

function readFlag(storage: StorageLike | null): boolean {
  try {
    return storage?.getItem(LEGACY_HEALTH_FLAG) === '1';
  } catch {
    return false;
  }
}

let flag = readFlag(browserStorage());

function setFlagState(on: boolean): void {
  if (flag === on) return;
  flag = on;
  listeners.forEach((l) => l());
}

/** Bỏ cờ cũ. Không ném: trình duyệt chặn lưu trữ thì cờ cũng không đọc được; trong lần mở này cờ coi như đã bỏ. */
function dropFlag(storage: StorageLike | null): void {
  try {
    storage?.removeItem(LEGACY_HEALTH_FLAG);
  } catch {
    /* không xóa được: lần mở sau promoteLegacyHealthFlag ghi lại 'health' vào cài đặt, không mất lựa chọn nào */
  }
  setFlagState(false);
}

if (typeof window !== 'undefined') {
  // Cửa sổ khác (bản cũ) đổi cờ: cửa sổ này đổi theo. Lựa chọn trong cài đặt thì đi theo Dexie liveQuery như mọi cài đặt.
  window.addEventListener('storage', (e) => {
    if (e.key !== null && e.key !== LEGACY_HEALTH_FLAG) return;
    setFlagState(readFlag(browserStorage()));
  });
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

const flagNow = () => flag;

/** Cờ Sức khỏe cũ còn trên máy (chưa chuyển vào cài đặt). */
export function useLegacyHealthFlag(): boolean {
  return useSyncExternalStore(subscribe, flagNow, flagNow);
}

/** Tracker đang mở: cờ cũ còn thì Sức khỏe, không thì theo cài đặt. */
export function activeTrackerOf(settings: Pick<Settings, 'activeTracker'> | undefined, legacyFlag = flag): TrackerId {
  return legacyFlag ? 'health' : (settings?.activeTracker ?? 'finance');
}

export function useActiveTracker(): TrackerId {
  const settings = useSettings();
  return activeTrackerOf(settings, useLegacyHealthFlag());
}

/** Tracker của vỏ đang dựng, Main đặt từ cài đặt đã đọc xong (D-129). */
export const ShellTracker = createContext<TrackerId | null>(null);

/**
 * Tracker mà màn đang vẽ thuộc về. Trong vỏ app thì biết ngay từ lần vẽ đầu; useActiveTracker mới gắn thì chưa đọc xong cài
 * đặt, vẽ tạm là Tài chính (hàng đầu của Thói quen sẽ nháy núm ở vòng Tài chính mỗi lần đổi tab, và lỡ lượt hiện tên).
 */
export function useShellTracker(): TrackerId {
  const fromSettings = useActiveTracker();
  return useContext(ShellTracker) ?? fromSettings;
}

/** Đang mở tracker Sức khỏe. */
export function useHealthChosen(): boolean {
  return useActiveTracker() === 'health';
}

/**
 * Chuyển cờ cũ vào cài đặt (gọi sau ensureSeed): ghi cài đặt trước, rồi mới bỏ cờ, để không lúc nào mất lựa chọn. Không ném:
 * ghi cài đặt hỏng thì giữ cờ (vẫn là Sức khỏe), lần mở sau thử lại.
 */
export async function promoteLegacyHealthFlag(storage: StorageLike | null = browserStorage()): Promise<void> {
  if (!readFlag(storage)) return;
  try {
    await setActiveTracker('health');
  } catch (e) {
    console.error('Orbit: chưa chuyển được lựa chọn Sức khỏe vào cài đặt', e);
    return;
  }
  dropFlag(storage);
}

/** Bỏ cờ Sức khỏe cũ (Xóa toàn bộ dữ liệu: cài đặt cũng bị xóa nên về Tài chính). */
export function leaveHealth(storage: StorageLike | null = browserStorage()): void {
  dropFlag(storage);
}

/** Thời gian tên tracker vừa mở hiện cạnh ba vòng nhỏ (D-129). */
export const SWITCH_NAME_MS = 1200;

/**
 * Lần đổi tracker bằng vòng nhỏ đang chờ hiện tên. `until` bắt đầu đếm khi hàng đầu của tracker mới vẽ lần đầu (gói Thói quen,
 * Sức khỏe có thể tải mất một lúc), không phải lúc chạm.
 */
let pendingName: { to: TrackerId; until: number | null } | null = null;

/** Chạm vòng nhỏ của tracker `to`: hàng đầu của tracker đó hiện tên nó. */
export function markTrackerSwitch(to: TrackerId | null): void {
  pendingName = to ? { to, until: null } : null;
}

/**
 * Hàng đầu của tracker `id` hỏi còn hiện tên bao lâu (ms, 0 là không hiện). Lần hỏi đầu sau markTrackerSwitch bắt đầu đếm;
 * hỏi lại (đổi tab trong lúc tên còn hiện, StrictMode vẽ hai lần) trả phần còn lại.
 */
export function trackerNameLeft(id: TrackerId, now = Date.now()): number {
  if (!pendingName || pendingName.to !== id) return 0;
  pendingName.until ??= now + SWITCH_NAME_MS;
  const left = pendingName.until - now;
  if (left <= 0) pendingName = null;
  return Math.max(0, left);
}

/** Tên của tracker `id` đã tan: bỏ dấu, các hàng đầu vẽ sau đó (đổi tab) không hiện lại, kể cả khi đồng hồ đứng (test). */
export function endTrackerName(id: TrackerId): void {
  if (pendingName?.to === id) pendingName = null;
}

/** Đổi tracker: ghi cài đặt (hỏng thì ném, nơi gọi báo "Chưa lưu được" và giữ tracker cũ), rồi bỏ cờ cũ nếu còn. */
export async function chooseTracker(id: TrackerId, storage: StorageLike | null = browserStorage()): Promise<void> {
  await setActiveTracker(id);
  dropFlag(storage);
}
