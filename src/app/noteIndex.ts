/**
 * Chỉ mục ghi chú dùng chung của app (v0.16, F2): một bản duy nhất, dựng lười ở lần đầu ô ghi chú được chọn, rồi tự cập
 * nhật theo luồng thay đổi của middleware ledgerSums. Phần dựng và đồng bộ (src/app/noteIndexStore.ts) cùng mã chỉ mục
 * nạp lười; file này (trong gói chính) chỉ giữ bản đang dùng và báo cho giao diện vẽ lại.
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import type { NoteIndex } from '../domain/noteIndex';

let current: NoteIndex | null = null;
let version = 0;
const subscribers = new Set<() => void>();

/** Gọi từ noteIndexStore: chỉ mục mới hoặc vừa đổi. */
export function publishNoteIndex(index: NoteIndex | null): void {
  current = index;
  version++;
  for (const s of [...subscribers]) s();
}

/** Ô ghi chú được chọn: dựng lần đầu; đã có thì so `rev` với DB, lệch (thẻ khác vừa ghi) thì dựng lại. */
export function ensureNoteIndex(): Promise<void> {
  return import('./noteIndexStore').then((m) => m.ensure(), (e) => console.error(e));
}

/** Chỉ mục đã dựng xong (null khi chưa có). */
export function readyNoteIndex(): NoteIndex | null {
  return current;
}

const noop = () => () => undefined;

/** Chỉ mục ghi chú khi `active` (ô ghi chú đang được chọn): null trong lúc dựng lần đầu. Vẽ lại mỗi khi chỉ mục đổi. */
export function useNoteIndex(active: boolean): NoteIndex | null {
  useEffect(() => {
    if (active) void ensureNoteIndex();
  }, [active]);
  const subscribe = useCallback((cb: () => void) => {
    subscribers.add(cb);
    return () => void subscribers.delete(cb);
  }, []);
  useSyncExternalStore(active ? subscribe : noop, () => version);
  return active ? current : null;
}
