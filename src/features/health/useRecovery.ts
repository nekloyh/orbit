/**
 * % hồi phục cho Tiến bộ và Hôm nay (D-130): một lần tính từ nhật ký, không lưu gì. Giờ hiện tại lấy lúc màn mở và mỗi lần app
 * quay lại từ nền; không có đồng hồ chạy (số hồi chậm, vài phút không đổi bậc 5%, và tượng chỉ vẽ lại khi có thay đổi).
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { recoveryOf, type Recovery } from '../../domain/health/recovery';
import type { HealthState } from './store';

/** Giờ máy (ms) lúc màn mở, cập nhật khi app hiện lại. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const on = () => {
      if (document.visibilityState === 'visible') setNow(Date.now());
    };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  return now;
}

export function useRecovery(health: HealthState, now: number): Recovery {
  const plans = health.liveScope.plans ?? health.plans;
  return useMemo(() => recoveryOf(health.history, plans, now), [health.history, plans, now]);
}

const REDUCE = '(prefers-reduced-motion: reduce)';
function subscribe(fn: () => void): () => void {
  if (typeof matchMedia !== 'function') return () => undefined;
  const mq = matchMedia(REDUCE);
  mq.addEventListener('change', fn);
  return () => mq.removeEventListener('change', fn);
}

/** Cài đặt Giảm chuyển động của máy, theo dõi cả khi đổi lúc app đang mở. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => typeof matchMedia === 'function' && matchMedia(REDUCE).matches,
    () => false,
  );
}
