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

/**
 * Một luật "chi linh hoạt" cho mọi nơi (v0.16.3, nối tiếp D-107): tháng (flexSpentOf), tuần (flexSpendIn), ngày trên lịch,
 * Kỷ lục và Hết vòng (dayFlows), nhịp dự báo (dailyRate), Phát hiện, khoản lớn nhất của nhận xét.
 * Chi linh hoạt là chi và hoàn tiền, trừ chi từ quỹ và khoản trả cho khoản cố định còn trong kế hoạch của tháng chứa giao
 * dịch. Khoản gắn một khoản cố định đã bỏ khỏi kế hoạch là chi linh hoạt. `fixedIds`: id khoản cố định của kế hoạch tháng
 * chứa giao dịch; null khi nơi gọi không có kế hoạch của tháng đó thì tin dấu gắn (dấu chỉ được gắn khi khoản cố định
 * có trong kế hoạch, F-50).
 * Phần trả vượt khoản cố định và phần góp quỹ vượt mục tiêu chỉ tính vào tháng (flexSpentOf), không chia vào ngày hay tuần.
 */
export function isFlexSpend(t: Transaction, fixedIds: ReadonlySet<string> | null): boolean {
  if ((t.kind !== 'expense' && t.kind !== 'refund') || t.goalId) return false;
  return !t.fixedItemId || (fixedIds !== null && !fixedIds.has(t.fixedItemId));
}

/** Phần giao dịch góp vào chi linh hoạt (isFlexSpend): chi là dương, hoàn tiền là âm, còn lại 0. */
export function flexAmount(t: Transaction, fixedIds: ReadonlySet<string> | null): number {
  if (!isFlexSpend(t, fixedIds)) return 0;
  return t.kind === 'expense' ? t.amount : -t.amount;
}

/** Khoản cố định theo tháng, cho nơi xét giao dịch của nhiều tháng (tuần vắt hai tháng, nhịp 14 ngày, Kỷ lục). */
export type FixedIdsOf = (month: string) => ReadonlySet<string> | null;

/** FixedIdsOf từ các kế hoạch có trong tay; tháng không có trong danh sách trả null (tin dấu gắn, xem isFlexSpend). */
export function fixedIdsOf(plans: Iterable<MonthPlan | null | undefined>): FixedIdsOf {
  const by = new Map<string, ReadonlySet<string>>();
  for (const p of plans) if (p) by.set(p.month, new Set(p.fixedItems.map((f) => f.id)));
  return (month) => by.get(month) ?? null;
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

/** Một khoản cố định của tháng: đã trả bao nhiêu, đã xong chưa (quyết định 1, v0.16.3). */
interface FixedState {
  item: FixedItem;
  /** Tổng thực trả (chi − hoàn); null khi chưa có giao dịch nào gắn khoản này. */
  paid: number | null;
  /** Đã trả xong: trả đủ kế hoạch, hoặc đã trả hơn 0 và chốt "Đủ rồi" cho tháng này. */
  done: boolean;
  /** Chốt "Đủ rồi" có hiệu lực (đã có khoản trả hơn 0): phần trả thiếu không còn giữ chỗ. */
  settled: boolean;
}

function fixedStates(plan: MonthPlan, txs: Transaction[]): FixedState[] {
  const paid = fixedPayments(plan, txs);
  const settledIds = new Set(plan.settledFixedIds ?? []);
  return plan.fixedItems.map((item) => {
    const p = paid.get(item.id) ?? null;
    const settled = settledIds.has(item.id) && p !== null && p > 0;
    return { item, paid: p, done: settled || (p !== null && p >= item.amount), settled };
  });
}

/**
 * Phần khoản cố định tính vào chi linh hoạt của tháng (quyết định 1, v0.16.3). Tháng chưa kết thúc: chỉ phần trả vượt,
 * phần chưa trả vẫn giữ chỗ trong ngân sách (trả trước 1tr tiền nhà 5tr không làm "Còn để tiêu" tăng 4tr). Tháng đã qua,
 * hoặc khoản đã chốt "Đủ rồi": thực trả − kế hoạch, nên phần trả thiếu được trả lại. Khoản chưa có giao dịch nào thì 0
 * (vẫn giữ chỗ, kể cả tháng đã qua: có thể đã trả trước khi dùng Orbit).
 */
export function fixedOverOf(plan: MonthPlan, txs: Transaction[], closed: boolean): number {
  let delta = 0;
  for (const f of fixedStates(plan, txs)) {
    if (f.paid === null) continue;
    const d = f.paid - f.item.amount;
    delta += closed || f.settled ? d : Math.max(0, d);
  }
  return delta;
}

/** Góp quỹ vượt mục tiêu tiết kiệm của tháng: phần này tính vào chi linh hoạt của tháng (không chia vào ngày hay tuần). */
export function savedOverOf(plan: MonthPlan, txs: Transaction[]): number {
  let saved = 0;
  for (const t of txs) if (t.kind === 'save' && monthOf(t.date) === plan.month) saved += t.amount;
  return Math.max(0, saved - plan.savingTarget);
}

/**
 * linhHoatDaChi = chi linh hoạt trong tháng (isFlexSpend) + phần khoản cố định (fixedOverOf) + góp quỹ vượt mục tiêu (savedOverOf).
 * `closed`: tháng đã kết thúc (xem lại tháng cũ, tiền dư dời sang tháng sau). Mặc định là tháng chưa kết thúc.
 * Giao dịch gắn fixedItemId không còn trong kế hoạch được tính như chi linh hoạt.
 */
export function flexSpentOf(plan: MonthPlan, txs: Transaction[], closed = false): number {
  const ids = new Set(plan.fixedItems.map((f) => f.id));
  let flexible = 0;
  for (const t of txs) if (monthOf(t.date) === plan.month) flexible += flexAmount(t, ids);
  return flexible + fixedOverOf(plan, txs, closed) + savedOverOf(plan, txs);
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
 * Nhãn một khoảng mỗi ngày, gọn theo D-61 ("220k–250k"). Từ 1tr trở lên làm tròn xuống 100k trước khi rút gọn, để cận trên
 * hiện ra không bao giờ cao hơn cận dùng để báo vượt (formatCompact làm tròn tới 0,1tr nên có thể làm tròn lên).
 * Cận trên dưới 10k (phần chia mỗi ngày dưới 10k) thì nói "dưới 10k"; cận dưới bằng 0 thì chỉ nói "dưới" cận trên.
 * Dùng chung cho hạn mức hôm nay (Tổng quan, màn Ghi) và các ngày còn lại (W-05).
 */
export function rangeLabel(r: DailyRange): string {
  if (r.upper < DAILY_STEP) return 'dưới 10k';
  const down = (n: number) => (n >= 1_000_000 ? floorTo(n, 100_000) : n);
  if (r.lower <= 0) return `dưới ${formatCompact(down(r.upper))}`;
  return `${formatCompact(down(r.lower))}–${formatCompact(down(r.upper))}`;
}

/** Nhãn hạn mức hôm nay (rangeLabel); đã vượt kế hoạch tháng hoặc không có hạn mức thì nói thế. */
export function dailyRangeLabel(b: Budget): string {
  if (b.overspent) return 'Đã vượt kế hoạch tháng';
  if (!b.daily) return '—';
  return rangeLabel(b.daily);
}

/**
 * Phần của hôm nay dùng để so (đồng): cận trên hạn mức hôm nay. Phần chia mỗi ngày dưới 10k thì cận trên làm tròn thành 0,
 * nên dùng phần chia chưa làm tròn (số dư đầu ngày ÷ số ngày còn lại), làm tròn về đồng để so bằng được (số thực lẻ hầu
 * như không bao giờ bằng đúng số đã tiêu). null khi hôm nay không có hạn mức.
 */
export function todayShare(b: Budget): number | null {
  if (!b.daily) return null;
  if (b.daily.upper >= DAILY_STEP) return b.daily.upper;
  return Math.round(Math.max(0, (b.flexMonth - b.flexSpent + b.todayFlexSpent) / Math.max(1, b.daysLeft)));
}

export type TodayLeft = { kind: 'left'; label: string } | { kind: 'done' } | { kind: 'over'; label: string };

/**
 * Dòng "hôm nay" ở Tổng quan (D-70): hạn mức hôm nay trừ phần tiêu linh hoạt đã ghi hôm nay, làm tròn xuống bước 10k.
 * Tiêu đúng bằng phần của hôm nay (todayShare) thì hết phần; quá thì nói phần quá. null khi hôm nay không có hạn mức.
 * Đây là luật duy nhất cho "còn, hết hay quá phần hôm nay": W-05 và dòng thử ở màn Ghi (tryWords) cùng gọi hàm này,
 * nên phần chia mỗi ngày dưới 10k không thành "còn dưới 10k" ở chỗ này mà "vượt" ở chỗ kia.
 */
export function todayLeft(b: Budget): TodayLeft | null {
  const share = todayShare(b);
  if (share === null || !b.daily) return null;
  const spent = Math.round(Math.max(0, b.todayFlexSpent));
  if (spent > share) return { kind: 'over', label: formatCompact(spent - share) };
  if (spent === share) return { kind: 'done' };
  if (b.daily.upper < DAILY_STEP) return { kind: 'left', label: 'dưới 10k' };
  return { kind: 'left', label: rangeLabel({ upper: floorTo(b.daily.upper - spent, DAILY_STEP), lower: Math.max(0, floorTo(b.daily.lower - spent, DAILY_STEP)) }) };
}

export function computeBudget(plan: MonthPlan, txs: Transaction[], today: string): Budget {
  const currentMonth = monthOf(today);
  const inMonth = currentMonth === plan.month;
  // Tháng đã qua: phần trả thiếu của khoản cố định không còn giữ chỗ (quyết định 1).
  const closed = plan.month < currentMonth;
  const flexMonth = flexMonthOf(plan);
  const flexSpent = flexSpentOf(plan, txs, closed);
  const flexLeft = flexMonth - flexSpent;
  const spentBeforeToday = inMonth ? flexSpentOf(plan, txs.filter((t) => t.date < today), closed) : flexSpent;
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

export type BillStatus = 'unpaid' | 'partial' | 'paid';

export interface Bill {
  item: FixedItem;
  dueDate: string;
  /** Tổng đã trả (chi − hoàn) trong tháng; null khi chưa có khoản trả nào. */
  paidAmount: number | null;
  /** Đã trả: trả đủ kế hoạch hoặc đã chốt "Đủ rồi". Trả một phần: đã trả hơn 0 mà chưa đủ (quyết định 1). */
  status: BillStatus;
  /** Số còn phải trả theo kế hoạch: max(0, kế hoạch − đã trả); 0 khi đã trả. */
  remaining: number;
  /** dueDate − hôm nay, âm là quá hạn. */
  daysUntilDue: number;
}

/** F-50: khoản cố định của tháng kèm trạng thái chưa trả / trả một phần / đã trả, sắp theo ngày đến hạn. */
export function billsOf(plan: MonthPlan, txs: Transaction[], today: string): Bill[] {
  return fixedStates(plan, txs)
    .map(({ item, paid, done }) => {
      const dueDate = dateInMonth(plan.month, item.dueDay);
      const status: BillStatus = done ? 'paid' : paid !== null && paid > 0 ? 'partial' : 'unpaid';
      const remaining = done ? 0 : Math.max(0, item.amount - Math.max(0, paid ?? 0));
      return { item, dueDate, paidAmount: paid, status, remaining, daysUntilDue: diffDays(dueDate, today) };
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

/** Kế hoạch tháng mới copy từ tháng trước (F-20); tiền dư tháng trước dời sang (S-09). "Đủ rồi" không chép sang. */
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

/** Tiền dư của một tháng (đã kết thúc) để dời sang tháng sau: chỉ dời phần dương; phần trả thiếu khoản cố định được tính. */
export function leftoverOf(plan: MonthPlan | undefined, txs: Transaction[]): number {
  if (!plan) return 0;
  return Math.max(0, flexMonthOf(plan) - flexSpentOf(plan, txs, true));
}
