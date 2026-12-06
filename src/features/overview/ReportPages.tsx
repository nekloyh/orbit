/** F-66 tổng kết tháng và N-13 xem lại tuần, theo ADN thiết kế (mục kẻ Mực, dòng kẻ nhạt), kèm nhận xét AI (A-05). */
import { useLiveQuery } from 'dexie-react-hooks';
import { useCategoryMap, usePlan, useSettings } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { fixedIdsOf, monthTotals } from '../../domain/budget';
import { addDays, addMonths, formatDM, formatMonthLabel, formatMonthShort, monthEnd, monthOf, monthStart, toISODate } from '../../domain/dates';
import { formatCompact, formatNumber, formatPercent } from '../../domain/money';
import { weekFinding } from '../../domain/findings';
import { monthReviewInput, weekReviewInput } from '../../domain/localReview';
import { monthSummary, prevPeriodUsable, weekCompare, weeklyReview } from '../../domain/summary';
import { db } from '../../db/schema';
import { monthReviewLines, weekReviewLines } from '../../ai/features';
import { ProgressBar, SectionTitle } from '../../ui/controls';
import { Page } from '../../ui/Page';
import { AiReview } from './AiReview';

function Big({ label, value, tone, testId }: { label: string; value: number; tone?: 'thu'; testId?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[13px] leading-[18px] text-chu-phu">{label}</div>
      <div className={`truncate ten-man tabular ${tone === "thu" ? "text-thu" : ""}`} data-testid={testId}>
        {formatNumber(value)}
        <span className="ml-1 don-vi">₫</span>
      </div>
    </div>
  );
}

function Line({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'thu' | 'vuot' }) {
  return (
    <div className={`flex min-h-9 items-center justify-between gap-3 border-b border-ke-nhat py-1 text-[15px] last:border-b-0 ${strong ? 'font-semibold' : ''}`}>
      <span className={strong ? '' : 'text-chu-phu'}>{label}</span>
      <span className={`text-right tabular ${tone === 'thu' ? 'text-thu' : tone === 'vuot' ? 'text-vuot' : ''}`}>{value}</span>
    </div>
  );
}

export function SummaryPage({ month, onBack }: { month: string; onBack: () => void }) {
  const { today } = useUI();
  const cats = useCategoryMap();
  const plan = usePlan(month);
  const txs = useLiveQuery(
    () => db.transactions.where('date').between(monthStart(addMonths(month, -1)), monthEnd(month), true, true).toArray(),
    [month],
  );
  const marks = useLiveQuery(() => db.dayMarks.where('date').between(monthStart(month), monthEnd(month), true, true).toArray(), [month]);
  // Ngày bắt đầu dùng (như WeekReviewPage): nhận xét không so với tháng trước nếu tháng đó nằm trước hoặc bị cắt bởi ngày này.
  const settings = useSettings();
  const first = useLiveQuery(async () => (await db.transactions.orderBy('date').first())?.date ?? null, []);
  const title = `Tổng kết ${formatMonthShort(month)}`;
  if (!txs || !marks || plan === undefined || !settings || first === undefined) return <Page title={title} onBack={onBack}>{null}</Page>;
  const installed = toISODate(new Date(settings.installedAt));
  const startDate = first && first < installed ? first : installed;
  const s = monthSummary(month, txs, plan ?? undefined, today);
  const ongoing = month >= monthOf(today);
  const prevMonth = addMonths(month, -1);
  const cur = monthTotals(txs, month);
  const prev = monthTotals(txs, prevMonth);
  // Cùng luật với nhận xét: tháng trước có chi và nằm trọn sau ngày bắt đầu dùng mới đem ra so (D-107).
  const prevOk = prevPeriodUsable(s.prevExpense, monthStart(prevMonth), startDate);
  const name = (id: string) => cats.get(id)?.name ?? 'Khác';
  const lines = monthReviewLines({
    label: formatMonthLabel(month),
    finished: !ongoing,
    income: s.income,
    expense: s.expense,
    prevExpense: s.prevExpense,
    byCategory: Object.entries(cur.byCategory)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([id, amount]) => ({ name: name(id), amount, prev: Math.max(0, prev.byCategory[id] ?? 0) })),
    plan: s.plan && s.flexMonth !== null && s.flexSpent !== null ? { expectedIncome: s.plan.expectedIncome, flexMonth: s.flexMonth, flexSpent: s.flexSpent } : null,
  });

  return (
    <Page title={title} onBack={onBack}>
      {ongoing && <p className="chu-thich m-0 mb-2 text-chu-phu">Tháng chưa kết thúc, số liệu tính đến hôm nay.</p>}
      <div className="grid grid-cols-2 gap-3 border-y border-ke-nhat py-3">
        <Big label="Tổng thu" value={s.income} tone="thu" testId="summary-income" />
        <Big label="Tổng chi" value={s.expense} testId="summary-expense" />
      </div>

      {s.plan && s.flexMonth !== null && s.flexSpent !== null && (
        <section className="mt-5 flex flex-col">
          <SectionTitle>So với kế hoạch</SectionTitle>
          <Line
            label="Chi linh hoạt"
            value={`${formatNumber(s.flexSpent)} / ${formatNumber(s.flexMonth)}${s.flexMonth > 0 ? ` (${formatPercent(s.flexSpent / s.flexMonth)})` : ''}`}
          />
          {s.flexMonth > 0 && (
            <div className="py-2">
              <ProgressBar value={s.flexSpent / s.flexMonth} tone={s.flexSpent > s.flexMonth ? 'bad' : 'ink'} label="Chi linh hoạt so với kế hoạch" />
            </div>
          )}
          <Line label="Thu so với dự kiến" value={`${formatNumber(s.income)} / ${formatNumber(s.plan.expectedIncome)}`} />
          {!ongoing && s.leftover !== null && (
            <Line label={s.leftover >= 0 ? 'Tiền dư' : 'Vượt kế hoạch'} value={`${formatNumber(Math.abs(s.leftover))} ₫`} strong tone={s.leftover >= 0 ? 'thu' : 'vuot'} />
          )}
        </section>
      )}

      <section className="mt-5 flex flex-col">
        <SectionTitle>Chi nhiều nhất</SectionTitle>
        {s.top.length === 0 ? (
          <p className="m-0 py-3 text-[13px] text-chu-phu">Chưa có khoản chi.</p>
        ) : (
          s.top.map((t, i) => (
            <Line key={t.categoryId} label={`${i + 1}. ${name(t.categoryId)}`} value={`${formatNumber(t.amount)}${s.expense > 0 ? ` · ${formatPercent(t.amount / s.expense)}` : ''}`} />
          ))
        )}
      </section>

      <section className="mt-5 flex flex-col">
        <SectionTitle>So với {formatMonthShort(prevMonth)}</SectionTitle>
        <p className="m-0 py-2 text-[15px] leading-[22px]">
          {s.expenseChange === null
            ? `Chưa có số liệu chi ${formatMonthShort(prevMonth)} để so sánh.`
            : !prevOk
              ? `Chưa ghi trọn ${formatMonthShort(prevMonth)} nên chưa so sánh.`
              : `Chi ${s.expenseChange >= 0 ? 'nhiều' : 'ít'} hơn ${formatPercent(Math.abs(s.expenseChange))} (${formatCompact(s.prevExpense)} → ${formatCompact(s.expense)}).`}
        </p>
      </section>

      <AiReview
        kind="month"
        lines={lines}
        local={monthReviewInput({ month, today, txs, marks, plan: plan ?? undefined, income: s.income, expense: s.expense, prevExpense: s.prevExpense, startDate, nameOf: name })}
      />
    </Page>
  );
}

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export function WeekReviewPage({ weekStart, onBack }: { weekStart: string; onBack: () => void }) {
  const ui = useUI();
  const cats = useCategoryMap();
  const settings = useSettings();
  const weekEnd = addDays(weekStart, 6);
  const data = useLiveQuery(async () => {
    const from = addDays(weekStart, -112);
    const [txs, marks, first, plans] = await Promise.all([
      // 16 tuần: Phát hiện (D-79) tính lại chuỗi 12 tuần trước, mỗi tuần nhìn lại 4 tuần.
      db.transactions.where('date').between(from, weekEnd, true, true).toArray(),
      db.dayMarks.where('date').between(weekStart, weekEnd, true, true).toArray(),
      db.transactions.orderBy('date').first(),
      // Kế hoạch của mọi tháng trong 16 tuần: tuần vắt hai tháng lấy đúng kế hoạch mỗi tháng, khoản cố định theo tháng (v0.16.3).
      db.monthPlans.where('month').between(monthOf(from), monthOf(weekEnd), true, true).toArray(),
    ]);
    return { txs, marks, first: first?.date, plans };
  }, [weekStart]);
  const title = `Tuần ${formatDM(weekStart)}–${formatDM(weekEnd)}`;
  if (!data || !settings) return <Page title={title} onBack={onBack}>{null}</Page>;

  let start = toISODate(new Date(settings.installedAt));
  if (data.first && data.first < start) start = data.first;
  // So với kế hoạch hay tuần trước, tuần trước dùng được không: cùng một kết luận với thẻ N-13 (weekCompare).
  const r = weeklyReview(weekStart, data.txs, data.marks, data.plans, start);
  const cmp = weekCompare(r);
  // Kế hoạch tuần chỉ gồm tiền linh hoạt: so với chi linh hoạt. Tuần có tiền nhà, hóa đơn cố định thì nói rõ so cái gì (D-107).
  const planLine = (pw: number) => {
    const verdict = r.flexExpense <= pw ? 'trong kế hoạch' : `vượt ${formatCompact(r.flexExpense - pw)}`;
    return r.flexExpense === r.expense
      ? `Kế hoạch cho 7 ngày khoảng ${formatCompact(pw)}: ${verdict}.`
      : `Chi linh hoạt ${formatCompact(r.flexExpense)} so với kế hoạch 7 ngày khoảng ${formatCompact(pw)}: ${verdict}.`;
  };
  const logged = new Set([...data.txs.filter((t) => t.date >= weekStart).map((t) => t.date), ...data.marks.map((m) => m.date)]);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const increase = r.topIncrease ? { name: cats.get(r.topIncrease.categoryId)?.name ?? 'Khác', delta: r.topIncrease.delta, categoryId: r.topIncrease.categoryId } : null;
  const finding = weekFinding(data.txs, [...cats.values()], weekStart, start, fixedIdsOf(data.plans));
  const lines = weekReviewLines({
    label: title,
    expense: r.expense,
    prevExpense: r.prevExpense,
    topIncrease: increase,
    daysLogged: r.daysLogged,
    planWeekly: r.planWeekly,
    flexExpense: r.flexExpense,
  });

  return (
    <Page title={title} onBack={onBack}>
      {finding && (
        <section className="mb-5 flex flex-col gap-1.5 rounded-[20px] bg-vang px-4 py-3.5" aria-label="Phát hiện" data-testid="week-finding" data-code={finding.code}>
          <span className="text-[13px] leading-[18px] font-semibold text-chu-phu">Phát hiện</span>
          <p className="m-0 text-[15px] leading-[22px] font-semibold">{finding.text}</p>
          <p className="m-0 text-[13px] leading-[18px] text-chu-phu">{finding.detail}</p>
          {finding.categoryId && (
            <button
              type="button"
              onClick={() => ui.openLedger(finding.categoryId!, monthOf(weekEnd))}
              className="press -mb-1 h-11 self-start text-[13px] font-semibold underline underline-offset-4"
            >
              Xem các khoản {cats.get(finding.categoryId)?.name ?? ''}
            </button>
          )}
        </section>
      )}
      <div className="border-y border-ke-nhat py-3">
        <Big label="Tổng chi trong tuần" value={r.expense} testId="week-expense" />
        <p className="m-0 mt-1 text-[15px] leading-[22px]" data-testid="week-compare">
          {cmp.by === 'plan'
            ? planLine(cmp.plan)
            : cmp.by === 'none'
              ? cmp.reason === 'empty'
                ? 'Tuần trước chưa có khoản chi để so sánh.'
                : 'Chưa ghi trọn tuần trước nên chưa so sánh.'
              : Math.round(cmp.change * 100) === 0
                ? `Bằng tuần trước (${formatCompact(r.prevExpense)}).`
                : `${cmp.change > 0 ? 'Nhiều' : 'Ít'} hơn tuần trước ${formatPercent(Math.abs(cmp.change))} (${formatCompact(r.prevExpense)}).`}
        </p>
        {cmp.by === 'plan' && <p className="chu-thich m-0 mt-1 text-chu-phu">Chưa đủ 3 tuần lịch sử nên so với kế hoạch tháng.</p>}
      </div>

      <section className="mt-5 flex flex-col">
        <SectionTitle>Tăng mạnh nhất</SectionTitle>
        <p className="m-0 py-2 text-[15px] leading-[22px]">{increase ? `${increase.name}: +${formatNumber(increase.delta)} ₫ so với tuần trước` : 'Không danh mục nào tăng.'}</p>
      </section>

      <section className="mt-5 flex flex-col">
        <SectionTitle>Đã ghi {r.daysLogged}/7 ngày</SectionTitle>
        <div className="mt-3 flex justify-between">
          {days.map((d, i) => (
            <div key={d} className="flex flex-col items-center gap-1">
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-full text-[13px] font-semibold ${logged.has(d) ? 'bg-muc text-vang-dam' : 'border border-dashed border-vien-dut text-chu-phu'}`}
              >
                {logged.has(d) ? '✓' : ''}
              </span>
              <span className="text-[13px] text-chu-phu">{WEEKDAYS[i]}</span>
            </div>
          ))}
        </div>
        <p className="chu-thich m-0 mt-2 text-chu-phu">Ngày có giao dịch hoặc đánh dấu "không tiêu gì" được tính là đã ghi.</p>
      </section>

      <AiReview
        kind="week"
        lines={lines}
        local={weekReviewInput({
          weekStart,
          today: ui.today,
          txs: data.txs,
          marks: data.marks,
          expense: r.expense,
          prevExpense: r.prevExpense,
          topIncrease: increase,
          daysLogged: r.daysLogged,
          flexExpense: r.flexExpense,
          planWeekly: r.planWeekly,
          startDate: start,
          nameOf: (id) => cats.get(id)?.name ?? 'Khác',
          plans: data.plans,
        })}
      />
    </Page>
  );
}
