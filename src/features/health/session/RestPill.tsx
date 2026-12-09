/** Viên nghỉ trên nút dưới: "Nghỉ 1:12" · "+30 giây" · "Bỏ qua"; hết giờ thì "Hết giờ nghỉ" trong 3 giây. */
import { formatClock } from '../../../domain/health/sessionView';
import type { RestTimer } from './useRestTimer';

const small = 'press hit relative h-9 shrink-0 rounded-full px-3 text-[13px] font-semibold text-muc';

export function RestPill({ timer }: { timer: RestTimer }) {
  if (timer.over) {
    return (
      <div role="status" className="mb-2 flex h-11 items-center justify-center rounded-full bg-cuc-quang-nhat text-[15px] font-semibold text-thu" data-testid="rest-over">
        Hết giờ nghỉ
      </div>
    );
  }
  if (timer.remaining === null) return null;
  return (
    <div role="timer" aria-label="Đồng hồ nghỉ" className="mb-2 flex h-11 items-center gap-1 rounded-full bg-cuc-quang-nhat pr-1 pl-4" data-testid="rest-pill">
      <span className="min-w-0 flex-1 text-[15px] font-semibold tabular" data-testid="rest-time">
        Nghỉ {formatClock(timer.remaining)}
      </span>
      <button type="button" className={`${small} bg-giay`} onClick={() => timer.add(30)} data-testid="rest-add">
        +30 giây
      </button>
      <button type="button" className={small} onClick={timer.skip} data-testid="rest-skip">
        Bỏ qua
      </button>
    </div>
  );
}
