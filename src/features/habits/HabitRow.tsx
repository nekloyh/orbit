/** Một dòng thói quen: tên, mục tiêu và chuỗi ngày, nút tròn check-in 44pt. Chạm để đánh dấu, chạm lại để bỏ; có hoàn tác. */
import { useUI } from '../../app/ui';
import { currentStreak, metOn } from '../../domain/habits';
import type { Habit, HabitLog } from '../../domain/types';
import { setHabitDone } from '../../db/repo';
import { CheckCircle } from '../../ui/CheckCircle';
import { Icon } from '../../ui/Icon';

export function targetText(perWeek: number): string {
  return perWeek >= 7 ? 'Mỗi ngày' : `${perWeek} ngày mỗi tuần`;
}

export function HabitRow({ habit, logs, date }: { habit: Habit; logs: HabitLog[]; date: string }) {
  const ui = useUI();
  const done = logs.some((l) => l.habitId === habit.id && l.date === date);
  const weekMet = !done && habit.perWeek < 7 && metOn(habit, logs, date);
  const streak = currentStreak(habit, logs, ui.today);

  const toggle = async () => {
    const next = !done;
    await setHabitDone(habit.id, date, next);
    // Hoàn tác là thao tác ngược lại; ngày bắt đầu tự lùi hoặc tiến theo check-in bù (D-29).
    ui.showToast({
      text: next ? `Đã xong "${habit.name}"` : `Đã bỏ đánh dấu "${habit.name}"`,
      undo: () => setHabitDone(habit.id, date, !next),
    });
  };

  return (
    <li className="flex min-h-[61px] items-center gap-3 border-b border-ke-nhat py-2 last:border-b-0" data-testid="habit-row">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] leading-[22px] font-semibold">{habit.name}</div>
        <div className="flex items-center gap-1 text-[13px] leading-4 text-chu-phu">
          <span>{targetText(habit.perWeek)}</span>
          {weekMet && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-muc" data-testid="habit-week-met">
                Đủ tuần
              </span>
            </>
          )}
          {streak.value > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <Icon name="flame" size={13} stroke={2} className="text-muc" />
              <span className="font-semibold text-muc" data-testid="habit-streak">
                Chuỗi {streak.value} {streak.unit}
              </span>
            </>
          )}
        </div>
      </div>
      <CheckCircle done={done} onClick={() => void toggle()} label={`${habit.name}: ${done ? 'đã xong' : 'chưa xong'}`} testId="habit-check" />
    </li>
  );
}
