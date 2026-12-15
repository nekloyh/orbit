/**
 * Xóa một buổi đã lưu (D-120, M-34): dùng chung cho Nhật ký buổi và bộ sửa buổi (chặng 1 mục 7). Xóa xong thì thông báo "Đã xóa
 * buổi 4" có Hoàn tác: đưa lại đúng bản của buổi lúc xóa (healthStore.restoreSession). Lời hỏi lại nói rõ tiến độ đổi thế nào
 * (progress.ts, deleteSessionText).
 */
import { UNDO_FAILED, useUI } from '../../../app/ui';
import { formatDayHeading } from '../../../domain/dates';
import { deleteSessionText } from '../../../domain/health/progress';
import type { Plan, Session } from '../../../domain/health/types';
import { ConfirmSheet } from '../plan/ConfirmSheet';
import { useAction } from '../plan/useAction';
import { healthStore } from '../store';

/** `run(session)`: xóa buổi rồi gọi `onDone` (đóng lớp đang mở); lỗi ghi thì báo "Chưa lưu được" và giữ lớp. */
export function useDeleteSession(onDone: () => void): { busy: boolean; run: (session: Session) => Promise<boolean> } {
  const ui = useUI();
  const remove = useAction();
  const run = (session: Session) =>
    remove.run(async () => {
      // Giữ bản của buổi lúc xóa (bản trong kho, không phải bản đang sửa dở): Hoàn tác đưa lại đúng bản này.
      const gone = session;
      await healthStore.deleteSession(gone.id);
      ui.showToast({
        text: `Đã xóa buổi ${gone.index + 1}`,
        undo: async () => {
          if (await healthStore.restoreSession(gone)) return;
          // Hiếm (đã lưu một buổi khác vào đúng chỗ này, hay đã xóa lịch): báo lý do và bỏ lời "Đã hoàn tác" chung.
          ui.showToast({ text: 'Không hoàn tác được: lịch đã đổi sau lúc xóa' });
          return UNDO_FAILED;
        },
      });
      onDone();
    });
  return { busy: remove.busy, run };
}

/** Bảng hỏi "Xóa buổi này?": tên buổi, ngày, rồi tiến độ sẽ đổi thế nào. */
export function DeleteSessionSheet({
  plan,
  session,
  sessions,
  dayName,
  busy,
  onConfirm,
  onClose,
}: {
  plan: Plan;
  session: Session;
  sessions: readonly Session[];
  dayName: string;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { today } = useUI();
  return (
    <ConfirmSheet title="Xóa buổi này?" confirmLabel="Xóa buổi" danger busy={busy} testId="health-log-delete-confirm" onConfirm={onConfirm} onClose={onClose}>
      <p className="m-0 font-semibold">
        {dayName} · {formatDayHeading(session.date, today)}
      </p>
      <p className="m-0">{deleteSessionText(plan, sessions, session)}</p>
    </ConfirmSheet>
  );
}

/** Tên buổi theo lịch ("Buổi B"), hay "Buổi 5" khi lịch không có buổi nào. */
export function dayNameOf(plan: Plan, session: Pick<Session, 'index'>): { name: string; position: number } {
  const n = plan.days.length;
  const position = n ? ((session.index % n) + n) % n : 0;
  return { name: n ? plan.days[position].name : `Buổi ${session.index + 1}`, position };
}
