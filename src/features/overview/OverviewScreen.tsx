/**
 * Tổng quan (thiết kế "Main"): khối Vàng với số còn lại của tháng, lịch nhiệt chi tiêu theo ngày,
 * và danh sách khoản của ngày đang chọn.
 */
import { useMemo, useRef, useState } from 'react';
import { useDayMark, useMonthTxs, useSettings, useTxLookup, useTxsSince } from '../../app/hooks';
import { usePwa } from '../../app/pwa';
import { useUI } from '../../app/ui';
import { monthTotals } from '../../domain/budget';
import { type CalendarCell, calendarMonth, dayNet, defaultDay } from '../../domain/calendar';
import { addDays, addMonths, formatDMShort, formatDayHeading, monthOf, WEEKDAYS_VI, weekday } from '../../domain/dates';
import { formatCell, formatNumber, formatSigned } from '../../domain/money';
import type { Transaction } from '../../domain/types';
import { markNoSpend, unmarkNoSpend } from '../../db/repo';
import { amountSize } from '../../ui/AmountField';
import { Avatar, Button, DropButton } from '../../ui/controls';
import { INFLOW_KINDS, txName, txTitle } from '../ledger/txDisplay';

const HEAT_BG = ['', 'bg-nhiet-1', 'bg-nhiet-2', 'bg-nhiet-3', 'bg-nhiet-4'] as const;
const WEEK = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export function OverviewScreen() {
  const ui = useUI();
  const { today, month } = ui;
  const settings = useSettings();
  const pwa = usePwa();
  const monthTxs = useMonthTxs(month);
  const recent = useTxsSince(addDays(today, -29));
  const [picked, setPicked] = useState<string | null>(null);

  const txs = useMemo(() => {
    const byId = new Map<string, Transaction>();
    for (const t of recent ?? []) byId.set(t.id, t);
    for (const t of monthTxs ?? []) byId.set(t.id, t);
    return [...byId.values()];
  }, [monthTxs, recent]);
  const cal = useMemo(() => calendarMonth(txs, month, today), [txs, month, today]);
  const totals = monthTotals(monthTxs ?? [], month);
  const day = picked && monthOf(picked) === month ? picked : defaultDay(monthTxs ?? [], month, today);
  const empty = monthTxs !== undefined && totals.income === 0 && totals.expense === 0 && monthTxs.length === 0;
  const left = totals.income - totals.expense;
  const leftText = formatNumber(left);
  const monthNo = Number(month.slice(5, 7));
  const yearSuffix = month.slice(0, 4) !== today.slice(0, 4) ? `/${month.slice(0, 4)}` : '';

  return (
    <div className="h-full overflow-y-auto overscroll-contain" data-testid="overview-scroll">
      <section className="pt-safe flex flex-col bg-vang px-4 pb-4">
        <header className="flex h-11 items-center justify-between">
          <DropButton label="Đổi tracker, đang chọn Tài chính" onClick={() => ui.openSheet({ name: 'tracker' })}>
            Tài chính
          </DropButton>
          <button type="button" onClick={() => ui.push({ name: 'settings' })} aria-label="Tài khoản và cài đặt" className="press relative">
            <Avatar name={settings?.name} />
            {pwa.needRefresh && <span className="absolute -top-0.5 -right-0.5 h-[11px] w-[11px] rounded-full bg-cham-bao shadow-[0_0_0_2px_#ffd23f]" />}
          </button>
        </header>
        <div className="-mt-1.5 -mb-3 self-start">
          <DropButton label={`Chọn tháng, đang xem tháng ${monthNo}`} weight={500} onClick={() => ui.openSheet({ name: 'month', current: month })}>
            Còn lại tháng {monthNo}
            {yearSuffix}
          </DropButton>
        </div>
        <div className="flex items-baseline gap-1.5 whitespace-nowrap">
          <span
            className={`font-so leading-none font-extrabold tracking-[-1px] tabular ${left < 0 ? 'text-vuot' : ''}`}
            style={{ fontSize: amountSize(leftText, 76), lineHeight: '76px' }}
            data-testid="overview-left"
          >
            {leftText}
          </span>
          <span className="text-[24px] font-bold">₫</span>
        </div>
        <p className="m-0 mt-1.5 text-[13px] leading-[18px] font-semibold tabular" data-testid="overview-sub">
          {empty
            ? 'Tháng này chưa có khoản thu hay chi nào'
            : totals.income > 0
              ? `Đã chi ${formatNumber(totals.expense)} trong ${formatNumber(totals.income)} ₫ thu nhập`
              : `Đã chi ${formatNumber(totals.expense)} ₫, chưa ghi thu nhập tháng này`}
        </p>
      </section>

      <div className="flex flex-col px-4 pt-3 pb-6">
        <Calendar
          cells={cal.cells}
          leading={cal.leading}
          selected={day}
          onPick={setPicked}
          onSwipe={(dir) => {
            const next = addMonths(month, dir);
            if (next <= monthOf(today)) {
              ui.setMonth(next);
              setPicked(null);
            }
          }}
          monthNo={monthNo}
        />
        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] leading-4 text-chu-phu" aria-hidden="true">
          <span>Ít</span>
          {[1, 2, 3, 4].map((l) => (
            <span key={l} className={`h-2.5 w-3.5 rounded-[3px] ${HEAT_BG[l]}`} />
          ))}
          <span>Nhiều</span>
          <span className="ml-2.5 h-[7px] w-[7px] rounded-full bg-thu" />
          <span>Có thu nhập</span>
        </div>
        <DaySection date={day} txs={(monthTxs ?? []).filter((t) => t.date === day)} monthEmpty={empty} firstRun={(recent?.length ?? 0) === 0 && empty} />
      </div>
    </div>
  );
}

function Calendar({
  cells,
  leading,
  selected,
  onPick,
  onSwipe,
  monthNo,
}: {
  cells: CalendarCell[];
  leading: number;
  selected: string;
  onPick: (d: string) => void;
  onSwipe: (dir: 1 | -1) => void;
  monthNo: number;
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
        aria-label={`Lịch chi tiêu tháng ${monthNo}: ô càng đậm là ngày chi càng nhiều, ô viền đứt là ngày không chi`}
        className="mt-1 grid grid-cols-7 gap-1 o-lich tabular"
        data-testid="calendar"
        onTouchStart={(e) => {
          const t = e.touches[0];
          if (t) start.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          const s = start.current;
          const t = e.changedTouches[0];
          start.current = null;
          if (!s || !t) return;
          const dx = t.clientX - s.x;
          if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(t.clientY - s.y) * 1.5) return;
          onSwipe(dx > 0 ? -1 : 1);
        }}
      >
        {Array.from({ length: leading }, (_, i) => (
          <div key={`l${i}`} />
        ))}
        {cells.map((c) => (
          <DayCell key={c.date} c={c} selected={c.date === selected} onPick={onPick} />
        ))}
      </div>
    </>
  );
}

function DayCell({ c, selected, onPick }: { c: CalendarCell; selected: boolean; onPick: (d: string) => void }) {
  const filled = c.level > 0;
  const dot = c.income > 0 && (
    <span className={`h-[7px] w-[7px] shrink-0 rounded-full bg-thu ${c.level >= 3 ? 'shadow-[0_0_0_1.5px_#fff]' : ''}`} />
  );
  const label = `${formatDMShort(c.date)}: ${c.spend > 0 ? `chi ${formatNumber(c.spend)} ₫` : c.isFuture ? 'chưa tới' : 'không chi'}${c.income > 0 ? ', có thu nhập' : ''}`;
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      disabled={c.isFuture}
      onClick={() => onPick(c.date)}
      data-date={c.date}
      className={`flex h-10 flex-col justify-between rounded-lg pt-1 pr-1 pb-[3px] pl-[5px] text-left text-muc ${filled ? HEAT_BG[c.level] : 'border border-dashed border-vien-dut'} ${selected ? 'shadow-[inset_0_0_0_2px_#17172b]' : ''}`}
    >
      <span className="flex items-center justify-between">
        <span className={selected || c.isToday ? 'font-bold' : ''} style={c.isToday && !selected ? { textDecoration: 'underline', textUnderlineOffset: 2 } : undefined}>
          {c.day}
        </span>
        {dot}
      </span>
      {filled && <span className="font-bold">{formatCell(c.spend)}</span>}
    </button>
  );
}

function DaySection({ date, txs, monthEmpty, firstRun }: { date: string; txs: Transaction[]; monthEmpty: boolean; firstRun: boolean }) {
  const ui = useUI();
  const { today } = ui;
  const lookup = useTxLookup();
  const marked = useDayMark(date);
  const rows = [...txs].sort((a, b) => b.createdAt - a.createdAt);
  const hasExpense = rows.some((t) => t.kind === 'expense');
  const net = dayNet(rows, date);
  const dayName = `${WEEKDAYS_VI[weekday(date)]} ${formatDMShort(date, today)}`;
  const markToggle = !hasExpense && date <= today && (
    <button
      type="button"
      className="press h-11 text-left text-[14px] font-semibold underline decoration-1 underline-offset-4"
      onClick={async () => {
        if (marked) await unmarkNoSpend(date);
        else {
          await markNoSpend(date);
          ui.showToast({ text: `Đã đánh dấu ${formatDMShort(date)} không tiêu gì`, undo: () => unmarkNoSpend(date) });
        }
      }}
    >
      {marked ? 'Bỏ đánh dấu không tiêu gì' : 'Ngày này không tiêu gì'}
    </button>
  );

  if (rows.length === 0) {
    return (
      <section className="mt-4 flex flex-col items-start gap-2.5 border-t-2 border-muc pt-4" data-testid="day-section">
        <h2 className="m-0 font-so text-[28px] leading-8 font-extrabold">{marked ? `${dayName} không tiêu gì` : `${dayName} chưa có khoản nào`}</h2>
        <p className="m-0 text-[14px] leading-5 text-chu-phu">
          {firstRun ? 'Ghi khoản đầu tiên, ô lịch sẽ đổi màu theo số tiền.' : monthEmpty && !marked ? 'Tháng mới chưa có khoản nào. Ghi khoản đầu tiên hoặc đánh dấu hôm nay không chi.' : marked ? 'Đã đánh dấu là ngày không chi tiêu.' : 'Ghi bù nếu bạn quên, hoặc đánh dấu là ngày không chi.'}
        </p>
        <div className="flex items-center gap-4">
          <Button variant="secondary" size="md" onClick={() => ui.openAdd({ date })}>
            Thêm giao dịch
          </Button>
          {!firstRun && markToggle}
        </div>
      </section>
    );
  }

  return (
    <section className="mt-2.5 flex flex-col" data-testid="day-section">
      <div className="flex h-11 items-center justify-between border-t-2 border-muc">
        <h2 className="chu m-0 font-bold">{formatDayHeading(date, today)}</h2>
        <span className={`tong-ngay tabular ${net > 0 ? 'text-thu' : ''}`} data-testid="day-total">
          {net === 0 ? '0' : formatSigned(net)}
        </span>
      </div>
      {rows.map((t) => {
        const inflow = INFLOW_KINDS.has(t.kind);
        const name = txName(t, lookup);
        const cat = t.note.trim() ? txTitle(t, lookup) : '';
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => ui.openSheet({ name: 'edit-tx', txId: t.id })}
            className="flex h-[38px] items-center justify-between gap-3 border-t border-ke-nhat text-left text-[14px] active:bg-nen-phim"
            data-testid="day-row"
          >
            <span className="min-w-0 truncate">
              {name} {cat && <span className="text-[12px] text-chu-phu">{cat}</span>}
            </span>
            <span className={`shrink-0 font-semibold tabular ${inflow ? 'text-thu' : ''}`}>
              {inflow ? '+' : ''}
              {formatNumber(t.amount)}
            </span>
          </button>
        );
      })}
      {date < today && (
        <button type="button" onClick={() => ui.openAdd({ date })} className="press h-11 self-start text-[14px] font-semibold underline decoration-1 underline-offset-4">
          Thêm vào ngày này
        </button>
      )}
    </section>
  );
}
