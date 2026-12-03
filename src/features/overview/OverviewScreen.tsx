/**
 * Tổng quan v0.7 (D-64, bản final mục 8 "Tổng quan"): "Tôi còn bao nhiêu, và những ngày qua tiêu thế nào?"
 * Dải Trăng: tên tháng (chạm để chọn tháng), hồ sơ, số "Còn để tiêu", vòng nhịp tiêu 84 pt và dòng "Hôm nay nên tiêu";
 * lời khuyên đang chờ nằm ngay dưới dòng đó. Tờ giấy: việc cần làm tới hạn (D-58), lịch ba mức theo mức ngày,
 * và danh sách khoản của ngày đang chọn (mỗi dòng có hình danh mục).
 */
import { useId, useMemo, useState } from 'react';
import { useDayMark, useDebts, useLinkedTxs, useMonthTxs, usePlan, useSettings, useTxLookup, useTxsSince } from '../../app/hooks';
import { usePwa } from '../../app/pwa';
import { useUI } from '../../app/ui';
import { billsOf, computeBudget, dailyRangeLabel, flexMonthOf, monthTotals } from '../../domain/budget';
import { type CalendarCell, calendarMonth, dayNet, defaultDay } from '../../domain/calendar';
import { addDays, addMonths, dayHeadingParts, formatDMShort, monthOf, toISODate, WEEKDAYS_VI, weekday } from '../../domain/dates';
import { debtStatuses } from '../../domain/ledgers';
import { formatCell, formatCompact, formatNumber, formatSigned } from '../../domain/money';
import { paceOf, paceWords } from '../../domain/orbit';
import { type Todo, dueTodos } from '../../domain/todo';
import type { Transaction } from '../../domain/types';
import { markNoSpend, unmarkNoSpend } from '../../db/repo';
import { amountSize } from '../../ui/AmountField';
import { Avatar, Button } from '../../ui/controls';
import { DAY_BG, HeatCalendar } from '../../ui/HeatCalendar';
import { Icon } from '../../ui/Icon';
import { GroupHeader, ListGroup, ListRow } from '../../ui/List';
import { OrbitRing } from '../../ui/OrbitRing';
import { TabScroll } from '../../ui/TabFrame';
import { GAIN_KINDS, txGlyph, txName, txSign, txSub } from '../ledger/txDisplay';

export function OverviewScreen() {
  const ui = useUI();
  const { today, month } = ui;
  const monthTxs = useMonthTxs(month);
  const recent = useTxsSince(addDays(today, -29));
  const settings = useSettings();
  const pwa = usePwa();
  const [picked, setPicked] = useState<string | null>(null);
  const [explain, setExplain] = useState(false);
  const paceId = useId();

  const txs = useMemo(() => {
    const byId = new Map<string, Transaction>();
    for (const t of recent ?? []) byId.set(t.id, t);
    for (const t of monthTxs ?? []) byId.set(t.id, t);
    return [...byId.values()];
  }, [monthTxs, recent]);
  const plan = usePlan(month);
  // D-64: có kế hoạch thì màu ô theo mức ngày (tiền để tiêu ÷ số ngày); khoản cố định không đẩy ô lên; hóa đơn chưa trả có dấu.
  const calPlan = useMemo(
    () =>
      plan && monthTxs
        ? {
            flexMonth: flexMonthOf(plan),
            fixedIds: new Set(plan.fixedItems.map((f) => f.id)),
            billDates: new Set(billsOf(plan, monthTxs, today).filter((b) => b.paidAmount === null).map((b) => b.dueDate)),
          }
        : undefined,
    [plan, monthTxs, today],
  );
  const cal = useMemo(() => calendarMonth(txs, month, today, calPlan), [txs, month, today, calPlan]);
  const totals = monthTotals(monthTxs ?? [], month);
  const day = picked && monthOf(picked) === month ? picked : defaultDay(monthTxs ?? [], month, today);
  const empty = monthTxs !== undefined && totals.income === 0 && totals.expense === 0 && monthTxs.length === 0;
  // D-58: có kế hoạch tháng thì số chính là "Còn để tiêu" (cùng số với tab Ngân sách), không thì thu trừ chi.
  const budget = plan && flexMonthOf(plan) > 0 && monthTxs ? computeBudget(plan, monthTxs, today) : null;
  const pace = budget ? paceOf(budget, today) : null;
  const words = pace && budget ? paceWords(pace, budget) : null;
  const left = budget ? budget.flexLeft : totals.income - totals.expense;
  const leftText = formatNumber(budget ? Math.abs(left) : left);
  const monthNo = Number(month.slice(5, 7));
  const yearSuffix = month.slice(0, 4) !== today.slice(0, 4) ? `/${month.slice(0, 4)}` : '';
  const label = budget ? (left < 0 ? 'Chi vượt kế hoạch' : 'Còn để tiêu') : 'Còn lại';
  const notice = ui.card?.type === 'insight' ? ui.card.insight.text : null;

  return (
    <TabScroll
      testId="overview-scroll"
      flush
      band={
        <>
          <header className="flex h-12 items-center justify-between">
            <h1 className="m-0">
              <button
                type="button"
                onClick={() => ui.openSheet({ name: 'month', current: month })}
                aria-label={`Chọn tháng, đang xem tháng ${monthNo}${yearSuffix}`}
                className="press flex h-11 items-center gap-1.5"
              >
                <span className="ten-man">
                  Tháng {monthNo}
                  {yearSuffix}
                </span>
                <Icon name="down" size={16} stroke={2.5} className="text-chu-phu" />
              </button>
            </h1>
            <button type="button" onClick={() => ui.push({ name: 'settings' })} aria-label="Tài khoản và cài đặt" className="press relative -mr-1.5 flex h-11 w-11 items-center justify-center">
              <Avatar name={settings?.name} size={32} />
              {pwa.needRefresh && <span className="absolute top-1 right-1 h-[11px] w-[11px] rounded-full bg-cham-bao shadow-[0_0_0_2px_var(--color-vang)]" />}
            </button>
          </header>
          <div className="mt-1 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[13px] leading-[18px] text-chu-phu">{label}</div>
              <div className={`mt-0.5 flex items-baseline gap-1 whitespace-nowrap ${left < 0 ? 'text-vuot' : ''}`}>
                <span className="font-so font-extrabold tracking-[-1px] tabular" style={{ fontSize: amountSize(leftText), lineHeight: '56px' }} data-testid="overview-left">
                  {leftText}
                </span>
                <span className="don-vi">₫</span>
              </div>
              <p className="m-0 mt-1.5 text-[13px] leading-[18px] text-chu-phu tabular" data-testid="overview-sub">
                {budget ? (
                  budget.daily ? (
                    <>
                      Hôm nay nên tiêu <b className="font-semibold text-muc">{dailyRangeLabel(budget)}</b>
                    </>
                  ) : (
                    `Đã chi ${formatNumber(budget.flexSpent)} trong ${formatNumber(budget.flexMonth)} ₫ để tiêu`
                  )
                ) : empty ? (
                  'Tháng này chưa có khoản thu hay chi nào'
                ) : totals.income > 0 ? (
                  `Đã chi ${formatNumber(totals.expense)} trong ${formatNumber(totals.income)} ₫ thu nhập`
                ) : (
                  `Đã chi ${formatNumber(totals.expense)} ₫, chưa ghi thu nhập tháng này`
                )}
              </p>
            </div>
            {pace && words && (
              <button
                type="button"
                onClick={() => setExplain((v) => !v)}
                aria-expanded={explain}
                aria-controls={paceId}
                aria-label={`Nhịp tiêu: ${words.title}. ${words.text}`}
                className="press -mr-1 shrink-0 rounded-full p-1"
                data-testid="overview-pace"
              >
                <OrbitRing spent={pace.spent} elapsed={pace.elapsed} state={pace.state} />
              </button>
            )}
          </div>
          {words && (
            <p id={paceId} hidden={!explain} className="m-0 mt-2 text-[13px] leading-[18px]" data-testid="overview-pace-text">
              <b className="font-semibold">{words.title}</b> · {words.text}
            </p>
          )}
          {notice && (
            // Bản final: lời khuyên dài đứng ngay dưới dòng "Hôm nay nên tiêu"; chạm để mở mục Lưu ý ở Ngân sách.
            <button
              type="button"
              onClick={() => ui.setTab('budget')}
              aria-label={`Lưu ý: ${notice}. Xem ở Ngân sách`}
              className="press -mx-1 mt-1 flex min-h-11 items-center gap-2 rounded-xl px-1 text-left"
              data-testid="overview-notice"
            >
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-cham-bao" />
              <span className="min-w-0 flex-1 text-[13px] leading-[18px]">{notice}</span>
              <Icon name="forward" size={16} className="shrink-0 text-chu-phu" />
            </button>
          )}
        </>
      }
    >
      {month === monthOf(today) && <TodoSection />}
      <div className="px-3 pt-2 pb-1">
        <HeatCalendar
          palette={DAY_BG}
          cells={cal.cells.map((c) => ({
            date: c.date,
            day: c.day,
            level: c.level,
            isToday: c.isToday,
            disabled: c.isFuture,
            label: cellLabel(c, calPlan !== undefined && calPlan.flexMonth > 0),
            corner: (c.income > 0 || c.bill) && (
              <>
                {c.bill && <BillMark />}
                {c.income > 0 && <IncomeMark />}
              </>
            ),
            bottom: c.spend > 0 && formatCell(c.spend),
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
          label={`Lịch chi tiêu tháng ${monthNo}${cal.ref > 0 ? `, mức ngày ${formatCompact(cal.ref)}` : ''}`}
        />
      </div>
      <DaySection date={day} txs={(monthTxs ?? []).filter((t) => t.date === day)} firstRun={(recent?.length ?? 0) === 0 && empty} />
    </TabScroll>
  );
}

const LEVEL_WORDS = ['', 'trong mức ngày', 'tới 1,5 lần mức ngày', 'hơn 1,5 lần mức ngày'] as const;

/** Nhãn VoiceOver của ô lịch: đọc cả mức (màu ô), phần tiêu linh hoạt khi khác tổng chi, và hai dấu. */
function cellLabel(c: CalendarCell, byPlan: boolean): string {
  const parts = [`${formatDMShort(c.date)}${c.isToday ? ', hôm nay' : ''}`];
  if (c.spend > 0) {
    parts.push(`chi ${formatNumber(c.spend)} ₫`);
    if (byPlan && c.flex !== c.spend) parts.push(`tiêu linh hoạt ${formatNumber(c.flex)} ₫`);
    parts.push(LEVEL_WORDS[c.level]);
  } else parts.push(c.isFuture ? 'chưa tới' : 'không chi');
  if (c.income > 0) parts.push('có tiền vào');
  if (c.bill) parts.push('có hóa đơn tới hạn');
  return `${parts[0]}: ${parts.slice(1).join(', ')}`;
}

/** Dấu có tiền vào: chấm Cực quang. */
function IncomeMark() {
  return (
    <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true" data-mark="income">
      <circle cx="4" cy="4" r="2.6" fill="var(--color-thu)" />
    </svg>
  );
}

/** Dấu hóa đơn tới hạn: hình thoi trắng viền Đêm. */
function BillMark() {
  return (
    <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true" data-mark="bill">
      <rect x="1.7" y="1.7" width="4.6" height="4.6" rx="0.8" transform="rotate(45 4 4)" fill="#fff" stroke="var(--color-muc)" strokeWidth="1" />
    </svg>
  );
}

function DaySection({ date, txs, firstRun }: { date: string; txs: Transaction[]; firstRun: boolean }) {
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
      className="press h-11 text-left text-[15px] font-semibold underline decoration-1 underline-offset-4"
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
      <section className="mt-3 flex flex-col items-start gap-2.5 px-5 pt-3" data-testid="day-section">
        <h2 className="m-0 text-[15px] leading-[22px] font-semibold">{marked ? `${dayName} không tiêu gì` : `${dayName} chưa có khoản nào`}</h2>
        <p className="m-0 text-[13px] leading-5 text-chu-phu">
          {firstRun ? 'Ghi khoản đầu tiên bằng nút +.' : marked ? 'Đã đánh dấu.' : 'Ghi bù, hoặc đánh dấu không chi.'}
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

  // Tiêu đề ngày (bản final): tên ngày đậm màu Đêm, ngày tháng và tổng là chữ 13 màu phụ.
  const heading = dayHeadingParts(date, today);
  return (
    <section className="flex flex-col" data-testid="day-section">
      <GroupHeader title={heading.title} detail={heading.detail} total={<span data-testid="day-total">{net === 0 ? '0' : formatSigned(net)}</span>} />
      <ListGroup label={`Các khoản ${dayName}`}>
        {rows.map((t) => {
          const g = txGlyph(t, lookup);
          return (
            <ListRow
              key={t.id}
              glyph={g}
              title={txName(t, lookup)}
              sub={txSub(t, lookup) || undefined}
              value={`${txSign(t)}${formatNumber(t.amount)}`}
              valueTone={GAIN_KINDS.has(t.kind) ? 'in' : 'plain'}
              onClick={() => ui.openAdd({ edit: t.id })}
              testId="day-row"
            />
          );
        })}
      </ListGroup>
      {date < today && (
        <button type="button" onClick={() => ui.openAdd({ date })} className="press mx-5 h-11 self-start text-[15px] font-semibold underline decoration-1 underline-offset-4">
          Thêm vào ngày này
        </button>
      )}
    </section>
  );
}

const TODO_GLYPH: Record<Todo['type'], string> = { income: '💼', bill: '🧾', debt: '🤝' };

/**
 * N10 (D-58): việc tiền tới hạn ngay ở Tổng quan, mỗi việc một chạm mở màn Thêm đã điền sẵn số, danh mục, ví.
 * Hiện 3 dòng; còn nữa thì mở rộng ngay tại chỗ.
 */
function TodoSection() {
  const ui = useUI();
  const { today } = ui;
  const month = monthOf(today);
  const plan = usePlan(month);
  const txs = useMonthTxs(month);
  const debts = useDebts();
  const linked = useLinkedTxs();
  const settings = useSettings();
  const todos = useMemo(() => {
    if (plan === undefined || !txs || !settings) return [];
    return dueTodos(plan, txs, debtStatuses(debts, linked, today), today, toISODate(new Date(settings.installedAt)));
  }, [plan, txs, debts, linked, today, settings]);
  const [all, setAll] = useState(false);
  if (todos.length === 0) return null;
  const open = (t: Todo) =>
    ui.openAdd(t.type === 'income' ? { income: t.month } : t.type === 'bill' ? { bill: { month: t.month, fixedItemId: t.fixedItemId } } : { debtId: t.debtId });
  const due = (d: string) => (d < today ? `quá hạn ${formatDMShort(d)}` : d === today ? 'hôm nay' : formatDMShort(d));
  return (
    <section className="flex flex-col" data-testid="todo-section" aria-label="Cần làm">
      <GroupHeader title="Cần làm" />
      <ListGroup>
        {(all ? todos : todos.slice(0, 3)).map((t) => (
          <ListRow
            key={t.key}
            glyph={{ char: TODO_GLYPH[t.type] }}
            title={t.type === 'income' ? `Nhận thu nhập tháng ${Number(t.month.slice(5, 7))}` : t.type === 'bill' ? `Trả ${t.name}` : `${t.direction === 'lent' ? 'Thu nợ' : 'Trả nợ'} ${t.person}`}
            sub={<span className={t.date < today ? 'font-semibold text-vuot' : ''}>{due(t.date)}</span>}
            value={formatCompact(t.amount)}
            onClick={() => open(t)}
            testId="todo-row"
          />
        ))}
      </ListGroup>
      {todos.length > 3 && !all && (
        <button type="button" onClick={() => setAll(true)} className="press mx-5 h-11 self-start text-[13px] font-semibold underline underline-offset-4">
          Xem thêm {todos.length - 3} việc
        </button>
      )}
    </section>
  );
}
