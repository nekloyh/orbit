/** Chạy một lệnh ghi của kho từ nút (xóa, dùng lại): khóa nút trong lúc ghi, lỗi thì báo "Chưa lưu được" và mở khóa. */
import { useCallback, useRef, useState } from 'react';
import { useSaveFailed } from '../../../app/once';

export function useAction(): { busy: boolean; run: (job: () => Promise<unknown>) => Promise<boolean> } {
  const failed = useSaveFailed();
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const run = useCallback(
    async (job: () => Promise<unknown>) => {
      if (locked.current) return false;
      locked.current = true;
      setBusy(true);
      try {
        await job();
        return true;
      } catch (e) {
        failed(e);
        return false;
      } finally {
        locked.current = false;
        setBusy(false);
      }
    },
    [failed],
  );
  return { busy, run };
}
