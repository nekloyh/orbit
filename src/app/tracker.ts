/**
 * Tracker đang mở (H-01) cho cả app. Tài chính và Thói quen lưu trong cài đặt (`settings.activeTracker`, có trong file sao lưu).
 * Sức khỏe (D-120) là bản thử trên máy phụ: lược đồ và file sao lưu chưa nhận giá trị 'health' (src/db/backup.ts chỉ nhận
 * 'finance' | 'habits', và máy phụ không sửa file đó), nên lưu 'health' vào cài đặt sẽ làm file sao lưu không khôi phục được.
 * Vì vậy lựa chọn Sức khỏe là một cờ ở localStorage, đè lên cài đặt; chọn tracker khác thì xóa cờ.
 * Khi máy chính thêm 'health' vào lược đồ: chuyển cờ vào `settings.activeTracker` và bỏ cờ này.
 * File này nằm trong gói chính nên chỉ chứa cờ, không nhập gì của tính năng Sức khỏe.
 */
import { useSyncExternalStore } from 'react';
import { setActiveTracker } from '../db/repo';
import type { Settings, TrackerId } from '../domain/types';
import { useSettings } from './hooks';

const KEY = 'orbit.tracker.health';

export const TRACKER_NAMES: Record<TrackerId, string> = { finance: 'Tài chính', habits: 'Thói quen', health: 'Sức khỏe' };

const listeners = new Set<() => void>();

function readFlag(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

let health = typeof window === 'undefined' ? false : readFlag();

function setFlag(on: boolean): void {
  // Ném lỗi nếu trình duyệt chặn lưu trữ: nơi gọi (bảng Chọn tracker) báo "Chưa lưu được" và giữ nguyên tracker cũ.
  if (on) localStorage.setItem(KEY, '1');
  else localStorage.removeItem(KEY);
  if (health !== on) {
    health = on;
    listeners.forEach((l) => l());
  }
}

if (typeof window !== 'undefined') {
  // Cửa sổ khác đổi tracker: cửa sổ này đổi theo, như cài đặt (Dexie liveQuery) vẫn làm.
  window.addEventListener('storage', (e) => {
    if (e.key !== null && e.key !== KEY) return;
    const on = readFlag();
    if (on === health) return;
    health = on;
    listeners.forEach((l) => l());
  });
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Đang chọn Sức khỏe (đọc ngoài React, ví dụ trong tác vụ khi mở app). */
export function healthChosen(): boolean {
  return health;
}

export function useHealthChosen(): boolean {
  return useSyncExternalStore(subscribe, healthChosen, healthChosen);
}

/** Tracker đang mở theo cài đặt và cờ Sức khỏe. */
export function activeTrackerOf(settings: Pick<Settings, 'activeTracker'> | undefined, healthOn = health): TrackerId {
  return healthOn ? 'health' : (settings?.activeTracker ?? 'finance');
}

export function useActiveTracker(): TrackerId {
  const settings = useSettings();
  return activeTrackerOf(settings, useHealthChosen());
}

/** Bỏ cờ Sức khỏe, về tracker trong cài đặt (Xóa toàn bộ dữ liệu). Không ném: trình duyệt chặn lưu trữ thì cờ cũng không có. */
export function leaveHealth(): void {
  try {
    setFlag(false);
  } catch {
    /* không đọc ghi được localStorage thì cờ không tồn tại */
  }
}

/** Đổi tracker. Sang tracker lưu trong cài đặt: ghi cài đặt trước rồi mới bỏ cờ, để không thoáng hiện tracker cũ. */
export async function chooseTracker(id: TrackerId): Promise<void> {
  if (id === 'health') {
    setFlag(true);
    return;
  }
  await setActiveTracker(id);
  setFlag(false);
}
