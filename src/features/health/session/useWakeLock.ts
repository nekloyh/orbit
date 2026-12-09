/** Giữ màn hình sáng khi đang tập (Wake Lock API): xin lúc mở và mỗi khi quay lại màn, nhả khi đóng. Không có API thì thôi, không bao giờ ném lỗi. */
import { useEffect } from 'react';

export function useWakeLock(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let alive = true;
    const request = async () => {
      try {
        if (!('wakeLock' in navigator) || (lock && !lock.released)) return;
        const got = await navigator.wakeLock.request('screen');
        if (alive) lock = got;
        else await got.release();
      } catch {
        /* máy không cho (pin yếu, chế độ tiết kiệm): màn tự tắt như thường */
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void request();
    };
    void request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, []);
}
