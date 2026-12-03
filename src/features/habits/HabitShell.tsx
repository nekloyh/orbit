/** Tracker Thói quen (H-01): 4 tab Hôm nay, Lịch, Thống kê, Thói quen; nút + ở giữa thêm thói quen. Tải sau, không nằm trong gói chính. */
import { useState } from 'react';
import { useHabitLogs, useHabits, useThemeColor } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { BottomNav, type NavTab } from '../../ui/BottomNav';
import { HabitCalendarScreen } from './HabitCalendarScreen';
import { HabitListScreen } from './HabitListScreen';
import { HabitStatsScreen } from './HabitStatsScreen';
import { PAPER, SURFACE_TOP } from '../../ui/theme';
import { TodayScreen } from './TodayScreen';

type HabitTab = 'today' | 'calendar' | 'stats' | 'list';

const TABS: NavTab<HabitTab>[] = [
  { id: 'today', label: 'Hôm nay', icon: 'today' },
  { id: 'calendar', label: 'Lịch', icon: 'calendar' },
  { id: 'stats', label: 'Thống kê', icon: 'stats' },
  { id: 'list', label: 'Thói quen', icon: 'flame' },
];

export function HabitShell() {
  const ui = useUI();
  const [tab, setTab] = useState<HabitTab>('today');
  const habits = useHabits();
  const logs = useHabitLogs();
  // D-63: mọi tab mở đầu bằng dải Trăng.
  useThemeColor(ui.pages.length === 0 ? SURFACE_TOP : PAPER);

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
      <BottomNav tabs={TABS} active={tab} onTab={setTab} fab={{ label: 'Thêm thói quen', onClick: () => ui.openSheet({ name: 'habit' }), testId: 'fab-habit' }} />
    </>
  );
}
