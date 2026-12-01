/**
 * H-06 Thống kê thói quen theo tháng: tỷ lệ hoàn thành từng thói quen, chuỗi dài nhất, số ngày đạt mọi thói quen.
 * H-07 "Gợi ý tuần này": theo quy tắc trên máy (Sprint 16 thêm AI).
 */
import { useUI } from '../../app/ui';
import { formatMonthName } from '../../domain/dates';
import { habitMonthStats, habitWeekRows, offlineHabitTips, perfectDays } from '../../domain/habits';
import { formatPercent } from '../../domain/money';
import type { Habit, HabitLog } from '../../domain/types';
import { DropButton, Empty, ProgressBar, SectionTitle } from '../../ui/controls';
import { targetText } from './HabitRow';

export function HabitStatsScreen({ habits, logs }: { habits: Habit[]; logs: HabitLog[] }) {
  const ui = useUI();
  const { today, habitMonth: month } = ui;
  const monthNo = Number(month.slice(5, 7));
  const stats = habitMonthStats(habits, logs, month, today);
  const perfect = perfectDays(habits, logs, month, today);
  // Thói quen chưa có gì đến hạn (tuần đầu chưa hết) không kéo tỷ lệ chung xuống.
  const counted = stats.filter((s) => s.expected > 0);
  const overall = counted.length ? counted.reduce((s, x) => s + x.rate, 0) / counted.length : null;
  const tips = offlineHabitTips(habitWeekRows(habits, logs, today));

  return (
    <div className="pt-safe h-full overflow-y-auto overscroll-contain" data-testid="habit-stats-scroll">
      <div className="flex flex-col px-4 pb-6">
        <header className="flex h-11 items-center justify-between">
          <h1 className="ten-man m-0">Thống kê</h1>
          <DropButton label={`Chọn tháng, đang xem tháng ${monthNo}`} onClick={() => ui.openSheet({ name: 'month', current: month, tracker: 'habits' })}>
            {formatMonthName(month, today)}
          </DropButton>
        </header>

        <div className="mt-3 grid grid-cols-2 gap-3 border-y-2 border-muc py-3">
          <div className="min-w-0">
            <div className="text-[13px] leading-[18px] text-chu-phu">Hoàn thành</div>
            <div className="font-so text-[34px] leading-[40px] font-extrabold tabular" data-testid="habit-rate">
              {overall === null ? '–' : formatPercent(overall)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[13px] leading-[18px] text-chu-phu">Ngày đạt hết</div>
            <div className="font-so text-[34px] leading-[40px] font-extrabold tabular" data-testid="habit-perfect">
              {perfect}
              <span className="ml-1 text-[16px] font-bold">ngày</span>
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
                    <span className="min-w-0 truncate text-[15px] font-bold">{s.habit.name}</span>
                    <span className="shrink-0 text-[14px] font-semibold tabular">
                      {s.expected ? `${s.done}/${s.expected} lần · ${formatPercent(s.rate)}` : 'Tính khi hết tuần đầu'}
                    </span>
                  </div>
                  {s.expected > 0 && <ProgressBar value={s.rate} label={`${s.habit.name}: ${formatPercent(s.rate)}`} />}
                  <div className="text-[12px] leading-4 text-chu-phu">
                    {targetText(s.habit.perWeek)} · Chuỗi dài nhất {s.longest.value} {s.longest.unit}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mt-6 flex flex-col" data-testid="habit-tips">
          <SectionTitle>Gợi ý tuần này</SectionTitle>
          {tips.length === 0 ? (
            <Empty>Thêm thói quen để có gợi ý.</Empty>
          ) : (
            <ul className="m-0 list-none p-0">
              {tips.map((t) => (
                <li key={t} className="flex gap-2 border-b border-ke-nhat py-2 text-[15px] leading-[22px] last:border-b-0">
                  <span aria-hidden="true" className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-muc" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="chu-thich m-0 mt-2 text-chu-phu">Gợi ý theo số ngày làm được 7 ngày qua so với 7 ngày trước đó.</p>
        </section>
      </div>
    </div>
  );
}
