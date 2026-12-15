/**
 * Viên nghỉ trên nút dưới: "Nghỉ 1:12" · "+30 giây" · "Bỏ qua". Hết giờ: dải xanh "Hết giờ nghỉ" nhấp nháy 3 lần trong 3 giây
 * (chỉ đổi độ đậm nhạt, không thêm màu; Giảm chuyển động thì đứng yên), rồi lặng thành viên nhạt "Nghỉ quá 0:12" đếm tiếp tới
 * khi tích hiệp, sang bài hay chạm vào nó để ẩn.
 * Chỉ thành phần này nghe đồng hồ (useRestState), nên nhịp đếm không vẽ lại cả màn Đang tập.
 * Lời báo hết giờ cho VoiceOver nằm ở một vùng đọc ẩn luôn có sẵn trong màn: vùng đọc chỉ được đọc khi chữ bên trong đổi,
 * một vùng mới gắn vào cùng lúc với chữ (như dải "Hết giờ nghỉ") thì VoiceOver bỏ qua. Dải nhìn thấy không mang vai trò
 * status để không đọc hai lần, và vùng đọc chỉ nhận chữ một lần mỗi lần hết giờ (đếm "Nghỉ quá" không đọc).
 */
import { useEffect, useRef } from 'react';
import { formatClock } from '../../../domain/health/sessionView';
import { Icon } from '../../../ui/Icon';
import { type RestTimer, useRestState } from './useRestTimer';

const small = 'press hit relative h-9 shrink-0 rounded-full px-3 text-[13px] font-semibold text-muc';

/** Ba nhịp nhạt rồi đậm lại, mỗi nhịp 1 giây: trùng 3 giây của dải. */
const BLINK: Keyframe[] = [{ opacity: 1 }, { opacity: 0.45 }, { opacity: 1 }];

function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function RestPill({ timer }: { timer: RestTimer }) {
  const { remaining, over, overtime } = useRestState(timer);
  const band = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = band.current;
    if (!over || !el || typeof el.animate !== 'function' || reducedMotion()) return;
    const a = el.animate(BLINK, { duration: 1000, iterations: 3, easing: 'ease-in-out' });
    return () => a.cancel();
  }, [over]);

  let body = null;
  if (over || overtime !== null) {
    // Một nút cho cả hai pha (dải rồi viên nhạt): chạm là ẩn. Cùng một phần tử nên chuyển màu êm, tiêu điểm không mất.
    body = (
      <button
        ref={band}
        type="button"
        onClick={timer.dismiss}
        aria-label={over ? 'Hết giờ nghỉ. Chạm để ẩn' : `Nghỉ quá ${formatClock(overtime ?? 0)}. Chạm để ẩn`}
        className={`press mb-2 flex h-11 w-full items-center gap-2 rounded-full pr-3 pl-4 text-[15px] font-semibold tabular transition-colors duration-500 motion-reduce:transition-none ${
          over ? 'justify-center bg-thu text-giay' : 'bg-cuc-quang-nen text-thu'
        }`}
        data-testid={over ? 'rest-over' : 'rest-overtime'}
      >
        {over ? (
          'Hết giờ nghỉ'
        ) : (
          <>
            <span className="min-w-0 flex-1 text-left" data-testid="rest-overtime-time">
              Nghỉ quá {formatClock(overtime ?? 0)}
            </span>
            <Icon name="close" size={16} stroke={2.25} />
          </>
        )}
      </button>
    );
  } else if (remaining !== null) {
    body = (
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
    );
  }

  return (
    <>
      <div className="sr-only" aria-live="polite" aria-atomic="true" data-inert-keep data-testid="rest-live">
        {over ? 'Hết giờ nghỉ' : ''}
      </div>
      {body}
    </>
  );
}
