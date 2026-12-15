/**
 * Bảng hiệp của một bài: Hiệp · Lần trước · Mức · Lần · ✓. Hai ô Mức và Lần là nút mở bảng chỉnh số; ✓ tích hiệp.
 * Hàng hiệp đầu tiên chưa tích là "hiệp hiện tại", nền xanh nhạt; ô Lần của hàng đó có − và + (một chạm một lần, bài giữ thì
 * một bước giây), số ở giữa vẫn mở bảng chỉnh số cho thay đổi lớn. Số gợi ý (điền sẵn từ lần trước, chưa tích, chưa sửa) màu
 * xám chữ thường; số đã ghi (đã tích hay đã sửa) màu Đêm đậm. Bài thân người không có cột Mức; bài giữ tư thế đếm giây.
 *
 * Bề ngang ở 375 px: −, số, + và ✓ mỗi thứ là một hộp thật rộng 44 px (không dùng ::after nới vùng chạm: lệch nửa điểm ảnh ở
 * màn 3,5x là vùng chạm hụt), khe lưới 4 px nên không vùng nào lấn vùng nào. Viên trắng của −/+ vẽ lùi vào 3 px mỗi bên cho
 * thoáng. Cột Lần vì thế rộng 132 px ở mọi hàng để các cột thẳng hàng; ô Mức 62 px vẫn vừa "102,5 kg".
 * Cột số hiệp 20 px, chữ "Hiệp" (28 px) canh giữa trên số; ✓ sát mép phải của hàng (hàng chỉ có lề trái 4 px). Cột Lần trước
 * còn 65 px, lùi vào 10 px cả chữ đầu cột lẫn số, để "Hiệp" và "Lần trước" đọc thành hai cột chứ không thành một cụm từ; 55 px
 * còn lại vừa "37,5 × 12" (formatPrev viết gọn).
 * Mọi cỡ trong bảng tính bằng px, không bằng rem: chữ của app cỡ px nên không to lên theo cỡ chữ gốc của trình duyệt, còn hộp
 * tính bằng rem thì to lên (130%: ba nút −, số, + rộng 171 px trong cột 132 px, + đè lên ✓). Mọi hàng cao đúng 52 px.
 */
import { formatNum, formatPrev, isSuggested, loadBox } from '../../../domain/health/sessionView';
import type { ExerciseLog, LoadUnit, SetLog } from '../../../domain/health/types';
import { Icon } from '../../../ui/Icon';

/** Dấu − và + vẽ cùng nét để hai nút cân nhau (bộ icon chung không có dấu −). */
function Sign({ plus }: { plus?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" aria-hidden="true">
      <path d={plus ? 'M12 5v14M5 12h14' : 'M5 12h14'} />
    </svg>
  );
}

export function SetTable({
  log,
  unit,
  isSec,
  previous,
  step,
  onTick,
  onEdit,
  onStep,
}: {
  log: ExerciseLog;
  unit: LoadUnit;
  /** Bài giữ tư thế: số ở cột Lần là giây. */
  isSec: boolean;
  previous: readonly SetLog[];
  /** Một chạm − / + cộng bấy nhiêu (lần: 1, giây: theo stepOf). */
  step: number;
  onTick: (j: number) => void;
  onEdit: (j: number, field: 'load' | 'reps') => void;
  onStep: (j: number, delta: number) => void;
}) {
  const hasLoad = unit !== 'thân';
  const cols = hasLoad ? '20px minmax(0,1fr) 62px 132px 44px' : '20px minmax(0,1fr) 132px 44px';
  const current = log.sets.findIndex((s) => !s.done);
  const word = isSec ? 'giây' : 'lần';
  const head = 'text-[13px] leading-[18px] whitespace-nowrap text-chu-phu';
  /** Hàng đầu cột và mỗi hàng hiệp: cùng lưới, cùng lề trái 4 px, không lề phải (✓ sát mép nền xanh). */
  const grid = 'grid gap-[4px] pl-[4px]';
  /** Số gợi ý xám chữ thường, số đã ghi Đêm đậm: khác cả màu lẫn nét để nhìn lướt cũng thấy, mà không gắt. */
  const ink = (s: SetLog) => (isSuggested(s) ? 'font-normal text-chu-phu' : 'font-semibold text-muc');
  const box = (on: boolean) => `press no-select flex h-[44px] items-center justify-center rounded-[12px] text-[15px] tabular ${on ? 'bg-giay shadow-[0_0_0_1px_rgb(15_117_83/0.25)]' : 'bg-nen-phim'}`;
  /** Nút − / + và số ở giữa: mỗi nút một hộp 44 × 44 thật, nền trong suốt (viên trắng vẽ phía sau). */
  const cell = 'press no-select relative flex h-[44px] w-[44px] shrink-0 items-center justify-center';
  return (
    <div role="group" aria-label="Các hiệp" data-testid="set-table">
      <div className={`${grid} items-end pb-[4px]`} style={{ gridTemplateColumns: cols }} aria-hidden="true">
        {/* "Hiệp" (28 px) rộng hơn cột số hiệp (20 px): canh giữa trên số, tràn đều hai bên, thẳng lề với tên bài. */}
        <span className={`${head} justify-self-center`}>Hiệp</span>
        <span className={`${head} pl-[10px]`}>Lần trước</span>
        {hasLoad && <span className={`${head} text-center`}>Mức</span>}
        <span className={`${head} text-center`}>{isSec ? 'Giây' : 'Lần'}</span>
        <span />
      </div>
      <ol className="m-0 flex list-none flex-col gap-[2px] p-0">
        {log.sets.map((s, j) => {
          const on = j === current;
          const hint = isSuggested(s) ? ', gợi ý' : '';
          const reps = formatNum(s.reps);
          return (
            <li key={j} className={`${grid} items-center rounded-[16px] py-[4px] ${on ? 'bg-cuc-quang-nhat' : ''}`} style={{ gridTemplateColumns: cols }} data-testid="set-row" aria-current={on ? 'step' : undefined}>
              <span className="text-center text-[15px] font-semibold tabular text-chu-phu">{j + 1}</span>
              <span className="min-w-0 truncate pl-[10px] text-[13px] leading-[18px] text-chu-phu tabular" data-testid={`set-prev-${j}`}>
                {formatPrev(previous[j], unit, isSec)}
              </span>
              {hasLoad && (
                <button type="button" className={`${box(on)} ${ink(s)} w-full`} onClick={() => onEdit(j, 'load')} aria-label={`Hiệp ${j + 1}, mức ${loadBox(s.load, unit)}${hint}. Chạm để sửa`} data-testid={`set-load-${j}`} data-suggested={isSuggested(s) || undefined}>
                  {loadBox(s.load, unit)}
                </button>
              )}
              {on ? (
                <div className="relative flex h-[44px]" role="group" aria-label={`Hiệp ${j + 1}, số ${word}`} data-testid={`set-stepper-${j}`}>
                  <span className="absolute inset-y-0 right-[3px] left-[3px] rounded-[12px] bg-giay shadow-[0_0_0_1px_rgb(15_117_83/0.25)]" aria-hidden="true" />
                  <button type="button" className={`${cell} text-thu disabled:text-chu-phu/50`} onClick={() => onStep(j, -step)} disabled={s.reps <= 0} aria-label={`Bớt ${formatNum(step)} ${word}`} data-testid={`set-minus-${j}`}>
                    <Sign />
                  </button>
                  <button
                    type="button"
                    className={`${cell} text-[15px] tabular ${ink(s)}`}
                    onClick={() => onEdit(j, 'reps')}
                    aria-label={`Hiệp ${j + 1}, ${reps} ${word}${hint}. Chạm để sửa`}
                    data-testid={`set-reps-${j}`}
                    data-suggested={isSuggested(s) || undefined}
                  >
                    {reps}
                  </button>
                  <button type="button" className={`${cell} text-thu`} onClick={() => onStep(j, step)} aria-label={`Thêm ${formatNum(step)} ${word}`} data-testid={`set-plus-${j}`}>
                    <Sign plus />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className={`${box(false)} ${ink(s)} w-[60px] justify-self-center`}
                  onClick={() => onEdit(j, 'reps')}
                  aria-label={`Hiệp ${j + 1}, ${reps} ${word}${hint}. Chạm để sửa`}
                  data-testid={`set-reps-${j}`}
                  data-suggested={isSuggested(s) || undefined}
                >
                  {reps}
                </button>
              )}
              <button
                type="button"
                role="checkbox"
                aria-checked={s.done}
                aria-label={`Hiệp ${j + 1} xong`}
                onClick={() => onTick(j)}
                className="press flex h-[44px] w-[44px] items-center justify-center"
                data-testid={`set-tick-${j}`}
              >
                {/* Vòng chưa tích: viền chữ phụ 70%, 3,5:1 trên nền trắng và 3,2:1 trên nền xanh của hiệp hiện tại (60% chỉ 2,79:1 và 2,61:1). */}
                <span className={`flex h-[32px] w-[32px] items-center justify-center rounded-full ${s.done ? 'bg-muc text-giay' : 'border-2 border-chu-phu/70 text-transparent'}`}>
                  <Icon name="check" size={18} stroke={2.75} />
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
