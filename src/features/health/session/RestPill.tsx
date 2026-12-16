/**
 * Viên nghỉ trên nút dưới: "Nghỉ 1:12 ›" · "−15" · "+15" · "Bỏ qua". Ba nút nhỏ chỉ sửa lần nghỉ đang chạy; chữ giờ là nút (vùng
 * chạm ~145 × 44, sát ngón cái) mở bảng Giờ nghỉ, nơi số mới được nhớ cho bài (chặng 1 mục 3). Chặng 4 (D-132): giờ là chữ số 20
 * như số của bảng hiệp (đọc từ xa lúc đang nghỉ), −15 và +15 là núm nổi của hệ soft. Hết giờ: dải xanh "Hết giờ nghỉ"
 * nhấp nháy 3 lần trong 3 giây (chỉ đổi độ đậm nhạt, không thêm màu; Giảm chuyển động thì đứng yên), rồi lặng thành viên nhạt
 * "Nghỉ quá 0:12" đếm tiếp tới khi tích hiệp, sang bài hay chạm vào nó để ẩn.
 * Kỷ lục (mục 5): vừa tích một hiệp phá kỷ lục thì chỗ chữ giờ hiện hai dòng "↑ Kỷ lục mới / 22,5 kg × 12" trong 4 giây (màn cha
 * giữ giờ) rồi về đồng hồ; −15, +15, Bỏ qua đứng yên và vẫn bấm được. Không có lần nghỉ nào đang chạy (hiệp cuối của buổi) thì
 * viên chỉ có hai dòng đó.
 * Chỉ thành phần này nghe đồng hồ (useRestState), nên nhịp đếm không vẽ lại cả màn Đang tập.
 * Lời báo cho VoiceOver nằm ở một vùng đọc ẩn luôn có sẵn trong màn: vùng đọc chỉ được đọc khi chữ bên trong đổi, một vùng mới
 * gắn vào cùng lúc với chữ (như dải "Hết giờ nghỉ") thì VoiceOver bỏ qua. Dải nhìn thấy không mang vai trò status để không đọc
 * hai lần, và vùng đọc chỉ nhận chữ một lần mỗi lần hết giờ (đếm "Nghỉ quá" không đọc) hay mỗi lần báo kỷ lục.
 */
import { useEffect, useRef } from 'react';
import { formatClock } from '../../../domain/health/sessionView';
import { Icon } from '../../../ui/Icon';
import { type RestTimer, useRestState } from './useRestTimer';

/** Nút nhỏ trong viên: cao 36, rộng tối thiểu 44, vùng chạm 48 (`hit`), không lấn nút bên cạnh (cách nhau 4). */
const small = 'press hit relative flex h-9 min-w-11 shrink-0 items-center justify-center rounded-full px-3 text-[13px] font-semibold whitespace-nowrap tabular text-muc';

/** Mũi tên lên của dòng kỷ lục (bộ icon chung chỉ có chữ V). */
function ArrowUp() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <path d="M12 19V5M6 11l6-6 6 6" />
    </svg>
  );
}

/** Hai dòng "Kỷ lục mới / 22,5 kg × 12", cao 32 px: vừa chỗ chữ giờ (145 px) mà không đẩy ba nút nhỏ. */
function RecordLines({ text }: { text: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2 text-thu" data-testid="rest-record">
      <ArrowUp />
      <span className="flex min-w-0 flex-col text-left">
        <span className="text-[13px] leading-4 font-semibold">Kỷ lục mới</span>
        <span className="truncate text-[13px] leading-4 tabular" data-testid="rest-record-text">
          {text}
        </span>
      </span>
    </span>
  );
}
/** Ba nhịp nhạt rồi đậm lại, mỗi nhịp 1 giây: trùng 3 giây của dải. */
const BLINK: Keyframe[] = [{ opacity: 1 }, { opacity: 0.45 }, { opacity: 1 }];

export function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function RestPill({
  timer,
  onOpen,
  record = null,
}: {
  timer: RestTimer;
  /** Chạm chữ giờ: mở bảng Giờ nghỉ. */
  onOpen?: () => void;
  /** Kỷ lục vừa phá ("22,5 kg × 12"), trong 4 giây sau khi tích; null khi không báo. */
  record?: string | null;
}) {
  const { remaining, over, overtime } = useRestState(timer);
  const band = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = band.current;
    if (!over || !el || typeof el.animate !== 'function' || reducedMotion()) return;
    const a = el.animate(BLINK, { duration: 1000, iterations: 3, easing: 'ease-in-out' });
    return () => a.cancel();
  }, [over]);

  let body = null;
  if (remaining !== null) {
    const clock = formatClock(remaining);
    body = (
      <div role="timer" aria-label="Đồng hồ nghỉ" className="mb-2 flex h-11 items-center gap-1 rounded-full bg-cuc-quang-nhat pr-1 pl-4" data-testid="rest-pill">
        {/* Chữ giờ là nút: lùi vào mép trái của viên để cả phần trái (~145 px) là vùng chạm. */}
        <button
          type="button"
          onClick={onOpen}
          className="press -ml-4 flex h-11 min-w-0 flex-1 items-center gap-0.5 rounded-l-full pl-4 text-left"
          aria-label={record ? `Kỷ lục mới, ${record}. Chạm để đổi giờ nghỉ` : `Nghỉ ${clock}. Chạm để đổi giờ nghỉ`}
          aria-haspopup="dialog"
          data-testid="rest-open"
        >
          {record ? (
            <RecordLines text={record} />
          ) : (
            <>
              {/* Chữ giờ trong dòng (không flex) để chữ đọc ra vẫn là một dòng "Nghỉ 1:12". */}
              <span className="min-w-0 truncate text-[15px] font-semibold" data-testid="rest-time">
                Nghỉ <span className="ten-muc tabular ml-0.5">{clock}</span>
              </span>
              <Icon name="forward" size={16} stroke={2.25} className="shrink-0" />
            </>
          )}
        </button>
        <button type="button" className={`${small} knob`} onClick={() => timer.add(-15)} aria-label="Bớt 15 giây nghỉ" data-testid="rest-minus">
          −15
        </button>
        <button type="button" className={`${small} knob`} onClick={() => timer.add(15)} aria-label="Thêm 15 giây nghỉ" data-testid="rest-plus">
          +15
        </button>
        <button type="button" className={small} onClick={timer.skip} data-testid="rest-skip">
          Bỏ qua
        </button>
      </div>
    );
  } else if (record) {
    // Hiệp cuối của buổi không đếm nghỉ: viên chỉ báo kỷ lục rồi biến mất.
    body = (
      <div className="mb-2 flex h-11 items-center rounded-full bg-cuc-quang-nhat px-4" data-testid="rest-pill-record">
        <RecordLines text={record} />
      </div>
    );
  } else if (over || overtime !== null) {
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
  }

  return (
    <>
      <div className="sr-only" aria-live="polite" aria-atomic="true" data-inert-keep data-testid="rest-live">
        {over ? 'Hết giờ nghỉ' : record ? `Kỷ lục mới: ${record}` : ''}
      </div>
      {body}
    </>
  );
}
