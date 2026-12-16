/**
 * Bảng "Vai · cách tính" (D-130): các buổi đang tính vào số của nhóm, mới nhất trước, mỗi buổi kèm bài và số hiệp (bài mà nhóm
 * này là nhóm phụ thì "tính nửa"); hiệp của bài ngoài kho không vào hình; chấm của tuần trước; cuối bảng là công thức.
 */
import { muscleTitle } from '../../../domain/health/library';
import { RECOVERY_FORMULA, agoText, type GroupRecovery, type WeekDots } from '../../../domain/health/recovery';
import { Sheet } from '../../../ui/Sheet';
import { SetDots } from './RecoveryField';

const HOUR = 3_600_000;

export function RecoverySheet({ group, now, lastWeek, uncounted, onClose }: { group: GroupRecovery; now: number; lastWeek: WeekDots | null; uncounted: string | null; onClose: () => void }) {
  return (
    <Sheet title={`${muscleTitle(group.muscle)} · cách tính`} onClose={onClose}>
      {group.sessions.length === 0 ? (
        <p className="m-0 pt-1 text-[15px] leading-5">Chưa tập nhóm này trong các buổi đã lưu.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-4 p-0 pt-1" data-testid="health-recovery-reasons">
          {group.sessions.map((s) => (
            <li key={s.sessionId} data-testid="health-recovery-reason">
              <span className="block text-[15px] leading-5">
                {s.day}, {agoText((now - s.at) / HOUR)}
              </span>
              {s.exercises.map((e) => (
                <span key={`${e.name}-${e.half}`} className="mt-0.5 block text-[13px] leading-[18px] text-chu-phu">
                  {e.name} · {e.sets} hiệp{e.half ? ', tính nửa' : ''}
                </span>
              ))}
            </li>
          ))}
        </ul>
      )}
      {uncounted && (
        <p className="m-0 mt-4 text-[13px] leading-[18px] text-chu-phu" data-testid="health-recovery-uncounted">
          {uncounted}
        </p>
      )}
      {lastWeek && lastWeek.inPlan && lastWeek.done + lastWeek.planned > 0 && (
        <p className="m-0 mt-5 flex items-center gap-3 text-[15px] leading-5" data-testid="health-recovery-last-week">
          <span className="sr-only">
            Tuần trước {lastWeek.done} trên {lastWeek.planned} hiệp
          </span>
          <span aria-hidden="true" className="tabular">
            Tuần trước <span className="font-semibold">{lastWeek.done}</span>/{lastWeek.planned}
          </span>
          <SetDots done={lastWeek.done} planned={lastWeek.planned} className="min-w-0 flex-1" />
        </p>
      )}
      <p className="m-0 mt-5 pb-2 text-[13px] leading-[18px] text-chu-phu" data-testid="health-recovery-formula">
        {RECOVERY_FORMULA}
      </p>
    </Sheet>
  );
}
