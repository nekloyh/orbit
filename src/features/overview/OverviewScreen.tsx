/** Tổng quan tháng: hạn mức hôm nay, nhịp chi, thu/chi, hóa đơn, kế hoạch, quỹ, vay nợ. */
import { useState } from 'react';
import { useCategoryMap, useDebts, useGoals, useLinkedTxs, useMonthTxs, usePlan } from '../../app/hooks';
import { usePwa } from '../../app/pwa';
import { useUI } from '../../app/ui';
import { billsOf, computeBudget, fixedTotal, limitStatuses, monthTotals } from '../../domain/budget';
import { addMonths, formatDM, formatDue, formatMonthLabel, formatMonthShort, monthOf } from '../../domain/dates';
import { debtStatuses, debtTotals, goalStatuses, openDebts } from '../../domain/ledgers';
import { formatCompact, formatPercent, formatVND } from '../../domain/money';
import type { MonthPlan, Transaction } from '../../domain/types';
import { Button, Card, ProgressBar, SectionTitle } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { dailyRangeLabel, paceTone, todayOver } from '../entry/PaceStrip';

export function OverviewScreen() {
  const ui = useUI();
  const { today } = ui;
  const current = monthOf(today);
  const [month, setMonth] = useState(current);
  const plan = usePlan(month);
  const txs = useMonthTxs(month);
  const pwa = usePwa();

  return (
    <div className="pt-safe flex h-full flex-col">
      <header className="flex items-center justify-between px-4 pt-3">
        <h1 className="text-[26px] font-bold">Tổng quan</h1>
        <button type="button" aria-label="Cài đặt" onClick={() => ui.push({ name: 'settings' })} className="relative rounded-full p-2 text-primary active:bg-surface-2">
          <Icon name="gear" />
          {pwa.needRefresh && <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-bad" />}
        </button>
      </header>
      <div className="flex items-center justify-between px-2">
        <button type="button" aria-label="Tháng trước" onClick={() => setMonth((m) => addMonths(m, -1))} className="rounded-full p-2 text-primary">
          <Icon name="back" />
        </button>
        <span className="text-[16px] font-semibold" data-testid="overview-month">
          {formatMonthLabel(month)}
        </span>
        <button
          type="button"
          aria-label="Tháng sau"
          disabled={month >= addMonths(current, 1)}
          onClick={() => setMonth((m) => addMonths(m, 1))}
          className="rounded-full p-2 text-primary disabled:opacity-30"
        >
          <Icon name="forward" />
        </button>
      </div>

      <main className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 pt-1 pb-6" data-testid="overview-scroll">
        {pwa.needRefresh && (
          <Card className="flex items-center justify-between gap-3">
            <span className="text-[14px]">Có bản Orbit mới.</span>
            <Button onClick={pwa.applyUpdate}>Cập nhật</Button>
          </Card>
        )}
        {plan === null && (
          <Card>
            <p className="text-[15px]">Chưa có kế hoạch {formatMonthShort(month)}.</p>
            <p className="mt-1 text-[13px] text-muted">Thu nhập dự kiến, khoản cố định, mục tiêu tiết kiệm — khoảng 1 phút. Tháng trước có kế hoạch thì được điền sẵn.</p>
            <Button className="mt-3" block onClick={() => ui.push({ name: 'plan', month })}>
              Lập kế hoạch {formatMonthShort(month)}
            </Button>
          </Card>
        )}
        {plan && txs && <BudgetCards plan={plan} txs={txs} today={today} />}
        {txs && <TotalsCard month={month} txs={txs} plan={plan ?? undefined} />}
        {plan && txs && plan.fixedItems.length > 0 && <BillsCard plan={plan} txs={txs} today={today} />}
        {plan && <PlanCard plan={plan} />}
        <GoalsCard />
        <DebtsCard today={today} />
        <Card>
          <button
            type="button"
            onClick={() => ui.push({ name: 'summary', month: month < current ? month : addMonths(current, -1) })}
            className="flex w-full items-center justify-between text-[15px] font-medium"
          >
            Tổng kết {formatMonthShort(month < current ? month : addMonths(current, -1))}
            <Icon name="forward" size={18} className="text-muted" />
          </button>
        </Card>
      </main>
    </div>
  );
}

const minus = (n: number) => (n > 0 ? `−${formatVND(n)}` : formatVND(0));

function BudgetCards({ plan, txs, today }: { plan: MonthPlan; txs: Transaction[]; today: string }) {
  const b = computeBudget(plan, txs, today);
  const inMonth = monthOf(today) === plan.month;
  const tone = paceTone(b);
  return (
    <>
      {inMonth && (
        <Card>
          <SectionTitle>Hôm nay có thể chi</SectionTitle>
          <div className={`tabular text-[30px] leading-tight font-bold ${b.overspent ? 'text-bad' : ''}`} data-testid="daily-range">
            {dailyRangeLabel(b)}
          </div>
          <p className="mt-1 text-[14px] text-muted">
            {b.overspent ? (
              `Chi linh hoạt đã vượt ${formatCompact(-b.flexLeft)} so với kế hoạch tháng.`
            ) : (
              <>
                Đã chi linh hoạt hôm nay {formatCompact(b.todayFlexSpent)}
                {todayOver(b) > 0 && <b className="text-warn"> — vượt {formatCompact(todayOver(b))}</b>} · còn {b.daysLeft} ngày tính cả hôm nay
              </>
            )}
          </p>
        </Card>
      )}
      <Card>
        <SectionTitle>Nhịp chi</SectionTitle>
        <p className="text-[15px]" data-testid="pace-text">
          Đã chi <b>{b.pctSpent === null ? '—' : formatPercent(b.pctSpent)}</b> tiền linh hoạt · Tháng đã qua <b>{formatPercent(b.pctTime)}</b>
        </p>
        <div className="mt-2 space-y-1.5">
          <ProgressBar value={b.pctSpent ?? 0} tone={tone} label="Tiền linh hoạt đã chi" />
          <ProgressBar value={b.pctTime} tone="muted" label="Thời gian đã qua" />
        </div>
        {b.flexMonth <= 0 && <p className="mt-2 text-[13px] text-bad">Kế hoạch không còn tiền linh hoạt: khoản cố định và tiết kiệm đã vượt thu nhập dự kiến.</p>}
      </Card>
    </>
  );
}

function TotalsCard({ month, txs, plan }: { month: string; txs: Transaction[]; plan?: MonthPlan }) {
  const cats = useCategoryMap();
  const [all, setAll] = useState(false);
  const totals = monthTotals(txs, month);
  const limits = new Map((plan ? limitStatuses(plan, txs) : []).map((l) => [l.categoryId, l]));
  const ids = new Set([...Object.keys(totals.byCategory).filter((id) => totals.byCategory[id] !== 0), ...limits.keys()]);
  const rows = [...ids]
    .map((id) => ({ id, amount: totals.byCategory[id] ?? 0, limit: limits.get(id) }))
    .sort((a, b) => b.amount - a.amount);
  const shown = all ? rows : rows.slice(0, 5);
  return (
    <Card>
      <SectionTitle>Thu chi {formatMonthShort(month)}</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <div className="text-[13px] text-muted">Thu</div>
          <div className="tabular text-[20px] font-bold text-good" data-testid="total-income">
            {formatVND(totals.income)}
          </div>
        </div>
        <div>
          <div className="text-[13px] text-muted">Chi</div>
          <div className="tabular text-[20px] font-bold" data-testid="total-expense">
            {formatVND(totals.expense)}
          </div>
        </div>
      </div>
      <p className="mt-1 text-[12px] text-muted">Không tính vay nợ và góp quỹ; hoàn tiền đã trừ vào chi.</p>
      {shown.length > 0 && (
        <ul className="mt-3 space-y-2.5">
          {shown.map((r) => {
            const c = cats.get(r.id);
            return (
              <li key={r.id}>
                <div className="flex items-center justify-between gap-2 text-[14px]">
                  <span className="truncate">
                    {c?.icon} {c?.name ?? 'Khác'}
                  </span>
                  <span className="tabular shrink-0 font-medium">
                    {formatVND(r.amount)}
                    {r.limit && <span className="text-muted"> / {formatCompact(r.limit.limit)}</span>}
                  </span>
                </div>
                {r.limit && (
                  <div className="mt-1">
                    <ProgressBar value={r.limit.ratio} tone={r.limit.ratio >= 1 ? 'bad' : r.limit.ratio >= 0.8 ? 'warn' : 'primary'} label={`Hạn mức ${c?.name}`} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {rows.length > 5 && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 text-[14px] font-medium text-primary">
          {all ? 'Thu gọn' : `Xem tất cả (${rows.length})`}
        </button>
      )}
    </Card>
  );
}

function BillsCard({ plan, txs, today }: { plan: MonthPlan; txs: Transaction[]; today: string }) {
  const ui = useUI();
  const bills = billsOf(plan, txs, today);
  const unpaid = bills.filter((b) => b.paidAmount === null);
  const paid = bills.filter((b) => b.paidAmount !== null);
  return (
    <Card>
      <SectionTitle>
        Hóa đơn {formatMonthShort(plan.month)} · đã trả {paid.length}/{bills.length}
      </SectionTitle>
      <ul className="divide-y divide-line">
        {unpaid.map((b) => (
          <li key={b.item.id} className="flex items-center gap-3 py-2">
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-medium">{b.item.name}</div>
              <div className={`text-[13px] ${b.daysUntilDue < 0 ? 'text-bad' : b.daysUntilDue <= 3 ? 'text-warn' : 'text-muted'}`}>
                khoảng {formatCompact(b.item.amount)} · {b.daysUntilDue < 0 ? formatDue(b.dueDate, today) : `đến hạn ${formatDue(b.dueDate, today)}`}
              </div>
            </div>
            <Button variant="secondary" className="min-h-9 px-3 text-[14px]" onClick={() => ui.openSheet({ name: 'pay-bill', month: plan.month, fixedItemId: b.item.id })}>
              Đã trả
            </Button>
          </li>
        ))}
        {paid.map((b) => (
          <li key={b.item.id} className="flex items-center justify-between py-2 text-[14px] text-muted">
            <span className="truncate">✓ {b.item.name}</span>
            <span className="tabular">{formatVND(b.paidAmount!)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function PlanCard({ plan }: { plan: MonthPlan }) {
  const ui = useUI();
  const flex = plan.expectedIncome + plan.carryOver - fixedTotal(plan) - plan.savingTarget;
  const line = (label: string, value: string, strong = false) => (
    <div className={`flex justify-between py-1 text-[14px] ${strong ? 'font-semibold' : ''}`}>
      <span className={strong ? '' : 'text-muted'}>{label}</span>
      <span className="tabular">{value}</span>
    </div>
  );
  return (
    <Card>
      <SectionTitle
        action={
          <button type="button" onClick={() => ui.push({ name: 'plan', month: plan.month })} className="text-[14px] font-semibold text-primary">
            Sửa
          </button>
        }
      >
        Kế hoạch {formatMonthShort(plan.month)}
      </SectionTitle>
      {line('Thu nhập dự kiến', formatVND(plan.expectedIncome))}
      {plan.carryOver > 0 && line('Tiền dư tháng trước', `+${formatVND(plan.carryOver)}`)}
      {line(`Khoản cố định (${plan.fixedItems.length})`, minus(fixedTotal(plan)))}
      {line('Mục tiêu tiết kiệm', minus(plan.savingTarget))}
      <div className="mt-1 border-t border-line pt-1">{line('Tiền linh hoạt', formatVND(flex), true)}</div>
    </Card>
  );
}

function GoalsCard() {
  const ui = useUI();
  const goals = useGoals().filter((g) => !g.archived);
  const linked = useLinkedTxs();
  const statuses = goalStatuses(goals, linked);
  return (
    <Card>
      <SectionTitle
        action={
          <button type="button" onClick={() => ui.openSheet({ name: 'new-goal' })} className="text-[14px] font-semibold text-primary">
            + Quỹ
          </button>
        }
      >
        Quỹ mục tiêu
      </SectionTitle>
      {statuses.length === 0 ? (
        <p className="text-[14px] text-muted">Chưa có quỹ. Mẫu có sẵn: Quỹ Tết, Quỹ khẩn cấp.</p>
      ) : (
        <ul className="space-y-3">
          {statuses.map((s) => (
            <li key={s.goal.id}>
              <button type="button" onClick={() => ui.push({ name: 'goal', goalId: s.goal.id })} className="w-full text-left">
                <div className="flex justify-between gap-2 text-[14px]">
                  <span className="truncate font-medium">{s.goal.name}</span>
                  <span className="tabular shrink-0">
                    {formatCompact(s.balance)} / {formatCompact(s.goal.target)}
                  </span>
                </div>
                <div className="mt-1">
                  <ProgressBar value={s.ratio} tone={s.ratio >= 1 ? 'good' : 'primary'} label={s.goal.name} />
                </div>
                {s.goal.deadline && <div className="mt-0.5 text-[12px] text-muted">Hạn {formatDM(s.goal.deadline)}</div>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function DebtsCard({ today }: { today: string }) {
  const ui = useUI();
  const debts = useDebts();
  const linked = useLinkedTxs();
  const statuses = debtStatuses(debts, linked, today);
  const open = openDebts(statuses);
  const totals = debtTotals(statuses);
  if (debts.length === 0) return null;
  return (
    <Card>
      <SectionTitle
        action={
          <button type="button" onClick={() => ui.push({ name: 'debts' })} className="text-[14px] font-semibold text-primary">
            Tất cả
          </button>
        }
      >
        Vay nợ
      </SectionTitle>
      <div className="grid grid-cols-2 gap-3 text-[14px]">
        <div>
          <div className="text-muted">Đang cho vay</div>
          <div className="tabular text-[17px] font-semibold">{formatVND(totals.lent)}</div>
        </div>
        <div>
          <div className="text-muted">Đang nợ</div>
          <div className="tabular text-[17px] font-semibold">{formatVND(totals.borrowed)}</div>
        </div>
      </div>
      {open.length > 0 && (
        <ul className="mt-2 divide-y divide-line">
          {open.slice(0, 5).map((s) => (
            <li key={s.debt.id}>
              <button type="button" onClick={() => ui.push({ name: 'debt', debtId: s.debt.id })} className="flex w-full items-center justify-between py-2 text-left text-[14px]">
                <span className="truncate">
                  {s.debt.direction === 'lent' ? 'Cho' : 'Vay'} {s.debt.person}
                  {s.debt.dueDate && (
                    <span className={s.overdueDays ? 'text-bad' : 'text-muted'}> · hẹn {formatDM(s.debt.dueDate)}</span>
                  )}
                </span>
                <span className="tabular shrink-0">còn {formatCompact(s.remaining)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
