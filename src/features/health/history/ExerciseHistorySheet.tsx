/**
 * Từng buổi của một bài (D-120): chạm một dòng ở "Mức tạ từng bài". Đầu bảng là hình, tên, mức đầu → mức mới nhất; dưới là
 * mọi buổi đã tập, mới nhất trước: ngày, các hiệp ("65 kg × 12, 12, 11"), còn sức, "thay cho …" khi buổi đó tập thay.
 */
import { useUI } from '../../../app/ui';
import { dateLabel, type ExerciseProgress } from '../../../domain/health/progress';
import { Sheet } from '../../../ui/Sheet';
import { ExerciseThumb } from '../ExerciseThumb';

export function ExerciseHistorySheet({ progress, onClose }: { progress: ExerciseProgress; onClose: () => void }) {
  const { today } = useUI();
  const { exercise, points } = progress;
  return (
    <Sheet title="Từng buổi tập" onClose={onClose}>
      <div className="flex items-center gap-3 pb-2">
        <ExerciseThumb exercise={exercise} size={48} decorative />
        <div className="flex min-w-0 flex-col">
          <span className="text-[15px] leading-5 font-semibold [overflow-wrap:anywhere]" data-testid="health-ex-sheet-name">
            {exercise.name}
          </span>
          <span className="text-[13px] leading-[18px] text-chu-phu tabular">
            {progress.trend} · {points.length} buổi
          </span>
        </div>
      </div>
      <ul className="m-0 flex list-none flex-col p-0" aria-label={`Các buổi tập ${exercise.name}`}>
        {[...points].reverse().map((p) => (
          <li key={p.index} className="flex gap-3 border-t border-ke-nhat py-3" data-testid="health-ex-session">
            <span className="w-[68px] shrink-0 pt-px text-[13px] leading-5 font-semibold tabular">{dateLabel(p.date, today)}</span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[15px] leading-5 tabular">{p.setsText}</span>
              {p.effort && <span className="text-[13px] leading-[18px] text-chu-phu">{p.effort}</span>}
              {p.replaced && <span className="text-[13px] leading-[18px] text-chu-phu">thay cho {p.replaced}</span>}
            </span>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
