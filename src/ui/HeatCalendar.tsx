/**
 * Lịch tháng (D-64, bản final v0.7 mục 7): 7 cột T2–CN, ô 46 cao bo 11, số ngày 13 đậm, số tiền 11.
 * Hôm nay: cả ô nền Đêm, số ngày trắng, số tiền Trăng. Ngày đang xem (khác hôm nay): viền Đêm 1,5. Ngày chưa tới: chữ Bụi sao.
 * Dùng chung cho lịch chi tiêu (Tài chính, ba mức) và lịch thói quen (bốn mức, có viền cho ngày trống). Vuốt ngang để đổi tháng.
 */
import { type ReactNode, useRef } from 'react';

export type HeatLevel = 0 | 1 | 2 | 3 | 4;

/** Bốn mức của lịch thói quen. */
export const HEAT_BG = ['', 'bg-nhiet-1', 'bg-nhiet-2', 'bg-nhiet-3', 'bg-nhiet-4'] as const;
/** Ba mức của lịch chi tiêu theo mức ngày (D-64). */
export const DAY_BG = ['', 'bg-lich-1', 'bg-lich-2', 'bg-lich-3'] as const;
const WEEK = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export interface HeatCell {
  date: string;
  day: number;
  level: HeatLevel;
  isToday: boolean;
  disabled: boolean;
  /** Nhãn đọc cho VoiceOver, ví dụ "3/12: chi 45.000 ₫". */
  label: string;
  /** Dấu ở góc phải trên (chấm có tiền vào, hình thoi hóa đơn). */
  corner?: ReactNode;
  /** Dòng dưới trong ô (số tiền). */
  bottom?: ReactNode;
  /** Lịch thói quen: viền của ô mức 0, đứt (chưa có thói quen) hay liền (có nhưng chưa làm). Lịch chi tiêu không viền. */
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
  palette = HEAT_BG,
}: {
  cells: HeatCell[];
  /** Số ô trống trước ngày 1 (thứ Hai = 0). */
  leading: number;
  selected: string | null;
  onPick: (date: string) => void;
  onSwipe?: (dir: 1 | -1) => void;
  label: string;
  testId?: string;
  palette?: readonly string[];
}) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return (
    <>
      <div className="grid grid-cols-7 gap-[3px] text-center text-[11px] leading-[22px] text-chu-phu" aria-hidden="true">
        {WEEK.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div
        role="group"
        aria-label={label}
        className="grid grid-cols-7 gap-[3px] tabular"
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
          <HeatDay key={c.date} c={c} selected={c.date === selected} onPick={onPick} palette={palette} />
        ))}
      </div>
    </>
  );
}

function HeatDay({ c, selected, onPick, palette }: { c: HeatCell; selected: boolean; onPick: (d: string) => void; palette: readonly string[] }) {
  const look = c.isToday
    ? 'bg-muc text-giay'
    : `${c.level > 0 ? palette[c.level] : ''} ${c.disabled ? 'text-chu-phu' : 'text-muc'} ${c.outline && c.level === 0 ? `border border-vien-dut ${c.outline === 'solid' ? 'border-solid' : 'border-dashed'}` : ''}`;
  return (
    <button
      type="button"
      aria-label={c.label}
      aria-pressed={selected}
      aria-current={c.isToday ? 'date' : undefined}
      disabled={c.disabled}
      onClick={() => onPick(c.date)}
      data-date={c.date}
      data-level={c.level}
      className={`relative flex h-[46px] flex-col items-start rounded-[11px] pt-1 pr-1 pl-1.5 text-left ${look} ${selected && !c.isToday ? 'shadow-[inset_0_0_0_1.5px_#17172b]' : ''}`}
    >
      <span className={`text-[13px] leading-4 ${c.disabled ? '' : 'font-semibold'}`}>{c.day}</span>
      {c.bottom && <span className={`mt-1.5 text-[11px] leading-[14px] ${c.isToday ? 'text-vang' : ''}`}>{c.bottom}</span>}
      {/* Hai dấu xếp dọc ở góc, không lấn vào số ngày hai chữ số. */}
      {c.corner && <span className="absolute top-[7px] right-[7px] flex flex-col gap-[3px]">{c.corner}</span>}
    </button>
  );
}

/** Chú thích 4 mức của lịch thói quen: "Ít ▢▢▢▢ Đủ hết", thêm phần riêng ở cuối. */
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
