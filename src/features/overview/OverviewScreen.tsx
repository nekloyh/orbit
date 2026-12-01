/**
 * Tổng quan (thiết kế "Main"): khối Vàng với số còn lại của tháng, lịch nhiệt chi tiêu theo ngày,
 * và danh sách khoản của ngày đang chọn.
 */
import { useMemo, useState } from 'react';
import { useDayMark, useMonthTxs, useTxLookup, useTxsSince } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { monthTotals } from '../../domain/budget';
import { calendarMonth, dayNet, defaultDay } from '../../domain/calendar';
import { addDays, addMonths, formatDMShort, formatDayHeading, monthOf, WEEKDAYS_VI, weekday } from '../../domain/dates';
import { formatCell, formatNumber, formatSigned } from '../../domain/money';
import type { Transaction } from '../../domain/types';
import { markNoSpend, unmarkNoSpend } from '../../db/repo';
import { amountSize } from '../../ui/AmountField';
import { Button, DropButton } from '../../ui/controls';
import { HeatCalendar, HeatLegend } from '../../ui/HeatCalendar';
import { TrackerHeader } from '../common/TrackerHeader';
import { INFLOW_KINDS, txName, txTitle } from '../ledger/txDisplay';


export function OverviewScreen() {
  const ui = useUI();
  const { today, month } = ui;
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
    <div className="band-top-vang nen-vang-tren flex h-full flex-col overflow-y-auto overscroll-none" data-testid="overview-scroll">
      <section className="flex shrink-0 flex-col bg-vang px-4 pb-4">
        <TrackerHeader name="Tài chính" />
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

      <div className="flex flex-1 flex-col bg-giay px-4 pt-3 pb-6">
        <HeatCalendar
          cells={cal.cells.map((c) => ({
            date: c.date,
            day: c.day,
            level: c.level,
            isToday: c.isToday,
            disabled: c.isFuture,
            label: `${formatDMShort(c.date)}: ${c.spend > 0 ? `chi ${formatNumber(c.spend)} ₫` : c.isFuture ? 'chưa tới' : 'không chi'}${c.income > 0 ? ', có thu nhập' : ''}`,
            corner: c.income > 0 && <span className={`h-[7px] w-[7px] shrink-0 rounded-full bg-thu ${c.level >= 3 ? 'shadow-[0_0_0_1.5px_#fff]' : ''}`} />,
            bottom: c.level > 0 && <span className="font-bold">{formatCell(c.spend)}</span>,
          }))}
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
          label={`Lịch chi tiêu tháng ${monthNo}: ô càng đậm là ngày chi càng nhiều, ô viền đứt là ngày không chi`}
        />
        <HeatLegend low="Ít" high="Nhiều">
          <span className="ml-2.5 h-[7px] w-[7px] rounded-full bg-thu" />
          <span>Có thu nhập</span>
        </HeatLegend>
        <DaySection date={day} txs={(monthTxs ?? []).filter((t) => t.date === day)} monthEmpty={empty} firstRun={(recent?.length ?? 0) === 0 && empty} />
      </div>
    </div>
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
