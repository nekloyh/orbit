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
 *
 * Hiệp thêm (chặng 1 mục 1): dưới bảng, bên trái, "+ Thêm hiệp"; hàng cuối là hiệp thêm thì cạnh đó có "− Bớt". Cả hai cách cột ✓
 * hơn 200 px nên ngón cái đang tích không chạm nhầm. Một vạch mảnh "Hiệp thêm" đứng trên hiệp thêm đầu tiên; vạch và hàng mới
 * nằm dưới các hàng cũ nên không hàng nào xê dịch. Số của hiệp thêm là nút (bảng của hiệp: "Xóa hiệp này").
 * Kỷ lục (mục 5): hàng kỷ lục thay số ở cột "Lần trước" bằng nhãn xanh "Kỷ lục" (13 px, cột còn 55 px). Lúc vừa tích, vòng ✓ có
 * quầng xanh 0,4 giây (Giảm chuyển động: không quầng).
 * `mode='edit'` (bộ sửa buổi đã lưu): không có hiệp hiện tại (không nền xanh, không −/+), mọi ô chạm để sửa; ô khác bản đã lưu
 * (`baseline`) có viền Đêm. Nhãn Kỷ lục vẫn có, không quầng.
 */
import { type ButtonHTMLAttributes, type ReactNode, useEffect, useRef } from 'react';
import { LOG_SETS_MAX, formatNum, formatPrev, isSuggested, loadBox } from '../../../domain/health/sessionView';
import type { ExerciseLog, LoadUnit, SetLog } from '../../../domain/health/types';
import { Icon } from '../../../ui/Icon';
import { reducedMotion } from './RestPill';
import type { SessionMode } from './SessionFrame';

/** Dấu − và + vẽ cùng nét để hai nút cân nhau (bộ icon chung không có dấu −). */
function Sign({ plus }: { plus?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" aria-hidden="true">
      <path d={plus ? 'M12 5v14M5 12h14' : 'M5 12h14'} />
    </svg>
  );
}

/** Quầng xanh quanh vòng ✓ của hàng vừa phá kỷ lục: hiện nhanh, giữ một chút rồi tan, tổng 0,4 giây. */
const HALO: Keyframe[] = [
  { boxShadow: '0 0 0 0 rgb(126 211 178 / 0.55)' },
  { boxShadow: '0 0 0 4px rgb(126 211 178 / 0.55)', offset: 0.35 },
  { boxShadow: '0 0 0 4px rgb(126 211 178 / 0)' },
];

/** Vòng ✓ 32 px. `halo` bật thì chạy quầng một lần (không chạy khi người dùng bật Giảm chuyển động). */
function TickMark({ done, halo }: { done: boolean; halo: boolean }) {
  const ring = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ring.current;
    if (!halo || !el || typeof el.animate !== 'function' || reducedMotion()) return;
    const a = el.animate(HALO, { duration: 400, easing: 'ease-out' });
    return () => a.cancel();
  }, [halo]);
  return (
    // Vòng chưa tích: viền chữ phụ 70%, 3,5:1 trên nền trắng và 3,2:1 trên nền xanh của hiệp hiện tại (60% chỉ 2,79:1 và 2,61:1).
    <span ref={ring} className={`flex h-[32px] w-[32px] items-center justify-center rounded-full ${done ? 'bg-muc text-giay' : 'border-2 border-chu-phu/70 text-transparent'}`} data-halo={halo || undefined}>
      <Icon name="check" size={18} stroke={2.75} />
    </span>
  );
}

/** Nút chữ dưới bảng ("+ Thêm hiệp", "− Bớt"): chữ 15 px, cao 44 px. */
function RowAction({ children, ...rest }: { children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className="press no-select flex h-[44px] items-center gap-[6px] text-[15px] font-semibold text-muc disabled:text-chu-phu/50" {...rest}>
      {children}
    </button>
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
  mode = 'live',
  record = null,
  halo = null,
  baseline,
  onAdd,
  onRemove,
  onSetMenu,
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
  mode?: SessionMode;
  /** Chỉ số hiệp kỷ lục của bài (records.ts), null khi không có: ô "Lần trước" của hàng đó thành nhãn "Kỷ lục". */
  record?: number | null;
  /** Hàng vừa phá kỷ lục lúc tích (chỉ 'live'): vòng ✓ có quầng 0,4 giây. */
  halo?: number | null;
  /** Chỉ 'edit': hiệp của bản đã lưu, để ô đã sửa có viền Đêm. */
  baseline?: readonly SetLog[];
  /** "+ Thêm hiệp". Không có thì không có hàng nút dưới bảng. */
  onAdd?: () => void;
  /** "− Bớt": bỏ hàng cuối (chỉ hiện khi hàng cuối là hiệp thêm). */
  onRemove?: () => void;
  /** Chạm số của một hiệp thêm: bảng của hiệp đó. Không có thì số chỉ để đọc. */
  onSetMenu?: (j: number) => void;
}) {
  const edit = mode === 'edit';
  const root = useRef<HTMLDivElement>(null);
  const count = useRef(log.sets.length);
  // Vừa thêm hiệp (hay Hoàn tác một lần bớt): cuộn vừa đủ để thấy hàng mới và hàng "+ Thêm hiệp" dưới nó, vì hàng mới thường
  // rơi xuống dưới viên nghỉ. Chỉ khi số hàng tăng: tích, sửa số không cuộn gì.
  useEffect(() => {
    const grew = log.sets.length > count.current;
    count.current = log.sets.length;
    if (!grew) return;
    const el = root.current?.querySelector('[data-testid="set-actions"]') ?? root.current?.querySelector('[data-testid="set-row"]:last-of-type');
    el?.scrollIntoView?.({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [log.sets.length]);
  const hasLoad = unit !== 'thân';
  const cols = hasLoad ? '20px minmax(0,1fr) 62px 132px 44px' : '20px minmax(0,1fr) 132px 44px';
  const current = edit ? -1 : log.sets.findIndex((s) => !s.done);
  const firstExtra = log.sets.findIndex((s) => s.extra === true);
  const lastIsExtra = log.sets.length > 0 && log.sets[log.sets.length - 1].extra === true;
  const word = isSec ? 'giây' : 'lần';
  const head = 'text-[13px] leading-[18px] whitespace-nowrap text-chu-phu';
  /** Hàng đầu cột và mỗi hàng hiệp: cùng lưới, cùng lề trái 4 px, không lề phải (✓ sát mép nền xanh). */
  const grid = 'grid gap-[4px] pl-[4px]';
  /** Số gợi ý xám chữ thường, số đã ghi Đêm đậm: khác cả màu lẫn nét để nhìn lướt cũng thấy, mà không gắt. */
  const ink = (s: SetLog) => (isSuggested(s) ? 'font-normal text-chu-phu' : 'font-semibold text-muc');
  /** Ô đã sửa so với bản đã lưu (chỉ 'edit'): nền trắng, viền trong 2 px màu Đêm. */
  const changed = (j: number, field: 'load' | 'reps') => {
    if (!edit || !baseline) return false;
    const b = baseline[j];
    return !b || b[field] !== log.sets[j][field];
  };
  const box = (on: boolean, mark = false) =>
    `press no-select flex h-[44px] items-center justify-center rounded-[12px] text-[15px] tabular ${
      mark ? 'bg-giay shadow-[inset_0_0_0_2px_#17172b]' : on ? 'bg-giay shadow-[0_0_0_1px_rgb(15_117_83/0.25)]' : 'bg-nen-phim'
    }`;
  /** Nút − / + và số ở giữa: mỗi nút một hộp 44 × 44 thật, nền trong suốt (viên trắng vẽ phía sau). */
  const cell = 'press no-select relative flex h-[44px] w-[44px] shrink-0 items-center justify-center';
  return (
    <div ref={root} role="group" aria-label="Các hiệp" data-testid="set-table" data-mode={mode}>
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
          const extra = s.extra === true;
          const hint = isSuggested(s) ? ', gợi ý' : '';
          const kind = extra ? ', hiệp thêm' : '';
          const reps = formatNum(s.reps);
          const rec = record === j;
          return [
            j === firstExtra && (
              // Vạch "Hiệp thêm" chỉ để nhìn: nhãn đọc của từng hiệp thêm đã nói "hiệp thêm".
              <li key="extra" className="mx-[4px] mt-[6px] mb-[2px] flex items-center gap-[8px] text-[13px] leading-[18px] whitespace-nowrap text-chu-phu" aria-hidden="true" data-testid="set-extra-divider">
                Hiệp thêm
                <span className="h-px flex-1 bg-ke-nhat" />
              </li>
            ),
            <li
              key={j}
              className={`${grid} items-center rounded-[16px] py-[4px] ${on ? 'bg-cuc-quang-nhat' : ''}`}
              style={{ gridTemplateColumns: cols }}
              data-testid="set-row"
              data-extra={extra || undefined}
              aria-current={on ? 'step' : undefined}
            >
              {extra && onSetMenu ? (
                <button
                  type="button"
                  className="press hit no-select h-[44px] text-center text-[15px] font-semibold tabular text-chu-phu [--hit-w:44px]"
                  onClick={() => onSetMenu(j)}
                  aria-label={`Hiệp ${j + 1}, hiệp thêm. Chạm để xem tùy chọn`}
                  aria-haspopup="dialog"
                  data-testid={`set-num-${j}`}
                >
                  {j + 1}
                </button>
              ) : (
                <span className="text-center text-[15px] font-semibold tabular text-chu-phu" data-testid={`set-num-${j}`}>
                  {j + 1}
                </span>
              )}
              {rec ? (
                <span className="min-w-0 pl-[6px]" data-testid={`set-prev-${j}`} data-record="true">
                  <span className="inline-flex h-[22px] items-center rounded-full bg-cuc-quang-nhat px-[6px] text-[13px] leading-[18px] font-semibold whitespace-nowrap text-thu shadow-[inset_0_0_0_1px_rgb(15_117_83/0.35)]">
                    Kỷ lục
                  </span>
                </span>
              ) : (
                <span className="min-w-0 truncate pl-[10px] text-[13px] leading-[18px] text-chu-phu tabular" data-testid={`set-prev-${j}`}>
                  {formatPrev(previous[j], unit, isSec)}
                </span>
              )}
              {hasLoad && (
                <button
                  type="button"
                  className={`${box(on, changed(j, 'load'))} ${ink(s)} w-full`}
                  onClick={() => onEdit(j, 'load')}
                  aria-label={`Hiệp ${j + 1}${kind}, mức ${loadBox(s.load, unit)}${hint}. Chạm để sửa`}
                  data-testid={`set-load-${j}`}
                  data-suggested={isSuggested(s) || undefined}
                >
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
                    aria-label={`Hiệp ${j + 1}${kind}, ${reps} ${word}${hint}. Chạm để sửa`}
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
                  className={`${box(false, changed(j, 'reps'))} ${ink(s)} w-[60px] justify-self-center`}
                  onClick={() => onEdit(j, 'reps')}
                  aria-label={`Hiệp ${j + 1}${kind}, ${reps} ${word}${hint}. Chạm để sửa`}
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
                aria-label={`Hiệp ${j + 1}${kind} xong${rec ? ', kỷ lục' : ''}`}
                onClick={() => onTick(j)}
                className="press flex h-[44px] w-[44px] items-center justify-center"
                data-testid={`set-tick-${j}`}
              >
                <TickMark done={s.done} halo={!edit && halo === j} />
              </button>
            </li>,
          ];
        })}
      </ol>
      {onAdd && (
        // Hàng nút dưới bảng, bên trái (xa cột ✓). Bớt chỉ hiện khi có cái để bớt: hiệp của đề bài không bớt được.
        <div className="mt-[4px] flex items-center gap-[24px] pl-[6px]" data-testid="set-actions">
          <RowAction onClick={onAdd} disabled={log.sets.length >= LOG_SETS_MAX} data-testid="set-add">
            <Sign plus />
            Thêm hiệp
          </RowAction>
          {lastIsExtra && onRemove && (
            <RowAction onClick={onRemove} aria-label={`Bớt hiệp ${log.sets.length}`} data-testid="set-remove">
              <Sign />
              Bớt
            </RowAction>
          )}
        </div>
      )}
    </div>
  );
}
