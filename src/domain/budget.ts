/** Tiền linh hoạt, hạn mức ngày, nhịp chi, tổng thu/chi — SPEC §5. */
import { dateInMonth, dayOf, daysInMonth, daysLeftInMonth, diffDays, monthOf } from './dates';
import { floorTo, formatCompact } from './money';
import { INCOME_WALLET_ID } from './defaults';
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

/**
 * Nhãn hạn mức hôm nay, gọn theo D-61 ("220k–250k"). Từ 1tr trở lên làm tròn xuống 100k trước khi rút gọn, để cận trên
 * hiện ra không bao giờ cao hơn cận dùng để báo vượt (formatCompact làm tròn tới 0,1tr nên có thể làm tròn lên).
 * Cận dưới bằng 0 thì chỉ nói "dưới" cận trên.
 */
export function dailyRangeLabel(b: Budget): string {
  if (b.overspent) return 'Đã vượt kế hoạch tháng';
  if (!b.daily) return '—';
  if (b.daily.upper < DAILY_STEP) return 'dưới 10k';
  const down = (n: number) => (n >= 1_000_000 ? floorTo(n, 100_000) : n);
  if (b.daily.lower <= 0) return `dưới ${formatCompact(down(b.daily.upper))}`;
  return `${formatCompact(down(b.daily.lower))}–${formatCompact(down(b.daily.upper))}`;
}

export type TodayLeft = { kind: 'left'; label: string } | { kind: 'done' } | { kind: 'over'; label: string };

/**
 * Dòng "hôm nay" ở Tổng quan (D-70): hạn mức hôm nay trừ phần tiêu linh hoạt đã ghi hôm nay, làm tròn xuống bước 10k.
 * Tiêu đúng bằng cận trên thì hết phần của hôm nay; quá cận trên thì nói phần quá. null khi hôm nay không có hạn mức.
 * Phần chia mỗi ngày dưới 10k thì cận trên làm tròn thành 0: so với phần chia chưa làm tròn, để chưa tiêu gì
 * thì vẫn là "còn dưới 10k" chứ không phải "đã tiêu hết".
 */
export function todayLeft(b: Budget): TodayLeft | null {
  if (!b.daily) return null;
  const spent = Math.max(0, b.todayFlexSpent);
  if (b.daily.upper < DAILY_STEP) {
    const cap = Math.max(0, (b.flexMonth - b.flexSpent + b.todayFlexSpent) / Math.max(1, b.daysLeft));
    if (spent < cap) return { kind: 'left', label: 'dưới 10k' };
    if (spent === cap) return { kind: 'done' };
    return { kind: 'over', label: formatCompact(Math.ceil(spent - cap)) };
  }
  if (spent > b.daily.upper) return { kind: 'over', label: formatCompact(spent - b.daily.upper) };
  if (spent === b.daily.upper) return { kind: 'done' };
  const daily = { upper: floorTo(b.daily.upper - spent, DAILY_STEP), lower: Math.max(0, floorTo(b.daily.lower - spent, DAILY_STEP)) };
  return { kind: 'left', label: dailyRangeLabel({ ...b, daily }) };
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

export interface IncomeStatus {
  amount: number;
  /** Ngày nhận trong tháng của kế hoạch; null nếu chưa đặt ngày. */
  date: string | null;
  walletId: string;
  /** Tổng đã ghi "Đã nhận" cho tháng này; null nếu chưa ghi. */
  received: number | null;
  /** Tổng mọi khoản thu trong tháng (gồm khoản ghi "Đã nhận" và khoản gõ tay). */
  recorded: number;
  /** Ngày nhận trước ngày bắt đầu dùng Orbit: coi như đã nằm trong số dư ví đã nhập. */
  beforeStart: boolean;
  /** Không cần nhắc nữa: đã ghi "Đã nhận", đã gõ tay từ 80% dự kiến, hoặc ngày nhận trước ngày bắt đầu. */
  covered: boolean;
  /** Số ngày tới ngày nhận (âm: đã qua); null nếu chưa đặt ngày. */
  daysUntil: number | null;
}

/**
 * Thu nhập dự kiến của tháng (D-40): ngày nhận, ví nhận, đã ghi chưa. Chỉ tính khoản thu có ngày trong tháng của kế hoạch,
 * để màn Ngân sách (chỉ có giao dịch của tháng) và thẻ nhắc W-10 (mọi giao dịch) luôn khớp nhau.
 * startDate: ngày bắt đầu dùng Orbit (ngày cài); ngày nhận trước đó thì số dư ví nhập lúc đầu đã gồm khoản này.
 */
export function incomeStatus(plan: MonthPlan, txs: Transaction[], today: string, startDate?: string): IncomeStatus | null {
  if (plan.expectedIncome <= 0) return null;
  let received: number | null = null;
  let recorded = 0;
  for (const t of txs) {
    if (t.kind !== 'income' || monthOf(t.date) !== plan.month) continue;
    recorded += t.amount;
    if (t.incomeMonth === plan.month) received = (received ?? 0) + t.amount;
  }
  const date = plan.incomeDay ? dateInMonth(plan.month, plan.incomeDay) : null;
  const beforeStart = !!date && !!startDate && date < startDate;
  return {
    amount: plan.expectedIncome,
    date,
    walletId: plan.incomeWalletId ?? INCOME_WALLET_ID,
    received,
    recorded,
    beforeStart,
    covered: received !== null || recorded >= 0.8 * plan.expectedIncome || beforeStart,
    daysUntil: date ? diffDays(date, today) : null,
  };
}

/** Dấu "Đã nhận" của một khoản sau khi sửa: chỉ giữ khi vẫn là khoản thu có ngày trong đúng tháng đó. */
export function keptIncomeMonth(t: Pick<Transaction, 'kind' | 'date' | 'incomeMonth'>): string | undefined {
  return t.kind === 'income' && t.incomeMonth && monthOf(t.date) === t.incomeMonth ? t.incomeMonth : undefined;
}

/** Kế hoạch tháng mới copy từ tháng trước (F-20); tiền dư tháng trước dời sang (S-09). */
export function planFromPrevious(prev: MonthPlan | undefined, month: string, carryOver: number): MonthPlan {
  if (!prev) return { ...emptyPlan(month), carryOver };
  return {
    month,
    expectedIncome: prev.expectedIncome,
    ...(prev.incomeDay ? { incomeDay: prev.incomeDay } : {}),
    ...(prev.incomeWalletId ? { incomeWalletId: prev.incomeWalletId } : {}),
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
