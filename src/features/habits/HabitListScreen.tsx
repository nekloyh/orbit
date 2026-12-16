/** H-02 danh sách thói quen: đang theo dõi (chạm để sửa), đã ẩn (hiện lại được). Thứ tự theo lúc tạo. */
import { useUI } from '../../app/ui';
import type { Habit } from '../../domain/types';
import { updateHabit } from '../../db/repo';
import { Empty, Row, SectionTitle, TextAction } from '../../ui/controls';
import { GROUP, Group } from '../../ui/Group';
import { Icon } from '../../ui/Icon';
import { targetText } from './HabitRow';
import { TabScroll } from '../../ui/TabFrame';
import { TrackerHeader } from '../common/TrackerHeader';
import { HABIT_TONE } from './tone';

export function HabitListScreen({ habits }: { habits: Habit[] }) {
  const ui = useUI();
  const active = habits.filter((h) => !h.archived);
  const hidden = habits.filter((h) => h.archived);

  return (
    <TabScroll
      testId="habit-list-scroll"
      tone={HABIT_TONE}
      band={
        <>
          <TrackerHeader />
          <h1 className="ten-man m-0 mt-1">Thói quen</h1>
        </>
      }
    >
      {/* D-133: một văn phạm danh sách cho cả app: nhóm dòng trong thẻ trắng bo 20, dòng tách bằng khoảng trống. */}
      <Group title="Đang theo dõi" action={<TextAction onClick={() => ui.openSheet({ name: 'habit' })}>+ Thêm</TextAction>} className="mt-3">
        {active.length === 0 ? (
          <div className="px-4">
            <Empty>Chưa có thói quen nào. Bấm + để thêm.</Empty>
          </div>
        ) : (
          active.map((h) => (
            <Row key={h.id} onClick={() => ui.openSheet({ name: 'habit', id: h.id })}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold">{h.name}</span>
                <span className="block text-[13px] leading-4 text-chu-phu">{targetText(h.perWeek)}</span>
              </span>
              <Icon name="forward" size={18} />
            </Row>
          ))
        )}
      </Group>

      {hidden.length > 0 && (
        <section className="mt-6 flex flex-col">
          <div className="px-4">
            <SectionTitle>Đã ẩn</SectionTitle>
          </div>
          <div className={GROUP}>
            {hidden.map((h) => (
              <Row key={h.id}>
                <span className="min-w-0 flex-1 text-chu-phu">
                  <span className="block truncate text-[15px] font-semibold">{h.name}</span>
                  <span className="block text-[13px] leading-4">{targetText(h.perWeek)}</span>
                </span>
                <TextAction
                  aria-label={`Hiện lại ${h.name}`}
                  onClick={async () => {
                    await updateHabit(h.id, { archived: false });
                    ui.showToast({ text: `Đã hiện lại "${h.name}"` });
                  }}
                >
                  Hiện lại
                </TextAction>
              </Row>
            ))}
          </div>
          <p className="chu-thich m-0 mt-2 px-4 text-chu-phu">Thói quen ẩn không tính vào Hôm nay, lịch và thống kê; lịch sử check-in vẫn giữ.</p>
        </section>
      )}
    </TabScroll>
  );
}
