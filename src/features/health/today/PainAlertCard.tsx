/**
 * Thẻ đau lặp lại ở Hôm nay (v0.17.2, D-122): một vùng bị báo đau ở 2 buổi đã xong liền nhau thì khuyên đi khám và mời nhờ Claude
 * đổi lịch (bảng Nhờ Claude sửa lịch, chọn sẵn "chấn thương"). Thẻ trắng bình thường, không đỏ, không vàng: lời khuyên, không báo
 * động. "Để sau" ẩn thẻ tới hết hôm nay (nhớ trên máy, ngoài kho Sức khỏe); hôm sau còn đau lặp lại thì thẻ hiện lại.
 */
import { useState } from 'react';
import type { PainAlert } from '../../../domain/health/types';
import { painAlertText } from '../../../domain/health/view';
import { Button, TextAction } from '../../../ui/controls';
import { ReviseSheet } from '../plan/ReviseSheet';
import { UI_KEYS } from '../store';

/** Khóa nhớ "Để sau": `ngày|vùng` (xem `UI_KEYS` ở store). */
const LATER_KEY = UI_KEYS.painLater;

function readLater(): string | null {
  try {
    return localStorage.getItem(LATER_KEY);
  } catch {
    return null;
  }
}

function writeLater(v: string): void {
  try {
    localStorage.setItem(LATER_KEY, v);
  } catch {
    /* trình duyệt chặn lưu trữ: vẫn ẩn được trong lần mở này */
  }
}

export function PainAlertCard({ alert, today, onLater }: { alert: PainAlert; today: string; onLater?: () => void }) {
  const key = `${today}|${alert.region}`;
  const [later, setLater] = useState(readLater);
  const [revise, setRevise] = useState(false);
  if (later === key) return null;
  return (
    <>
      <section className="card mb-4 flex flex-col items-start gap-3 rounded-[20px] p-4" aria-label="Đau lặp lại" data-testid="health-pain-alert">
        <p className="m-0 text-[15px] leading-5">{painAlertText(alert)}</p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Button variant="secondary" size="md" onClick={() => setRevise(true)} data-testid="health-pain-revise">
            Nhờ Claude đổi lịch
          </Button>
          <TextAction
            onClick={() => {
              writeLater(key);
              onLater?.();
              setLater(key);
            }}
            data-testid="health-pain-later"
          >
            Để sau
          </TextAction>
        </div>
      </section>
      <ReviseSheet open={revise} onClose={() => setRevise(false)} reason="chấn thương" />
    </>
  );
}
