/** H-02 danh sách thói quen: đang theo dõi (chạm để sửa), đã ẩn (hiện lại được). Thứ tự theo lúc tạo. */
import { useUI } from '../../app/ui';
import type { Habit } from '../../domain/types';
import { updateHabit } from '../../db/repo';
import { Empty, Row, SectionTitle, TextAction } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { targetText } from './HabitRow';

export function HabitListScreen({ habits }: { habits: Habit[] }) {
  const ui = useUI();
  const active = habits.filter((h) => !h.archived);
  const hidden = habits.filter((h) => h.archived);

  return (
    <div className="band-top h-full overflow-y-auto overscroll-contain" data-testid="habit-list-scroll">
      <div className="flex flex-col px-4 pb-6">
        <header className="flex h-11 items-center">
          <h1 className="ten-man m-0">Thói quen</h1>
        </header>
        <section className="mt-3 flex flex-col">
          <SectionTitle action={<TextAction onClick={() => ui.openSheet({ name: 'habit' })}>+ Thêm</TextAction>}>Đang theo dõi</SectionTitle>
          {active.length === 0 ? (
            <Empty>Chưa có thói quen nào. Bấm + để thêm.</Empty>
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
        </section>

        {hidden.length > 0 && (
          <section className="mt-6 flex flex-col">
            <SectionTitle>Đã ẩn</SectionTitle>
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
            <p className="chu-thich m-0 mt-2 text-chu-phu">Thói quen ẩn không tính vào Hôm nay, lịch và thống kê; lịch sử check-in vẫn giữ.</p>
          </section>
        )}
      </div>
    </div>
  );
}
