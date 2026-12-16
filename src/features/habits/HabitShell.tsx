/**
 * Tracker Thói quen (H-01): 4 tab Hôm nay, Lịch, Thống kê, Thói quen; nút + ở giữa thêm thói quen. Tải sau, không nằm trong gói chính.
 * Màu trời Hoàng hôn nhạt (D-129, ./tone.ts): tracker này không dùng Trăng, Nắng.
 */
import { useEffect, useState } from 'react';
import { useHabitLogs, useHabits, useThemeColor } from '../../app/hooks';
import { useTrackerStatusWriter } from '../../app/trackerStatus';
import { useUI } from '../../app/ui';
import { habitsLine } from '../../domain/habits';
import { BottomNav, type NavTab } from '../../ui/BottomNav';
import { HabitCalendarScreen } from './HabitCalendarScreen';
import { HabitListScreen } from './HabitListScreen';
import { HabitStatsScreen } from './HabitStatsScreen';
import { GROUND } from '../../ui/theme';
import { HABIT_FAB, HABIT_TOP } from './tone';
import { TodayScreen } from './TodayScreen';

type HabitTab = 'today' | 'calendar' | 'stats' | 'list';

const TABS: NavTab<HabitTab>[] = [
  { id: 'today', label: 'Hôm nay', icon: 'today' },
  { id: 'calendar', label: 'Lịch', icon: 'calendar' },
  { id: 'stats', label: 'Thống kê', icon: 'stats' },
  { id: 'list', label: 'Thói quen', icon: 'list' },
];

export function HabitShell() {
  const ui = useUI();
  const [tab, setTab] = useState<HabitTab>('today');
  const habits = useHabits();
  const logs = useHabitLogs();
  // Tab nào cũng mở đầu bằng khối Hoàng hôn nhạt; trang chồng (Nền đất, D-133) đổi thanh trạng thái sang Nền đất.
  useThemeColor(ui.pages.length === 0 ? HABIT_TOP : GROUND);
  // Thông báo và tên tab khi giữ ngón tay thôi dùng vàng khi đang ở tracker này (src/index.css).
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.tracker = 'habits';
    return () => {
      delete root.dataset.tracker;
    };
  }, []);
  // Vòng nhỏ của Thói quen ở hàng đầu (D-129): số của hôm nay, cùng số với màn Hôm nay.
  useTrackerStatusWriter('habits', habits && logs ? habitsLine(habits, logs, ui.today) : null);

  return (
    <>
      <div className="relative min-h-0 flex-1" data-testid="habit-shell">
        {habits && logs && (
          <>
            {tab === 'today' && <TodayScreen habits={habits} logs={logs} onList={() => setTab('list')} />}
            {tab === 'calendar' && <HabitCalendarScreen habits={habits} logs={logs} />}
            {tab === 'stats' && <HabitStatsScreen habits={habits} logs={logs} />}
            {tab === 'list' && <HabitListScreen habits={habits} />}
          </>
        )}
      </div>
      <BottomNav tabs={TABS} active={tab} onTab={setTab} fab={{ label: 'Thêm thói quen', onClick: () => ui.openSheet({ name: 'habit' }), testId: 'fab-habit', toneClass: HABIT_FAB }} />
    </>
  );
}
