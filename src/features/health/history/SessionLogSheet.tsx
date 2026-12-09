/**
 * Nhật ký buổi (D-120): chạm một buổi đã tập ở tab Lịch. Ngày, tên buổi, sẵn sàng, ghi chú, rồi từng bài.
 * Chưa có nút xóa: `healthStore.discardSession` chỉ bỏ buổi đang tập, chưa có lệnh xóa buổi đã xong.
 */
import { useMemo } from 'react';
import { useUI } from '../../../app/ui';
import { formatDayHeading } from '../../../domain/dates';
import { readinessLabel, sessionLines, sessionStatsText } from '../../../domain/health/progress';
import type { Plan, Session } from '../../../domain/health/types';
import { Sheet } from '../../../ui/Sheet';
import { LogLines } from './LogLines';

export function SessionLogSheet({ plan, session, onClose }: { plan: Plan; session: Session; onClose: () => void }) {
  const { today } = useUI();
  const lines = useMemo(() => sessionLines(plan, session), [plan, session]);
  const tag = readinessLabel(session.readiness);
  const dayName = plan.days.length ? plan.days[session.index % plan.days.length].name : `Buổi ${session.index + 1}`;
  const total = Math.max(1, Math.floor(plan.weeks) || 1) * Math.max(1, Math.floor(plan.schedule.daysPerWeek) || 1);
  return (
    <Sheet title="Nhật ký buổi" onClose={onClose}>
      <div className="flex flex-col gap-0.5" data-testid="health-log-head">
        <p className="m-0 text-[15px] leading-5 font-semibold">{formatDayHeading(session.date, today)}</p>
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
    </Sheet>
  );
}
