/**
 * Khóa một việc ghi (v0.16.3): chạm hai lần không ra hai bản, lưu lỗi thì không mất số đã nhập.
 * Dùng cho mọi nút ghi rồi đóng lớp đang mở (màn Ghi, bảng Quỹ mới, Vay nợ, danh mục, kế hoạch, xóa dữ liệu...).
 */
import { useCallback, useRef, useState } from 'react';
import { useUI } from './ui';

export const SAVE_FAILED_TEXT = 'Chưa lưu được. Thử lại.';

/**
 * Lõi của useOnce, không React: chạy `job` nếu chưa có việc nào đang chạy hay đã xong. Lỗi thì mở khóa để thử lại và báo
 * `onError`. Xong thì giữ khóa: lớp đang mở đóng ngay sau đó, mở khóa sẽ để lọt một lần chạm trước khi lớp kịp đóng
 * (ví dụ "Lưu ngân sách" gọi đóng trang hai lần, đóng luôn trang nằm dưới).
 */
export function onceGuard(onBusy: (busy: boolean) => void, onError: (e: unknown) => void) {
  let locked = false;
  return async (job: () => Promise<unknown>): Promise<boolean> => {
    if (locked) return false;
    locked = true;
    onBusy(true);
    try {
      await job();
      return true;
    } catch (e) {
      locked = false;
      onBusy(false);
      onError(e);
      return false;
    }
  };
}

/** Báo một lần ghi không thành: ghi console, thông báo giữ lâu và hiện cả khi màn Ghi đang mở. Lớp đang mở giữ nguyên. */
export function useSaveFailed(): (e: unknown) => void {
  const { showToast } = useUI();
  return useCallback(
    (e: unknown) => {
      console.error('Orbit: lưu không thành', e);
      showToast({ text: SAVE_FAILED_TEXT, keep: true, long: true });
    },
    [showToast],
  );
}

/**
 * `run(job)`: chạy việc ghi một lần (onceGuard); `busy` để tắt nút trong lúc ghi. Việc ghi tự đóng lớp khi xong; lỗi thì
 * báo "Chưa lưu được. Thử lại." và để người dùng bấm lại.
 */
export function useOnce(): { busy: boolean; run: (job: () => Promise<unknown>) => Promise<boolean> } {
  const [busy, setBusy] = useState(false);
  const failed = useSaveFailed();
  const report = useRef(failed);
  report.current = failed;
  const [run] = useState(() => onceGuard(setBusy, (e) => report.current(e)));
  return { busy, run };
}
