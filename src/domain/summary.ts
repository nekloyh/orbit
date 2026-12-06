/** Tổng kết tháng (F-66) và xem lại tuần (N-13). */
import { computeBudget, type FixedIdsOf, fixedIdsOf, flexAmount, flexMonthOf, monthTotals } from './budget';
import { addDays, addMonths, daysInMonth, diffDays, monthOf } from './dates';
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
  /** Chi linh hoạt của tuần (flexSpendIn): cùng loại với planWeekly, dùng khi so với kế hoạch. */
  flexExpense: number;
  /**
   * Phần tiền linh hoạt của 7 ngày theo kế hoạch (planWeeklyOf). Chỉ có khi lịch sử chưa đủ 3 tuần tính tới hết tuần
   * (weekUsesPlan, E-01 quy tắc 6) và mọi ngày của tuần có kế hoạch với tiền để tiêu dương.
   */
  planWeekly: number | null;
  /** Tuần trước dùng được để so (prevPeriodUsable). */
  prevOk: boolean;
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

/**
 * Chi linh hoạt trong [from, to] (isFlexSpend, theo kế hoạch của tháng chứa từng giao dịch): chi trừ hoàn tiền, bỏ khoản
 * trả cho khoản cố định (tiền nhà, hóa đơn) và chi từ quỹ. Đây là loại tiền kế hoạch tuần đo, nên mọi chỗ so với kế hoạch
 * tuần (trang Tuần, nhận xét) dùng hàm này (D-107). Phần trả vượt khoản cố định, góp quỹ vượt mục tiêu chỉ tính vào tháng.
 */
export function flexSpendIn(txs: Transaction[], from: string, to: string, fixedIds: FixedIdsOf): number {
  let total = 0;
  for (const t of txs) if (t.date >= from && t.date <= to) total += flexAmount(t, fixedIds(monthOf(t.date)));
  return total;
}

/**
 * Tuần so với kế hoạch thay vì với tuần trước khi lịch sử chưa đủ 3 tuần, tính từ ngày bắt đầu dùng tới HẾT tuần (không
 * tới hôm nay): thẻ N-13 mở muộn vài ngày và trang Tuần cùng một kết luận (v0.16.3).
 */
export function weekUsesPlan(weekEnd: string, start: string): boolean {
  return diffDays(weekEnd, start) < 21;
}

/**
 * Kế hoạch 7 ngày = tổng phần mỗi ngày (tiền để tiêu ÷ số ngày của tháng) theo kế hoạch của tháng chứa ngày đó, nên tuần
 * vắt hai tháng lấy đúng kế hoạch của mỗi tháng. Một ngày mà tháng chưa có kế hoạch hoặc tiền để tiêu ≤ 0 thì null (như
 * khi không có kế hoạch).
 */
export function planWeeklyOf(weekStart: string, plans: readonly MonthPlan[]): number | null {
  let sum = 0;
  for (let i = 0; i < 7; i++) {
    const month = monthOf(addDays(weekStart, i));
    const plan = plans.find((p) => p.month === month);
    const flexMonth = plan ? flexMonthOf(plan) : 0;
    if (flexMonth <= 0) return null;
    sum += flexMonth / daysInMonth(month);
  }
  return Math.round(sum);
}

/**
 * Kỳ trước (tháng hay tuần) dùng được để so khi có chi và cả kỳ nằm sau ngày bắt đầu dùng: kỳ bị cắt một phần
 * (cài app giữa chừng) không phải mốc so sánh thật. Trang báo cáo và nhận xét cùng dùng luật này (D-105, D-107).
 */
export function prevPeriodUsable(prevExpense: number, prevFrom: string, startDate: string): boolean {
  return prevExpense > 0 && startDate <= prevFrom;
}

/**
 * Tuần bắt đầu `weekStart`. `plans`: kế hoạch của các tháng có trong tuần (thừa không sao). `start`: ngày bắt đầu dùng
 * (ngày cài hoặc khoản sớm nhất), quyết định so với kế hoạch hay với tuần trước, và tuần trước có dùng được không.
 */
export function weeklyReview(weekStart: string, txs: Transaction[], dayMarks: DayMark[], plans: readonly MonthPlan[], start: string): WeeklyReview {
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
  return {
    weekStart,
    weekEnd,
    expense: cur.total,
    flexExpense: flexSpendIn(txs, weekStart, weekEnd, fixedIdsOf(plans)),
    prevExpense: prev.total,
    change: prev.total > 0 ? (cur.total - prev.total) / prev.total : null,
    topIncrease,
    daysLogged: logged.size,
    planWeekly: weekUsesPlan(weekEnd, start) ? planWeeklyOf(weekStart, plans) : null,
    prevOk: prevPeriodUsable(prev.total, addDays(weekStart, -7), start),
  };
}

/** Tuần được so với gì: kết luận chung của trang Tuần và thẻ N-13 (v0.16.3). */
export type WeekCompare =
  /** Chi linh hoạt so với kế hoạch 7 ngày. */
  | { by: 'plan'; plan: number; over: boolean }
  /** Tổng chi so với tuần trước: (tuần này − tuần trước) ÷ tuần trước. */
  | { by: 'prev'; change: number }
  /** Không so: tuần trước chưa có chi, hoặc chưa ghi trọn (bị cắt bởi ngày bắt đầu dùng). */
  | { by: 'none'; reason: 'empty' | 'cut' };

export function weekCompare(r: WeeklyReview): WeekCompare {
  if (r.planWeekly) return { by: 'plan', plan: r.planWeekly, over: r.flexExpense > r.planWeekly };
  if (r.change === null) return { by: 'none', reason: 'empty' };
  if (!r.prevOk) return { by: 'none', reason: 'cut' };
  return { by: 'prev', change: r.change };
}
