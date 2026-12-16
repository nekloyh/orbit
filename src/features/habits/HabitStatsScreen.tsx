/**
 * H-06 Thống kê thói quen theo tháng: tỷ lệ hoàn thành từng thói quen, chuỗi dài nhất, số ngày đạt mọi thói quen.
 * H-07 "Gợi ý tuần này": bằng AI nếu có, không thì theo quy tắc trên máy (HabitTips).
 */
import { useUI } from '../../app/ui';
import { formatMonthName } from '../../domain/dates';
import { habitMonthStats, habitWeekRows, perfectDays } from '../../domain/habits';
import { formatPercent } from '../../domain/money';
import type { Habit, HabitLog } from '../../domain/types';
import { DropButton, Empty, ProgressBar, SectionTitle } from '../../ui/controls';
import { targetText } from './HabitRow';
import { HabitTips } from './HabitTips';
import { TabScroll } from '../../ui/TabFrame';
import { TrackerHeader } from '../common/TrackerHeader';
import { HABIT_TONE } from './tone';

export function HabitStatsScreen({ habits, logs }: { habits: Habit[]; logs: HabitLog[] }) {
  const ui = useUI();
  const { today, habitMonth: month } = ui;
  const monthNo = Number(month.slice(5, 7));
  const stats = habitMonthStats(habits, logs, month, today);
  const perfect = perfectDays(habits, logs, month, today);
  // Thói quen chưa có gì đến hạn (tuần đầu chưa hết) không kéo tỷ lệ chung xuống.
  const counted = stats.filter((s) => s.expected > 0);
  const overall = counted.length ? counted.reduce((s, x) => s + x.rate, 0) / counted.length : null;

  return (
    <TabScroll
      testId="habit-stats-scroll"
      tone={HABIT_TONE}
      band={
        <>
          <TrackerHeader
            control={
              <DropButton label={`Chọn tháng, đang xem tháng ${monthNo}`} onClick={() => ui.openSheet({ name: 'month', current: month, tracker: 'habits' })}>
                {formatMonthName(month, today)}
              </DropButton>
            }
          />
          <h1 className="ten-man m-0 mt-1">Thống kê</h1>
        </>
      }
    >
      <div className="mt-3 grid grid-cols-2 gap-3 border-y border-ke-nhat py-3">
        <div className="min-w-0">
          <div className="text-[13px] leading-[18px] text-chu-phu">Hoàn thành</div>
          <div className="ten-man tabular" data-testid="habit-rate">
            {overall === null ? '–' : formatPercent(overall)}
          </div>
        </div>
        <div className="min-w-0">
          <div className="text-[13px] leading-[18px] text-chu-phu">Ngày đạt hết</div>
          <div className="ten-man tabular" data-testid="habit-perfect">
            {perfect}
            <span className="ml-1 don-vi">ngày</span>
          </div>
        </div>
      </div>

      <section className="mt-6 flex flex-col">
        <SectionTitle>Từng thói quen</SectionTitle>
        {stats.length === 0 ? (
          <Empty>Chưa có thói quen nào trong tháng này.</Empty>
        ) : (
          <ul className="m-0 list-none p-0">
            {stats.map((s) => (
              <li key={s.habit.id} className="flex flex-col gap-1.5 border-b border-ke-nhat py-3 last:border-b-0" data-testid="habit-stat">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate text-[15px] font-semibold">{s.habit.name}</span>
                  <span className="shrink-0 text-[15px] font-semibold tabular">
                    {s.expected ? `${s.done}/${s.expected} lần · ${formatPercent(s.rate)}` : 'Tính khi hết tuần đầu'}
                  </span>
                </div>
                {s.expected > 0 && <ProgressBar value={s.rate} label={`${s.habit.name}: ${formatPercent(s.rate)}`} />}
                <div className="text-[13px] leading-4 text-chu-phu">
                  {targetText(s.habit.perWeek)} · Chuỗi dài nhất {s.longest.value} {s.longest.unit}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <HabitTips rows={habitWeekRows(habits, logs, today)} />
    </TabScroll>
  );
}
