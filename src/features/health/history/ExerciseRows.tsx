/**
 * Mục "Mức tạ từng bài" của tab Tiến bộ (D-120): mỗi bài đã tập một dòng: hình, tên, mức đầu → mức mới nhất (xanh khi đi lên),
 * số buổi (mọi chu kỳ, v0.17.7), nhãn "đang chững" khi hai buổi gần nhất đều hụt đáy, và các chấm nhỏ của từng buổi. Chạm dòng mở danh sách từng buổi.
 */
import type { ExerciseHistory } from '../../../domain/health/exerciseHistory';
import { ExerciseThumb } from '../ExerciseThumb';
import { Sparkline } from './Sparkline';

export function ExerciseRows({ list, onOpen, label = 'Mức tạ từng bài' }: { list: ExerciseHistory[]; onOpen: (exerciseId: string) => void; label?: string }) {
  return (
    <ul className="m-0 flex list-none flex-col p-0" aria-label={label}>
      {list.map((p) => (
        <li key={p.exercise.id}>
          <button type="button" onClick={() => onOpen(p.exercise.id)} className="press flex min-h-14 w-full items-center gap-3 py-2.5 text-left" data-testid="health-ex-row" aria-label={`${p.exercise.name}: ${p.trend}, ${p.sessions} buổi`}>
            <ExerciseThumb exercise={p.exercise} size={48} decorative />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[15px] leading-5 font-semibold [overflow-wrap:anywhere]">{p.exercise.name}</span>
              <span className={`text-[13px] leading-[18px] tabular ${p.up ? 'font-semibold text-thu' : 'text-chu-phu'}`} data-testid="health-ex-trend">
                {p.trend}
              </span>
              <span className="flex flex-wrap items-center gap-x-2 text-[13px] leading-[18px] text-chu-phu tabular">
                {p.sessions} buổi
                {p.stalled && <span className="flex h-5 items-center rounded-full bg-muc/[0.08] px-2 text-[13px] leading-none font-semibold">đang chững</span>}
              </span>
            </span>
            <Sparkline values={p.values} label={`${p.points.length} buổi gần đây`} />
          </button>
        </li>
      ))}
    </ul>
  );
}
