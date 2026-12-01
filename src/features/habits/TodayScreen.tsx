/**
 * H-03 Hôm nay (tracker Thói quen): khối Vàng "Hôm nay x/y" và thanh tổng, mỗi thói quen một dòng có nút check-in.
 * Nút ngày "Hôm nay / Hôm qua" để check-in bù cho hôm qua.
 */
import { useState } from 'react';
import { useUI } from '../../app/ui';
import { addDays, formatDayHeading } from '../../domain/dates';
import { activeOn, metOn } from '../../domain/habits';
import type { Habit, HabitLog } from '../../domain/types';
import { Button, EmptyState, Segmented, SectionTitle, TextAction, TotalBar } from '../../ui/controls';
import { TrackerHeader } from '../common/TrackerHeader';
import { HabitRow } from './HabitRow';

export function TodayScreen({ habits, logs, onList }: { habits: Habit[]; logs: HabitLog[]; onList: () => void }) {
  const ui = useUI();
  const { today } = ui;
  const [which, setWhich] = useState<'today' | 'yesterday'>('today');
  const day = which === 'today' ? today : addDays(today, -1);
  // Đang theo dõi, cộng thói quen đã ẩn nhưng còn tính vào ngày đó (ẩn hôm nay thì hôm qua vẫn tính, D-30).
  const active = habits.filter((h) => !h.archived || activeOn(h, day));
  // Đạt theo cùng quy tắc với lịch: thói quen N ngày/tuần đã đủ tuần thì ngày nghỉ cũng tính là xong.
  const done = active.filter((h) => metOn(h, logs, day)).length;
  const total = active.length;
  const left = total - done;

  return (
    <div className="band-top-vang nen-vang-tren flex h-full flex-col overflow-y-auto overscroll-none" data-testid="habit-today-scroll">
      <section className="flex shrink-0 flex-col bg-vang px-4 pb-4">
        <TrackerHeader name="Thói quen" />
        <div className="mt-0.5 text-[15px] leading-5 font-medium">{which === 'today' ? 'Hôm nay' : 'Hôm qua'}</div>
        <div className="flex items-baseline gap-1 whitespace-nowrap">
          <span className="font-so text-[76px] leading-[76px] font-extrabold tracking-[-1px] tabular" data-testid="habit-today-count">
            {done}/{total}
          </span>
        </div>
        <div className="mt-2">
          <TotalBar value={total ? done / total : 0} label={`Đã xong ${done} trên ${total} thói quen`} />
        </div>
        <p className="m-0 mt-1.5 text-[13px] leading-[18px] font-semibold" data-testid="habit-today-sub">
          {total === 0 ? 'Chưa có thói quen nào' : left === 0 ? 'Xong hết, giữ chuỗi nhé' : `Còn ${left} thói quen`}
        </p>
      </section>

      <div className="flex flex-1 flex-col bg-giay px-4 pt-3 pb-6">
        {total === 0 ? (
          <EmptyState
            title="Chưa có thói quen"
            text="Thêm một thói quen nhỏ để bắt đầu, ví dụ Đọc sách 20 phút hay Đi bộ 6.000 bước."
            action={<Button onClick={() => ui.openSheet({ name: 'habit' })}>Thêm thói quen</Button>}
          />
        ) : (
          <>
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
          </>
        )}
      </div>
    </div>
  );
}
