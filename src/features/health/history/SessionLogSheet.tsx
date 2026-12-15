/**
 * Nhật ký buổi (D-120): chạm một buổi đã tập ở tab Lịch. Ngày, tên buổi, sẵn sàng, ghi chú, rồi từng bài. Cuối bảng là
 * "Xóa buổi này" (tập nhầm, ghi nhầm), có hỏi lại nói rõ tiến độ sẽ đổi thế nào (progress.ts, deleteSessionText). Xóa xong
 * thì thông báo "Đã xóa buổi 4" có Hoàn tác: đưa lại đúng buổi đó (healthStore.restoreSession).
 */
import { useMemo, useState } from 'react';
import { UNDO_FAILED, useUI } from '../../../app/ui';
import { formatDayHeading } from '../../../domain/dates';
import { cycleProgress } from '../../../domain/health/engine';
import { deleteSessionText, readinessLabel, sessionLines, sessionStatsText } from '../../../domain/health/progress';
import type { Plan, Session } from '../../../domain/health/types';
import { Button } from '../../../ui/controls';
import { Sheet } from '../../../ui/Sheet';
import { ConfirmSheet } from '../plan/ConfirmSheet';
import { useAction } from '../plan/useAction';
import { healthStore } from '../store';
import { LogLines } from './LogLines';

export function SessionLogSheet({ plan, session, sessions, onClose }: { plan: Plan; session: Session; sessions: readonly Session[]; onClose: () => void }) {
  const ui = useUI();
  const lines = useMemo(() => sessionLines(plan, session), [plan, session]);
  const [asking, setAsking] = useState(false);
  const remove = useAction();
  const tag = readinessLabel(session.readiness);
  const dayName = plan.days.length ? plan.days[session.index % plan.days.length].name : `Buổi ${session.index + 1}`;
  const total = cycleProgress(plan, []).total;
  const doDelete = () =>
    remove.run(async () => {
      // Giữ bản của buổi lúc xóa: Hoàn tác đưa lại đúng bản này.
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
      onClose();
    });
  return (
    <>
      <Sheet title="Nhật ký buổi" onClose={onClose}>
        <div className="flex flex-col gap-0.5" data-testid="health-log-head">
          <p className="m-0 text-[15px] leading-5 font-semibold">{formatDayHeading(session.date, ui.today)}</p>
          <p className="m-0 text-[13px] leading-[18px] text-chu-phu tabular">
            {dayName} · buổi {session.index + 1}/{total}
          </p>
          <p className="m-0 text-[13px] leading-[18px] text-chu-phu tabular">{sessionStatsText(session)}</p>
          {tag && <p className="m-0 text-[13px] leading-[18px] font-semibold">{tag}</p>}
          {session.note && <p className="m-0 mt-1 text-[13px] leading-5 [overflow-wrap:anywhere]">{session.note}</p>}
        </div>
        <div className="mt-2">
          <LogLines lines={lines} />
        </div>
        <div className="mt-2 border-t border-ke-nhat pt-1">
          <Button variant="ghost" className="text-vuot!" onClick={() => setAsking(true)} data-testid="health-log-delete">
            Xóa buổi này
          </Button>
        </div>
      </Sheet>
      {asking && (
        <ConfirmSheet title="Xóa buổi này?" confirmLabel="Xóa buổi" danger busy={remove.busy} testId="health-log-delete-confirm" onConfirm={() => void doDelete()} onClose={() => setAsking(false)}>
          <p className="m-0 font-semibold">
            {dayName} · {formatDayHeading(session.date, ui.today)}
          </p>
          <p className="m-0">{deleteSessionText(plan, sessions, session)}</p>
        </ConfirmSheet>
      )}
    </>
  );
}
