/** Thẻ một buổi của lịch: tên, số bài, hàng hình tối đa 5 bài (+N). Có `onClick` thì chạm được (mở danh sách bài). */
import { dayThumbs, itemCountLine } from '../../../domain/health/planView';
import type { Plan, PlanDay } from '../../../domain/health/types';
import { Icon } from '../../../ui/Icon';
import { ExerciseThumb } from '../ExerciseThumb';

export function DayCard({ plan, day, onClick }: { plan: Plan; day: PlanDay; onClick?: () => void }) {
  const { shown, more } = dayThumbs(plan, day);
  const body = (
    <>
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0 text-[15px] leading-5 font-semibold [overflow-wrap:anywhere]">{day.name}</span>
        <span className="flex shrink-0 items-center gap-1 text-[13px] leading-5 text-chu-phu">
          {itemCountLine(day)}
          {onClick && <Icon name="forward" size={16} />}
        </span>
      </span>
      <span className="flex items-center gap-2" aria-hidden={onClick ? undefined : true}>
        {shown.map((ex) => (
          <ExerciseThumb key={ex.id} exercise={ex} size={44} decorative />
        ))}
        {more > 0 && <span className="text-[13px] leading-[18px] font-semibold text-chu-phu tabular">+{more}</span>}
      </span>
    </>
  );
  const cls = 'card flex w-full flex-col gap-2.5 rounded-[20px] p-4 text-left';
  return onClick ? (
    <button type="button" onClick={onClick} className={`press ${cls}`} data-testid="health-plan-day" aria-label={`${day.name}, ${itemCountLine(day)}`}>
      {body}
    </button>
  ) : (
    <div className={cls} data-testid="health-plan-day">
      {body}
    </div>
  );
}
