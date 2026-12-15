/**
 * Một tuần của chu kỳ ở tab Lịch (D-120): dòng tiêu đề bấm để mở hay gập, trong tuần mỗi buổi một dòng.
 * Buổi đã tập: ngày, tên buổi, "5 bài · 14/15 hiệp · 42 phút", nhãn sẵn sàng; chạm để xem nhật ký. Buổi kế tiếp nằm trong rãnh
 * lõm ("đang ở đây"), kèm thứ gợi ý. Buổi sau đó chỉ có tên, chữ phụ.
 */
import { useId } from 'react';
import { useUI } from '../../../app/ui';
import { dateLabel, readinessLabel, sessionStatsText, weekdayLabel, type WeekBlock, type WeekSlot } from '../../../domain/health/progress';
import { Icon } from '../../../ui/Icon';

export function WeekBlockView({ block, open, onToggle, onOpenSession }: { block: WeekBlock; open: boolean; onToggle: () => void; onOpenSession: (id: string) => void }) {
  const body = useId();
  return (
    <section className="border-t border-ke-nhat first:border-t-0" data-testid="health-week" data-week={block.week} data-open={open} data-current={block.current}>
      <h2 className="m-0">
        <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={body} className="press flex min-h-11 w-full items-center gap-2 py-1 text-left">
          <span className="text-[15px] leading-5 font-semibold">
            Tuần {block.week}
            <span className="text-[13px] leading-[18px] font-normal text-chu-phu tabular"> · {block.done}/{block.total} buổi</span>
          </span>
          {block.deload && <span className="flex h-6 items-center rounded-full bg-cuc-quang-nhat px-2.5 text-[13px] leading-none font-semibold">Tuần nhẹ</span>}
          <span className="flex-1" />
          <Icon name="down" size={16} stroke={2.4} className={`text-chu-phu ${open ? 'rotate-180' : ''}`} />
        </button>
      </h2>
      <ul id={body} hidden={!open} className="m-0 mb-2 flex list-none flex-col p-0" aria-label={`Các buổi của tuần ${block.week}`}>
        {block.slots.map((slot) => (
          <li key={slot.index}>
            <SlotRow slot={slot} onOpenSession={onOpenSession} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function SlotRow({ slot, onOpenSession }: { slot: WeekSlot; onOpenSession: (id: string) => void }) {
  const { today } = useUI();
  const hint = slot.weekday ? `gợi ý ${weekdayLabel(slot.weekday)}` : null;
  if (slot.state === 'done' && slot.session) {
    const s = slot.session;
    const tag = readinessLabel(s.readiness);
    return (
      <button type="button" onClick={() => onOpenSession(s.id)} className="press flex min-h-14 w-full items-center gap-3 py-2 text-left" data-testid="health-slot-done" aria-label={`Xem nhật ký ${slot.dayName}, ${dateLabel(s.date, today)}`}>
        <span className="w-[68px] shrink-0 text-[13px] leading-[18px] font-semibold tabular">{dateLabel(s.date, today)}</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[15px] leading-5 font-semibold [overflow-wrap:anywhere]">{slot.dayName}</span>
          <span className="text-[13px] leading-[18px] text-chu-phu tabular">{sessionStatsText(s)}</span>
          {tag && <span className="mt-1 flex h-6 w-fit items-center rounded-full bg-muc/[0.08] px-2.5 text-[13px] leading-none font-semibold">{tag}</span>}
        </span>
        <Icon name="forward" size={16} stroke={2.4} className="shrink-0 text-chu-phu" />
      </button>
    );
  }
  if (slot.state === 'next') {
    // Rãnh nằm trong cột nội dung như kẻ ngăn tuần (không tràn ra lề màn); lề trong 12 px nên cột ngày hẹp lại 12 px, để tên buổi
    // vẫn thẳng cột với tên các buổi khác.
    return (
      <div className="well my-1 flex min-h-14 items-center gap-3 rounded-2xl px-3 py-2" data-testid="health-slot-next">
        <span className="flex w-[56px] shrink-0 items-center">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-muc" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[13px] leading-[18px] font-semibold">Buổi kế tiếp</span>
          <span className="text-[15px] leading-5 font-semibold [overflow-wrap:anywhere]">{slot.dayName}</span>
        </span>
        {hint && <span className="shrink-0 text-[13px] leading-[18px] text-chu-phu tabular">{hint}</span>}
      </div>
    );
  }
  return (
    <div className="flex min-h-11 items-center gap-3 py-2 text-chu-phu" data-testid="health-slot-later">
      <span className="w-[68px] shrink-0" />
      <span className="min-w-0 flex-1 text-[15px] leading-5 [overflow-wrap:anywhere]">{slot.dayName}</span>
    </div>
  );
}
