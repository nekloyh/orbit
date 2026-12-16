/**
 * Bảng hiệp của một bài. Chặng 4 "Đang tập" (D-132), đọc được ở tầm tay, dùng một tay giữa hai hiệp:
 * - Mỗi hàng: số hiệp · lần trước · mức × lần · vùng tích. Mức và số lần là chữ số 20 của thang chữ; không chữ nào phải đọc giữa
 *   hiệp nhỏ hơn 13. Số gợi ý (điền sẵn từ lần trước, chưa tích, chưa sửa) màu Bụi sao, số đã ghi (đã tích hay đã sửa) màu Đêm;
 *   chữ số cùng một độ đậm nên chỉ màu nói khác nhau.
 * - Vùng tích là cả phần phải của hàng (một phần ba bề ngang, cao bằng hàng): chạm chỗ nào trong vùng cũng tích, vẫn một chạm một
 *   hiệp. Vòng tích nằm thẳng một cột ở mọi hàng (tâm cách mép phải hàng 40); chưa tích là rãnh lõm (`tich-chua`), đã tích là hình
 *   đặc Cực quang đậm (`tich-xong`), như ô tích của Thói quen (D-131).
 * - Hiệp hiện tại (hàng đầu tiên chưa tích) là thẻ trắng hai tầng: tầng trên ô mức trong rãnh lõm, tầng dưới bộ đếm − số + trong
 *   rãnh lõm; vùng tích Cực quang nhạt cao cả hai tầng, có chữ "Xong" và vòng to hơn. Hàng đã xong và hàng chưa tới phẳng, không
 *   nền, chữ nhỏ hơn. Ô mức và số ở giữa bộ đếm vẫn mở bảng chỉnh số cho thay đổi lớn; − và + một chạm một lần (bài giữ: một bước
 *   giây). Bài thân người không có ô mức: tầng trên chỉ có số hiệp và lần trước.
 * - Vùng chạm: mọi nút là một hộp thật cao ít nhất 44 (−, số, + rộng 44; ô số của hàng phẳng cao bằng hàng 56), các hộp nằm cạnh
 *   nhau, không hộp nào lấn hộp nào; giữa nhóm số và vùng tích là khoảng trống, chạm hụt mép vùng tích không mở bảng số.
 * Mọi cỡ trong bảng tính bằng px, không bằng rem: chữ của app cỡ px nên không to lên theo cỡ chữ gốc của trình duyệt, còn hộp
 * tính bằng rem thì to lên và đè nhau.
 *
 * Hiệp thêm (chặng 1 mục 1): dưới bảng, bên trái, "+ Thêm hiệp"; hàng cuối là hiệp thêm thì ngay trên nó có "− Bớt" (cùng cột trái,
 * xa vùng tích hơn 100 px; đứng trên để "+ Thêm hiệp" không dời chỗ khi Bớt hiện ra lúc màn đã cuộn hết cỡ). Một vạch mảnh "Hiệp
 * thêm" đứng trên hiệp thêm đầu tiên; vạch và hàng mới nằm dưới các hàng cũ nên không hàng nào xê dịch. Số của hiệp thêm là nút
 * (bảng của hiệp: "Xóa hiệp này").
 * Kỷ lục (mục 5): hàng kỷ lục thay số ở cột "Lần trước" bằng nhãn xanh "Kỷ lục" (13 px, vừa cột 62 px). Lúc vừa tích, vòng tích có
 * quầng xanh 0,4 giây (Giảm chuyển động: không quầng).
 * `mode='edit'` (bộ sửa buổi đã lưu): không có hiệp hiện tại (không thẻ trắng, không −/+), mọi ô là hộp nền sáng chạm để sửa; ô khác
 * bản đã lưu (`baseline`) nền trắng viền trong Đêm. Nhãn Kỷ lục vẫn có, không quầng.
 */
import { type ButtonHTMLAttributes, type ReactNode, useEffect, useRef } from 'react';
import { LOG_SETS_MAX, formatNum, formatPrev, isSuggested, loadBox } from '../../../domain/health/sessionView';
import type { ExerciseLog, LoadUnit, SetLog } from '../../../domain/health/types';
import { Icon } from '../../../ui/Icon';
import { reducedMotion } from './RestPill';
import type { SessionMode } from './SessionFrame';

/**
 * Cột của mọi hàng và của hàng đầu cột: số hiệp 18 (vừa "10") · lần trước 62 (vừa "37,5 × 12", nhãn "Kỷ lục" và đầu cột "Lần trước"
 * 60 px) · mức × lần · vùng tích hơn một phần ba bề ngang (116 px ở màn 375, 128 px ở 412). Ở 375, cột mức × lần còn 121 px: vừa
 * đúng hàng dài nhất "102,5 kg × 15" (đo 16/12: 61 + 4 + 12 + 44), còn vùng tích của hiệp hiện tại vừa "Xong" cạnh vòng 48.
 * D-133: hai cột đầu từ 22 + 58 thành 18 + 62 (tổng không đổi) để đầu cột "Lần trước" không tràn sát "Mức × lần".
 */
const COLS = '18px 62px minmax(0,1fr) 34.5%';

/** Dấu − và + vẽ cùng nét để hai nút cân nhau (bộ icon chung không có dấu −). */
function Sign({ plus }: { plus?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" aria-hidden="true">
      <path d={plus ? 'M12 5v14M5 12h14' : 'M5 12h14'} />
    </svg>
  );
}

/** Quầng xanh quanh vòng tích của hàng vừa phá kỷ lục: hiện nhanh, giữ một chút rồi tan, tổng 0,4 giây. */
const HALO: Keyframe[] = [
  { boxShadow: '0 0 0 0 rgb(126 211 178 / 0.55)' },
  { boxShadow: '0 0 0 4px rgb(126 211 178 / 0.55)', offset: 0.35 },
  { boxShadow: '0 0 0 4px rgb(126 211 178 / 0)' },
];

/** Vòng tích 44 (hiệp hiện tại 48). `halo` bật thì chạy quầng một lần (không chạy khi người dùng bật Giảm chuyển động). */
function TickMark({ done, halo, big }: { done: boolean; halo: boolean; big: boolean }) {
  const ring = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ring.current;
    if (!halo || !el || typeof el.animate !== 'function' || reducedMotion()) return;
    const a = el.animate(HALO, { duration: 400, easing: 'ease-out' });
    return () => a.cancel();
  }, [halo]);
  return (
    <span
      ref={ring}
      className={`flex shrink-0 items-center justify-center rounded-full ${big ? 'h-12 w-12' : 'h-11 w-11'} ${done ? 'tich-xong text-giay' : 'tich-chua text-transparent'}`}
      data-halo={halo || undefined}
    >
      <Icon name="check" size={big ? 22 : 20} stroke={2.75} />
    </span>
  );
}

/** Mức tạ: số chữ 20, đơn vị chữ 13 ("30 kg", "nấc 7"; chưa có mức: "—"). Chữ đọc ra đúng như loadBox. */
function LoadValue({ load, unit }: { load: number | null; unit: LoadUnit }) {
  if (load === null) return <span className="ten-muc tabular">—</span>;
  const n = <span className="ten-muc tabular">{formatNum(load)}</span>;
  const u = <span className="text-[13px] leading-[18px] font-semibold">{unit === 'nấc' ? 'nấc' : 'kg'}</span>;
  // Hai chữ trong dòng (không flex): chữ đọc ra giữ đúng "30 kg" kể cả khi đọc theo bố cục (innerText).
  return (
    <span className="whitespace-nowrap">
      {unit === 'nấc' ? u : n} {unit === 'nấc' ? n : u}
    </span>
  );
}

/** Nút chữ dưới bảng ("+ Thêm hiệp", "− Bớt"): chữ 15 px, cao 44 px. */
function RowAction({ children, ...rest }: { children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className="press no-select flex h-[44px] items-center gap-[6px] pr-2 text-[15px] font-semibold text-muc disabled:text-chu-phu/50" {...rest}>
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
  /** Hàng vừa phá kỷ lục lúc tích (chỉ 'live'): vòng tích có quầng 0,4 giây. */
  halo?: number | null;
  /** Chỉ 'edit': hiệp của bản đã lưu, để ô đã sửa có viền Đêm. */
  baseline?: readonly SetLog[];
  /** "+ Thêm hiệp". Không có thì không có nút dưới bảng. */
  onAdd?: () => void;
  /** "− Bớt": bỏ hàng cuối (chỉ hiện khi hàng cuối là hiệp thêm). */
  onRemove?: () => void;
  /** Chạm số của một hiệp thêm: bảng của hiệp đó. Không có thì số chỉ để đọc. */
  onSetMenu?: (j: number) => void;
}) {
  const edit = mode === 'edit';
  const root = useRef<HTMLDivElement>(null);
  const count = useRef(log.sets.length);
  // Vừa thêm hiệp (hay Hoàn tác một lần bớt): cuộn vừa đủ để thấy hàng mới và nút dưới bảng, vì hàng mới thường rơi xuống dưới
  // viên nghỉ. Chỉ khi số hàng tăng: tích, sửa số không cuộn gì.
  useEffect(() => {
    const grew = log.sets.length > count.current;
    count.current = log.sets.length;
    if (!grew) return;
    const el = root.current?.querySelector('[data-testid="set-actions"]') ?? root.current?.querySelector('[data-testid="set-row"]:last-of-type');
    el?.scrollIntoView?.({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [log.sets.length]);
  const hasLoad = unit !== 'thân';
  const current = edit ? -1 : log.sets.findIndex((s) => !s.done);
  const firstExtra = log.sets.findIndex((s) => s.extra === true);
  const lastIsExtra = log.sets.length > 0 && log.sets[log.sets.length - 1].extra === true;
  const word = isSec ? 'giây' : 'lần';
  /** Số gợi ý Bụi sao, số đã ghi Đêm (chữ số 20 chỉ có một độ đậm). */
  const tone = (s: SetLog) => (isSuggested(s) ? 'text-chu-phu' : 'text-muc');
  /** Ô đã sửa so với bản đã lưu (chỉ 'edit'): nền trắng, viền trong 2 px màu Đêm. */
  const changed = (j: number, field: 'load' | 'reps') => {
    if (!edit || !baseline) return false;
    const b = baseline[j];
    return !b || b[field] !== log.sets[j][field];
  };
  /** Ô số của hàng phẳng: lúc tập là chữ trần cao bằng hàng; lúc sửa buổi là hộp nền sáng (chạm để sửa), ô đã sửa viền Đêm. */
  const plain = (j: number, field: 'load' | 'reps') =>
    edit
      ? `h-[44px] justify-center rounded-[12px] px-2 ${changed(j, field) ? 'bg-giay shadow-[inset_0_0_0_2px_#17172b]' : 'bg-nen-phim'}`
      : `h-[56px] ${field === 'load' ? 'pr-1' : 'pl-1'}`;
  const times = (
    <span className="w-3 shrink-0 text-center text-[13px] leading-[18px] text-chu-phu" aria-hidden="true">
      ×
    </span>
  );
  return (
    <div ref={root} role="group" aria-label="Các hiệp" data-testid="set-table" data-mode={mode}>
      <div className="grid h-[22px] items-center gap-x-1.5 pl-2 text-[13px] leading-[18px] whitespace-nowrap text-chu-phu" style={{ gridTemplateColumns: COLS }} aria-hidden="true">
        {/* D-133: "Hiệp" (28 px) tràn cột số hiệp và gần chạm "Lần trước" ở khổ 375, nên cột này ghi "#", canh giữa trên số.
            Hàng đầu cột chỉ để nhìn (aria-hidden): nhãn đọc của từng ô đã nói "Hiệp N". "Xong" canh giữa trên cột vòng tích. */}
        <span className="justify-self-center">#</span>
        <span>Lần trước</span>
        <span>{hasLoad ? `Mức × ${word}` : isSec ? 'Giây' : 'Lần'}</span>
        <span className="justify-self-end pr-[24px]">Xong</span>
      </div>
      <ol className="m-0 mt-0.5 flex list-none flex-col gap-1 p-0">
        {log.sets.map((s, j) => {
          const on = j === current;
          const extra = s.extra === true;
          const hint = isSuggested(s) ? ', gợi ý' : '';
          const kind = extra ? ', hiệp thêm' : '';
          const reps = formatNum(s.reps);
          const rec = record === j;
          const loadLabel = `Hiệp ${j + 1}${kind}, mức ${loadBox(s.load, unit)}${hint}. Chạm để sửa`;
          const repsLabel = `Hiệp ${j + 1}${kind}, ${reps} ${word}${hint}. Chạm để sửa`;
          const num =
            extra && onSetMenu ? (
              <button
                type="button"
                className={`press hit no-select h-[44px] self-center text-center text-[15px] font-semibold tabular text-chu-phu [--hit-w:44px] ${on ? 'col-start-1 row-start-1' : ''}`}
                onClick={() => onSetMenu(j)}
                aria-label={`Hiệp ${j + 1}, hiệp thêm. Chạm để xem tùy chọn`}
                aria-haspopup="dialog"
                data-testid={`set-num-${j}`}
              >
                {j + 1}
              </button>
            ) : (
              <span className={`self-center text-center text-[15px] font-semibold tabular ${on ? 'col-start-1 row-start-1 text-muc' : 'text-chu-phu'}`} data-testid={`set-num-${j}`}>
                {j + 1}
              </span>
            );
          const prev = rec ? (
            <span className={`min-w-0 self-center ${on ? 'col-start-2 row-start-1' : ''}`} data-testid={`set-prev-${j}`} data-record="true">
              <span className="inline-flex h-[22px] items-center rounded-full bg-cuc-quang-nhat px-[6px] text-[13px] leading-[18px] font-semibold whitespace-nowrap text-thu shadow-[inset_0_0_0_1px_rgb(15_117_83/0.35)]">
                Kỷ lục
              </span>
            </span>
          ) : (
            <span className={`min-w-0 self-center truncate text-[13px] leading-[18px] text-chu-phu tabular ${on ? 'col-start-2 row-start-1' : ''}`} data-testid={`set-prev-${j}`}>
              {formatPrev(previous[j], unit, isSec)}
            </span>
          );
          const tick = (
            <button
              type="button"
              role="checkbox"
              aria-checked={s.done}
              aria-label={`Hiệp ${j + 1}${kind} xong${rec ? ', kỷ lục' : ''}`}
              onClick={() => onTick(j)}
              className={
                on
                  ? 'press no-select @container col-start-4 row-span-2 row-start-1 mr-1 flex items-center justify-end gap-1.5 self-stretch rounded-[16px] bg-cuc-quang-nhat pr-3 text-[15px] font-semibold text-thu'
                  : 'press no-select flex h-[56px] w-full items-center justify-end pr-[18px]'
              }
              data-testid={`set-tick-${j}`}
            >
              {/* Chữ "Xong" chỉ khi vùng đủ rộng cho cả chữ lẫn vòng (màn hẹp hơn 360 thì chỉ còn vòng). */}
              {on && (
                <span className="hidden @min-[96px]:inline" aria-hidden="true">
                  Xong
                </span>
              )}
              <TickMark done={s.done} halo={!edit && halo === j} big={on} />
            </button>
          );
          return [
            j === firstExtra && (
              // Vạch "Hiệp thêm" chỉ để nhìn: nhãn đọc của từng hiệp thêm đã nói "hiệp thêm".
              <li key="extra" className="mx-2 mt-1.5 flex items-center gap-[8px] text-[13px] leading-[18px] whitespace-nowrap text-chu-phu" aria-hidden="true" data-testid="set-extra-divider">
                Hiệp thêm
                <span className="h-px flex-1 bg-ranh" />
              </li>
            ),
            on ? (
              // Hiệp hiện tại: thẻ trắng hai tầng, vùng tích cao cả thẻ.
              <li
                key={j}
                className="card grid gap-x-1.5 gap-y-1 rounded-[20px] py-1 pl-2"
                style={{ gridTemplateColumns: COLS, gridTemplateRows: hasLoad ? '52px 52px' : '44px 52px' }}
                data-testid="set-row"
                data-extra={extra || undefined}
                aria-current="step"
              >
                {num}
                {prev}
                {hasLoad && (
                  <button
                    type="button"
                    className={`well press no-select col-start-3 row-start-1 flex h-[52px] w-full items-center justify-center rounded-[14px] ${tone(s)}`}
                    onClick={() => onEdit(j, 'load')}
                    aria-label={loadLabel}
                    data-testid={`set-load-${j}`}
                    data-suggested={isSuggested(s) || undefined}
                  >
                    <LoadValue load={s.load} unit={unit} />
                  </button>
                )}
                <div
                  className="well col-span-2 col-start-2 row-start-2 grid h-[52px] grid-cols-[44px_minmax(44px,1fr)_44px] items-center rounded-[14px]"
                  role="group"
                  aria-label={`Hiệp ${j + 1}, số ${word}`}
                  data-testid={`set-stepper-${j}`}
                >
                  <button
                    type="button"
                    className="press no-select flex h-[52px] w-[44px] items-center justify-center text-thu disabled:text-chu-phu/50"
                    onClick={() => onStep(j, -step)}
                    disabled={s.reps <= 0}
                    aria-label={`Bớt ${formatNum(step)} ${word}`}
                    data-testid={`set-minus-${j}`}
                  >
                    <Sign />
                  </button>
                  <button
                    type="button"
                    className={`press no-select ten-muc tabular flex h-[52px] min-w-[44px] items-center justify-center ${tone(s)}`}
                    onClick={() => onEdit(j, 'reps')}
                    aria-label={repsLabel}
                    data-testid={`set-reps-${j}`}
                    data-suggested={isSuggested(s) || undefined}
                  >
                    {reps}
                  </button>
                  <button
                    type="button"
                    className="press no-select flex h-[52px] w-[44px] items-center justify-center text-thu"
                    onClick={() => onStep(j, step)}
                    aria-label={`Thêm ${formatNum(step)} ${word}`}
                    data-testid={`set-plus-${j}`}
                  >
                    <Sign plus />
                  </button>
                </div>
                {tick}
              </li>
            ) : (
              <li key={j} className="grid min-h-[56px] items-center gap-x-1.5 pl-2" style={{ gridTemplateColumns: COLS }} data-testid="set-row" data-extra={extra || undefined}>
                {num}
                {prev}
                <div className="flex min-w-0 items-center">
                  {hasLoad && (
                    <>
                      <button
                        type="button"
                        className={`press no-select flex min-w-[44px] shrink-0 items-center ${plain(j, 'load')} ${tone(s)}`}
                        onClick={() => onEdit(j, 'load')}
                        aria-label={loadLabel}
                        data-testid={`set-load-${j}`}
                        data-suggested={isSuggested(s) || undefined}
                      >
                        <LoadValue load={s.load} unit={unit} />
                      </button>
                      {times}
                    </>
                  )}
                  <button
                    type="button"
                    className={`press no-select ten-muc tabular flex min-w-[44px] shrink-0 items-center ${plain(j, 'reps')} ${tone(s)}`}
                    onClick={() => onEdit(j, 'reps')}
                    aria-label={repsLabel}
                    data-testid={`set-reps-${j}`}
                    data-suggested={isSuggested(s) || undefined}
                  >
                    {reps}
                  </button>
                </div>
                {tick}
              </li>
            ),
          ];
        })}
      </ol>
      {onAdd && (
        // Nút dưới bảng, cột trái (xa vùng tích). Bớt chỉ hiện khi có cái để bớt (hiệp của đề bài không bớt được), đứng trên
        // "+ Thêm hiệp".
        <div className="mt-1 flex flex-col items-start pl-1.5" data-testid="set-actions">
          {lastIsExtra && onRemove && (
            <RowAction onClick={onRemove} aria-label={`Bớt hiệp ${log.sets.length}`} data-testid="set-remove">
              <Sign />
              Bớt
            </RowAction>
          )}
          <RowAction onClick={onAdd} disabled={log.sets.length >= LOG_SETS_MAX} data-testid="set-add">
            <Sign plus />
            Thêm hiệp
          </RowAction>
        </div>
      )}
    </div>
  );
}
