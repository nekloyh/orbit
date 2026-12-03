/**
 * Hết vòng (bản final v0.7 mục 3 và 8, D-67): khoảnh khắc lần mở đầu tiên của tháng mới. Một tháng là một vòng;
 * tháng vừa hết khép vòng lại và cho biết còn dư (hoặc vượt) bao nhiêu tiền để tiêu, kèm ba số tóm tắt.
 * Chỉ hiện khi tháng trước có kế hoạch với tiền để tiêu > 0 (không có kế hoạch thì không có vòng để khép).
 */
import { computeBudget } from './budget';
import { dayFlows } from './calendar';
import { addMonths, dateInMonth, daysInMonth, monthOf } from './dates';
import { formatVND } from './money';
import type { MonthPlan, Transaction } from './types';

export interface RoundSummary {
  month: string;
  flexMonth: number;
  /** Tiền để tiêu đã tiêu (không tính khoản cố định trong kế hoạch và chi từ quỹ). */
  flexSpent: number;
  /** Còn dư (âm là vượt). */
  left: number;
  /** Phần tiền để tiêu đã tiêu (có thể > 1). */
  spent: number;
  /** Ngày tiêu linh hoạt nhiều nhất; null khi cả tháng không tiêu. */
  topDay: { date: string; amount: number } | null;
  /** Số ngày trong tháng (từ ngày bắt đầu dùng Orbit) không có khoản chi nào. */
  zeroDays: number;
}

/** `start`: ngày bắt đầu dùng Orbit (ngày cài hoặc ngày của khoản sớm nhất); ngày trước đó chưa ghi nên không tính là ngày không chi. */
export function roundSummary(plan: MonthPlan, txs: Transaction[], today: string, start?: string): RoundSummary | null {
  const month = plan.month;
  const inMonth = txs.filter((t) => monthOf(t.date) === month);
  const b = computeBudget(plan, inMonth, today);
  if (b.flexMonth <= 0) return null;
  const flows = dayFlows(inMonth, new Set(plan.fixedItems.map((i) => i.id)));
  let topDay: RoundSummary['topDay'] = null;
  let zeroDays = 0;
  for (let d = 1; d <= daysInMonth(month); d++) {
    const date = dateInMonth(month, d);
    const f = flows.get(date);
    if ((!start || date >= start) && (!f || f.spend <= 0)) zeroDays++;
    if (f && f.flex > 0 && (!topDay || f.flex > topDay.amount)) topDay = { date, amount: f.flex };
  }
  return { month, flexMonth: b.flexMonth, flexSpent: b.flexSpent, left: b.flexLeft, spent: b.flexSpent / b.flexMonth, topDay, zeroDays };
}

/**
 * Tháng cần hiện Hết vòng: tháng liền trước hôm nay, nếu chưa xem (`seen` là tháng đã xem gần nhất) và tháng đó có kế hoạch
 * với tiền để tiêu. Người dùng mới (tháng trước chưa có kế hoạch) không gặp màn này.
 */
export function roundDue(today: string, seen: string | undefined, prevPlan: MonthPlan | null | undefined): string | null {
  const prev = addMonths(monthOf(today), -1);
  if (seen !== undefined && seen >= prev) return null;
  if (!prevPlan || prevPlan.month !== prev) return null;
  return prev;
}

/** Câu thường đi kèm từ "Hết vòng" (luôn có số): "Tháng 11 dư 640.000 ₫." */
export function roundSentence(r: RoundSummary): string {
  const m = Number(r.month.slice(5, 7));
  if (r.left > 0) return `Tháng ${m} dư ${formatVND(r.left)}.`;
  if (r.left < 0) return `Tháng ${m} vượt ${formatVND(-r.left)}.`;
  return `Tháng ${m} tiêu vừa đủ tiền để tiêu.`;
}
