/**
 * H-03 Hôm nay (tracker Thói quen). Khối đầu là vòng ngày (D-131): mỗi thói quen của ngày là một điểm trên vòng (hơn 8 thì một
 * cung), chấm đứng ở thói quen kế tiếp; giữa vòng "Đã xong" và số; dưới vòng "Còn 2 thói quen · kế tiếp Tập gym", đủ hết thì
 * vòng khép lại thành màu xanh và "Đủ vòng hôm nay". Tích hay Hoàn tác thì chấm trượt theo vòng. Dưới khối đầu mỗi thói quen một
 * dòng có nút check-in; nút ngày "Hôm nay / Hôm qua" để check-in bù cho hôm qua. Chưa có thói quen: màn trống chung (vòng chưa
 * có chấm, một câu, một nút).
 */
import { useState } from 'react';
import { useUI } from '../../app/ui';
import { addDays, formatDayHeading } from '../../domain/dates';
import { dayCounts, metOn } from '../../domain/habits';
import type { Habit, HabitLog } from '../../domain/types';
import { Segmented, SectionTitle, TextAction } from '../../ui/controls';
import { DayOrbit, EmptyAction, EmptyBand } from '../../ui/SceneOrbit';
import { TabScroll } from '../../ui/TabFrame';
import { TrackerHeader } from '../common/TrackerHeader';
import { HabitRow } from './HabitRow';
import { HABIT_TONE } from './tone';

export function TodayScreen({ habits, logs, onList }: { habits: Habit[]; logs: HabitLog[]; onList: () => void }) {
  const ui = useUI();
  const { today } = ui;
  const [which, setWhich] = useState<'today' | 'yesterday'>('today');
  const day = which === 'today' ? today : addDays(today, -1);
  // Đang theo dõi, cộng thói quen đã ẩn nhưng còn tính vào ngày đó (D-30); đạt theo cùng quy tắc với lịch (dayCounts).
  const { active, done, total } = dayCounts(habits, logs, day);
  const met = active.map((h) => metOn(h, logs, day));
  const next = active[met.indexOf(false)];
  const dayWord = which === 'today' ? 'hôm nay' : 'hôm qua';

  if (total === 0) {
    return (
      <TabScroll
        testId="habit-today-scroll"
        tone={HABIT_TONE}
        paperClassName="pt-3"
        band={
          <>
            <TrackerHeader />
            <h1 className="sr-only">Thói quen</h1>
            <EmptyBand title="Chưa có thói quen" />
          </>
        }
      >
        <EmptyAction
          text="Thêm một thói quen nhỏ để bắt đầu, ví dụ Đọc sách 20 phút hay Đi bộ 6.000 bước."
          action="Thêm thói quen"
          onClick={() => ui.openSheet({ name: 'habit' })}
        />
      </TabScroll>
    );
  }

  return (
    <TabScroll
      testId="habit-today-scroll"
      tone={HABIT_TONE}
      paperClassName="pt-3"
      band={
        <>
          <TrackerHeader />
          <h1 className="sr-only">Thói quen</h1>
          {/* Vòng tràn hết bề ngang khối đầu như Tổng quan; số ở giữa vòng. Vẽ lại từ đầu khi đổi ngày: không trượt giữa hai ngày. */}
          <div className="relative -mx-4 mt-2" role="img" aria-label={`${which === 'today' ? 'Hôm nay' : 'Hôm qua'} xong ${done} trên ${total} thói quen`}>
            <DayOrbit key={day} done={met} />
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center" aria-hidden="true">
              <div className="text-[13px] leading-[18px] text-chu-phu">{which === 'today' ? 'Đã xong' : 'Hôm qua đã xong'}</div>
              <div className="so-lon tabular whitespace-nowrap" data-testid="habit-today-count">
                {done}/{total}
              </div>
            </div>
          </div>
          <p className="m-0 mt-1 flex justify-center gap-1 text-center text-[13px] leading-[18px] whitespace-nowrap text-chu-phu" aria-live="polite" data-testid="habit-today-sub">
            {next ? (
              <>
                <span>
                  Còn <b className="font-semibold text-muc">{total - done}</b> thói quen · kế tiếp
                </span>{' '}
                <b className="min-w-0 truncate font-semibold text-muc">{next.name}</b>
              </>
            ) : (
              <span>
                <b className="font-semibold text-muc">Đủ vòng</b> {dayWord}
              </span>
            )}
          </p>
        </>
      }
    >
      <Segmented
        label="Ngày check-in"
        value={which}
        onChange={setWhich}
        options={[
          { value: 'today', label: 'Hôm nay' },
          { value: 'yesterday', label: 'Hôm qua' },
        ]}
      />
      <section className="mt-5 flex flex-col">
        <SectionTitle action={<TextAction onClick={onList}>Sửa</TextAction>}>{formatDayHeading(day, today)}</SectionTitle>
        <ul className="m-0 list-none p-0">
          {active.map((h) => (
            <HabitRow key={h.id} habit={h} logs={logs} date={day} />
          ))}
        </ul>
      </section>
    </TabScroll>
  );
}
