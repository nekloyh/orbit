/**
 * Từng buổi của một bài, qua mọi chu kỳ (D-120; mọi chu kỳ từ v0.17.7, trang phác mục 11). Mở từ một dòng ở "Mức tạ từng bài" và
 * từ ⋯ → Lịch sử bài này lúc đang tập. Đầu bảng: hình, tên, mức đầu → mức mới nhất, kỷ lục, đường mức tạ. Dưới là mọi buổi, mới
 * nhất trước, chia khúc theo lịch (chỉ một lịch thì không có tiêu đề khúc): ngày, các hiệp, còn sức, "thay cho …".
 */
import { useUI } from '../../../app/ui';
import type { ExerciseHistory, HistorySegment } from '../../../domain/health/exerciseHistory';
import { dateLabel } from '../../../domain/health/progress';
import { formatDayLabel } from '../../../domain/health/view';
import { Sheet } from '../../../ui/Sheet';
import { ExerciseThumb } from '../ExerciseThumb';
import { HistoryChart } from './HistoryChart';

function Sessions({ segment, name }: { segment: HistorySegment; name: string }) {
  const { today } = useUI();
  return (
    // D-133: các buổi là một nhóm dòng trong thẻ trắng bo 20, tách nhau bằng khoảng trống, không kẻ.
    <ul className="card m-0 flex list-none flex-col rounded-[20px] px-0 py-1" aria-label={`Các buổi tập ${name}, ${segment.title}`}>
      {[...segment.points].reverse().map((p) => (
        <li key={p.index} className="flex gap-3 px-4 py-3" data-testid="health-ex-session">
          <span className="w-[68px] shrink-0 pt-px text-[13px] leading-5 font-semibold tabular">{dateLabel(p.date, today)}</span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[15px] leading-5 tabular">{p.setsText}</span>
            {p.effort && <span className="text-[13px] leading-[18px] text-chu-phu">{p.effort}</span>}
            {p.replaced && <span className="text-[13px] leading-[18px] text-chu-phu">thay cho {p.replaced}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ExerciseHistorySheet({ history, onClose }: { history: ExerciseHistory; onClose: () => void }) {
  const { today } = useUI();
  const { exercise, segments, record, values } = history;
  const many = segments.length > 1;
  return (
    <Sheet title="Từng buổi tập" onClose={onClose}>
      <div className="flex items-center gap-3 pb-2">
        <ExerciseThumb exercise={exercise} size={48} decorative />
        <div className="flex min-w-0 flex-col">
          <span className="text-[15px] leading-5 font-semibold [overflow-wrap:anywhere]" data-testid="health-ex-sheet-name">
            {exercise.name}
          </span>
          <span className="text-[13px] leading-[18px] text-chu-phu tabular" data-testid="health-ex-sheet-trend">
            {history.trend} · {history.sessions} buổi{many && ` · ${segments.length} lịch`}
          </span>
        </div>
      </div>
      {record && (
        <p className="m-0 mb-2 rounded-[16px] bg-cuc-quang-nhat px-3.5 py-2.5 text-[13px] leading-[18px] font-semibold text-thu tabular" data-testid="health-ex-record">
          Kỷ lục: {record.text} · {formatDayLabel(record.date, today).replace(/^Hôm/, 'hôm')}
        </p>
      )}
      {values.length > 1 && <HistoryChart values={values} breaks={history.breaks} label={`${exercise.name}: ${history.trend}, ${values.length} buổi`} />}
      {segments.map((s) => (
        <section key={s.planId} data-testid="health-ex-segment">
          {many && <h3 className="m-0 px-4 pt-4 pb-2 text-[13px] leading-[18px] font-semibold text-chu-phu tabular [overflow-wrap:anywhere]">{s.title}</h3>}
          <Sessions segment={s} name={exercise.name} />
        </section>
      ))}
    </Sheet>
  );
}
