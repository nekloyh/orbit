/** F-66 tổng kết tháng và N-13 xem lại tuần. */
import { useLiveQuery } from 'dexie-react-hooks';
import { useCategoryMap, usePlan, useSettings } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { addDays, addMonths, diffDays, formatDM, formatMonthShort, monthEnd, monthOf, monthStart, toISODate } from '../../domain/dates';
import { formatCompact, formatPercent, formatVND } from '../../domain/money';
import { monthSummary, weeklyReview } from '../../domain/summary';
import { db } from '../../db/schema';
import { Card, ProgressBar, SectionTitle } from '../../ui/controls';
import { Page } from '../../ui/Page';

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'bad' }) {
  return (
    <div>
      <div className="text-[13px] text-muted">{label}</div>
      <div className={`tabular text-[20px] font-bold ${tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : ''}`}>{value}</div>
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
  const title = `Tổng kết ${formatMonthShort(month)}`;
  if (!txs || plan === undefined) return <Page title={title} onBack={onBack}>{null}</Page>;
  const s = monthSummary(month, txs, plan ?? undefined, today);
  const ongoing = month >= monthOf(today);

  return (
    <Page title={title} onBack={onBack}>
      <div className="space-y-3">
        {ongoing && <p className="text-[14px] text-muted">Tháng chưa kết thúc, số liệu tính đến hôm nay.</p>}
        <Card className="grid grid-cols-2 gap-3">
          <Stat label="Tổng thu" value={formatVND(s.income)} tone="good" />
          <Stat label="Tổng chi" value={formatVND(s.expense)} />
        </Card>

        {s.plan && s.flexMonth !== null && s.flexSpent !== null && (
          <Card>
            <SectionTitle>So với kế hoạch</SectionTitle>
            <div className="space-y-2 text-[14px]">
              <div className="flex justify-between">
                <span className="text-muted">Chi linh hoạt</span>
                <span className="tabular">
                  {formatVND(s.flexSpent)} / {formatVND(s.flexMonth)}
                  {s.flexMonth > 0 && <b> ({formatPercent(s.flexSpent / s.flexMonth)})</b>}
                </span>
              </div>
              {s.flexMonth > 0 && <ProgressBar value={s.flexSpent / s.flexMonth} tone={s.flexSpent > s.flexMonth ? 'bad' : 'primary'} label="Chi linh hoạt so với kế hoạch" />}
              <div className="flex justify-between">
                <span className="text-muted">Thu so với dự kiến</span>
                <span className="tabular">
                  {formatVND(s.income)} / {formatVND(s.plan.expectedIncome)}
                </span>
              </div>
              {!ongoing && s.leftover !== null && (
                <div className="flex justify-between border-t border-line pt-2 font-semibold">
                  <span>{s.leftover >= 0 ? 'Tiền dư' : 'Vượt kế hoạch'}</span>
                  <span className={`tabular ${s.leftover >= 0 ? 'text-good' : 'text-bad'}`}>{formatVND(Math.abs(s.leftover))}</span>
                </div>
              )}
            </div>
          </Card>
        )}

        <Card>
          <SectionTitle>Chi nhiều nhất</SectionTitle>
          {s.top.length === 0 ? (
            <p className="text-[14px] text-muted">Chưa có khoản chi.</p>
          ) : (
            <ol className="space-y-2">
              {s.top.map((t, i) => {
                const c = cats.get(t.categoryId);
                return (
                  <li key={t.categoryId} className="flex items-center justify-between text-[15px]">
                    <span>
                      {i + 1}. {c?.icon} {c?.name ?? 'Khác'}
                    </span>
                    <span className="tabular">
                      {formatVND(t.amount)} <span className="text-[13px] text-muted">{s.expense > 0 ? formatPercent(t.amount / s.expense) : ''}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </Card>

        <Card>
          <SectionTitle>So với {formatMonthShort(addMonths(month, -1))}</SectionTitle>
          <p className="text-[15px]">
            {s.expenseChange === null
              ? `Chưa có số liệu chi ${formatMonthShort(addMonths(month, -1))} để so sánh.`
              : `Chi ${s.expenseChange >= 0 ? 'nhiều' : 'ít'} hơn ${formatPercent(Math.abs(s.expenseChange))} (${formatCompact(s.prevExpense)} → ${formatCompact(s.expense)}).`}
          </p>
        </Card>
      </div>
    </Page>
  );
}

export function ReviewPage({ weekStart, onBack }: { weekStart: string; onBack: () => void }) {
  const cats = useCategoryMap();
  const settings = useSettings();
  const weekEnd = addDays(weekStart, 6);
  const plan = usePlan(monthOf(weekStart));
  const data = useLiveQuery(async () => {
    const [txs, marks, first] = await Promise.all([
      db.transactions.where('date').between(addDays(weekStart, -7), weekEnd, true, true).toArray(),
      db.dayMarks.where('date').between(weekStart, weekEnd, true, true).toArray(),
      db.transactions.orderBy('date').first(),
    ]);
    return { txs, marks, first: first?.date };
  }, [weekStart]);
  const title = `Tuần ${formatDM(weekStart)}–${formatDM(weekEnd)}`;
  if (!data || !settings || plan === undefined) return <Page title={title} onBack={onBack}>{null}</Page>;

  let start = toISODate(new Date(settings.installedAt));
  if (data.first && data.first < start) start = data.first;
  const usePlanCompare = diffDays(weekEnd, start) < 21;
  const r = weeklyReview(weekStart, data.txs, data.marks, plan ?? undefined, usePlanCompare);
  const logged = new Set([...data.txs.filter((t) => t.date >= weekStart).map((t) => t.date), ...data.marks.map((m) => m.date)]);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const labels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

  return (
    <Page title={title} onBack={onBack}>
      <div className="space-y-3">
        <Card>
          <Stat label="Tổng chi trong tuần" value={formatVND(r.expense)} />
          <p className="mt-2 text-[15px]">
            {usePlanCompare && r.planWeekly
              ? `Kế hoạch cho 7 ngày khoảng ${formatCompact(r.planWeekly)} → ${r.expense <= r.planWeekly ? 'trong kế hoạch' : `vượt ${formatCompact(r.expense - r.planWeekly)}`}.`
              : r.change === null
                ? 'Tuần trước chưa có khoản chi để so sánh.'
                : `${r.change >= 0 ? 'Nhiều' : 'Ít'} hơn tuần trước ${formatPercent(Math.abs(r.change))} (${formatCompact(r.prevExpense)}).`}
          </p>
          {usePlanCompare && <p className="mt-1 text-[12px] text-muted">Chưa đủ 3 tuần lịch sử nên so với kế hoạch tháng.</p>}
        </Card>
        <Card>
          <SectionTitle>Tăng mạnh nhất</SectionTitle>
          <p className="text-[15px]">
            {r.topIncrease
              ? `${cats.get(r.topIncrease.categoryId)?.icon ?? ''} ${cats.get(r.topIncrease.categoryId)?.name ?? 'Khác'}: +${formatVND(r.topIncrease.delta)} so với tuần trước`
              : 'Không danh mục nào tăng.'}
          </p>
        </Card>
        <Card>
          <SectionTitle>Đã ghi {r.daysLogged}/7 ngày</SectionTitle>
          <div className="flex justify-between">
            {days.map((d, i) => (
              <div key={d} className="flex flex-col items-center gap-1">
                <span className={`flex h-9 w-9 items-center justify-center rounded-full text-[13px] font-semibold ${logged.has(d) ? 'bg-good text-white' : 'bg-surface-2 text-muted'}`}>
                  {logged.has(d) ? '✓' : ''}
                </span>
                <span className="text-[12px] text-muted">{labels[i]}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[13px] text-muted">Ngày có giao dịch hoặc đánh dấu "không tiêu gì" được tính là đã ghi.</p>
        </Card>
      </div>
    </Page>
  );
}
