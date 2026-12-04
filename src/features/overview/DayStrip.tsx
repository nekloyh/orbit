/**
 * Lịch Tổng quan v0.8 (D-70): mặc định chỉ một hàng, tuần có hôm nay; chạm tên tháng để mở cả tháng tại chỗ.
 * Ô tròn 44, mỗi ô một tín hiệu: nền Nắng nhạt là trong mức ngày, nền cam nhạt là vượt mức, không nền là không tiêu.
 * Hôm nay là ô Đêm; ngày đang xem có viền Đêm 1,5; ngày chưa tới chữ mờ. Khi mở cả tháng, vuốt ngang để đổi tháng.
 * Ngày dự báo hết tiền để tiêu (D-76) có viền Hoàng hôn.
 * Số tiền trong ô và hai dấu (tiền vào, hóa đơn) không còn vẽ trên ô; VoiceOver vẫn đọc đủ trong nhãn của ô.
 */
import { useRef } from 'react';
import type { CalendarCell } from '../../domain/calendar';

const WEEK = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export function DayStrip({
  id,
  cells,
  leading,
  open,
  selected,
  onPick,
  onSwipe,
  label,
  cellLabel,
  runOut,
}: {
  id: string;
  cells: CalendarCell[];
  /** Số ô trống trước ngày 1 (thứ Hai = 0). */
  leading: number;
  /** Cả tháng; false thì chỉ hàng có hôm nay (tháng không có hôm nay thì luôn mở). */
  open: boolean;
  selected: string;
  onPick: (date: string) => void;
  onSwipe?: (dir: 1 | -1) => void;
  label: string;
  cellLabel: (c: CalendarCell) => string;
  /** Ngày dự báo hết tiền để tiêu. */
  runOut?: string | null;
}) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const slots: (CalendarCell | null)[] = [...Array.from({ length: leading }, () => null), ...cells];
  while (slots.length % 7) slots.push(null);
  const todayAt = slots.findIndex((c) => c?.isToday);
  const shown = open || todayAt < 0 ? slots : slots.slice(todayAt - (todayAt % 7), todayAt - (todayAt % 7) + 7);
  return (
    <div id={id}>
      <div className="grid grid-cols-7 text-center text-[11px] leading-[14px] text-chu-phu" aria-hidden="true">
        {WEEK.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div
        role="group"
        aria-label={label}
        className="mt-2 grid grid-cols-7 justify-items-center gap-y-1.5 tabular"
        data-testid="calendar"
        data-open={open || todayAt < 0 || undefined}
        onTouchStart={(e) => {
          const t = e.touches[0];
          if (t) start.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          const s = start.current;
          const t = e.changedTouches[0];
          start.current = null;
          if (!s || !t || !onSwipe) return;
          const dx = t.clientX - s.x;
          if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(t.clientY - s.y) * 1.5) return;
          onSwipe(dx > 0 ? -1 : 1);
        }}
      >
        {shown.map((c, i) => (c ? <Day key={c.date} c={c} selected={c.date === selected} onPick={onPick} label={cellLabel(c)} runOut={c.date === runOut} /> : <div key={`b${i}`} className="h-11" />))}
      </div>
    </div>
  );
}

function Day({ c, selected, onPick, label, runOut }: { c: CalendarCell; selected: boolean; onPick: (d: string) => void; label: string; runOut: boolean }) {
  const look = c.isToday
    ? 'bg-muc text-giay font-semibold shadow-[0_1px_2px_rgba(23,23,43,0.3),0_8px_14px_-6px_rgba(23,23,43,0.5)]'
    : c.isFuture
      ? 'text-chu-phu/70'
      : `font-semibold text-muc ${c.level === 1 ? 'bg-lich-trong' : c.level > 1 ? 'bg-lich-vuot' : ''}`;
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      aria-current={c.isToday ? 'date' : undefined}
      disabled={c.isFuture}
      onClick={() => onPick(c.date)}
      data-date={c.date}
      data-level={c.level}
      data-run-out={runOut || undefined}
      className={`press flex h-11 w-11 items-center justify-center rounded-full text-[15px] ${look} ${selected && !c.isToday ? 'shadow-[inset_0_0_0_1.5px_#17172b]' : runOut && !c.isToday ? 'shadow-[inset_0_0_0_1.5px_var(--color-nhiet-4)]' : ''}`}
    >
      {c.day}
    </button>
  );
}
