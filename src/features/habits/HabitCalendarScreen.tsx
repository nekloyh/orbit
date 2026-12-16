/**
 * H-05 Lịch thói quen: ô lịch của Tài chính, màu theo tỷ lệ thói quen hoàn thành trong ngày (4 mức nhiệt),
 * ngày chưa có thói quen viền đứt. Chạm một ngày để xem và sửa check-in của ngày đó.
 */
import { useState } from 'react';
import { useUI } from '../../app/ui';
import { addMonths, formatDMShort, formatDayHeading, formatMonthName, monthOf } from '../../domain/dates';
import { activeOn, dayRatio, habitCalendar, habitsOn } from '../../domain/habits';
import type { Habit, HabitLog } from '../../domain/types';
import { DropButton, Empty, SectionTitle } from '../../ui/controls';
import { HeatCalendar, HeatLegend } from '../../ui/HeatCalendar';
import { HabitRow } from './HabitRow';
import { TabScroll } from '../../ui/TabFrame';
import { TrackerHeader } from '../common/TrackerHeader';
import { HABIT_TONE } from './tone';

export function HabitCalendarScreen({ habits, logs }: { habits: Habit[]; logs: HabitLog[] }) {
  const ui = useUI();
  const { today, habitMonth: month } = ui;
  const [picked, setPicked] = useState<string | null>(null);
  const cal = habitCalendar(habits, logs, month, today);
  const day = picked && monthOf(picked) === month ? picked : month === monthOf(today) ? today : null;
  const monthNo = Number(month.slice(5, 7));
  // Mọi thói quen đang theo dõi, kể cả thói quen tạo sau ngày đó: check-in bù thì ngày bắt đầu lùi về (D-29);
  // cộng thói quen đã ẩn nhưng còn tính vào ngày đó (D-30), để ô lịch và danh sách khớp nhau.
  const dayHabits = day ? habits.filter((h) => !h.archived || activeOn(h, day)) : [];

  return (
    <TabScroll
      testId="habit-calendar-scroll"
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
          <h1 className="ten-man m-0 mt-1">Lịch</h1>
        </>
      }
    >
      <div className="mt-3">
        <HeatCalendar
          testId="habit-calendar"
          label={`Lịch thói quen tháng ${monthNo}: ô càng đậm là ngày làm được càng nhiều thói quen, ô viền đứt là ngày chưa có thói quen`}
          leading={cal.lead}
          selected={day}
          onPick={setPicked}
          onSwipe={(dir) => {
            const next = addMonths(month, dir);
            if (next <= monthOf(today)) {
              ui.setHabitMonth(next);
              setPicked(null);
            }
          }}
          cells={cal.days.map((d) => {
            const on = d.future || d.none ? 0 : habitsOn(habits, d.date).length;
            const doneCount = on ? Math.round((dayRatio(habits, logs, d.date) ?? 0) * on) : 0;
            return {
              date: d.date,
              day: d.day,
              level: d.level,
              isToday: d.date === today,
              disabled: d.future,
              outline: d.none || d.future ? 'dashed' : 'solid',
              label: `${formatDMShort(d.date)}: ${d.future ? 'chưa tới' : d.none ? 'chưa có thói quen' : `xong ${doneCount}/${on}`}`,
              bottom: on > 0 && doneCount > 0 ? <span className="font-semibold">{doneCount}/{on}</span> : undefined,
            };
          })}
        />
        <HeatLegend low="Ít" high="Đủ hết">
          <span className="ml-2.5 h-2.5 w-3.5 rounded-[3px] border border-dashed border-vien-dut" />
          <span>Chưa có thói quen</span>
        </HeatLegend>
      </div>

      {day && (
        <section className="mt-5 flex flex-col">
          <SectionTitle>{formatDayHeading(day, today)}</SectionTitle>
          {dayHabits.length === 0 ? (
            <Empty>Ngày này chưa có thói quen nào.</Empty>
          ) : (
            <ul className="m-0 list-none p-0" data-testid="habit-day-list">
              {dayHabits.map((h) => (
                <HabitRow key={h.id} habit={h} logs={logs} date={day} />
              ))}
            </ul>
          )}
        </section>
      )}
    </TabScroll>
  );
}
