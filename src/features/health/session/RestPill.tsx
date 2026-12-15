/**
 * Viên nghỉ trên nút dưới: "Nghỉ 1:12" · "+30 giây" · "Bỏ qua"; hết giờ thì "Hết giờ nghỉ" trong 3 giây.
 * Chỉ thành phần này nghe đồng hồ (useRestState), nên nhịp đếm không vẽ lại cả màn Đang tập.
 * Lời báo hết giờ cho VoiceOver nằm ở một vùng đọc ẩn luôn có sẵn trong màn: vùng đọc chỉ được đọc khi chữ bên trong đổi,
 * một vùng mới gắn vào cùng lúc với chữ (như dải "Hết giờ nghỉ") thì VoiceOver bỏ qua. Dải nhìn thấy không mang vai trò
 * status nữa để không đọc hai lần.
 */
import { formatClock } from '../../../domain/health/sessionView';
import { type RestTimer, useRestState } from './useRestTimer';

const small = 'press hit relative h-9 shrink-0 rounded-full px-3 text-[13px] font-semibold text-muc';

export function RestPill({ timer }: { timer: RestTimer }) {
  const { remaining, over } = useRestState(timer);
  return (
    <>
      <div className="sr-only" aria-live="polite" aria-atomic="true" data-testid="rest-live">
        {over ? 'Hết giờ nghỉ' : ''}
      </div>
      {over ? (
        <div className="mb-2 flex h-11 items-center justify-center rounded-full bg-cuc-quang-nhat text-[15px] font-semibold text-thu" data-testid="rest-over">
          Hết giờ nghỉ
        </div>
      ) : (
        remaining !== null && (
          <div role="timer" aria-label="Đồng hồ nghỉ" className="mb-2 flex h-11 items-center gap-1 rounded-full bg-cuc-quang-nhat pr-1 pl-4" data-testid="rest-pill">
            <span className="min-w-0 flex-1 text-[15px] font-semibold tabular" data-testid="rest-time">
              Nghỉ {formatClock(remaining)}
            </span>
            <button type="button" className={`${small} bg-giay`} onClick={() => timer.add(30)} data-testid="rest-add">
              +30 giây
            </button>
            <button type="button" className={small} onClick={timer.skip} data-testid="rest-skip">
              Bỏ qua
            </button>
          </div>
        )
      )}
    </>
  );
}
