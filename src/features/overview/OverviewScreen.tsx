/**
 * Tổng quan v0.8 (D-70, SPEC-v0.8 mục 6): "Vòng, một dòng, tuần này, hôm nay."
 * Khối Trăng: hàng đầu chung (D-129: ba vòng nhỏ, tên tháng chạm để mở hoặc thu lịch cả tháng, nút tài khoản mở Cài đặt), vòng lớn phẳng với số "Còn để tiêu"
 * ở giữa (không ₫, không đếm chạy) và một dòng về hôm nay; chạm vòng thì dòng đó đổi sang câu dự báo cuối tháng (D-76),
 * chưa đủ ngày để dự báo thì là câu nhịp tiêu. Vòng có thêm điểm hạ cánh của dự báo. Dòng đó mở đầu bằng tên nhịp "Đúng quỹ đạo"
 * hay "Lệch quỹ đạo" (D-131).
 * Nền đất: việc cần làm tới hạn (D-58), hàng tuần có hôm nay (hoặc cả tháng), danh sách khoản của ngày đang chọn.
 */
import { useId, useMemo, useState } from 'react';
import { useDayMark, useDebts, useLinkedSums, useMonthTxs, usePlan, useSettings, useTxLookup, useTxsSince } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { billsOf, computeBudget, fixedIdsOf, flexMonthOf, monthTotals, todayLeft } from '../../domain/budget';
import { type CalendarCell, calendarMonth, dayNet, defaultDay } from '../../domain/calendar';
import { addDays, addMonths, dayHeadingParts, formatDMShort, monthOf, toISODate, WEEKDAYS_VI, weekday } from '../../domain/dates';
import { forecastOf, forecastWords } from '../../domain/forecast';
import { debtStatusesFrom } from '../../domain/ledgers';
import { formatCompact, formatNumber, formatSigned } from '../../domain/money';
import { paceOf, paceWords } from '../../domain/orbit';
import { type Todo, dueTodos } from '../../domain/todo';
import type { Transaction } from '../../domain/types';
import { markNoSpend, unmarkNoSpend } from '../../db/repo';
import { amountSize } from '../../ui/AmountParts';
import { Button } from '../../ui/controls';
import { HeroOrbit } from '../../ui/HeroOrbit';
import { Icon } from '../../ui/Icon';
import { GroupHeader, ListGroup, ListRow } from '../../ui/List';
import { TabScroll } from '../../ui/TabFrame';
import { TrackerHeader } from '../common/TrackerHeader';
import { GAIN_KINDS, txGlyph, txHiddenLabel, txName, txSign, txSub } from '../ledger/txDisplay';
import { DayStrip } from './DayStrip';

export function OverviewScreen() {
  const ui = useUI();
  const { today, month } = ui;
  const current = monthOf(today);
  const monthTxs = useMonthTxs(month);
  const recent = useTxsSince(addDays(today, -29));
  const settings = useSettings();
  const [picked, setPicked] = useState<string | null>(null);
  const [explain, setExplain] = useState(false);
  const [open, setOpen] = useState(false);
  const lineId = useId();
  const calId = useId();
  // Sang ngày mới thì ngày đang chọn về hôm nay; có khoản mới thì dòng dưới vòng về lại câu "hôm nay".
  const resetKey = `${today}|${monthTxs?.length ?? ''}`;
  const [seenKey, setSeenKey] = useState(resetKey);
  if (seenKey !== resetKey) {
    if (!seenKey.startsWith(`${today}|`)) setPicked(null);
    setSeenKey(resetKey);
    setExplain(false);
  }

  const txs = useMemo(() => {
    const byId = new Map<string, Transaction>();
    for (const t of recent ?? []) byId.set(t.id, t);
    for (const t of monthTxs ?? []) byId.set(t.id, t);
    return [...byId.values()];
  }, [monthTxs, recent]);
  const plan = usePlan(month);
  // D-64: có kế hoạch thì màu ô theo mức ngày (tiền để tiêu ÷ số ngày); khoản cố định không đẩy ô lên.
  const calPlan = useMemo(
    () =>
      plan && monthTxs
        ? {
            flexMonth: flexMonthOf(plan),
            fixedIds: new Set(plan.fixedItems.map((f) => f.id)),
            // Hóa đơn chưa trả xong (cả trả một phần, quyết định 1) giữ dấu trên lịch.
            billDates: new Set(billsOf(plan, monthTxs, today).filter((b) => b.status !== 'paid').map((b) => b.dueDate)),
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
  // Ngày bắt đầu dùng Orbit: ngày cài, hoặc ngày của khoản sớm nhất nếu có ghi bù trước đó. Ngày trước đó không vào nhịp tiêu.
  const forecast =
    budget && plan && recent && settings
      ? forecastOf(
          budget,
          recent,
          today,
          fixedIdsOf([plan]),
          recent.reduce((min, t) => (t.date < min ? t.date : min), toISODate(new Date(settings.installedAt))),
        )
      : null;
  const cast = forecast && budget ? forecastWords(forecast, budget) : null;
  const left = budget ? budget.flexLeft : totals.income - totals.expense;
  const leftText = formatNumber(budget ? Math.abs(left) : left);
  const monthNo = Number(month.slice(5, 7));
  const yearSuffix = month.slice(0, 4) !== today.slice(0, 4) ? `/${month.slice(0, 4)}` : '';
  const label = budget ? (left < 0 ? 'Chi vượt kế hoạch' : 'Còn để tiêu') : 'Còn lại';
  const rest = budget ? todayLeft(budget) : null;
  // Tháng không có hôm nay thì không có "tuần này": lịch luôn mở cả tháng.
  const calOpen = open || month !== current;

  const changeMonth = (dir: 1 | -1) => {
    const next = addMonths(month, dir);
    if (next <= current) {
      ui.setMonth(next);
      setPicked(null);
      // Đi từ tháng trước về tháng này thì lịch vẫn mở cả tháng: không thu lại dưới tay người đang vuốt hay dưới VoiceOver.
      if (next === current) setOpen(true);
    }
  };
  // Thu lịch là về tuần có hôm nay: đang xem tháng khác thì về tháng này.
  const toggleCalendar = () => {
    if (calOpen && month !== current) ui.setMonth(current);
    setOpen(!calOpen);
    setPicked(null);
  };

  const line = budget ? (
    rest ? (
      rest.kind === 'left' ? (
        <>
          Hôm nay còn tiêu được <b className="font-semibold text-muc">{rest.label}</b>
        </>
      ) : rest.kind === 'over' ? (
        <>
          Hôm nay đã tiêu quá <b className="font-semibold text-muc">{rest.label}</b>
        </>
      ) : (
        'Đã tiêu hết phần của hôm nay'
      )
    ) : (
      `Đã chi ${formatNumber(budget.flexSpent)} trong ${formatNumber(budget.flexMonth)} ₫ để tiêu`
    )
  ) : plan === null ? (
    // D-129: chưa có kế hoạch thì số chính không đỏ (thu trừ chi âm không phải là "vượt"), câu dưới nói thiếu gì.
    'Chưa có kế hoạch tháng'
  ) : empty ? (
    'Tháng này chưa có khoản thu hay chi nào'
  ) : totals.income > 0 ? (
    `Đã chi ${formatNumber(totals.expense)} trong ${formatNumber(totals.income)} ₫ thu nhập`
  ) : (
    `Đã chi ${formatNumber(totals.expense)} ₫, chưa ghi thu nhập tháng này`
  );

  return (
    <TabScroll
      testId="overview-scroll"
      flush
      band={
        <>
          {/* D-129: hàng đầu chung; tên tháng là điều khiển của màn (chạm để mở hoặc thu lịch cả tháng), tên màn cho trình đọc màn hình. */}
          <TrackerHeader
            control={
              <button
                type="button"
                onClick={toggleCalendar}
                aria-expanded={calOpen}
                aria-controls={calId}
                className="press flex h-11 items-center gap-1 rounded-full px-1 text-[13px] leading-[18px] font-semibold whitespace-nowrap tabular"
              >
                Tháng {monthNo}
                {yearSuffix}
                <Icon name="down" size={14} stroke={2.5} className={calOpen ? 'rotate-180' : ''} />
              </button>
            }
          />
          <h1 className="sr-only">
            Tổng quan tháng {monthNo}
            {yearSuffix}
          </h1>
          {/* Vòng tràn hết bề ngang khối Trăng; số nằm giữa vòng và không bắt chạm, chạm vào đâu trên vòng cũng là chạm vòng. */}
          <div className="relative -mx-4 mt-2">
            {pace && words ? (
              <button
                type="button"
                onClick={() => setExplain((v) => !v)}
                aria-expanded={explain}
                aria-controls={lineId}
                aria-label={cast ? `Dự báo: ${cast.text}${cast.value ? ` ${cast.value}` : ''}` : `Nhịp tiêu: ${words.text}`}
                className="block w-full active:opacity-80"
                data-testid="overview-pace"
              >
                <HeroOrbit spent={pace.spent} state={pace.state} landing={forecast?.landing ?? null} />
              </button>
            ) : (
              <HeroOrbit spent={null} />
            )}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <div className="text-[13px] leading-[18px] text-chu-phu">{label}</div>
              <div
                className={`font-so font-extrabold tracking-[-1px] whitespace-nowrap tabular ${left < 0 && plan ? 'text-vuot' : ''}`}
                style={{ fontSize: amountSize(leftText), lineHeight: 1 }}
                data-testid="overview-left"
              >
                {leftText}
              </div>
            </div>
          </div>
          {/* D-131: tên nhịp ("Đúng quỹ đạo / Lệch quỹ đạo") lần đầu lên màn, đứng trước dòng dưới vòng. */}
          <p aria-live="polite" className="m-0 mt-1 text-center text-[13px] leading-[18px] text-chu-phu tabular">
            {words && (
              <>
                <b className="font-semibold text-muc" data-testid="overview-pace-word">
                  {words.title}
                </b>
                {' · '}
              </>
            )}
            <span id={lineId} data-testid="overview-sub">
              {explain && cast ? (
                <>
                  {cast.text}
                  {cast.value && <b className="font-semibold text-muc"> {cast.value}</b>}
                </>
              ) : explain && words ? (
                words.text
              ) : (
                line
              )}
            </span>
          </p>
        </>
      }
    >
      {month === current && <TodoSection />}
      <div className="px-4 pt-4">
        <DayStrip
          id={calId}
          cells={cal.cells}
          leading={cal.leading}
          open={calOpen}
          selected={day}
          onPick={setPicked}
          onSwipe={calOpen ? changeMonth : undefined}
          label={`Lịch chi tiêu tháng ${monthNo}${calOpen ? '' : ', tuần này'}${cal.ref > 0 ? `, mức ngày ${formatCompact(cal.ref)}` : ''}`}
          cellLabel={(c) => cellLabel(c, calPlan !== undefined && calPlan.flexMonth > 0) + (c.date === forecast?.runOut ? ', dự báo hết tiền để tiêu' : '')}
          runOut={forecast?.runOut}
        />
        {/* Vuốt ngang là cách đổi tháng bằng tay; VoiceOver không vuốt được trên lịch nên có hai nút ẩn. */}
        {calOpen && (
          <div className="sr-only">
            <button type="button" onClick={() => changeMonth(-1)}>
              Tháng trước
            </button>
            {/* Luôn có mặt (tắt khi đang ở tháng này) để tiêu điểm VoiceOver không rơi mất khi vừa về tháng này. */}
            <button type="button" aria-disabled={month >= current} onClick={() => changeMonth(1)}>
              Tháng sau
            </button>
          </div>
        )}
      </div>
      <div className="mt-4">
        <DaySection date={day} txs={(monthTxs ?? []).filter((t) => t.date === day)} firstRun={(recent?.length ?? 0) === 0 && empty} />
      </div>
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
              label={txHiddenLabel(t, lookup)}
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
  const linked = useLinkedSums();
  const settings = useSettings();
  const todos = useMemo(() => {
    if (plan === undefined || !txs || !settings) return [];
    return dueTodos(plan, txs, debtStatusesFrom(debts, linked, today), today, toISODate(new Date(settings.installedAt)));
  }, [plan, txs, debts, linked, today, settings]);
  const [all, setAll] = useState(false);
  if (todos.length === 0) return null;
  const open = (t: Todo) =>
    ui.openAdd(
      t.type === 'income' ? { income: t.month } : t.type === 'bill' ? { bill: { month: t.month, fixedItemId: t.fixedItemId, amount: t.amount } } : { debtId: t.debtId },
    );
  const due = (d: string) => (d < today ? `quá hạn ${formatDMShort(d)}` : d === today ? 'hôm nay' : formatDMShort(d));
  return (
    <section className="flex flex-col" data-testid="todo-section" aria-label="Cần làm">
      <GroupHeader title="Cần làm" />
      <ListGroup>
        {(all ? todos : todos.slice(0, 3)).map((t) => (
          <ListRow
            key={t.key}
            glyph={{ char: TODO_GLYPH[t.type] }}
            title={
              t.type === 'income'
                ? `Nhận thu nhập tháng ${Number(t.month.slice(5, 7))}`
                : t.type === 'bill'
                  ? `${t.paid > 0 ? 'Trả tiếp' : 'Trả'} ${t.name}`
                  : `${t.direction === 'lent' ? 'Thu nợ' : 'Trả nợ'} ${t.person}`
            }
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
