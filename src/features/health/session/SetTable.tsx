/**
 * Bảng hiệp của một bài: Hiệp · Lần trước · Mức · Lần · ✓. Hai ô Mức và Lần là nút mở bảng chỉnh số; ✓ tích hiệp.
 * Hàng hiệp đầu tiên chưa tích là "hiệp hiện tại", nền xanh nhạt. Bài thân người không có cột Mức; bài giữ tư thế đếm giây.
 */
import { formatNum, formatPrev, loadBox } from '../../../domain/health/sessionView';
import type { ExerciseLog, LoadUnit, SetLog } from '../../../domain/health/types';
import { Icon } from '../../../ui/Icon';

export function SetTable({
  log,
  unit,
  isSec,
  previous,
  onTick,
  onEdit,
}: {
  log: ExerciseLog;
  unit: LoadUnit;
  /** Bài giữ tư thế: số ở cột Lần là giây. */
  isSec: boolean;
  previous: readonly SetLog[];
  onTick: (j: number) => void;
  onEdit: (j: number, field: 'load' | 'reps') => void;
}) {
  const hasLoad = unit !== 'thân';
  const cols = hasLoad ? '30px minmax(0,1fr) 84px 60px 44px' : '30px minmax(0,1fr) 84px 44px';
  const current = log.sets.findIndex((s) => !s.done);
  const head = 'text-[13px] leading-[18px] text-chu-phu';
  return (
    <div role="group" aria-label="Các hiệp" data-testid="set-table">
      <div className="grid items-end gap-2 px-2 pb-1" style={{ gridTemplateColumns: cols }} aria-hidden="true">
        <span className={head}>Hiệp</span>
        <span className={head}>Lần trước</span>
        {hasLoad && <span className={`${head} text-center`}>Mức</span>}
        <span className={`${head} text-center`}>{isSec ? 'Giây' : 'Lần'}</span>
        <span />
      </div>
      <ol className="m-0 flex list-none flex-col gap-0.5 p-0">
        {log.sets.map((s, j) => {
          const on = j === current;
          const box = `press no-select flex h-11 w-full items-center justify-center rounded-xl px-1 text-[15px] font-semibold tabular text-muc ${on ? 'bg-giay shadow-[0_0_0_1px_rgb(15_117_83/0.25)]' : 'bg-nen-phim'}`;
          return (
            <li key={j} className={`grid items-center gap-2 rounded-2xl px-2 py-1 ${on ? 'bg-cuc-quang-nhat' : ''}`} style={{ gridTemplateColumns: cols }} data-testid="set-row" aria-current={on ? 'step' : undefined}>
              <span className="text-[15px] font-semibold tabular text-chu-phu">{j + 1}</span>
              <span className="min-w-0 truncate text-[13px] leading-[18px] text-chu-phu tabular" data-testid={`set-prev-${j}`}>
                {formatPrev(previous[j], unit, isSec)}
              </span>
              {hasLoad && (
                <button type="button" className={box} onClick={() => onEdit(j, 'load')} aria-label={`Hiệp ${j + 1}, mức ${loadBox(s.load, unit)}. Chạm để sửa`} data-testid={`set-load-${j}`}>
                  {loadBox(s.load, unit)}
                </button>
              )}
              <button type="button" className={box} onClick={() => onEdit(j, 'reps')} aria-label={`Hiệp ${j + 1}, ${formatNum(s.reps)} ${isSec ? 'giây' : 'lần'}. Chạm để sửa`} data-testid={`set-reps-${j}`}>
                {formatNum(s.reps)}
              </button>
              <button
                type="button"
                role="checkbox"
                aria-checked={s.done}
                aria-label={`Hiệp ${j + 1} xong`}
                onClick={() => onTick(j)}
                className="press flex h-11 w-11 items-center justify-center"
                data-testid={`set-tick-${j}`}
              >
                {/* Vòng chưa tích: viền chữ phụ 70%, 3,5:1 trên nền trắng và 3,2:1 trên nền xanh của hiệp hiện tại (60% chỉ 2,79:1 và 2,61:1). */}
                <span className={`flex h-8 w-8 items-center justify-center rounded-full ${s.done ? 'bg-muc text-giay' : 'border-2 border-chu-phu/70 text-transparent'}`}>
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
