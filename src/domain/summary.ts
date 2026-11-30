/** Tổng kết tháng (F-66) và xem lại tuần (N-13). */
import { computeBudget, monthTotals } from './budget';
import { addDays, addMonths, daysInMonth, monthOf } from './dates';
import type { DayMark, MonthPlan, Transaction } from './types';

export interface CategoryAmount {
  categoryId: string;
  amount: number;
}

export interface MonthSummary {
  month: string;
  income: number;
  expense: number;
  plan: MonthPlan | undefined;
  /** Chỉ có khi có kế hoạch. */
  flexMonth: number | null;
  flexSpent: number | null;
  leftover: number | null;
  top: CategoryAmount[];
  prevExpense: number;
  /** (chi tháng này − chi tháng trước) ÷ chi tháng trước; null nếu tháng trước chưa có chi. */
  expenseChange: number | null;
}

export function topCategories(byCategory: Record<string, number>, n: number): CategoryAmount[] {
  return Object.entries(byCategory)
    .filter(([, amount]) => amount > 0)
    .map(([categoryId, amount]) => ({ categoryId, amount }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, n);
}

export function monthSummary(month: string, txs: Transaction[], plan: MonthPlan | undefined, today: string): MonthSummary {
  const totals = monthTotals(txs, month);
  const prev = monthTotals(txs, addMonths(month, -1));
  const budget = plan ? computeBudget(plan, txs, today) : null;
  return {
    month,
    income: totals.income,
    expense: totals.expense,
    plan,
    flexMonth: budget?.flexMonth ?? null,
    flexSpent: budget?.flexSpent ?? null,
    leftover: budget ? budget.flexLeft : null,
    top: topCategories(totals.byCategory, 3),
    prevExpense: prev.expense,
    expenseChange: prev.expense > 0 ? (totals.expense - prev.expense) / prev.expense : null,
  };
}

export interface WeeklyReview {
  weekStart: string;
  weekEnd: string;
  expense: number;
  prevExpense: number;
  /** null khi tuần trước không có chi. */
  change: number | null;
  /** Danh mục tăng mạnh nhất so với tuần trước. */
  topIncrease: { categoryId: string; delta: number } | null;
  daysLogged: number;
  /** Phần tiền linh hoạt của 7 ngày theo kế hoạch — dùng khi lịch sử chưa đủ 3 tuần (E-01 quy tắc 6). */
  planWeekly: number | null;
}

function rangeExpense(txs: Transaction[], from: string, to: string): { total: number; byCategory: Map<string, number> } {
  let total = 0;
  const byCategory = new Map<string, number>();
  for (const t of txs) {
    if (t.date < from || t.date > to || (t.kind !== 'expense' && t.kind !== 'refund')) continue;
    const v = t.kind === 'expense' ? t.amount : -t.amount;
    total += v;
    if (t.categoryId) byCategory.set(t.categoryId, (byCategory.get(t.categoryId) ?? 0) + v);
  }
  return { total, byCategory };
}

export function weeklyReview(
  weekStart: string,
  txs: Transaction[],
  dayMarks: DayMark[],
  plan: MonthPlan | undefined,
  useplan: boolean,
): WeeklyReview {
  const weekEnd = addDays(weekStart, 6);
  const cur = rangeExpense(txs, weekStart, weekEnd);
  const prev = rangeExpense(txs, addDays(weekStart, -7), addDays(weekStart, -1));
  let topIncrease: WeeklyReview['topIncrease'] = null;
  for (const [categoryId, amount] of cur.byCategory) {
    const delta = amount - (prev.byCategory.get(categoryId) ?? 0);
    if (delta > 0 && (!topIncrease || delta > topIncrease.delta)) topIncrease = { categoryId, delta };
  }
  const logged = new Set<string>();
  for (const t of txs) if (t.date >= weekStart && t.date <= weekEnd) logged.add(t.date);
  for (const m of dayMarks) if (m.date >= weekStart && m.date <= weekEnd) logged.add(m.date);
  let planWeekly: number | null = null;
  if (useplan && plan) {
    const flexMonth = computeBudget(plan, [], `${plan.month}-01`).flexMonth;
    planWeekly = flexMonth > 0 ? Math.round((flexMonth * 7) / daysInMonth(monthOf(weekStart))) : null;
  }
  return {
    weekStart,
    weekEnd,
    expense: cur.total,
    prevExpense: prev.total,
    change: prev.total > 0 ? (cur.total - prev.total) / prev.total : null,
    topIncrease,
    daysLogged: logged.size,
    planWeekly,
  };
}
