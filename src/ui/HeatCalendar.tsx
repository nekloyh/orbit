/**
 * Lịch tháng theo ô nhiệt (thiết kế "Main"): 7 cột T2–CN, ô cao 40, 4 mức nhiệt, ô trống viền đứt.
 * Dùng chung cho lịch chi tiêu (Tài chính) và lịch tỷ lệ hoàn thành (Thói quen). Vuốt ngang để đổi tháng.
 */
import { type ReactNode, useRef } from 'react';

export type HeatLevel = 0 | 1 | 2 | 3 | 4;

export const HEAT_BG = ['', 'bg-nhiet-1', 'bg-nhiet-2', 'bg-nhiet-3', 'bg-nhiet-4'] as const;
const WEEK = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export interface HeatCell {
  date: string;
  day: number;
  level: HeatLevel;
  isToday: boolean;
  disabled: boolean;
  /** Nhãn đọc cho VoiceOver, ví dụ "3/12: chi 45.000 ₫". */
  label: string;
  /** Góc phải trên (chấm có thu nhập). */
  corner?: ReactNode;
  /** Dòng dưới trong ô (số tiền). */
  bottom?: ReactNode;
  /** Viền của ô mức 0: đứt (không có gì) hay liền (có nhưng chưa làm). Mặc định đứt. */
  outline?: 'dashed' | 'solid';
}

export function HeatCalendar({
  cells,
  leading,
  selected,
  onPick,
  onSwipe,
  label,
  testId = 'calendar',
}: {
  cells: HeatCell[];
  /** Số ô trống trước ngày 1 (thứ Hai = 0). */
  leading: number;
  selected: string | null;
  onPick: (date: string) => void;
  onSwipe?: (dir: 1 | -1) => void;
  label: string;
  testId?: string;
}) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return (
    <>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] leading-4 text-chu-phu" aria-hidden="true">
        {WEEK.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div
        role="group"
        aria-label={label}
        className="mt-1 grid grid-cols-7 gap-1 o-lich tabular"
        data-testid={testId}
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
        {Array.from({ length: leading }, (_, i) => (
          <div key={`l${i}`} />
        ))}
        {cells.map((c) => (
          <HeatDay key={c.date} c={c} selected={c.date === selected} onPick={onPick} />
        ))}
      </div>
    </>
  );
}

function HeatDay({ c, selected, onPick }: { c: HeatCell; selected: boolean; onPick: (d: string) => void }) {
  const filled = c.level > 0;
  return (
    <button
      type="button"
      aria-label={c.label}
      aria-pressed={selected}
      disabled={c.disabled}
      onClick={() => onPick(c.date)}
      data-date={c.date}
      data-level={c.level}
      className={`flex h-9 flex-col justify-between rounded-lg pt-1 pr-1 pb-[3px] pl-[5px] text-left text-muc ${filled ? HEAT_BG[c.level] : `border border-vien-dut ${c.outline === 'solid' ? 'border-solid' : 'border-dashed'}`} ${selected ? 'shadow-[inset_0_0_0_2px_#17172b]' : ''}`}
    >
      <span className="flex items-center justify-between">
        <span className={selected || c.isToday ? 'font-semibold' : ''} style={c.isToday && !selected ? { textDecoration: 'underline', textUnderlineOffset: 2 } : undefined}>
          {c.day}
        </span>
        {c.corner}
      </span>
      {c.bottom}
    </button>
  );
}

/** Chú thích 4 mức nhiệt: "Ít ▢▢▢▢ Nhiều", thêm phần riêng của từng lịch ở cuối. */
export function HeatLegend({ low, high, children }: { low: string; high: string; children?: ReactNode }) {
  return (
    <div className="mt-1.5 flex items-center gap-1.5 text-[11px] leading-4 text-chu-phu" aria-hidden="true">
      <span>{low}</span>
      {[1, 2, 3, 4].map((l) => (
        <span key={l} className={`h-2.5 w-3.5 rounded-[3px] ${HEAT_BG[l]}`} />
      ))}
      <span>{high}</span>
      {children}
    </div>
  );
}
