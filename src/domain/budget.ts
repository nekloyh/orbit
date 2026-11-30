/** Tiền linh hoạt, hạn mức ngày, nhịp chi, tổng thu/chi — SPEC §5. */
import { dateInMonth, dayOf, daysInMonth, daysLeftInMonth, diffDays, monthOf } from './dates';
import { floorTo } from './money';
import type { FixedItem, MonthPlan, Transaction } from './types';

export const DAILY_STEP = 10_000;

export function emptyPlan(month: string): MonthPlan {
  return { month, expectedIncome: 0, fixedItems: [], savingTarget: 0, categoryLimits: {}, carryOver: 0 };
}

export function fixedTotal(plan: MonthPlan): number {
  return plan.fixedItems.reduce((sum, f) => sum + f.amount, 0);
}

/** linhHoatThang = thuNhapDuKien + carryOver − tổng khoản cố định − mục tiêu tiết kiệm */
export function flexMonthOf(plan: MonthPlan): number {
  return plan.expectedIncome + plan.carryOver - fixedTotal(plan) - plan.savingTarget;
}

/** Tổng thực trả (chi − hoàn) cho từng khoản cố định của kế hoạch, chỉ tính giao dịch trong tháng của kế hoạch. */
export function fixedPayments(plan: MonthPlan, txs: Transaction[]): Map<string, number> {
  const ids = new Set(plan.fixedItems.map((f) => f.id));
  const paid = new Map<string, number>();
  for (const t of txs) {
    if (!t.fixedItemId || !ids.has(t.fixedItemId) || t.goalId || monthOf(t.date) !== plan.month) continue;
    if (t.kind !== 'expense' && t.kind !== 'refund') continue;
    const v = t.kind === 'expense' ? t.amount : -t.amount;
    paid.set(t.fixedItemId, (paid.get(t.fixedItemId) ?? 0) + v);
  }
  return paid;
}

/**
 * linhHoatDaChi = chi không gắn khoản cố định/quỹ − hoàn tiền của các khoản đó
 *               + Σ(thực trả − kế hoạch) của khoản cố định đã trả
 *               + max(0, góp quỹ trong tháng − mục tiêu tiết kiệm)
 * Giao dịch gắn fixedItemId không còn trong kế hoạch được tính như chi linh hoạt.
 */
export function flexSpentOf(plan: MonthPlan, txs: Transaction[]): number {
  const ids = new Set(plan.fixedItems.map((f) => f.id));
  let flexible = 0;
  let saved = 0;
  for (const t of txs) {
    if (monthOf(t.date) !== plan.month) continue;
    if (t.kind === 'save') saved += t.amount;
    if ((t.kind !== 'expense' && t.kind !== 'refund') || t.goalId) continue;
    if (t.fixedItemId && ids.has(t.fixedItemId)) continue;
    flexible += t.kind === 'expense' ? t.amount : -t.amount;
  }
  let fixedDelta = 0;
  const paid = fixedPayments(plan, txs);
  for (const f of plan.fixedItems) {
    const p = paid.get(f.id);
    if (p !== undefined) fixedDelta += p - f.amount;
  }
  return flexible + fixedDelta + Math.max(0, saved - plan.savingTarget);
}

export interface DailyRange {
  upper: number;
  lower: number;
}

function rangeFrom(left: number, days: number): DailyRange {
  const upper = Math.max(0, floorTo(left / days, DAILY_STEP));
  return { upper, lower: floorTo((upper * 9) / 10, DAILY_STEP) };
}

export interface Budget {
  month: string;
  flexMonth: number;
  flexSpent: number;
  flexLeft: number;
  todayFlexSpent: number;
  /** Số ngày còn lại tính cả hôm nay; 0 nếu tháng đã qua. */
  daysLeft: number;
  /** Hạn mức hôm nay, cố định theo số dư đầu ngày. null khi tháng không chứa hôm nay hoặc đã vượt kế hoạch. */
  daily: DailyRange | null;
  overspent: boolean;
  /** linhHoatDaChi ÷ linhHoatThang; null khi tiền linh hoạt tháng ≤ 0. */
  pctSpent: number | null;
  /** ngày hiện tại ÷ số ngày của tháng. */
  pctTime: number;
}

export function computeBudget(plan: MonthPlan, txs: Transaction[], today: string): Budget {
  const flexMonth = flexMonthOf(plan);
  const flexSpent = flexSpentOf(plan, txs);
  const flexLeft = flexMonth - flexSpent;
  const currentMonth = monthOf(today);
  const inMonth = currentMonth === plan.month;
  const spentBeforeToday = inMonth ? flexSpentOf(plan, txs.filter((t) => t.date < today)) : flexSpent;
  const overspent = flexLeft <= 0;
  const daysLeft = inMonth ? daysLeftInMonth(today) : plan.month > currentMonth ? daysInMonth(plan.month) : 0;
  return {
    month: plan.month,
    flexMonth,
    flexSpent,
    flexLeft,
    todayFlexSpent: inMonth ? flexSpent - spentBeforeToday : 0,
    daysLeft,
    daily: inMonth && !overspent ? rangeFrom(flexMonth - spentBeforeToday, daysLeft) : null,
    overspent,
    pctSpent: flexMonth > 0 ? flexSpent / flexMonth : null,
    pctTime: inMonth ? dayOf(today) / daysInMonth(plan.month) : plan.month < currentMonth ? 1 : 0,
  };
}

/** Khoảng cho các ngày còn lại sau hôm nay (dùng trong W-05). null nếu hết tháng hoặc đã vượt. */
export function rangeForRemainingDays(flexLeft: number, today: string): DailyRange | null {
  const days = daysLeftInMonth(today) - 1;
  if (days <= 0 || flexLeft <= 0) return null;
  return rangeFrom(flexLeft, days);
}

export interface MonthTotals {
  income: number;
  /** chi − hoàn tiền */
  expense: number;
  /** chi − hoàn tiền theo danh mục */
  byCategory: Record<string, number>;
}

/** F-24: không tính lend/borrow/repay/collect/save; hoàn tiền trừ vào chi của danh mục. */
export function monthTotals(txs: Transaction[], month: string): MonthTotals {
  let income = 0;
  let expense = 0;
  const byCategory: Record<string, number> = {};
  for (const t of txs) {
    if (monthOf(t.date) !== month) continue;
    if (t.kind === 'income') income += t.amount;
    else if (t.kind === 'expense' || t.kind === 'refund') {
      const v = t.kind === 'expense' ? t.amount : -t.amount;
      expense += v;
      if (t.categoryId) byCategory[t.categoryId] = (byCategory[t.categoryId] ?? 0) + v;
    }
  }
  return { income, expense, byCategory };
}

/** Chi của danh mục để so hạn mức (F-62): chi − hoàn, bỏ khoản chi từ quỹ. */
export function categorySpend(txs: Transaction[], month: string, categoryId: string): number {
  let sum = 0;
  for (const t of txs) {
    if (t.categoryId !== categoryId || t.goalId || monthOf(t.date) !== month) continue;
    if (t.kind === 'expense') sum += t.amount;
    else if (t.kind === 'refund') sum -= t.amount;
  }
  return sum;
}

export interface LimitStatus {
  categoryId: string;
  limit: number;
  spent: number;
  ratio: number;
}

export function limitStatuses(plan: MonthPlan, txs: Transaction[]): LimitStatus[] {
  return Object.entries(plan.categoryLimits)
    .filter(([, limit]) => limit > 0)
    .map(([categoryId, limit]) => {
      const spent = categorySpend(txs, plan.month, categoryId);
      return { categoryId, limit, spent, ratio: spent / limit };
    });
}

export interface Bill {
  item: FixedItem;
  dueDate: string;
  paidAmount: number | null;
  /** dueDate − hôm nay, âm là quá hạn. */
  daysUntilDue: number;
}

/** F-50: khoản cố định của tháng kèm trạng thái đã trả, sắp theo ngày đến hạn. */
export function billsOf(plan: MonthPlan, txs: Transaction[], today: string): Bill[] {
  const paid = fixedPayments(plan, txs);
  return plan.fixedItems
    .map((item) => {
      const dueDate = dateInMonth(plan.month, item.dueDay);
      return { item, dueDate, paidAmount: paid.get(item.id) ?? null, daysUntilDue: diffDays(dueDate, today) };
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.item.name.localeCompare(b.item.name));
}

/** Kế hoạch tháng mới copy từ tháng trước (F-20); tiền dư tháng trước dời sang (S-09). */
export function planFromPrevious(prev: MonthPlan | undefined, month: string, carryOver: number): MonthPlan {
  if (!prev) return { ...emptyPlan(month), carryOver };
  return {
    month,
    expectedIncome: prev.expectedIncome,
    fixedItems: prev.fixedItems.map((f) => ({ ...f })),
    savingTarget: prev.savingTarget,
    categoryLimits: { ...prev.categoryLimits },
    carryOver,
  };
}

/** Tiền dư của một tháng để dời sang tháng sau: chỉ dời phần dương. */
export function leftoverOf(plan: MonthPlan | undefined, txs: Transaction[]): number {
  if (!plan) return 0;
  return Math.max(0, flexMonthOf(plan) - flexSpentOf(plan, txs));
}
