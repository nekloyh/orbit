/**
 * "Cần làm" ở Tổng quan (N10, D-58): việc tiền tới hạn trong 3 ngày tới hoặc đã quá hạn, mỗi việc một chạm để ghi.
 * Cùng mốc với thẻ nhắc W-04 (khoản cố định), W-10 (thu nhập dự kiến) và W-06 (khoản vay có hẹn trả).
 */
import { billsOf, incomeStatus } from './budget';
import { addDays } from './dates';
import type { DebtStatus } from './ledgers';
import type { DebtDirection, MonthPlan, Transaction } from './types';

export const TODO_DAYS_AHEAD = 3;

export type Todo =
  | { type: 'income'; key: string; month: string; amount: number; date: string }
  /** amount: số còn phải trả; paid: số đã trả (trả một phần, quyết định 1), 0 khi chưa trả. */
  | { type: 'bill'; key: string; month: string; fixedItemId: string; name: string; amount: number; paid: number; date: string }
  | { type: 'debt'; key: string; debtId: string; person: string; direction: DebtDirection; amount: number; date: string };

const ORDER: Record<Todo['type'], number> = { income: 0, bill: 1, debt: 2 };

/**
 * plan: kế hoạch tháng của hôm nay (có thể không có). txs: giao dịch của tháng đó.
 * startDate: ngày bắt đầu dùng Orbit; thu nhập có ngày nhận trước đó không cần nhắc (D-40).
 */
export function dueTodos(
  plan: MonthPlan | null | undefined,
  txs: Transaction[],
  debts: DebtStatus[],
  today: string,
  startDate?: string,
): Todo[] {
  const until = addDays(today, TODO_DAYS_AHEAD);
  const out: Todo[] = [];
  if (plan) {
    const s = incomeStatus(plan, txs, today, startDate);
    // Thu nhập: chỉ nhắc từ ngày nhận, vì chưa tới ngày thì chưa có tiền để ghi.
    if (s && s.date && !s.covered && s.date <= today) {
      out.push({ type: 'income', key: `income:${plan.month}`, month: plan.month, amount: s.amount, date: s.date });
    }
    for (const b of billsOf(plan, txs, today)) {
      // Hạn trước ngày bắt đầu dùng Orbit: coi như đã trả trước đó (như thu nhập, D-40).
      // Trả một phần vẫn nhắc, với số còn lại (quyết định 1).
      if (b.status === 'paid' || b.dueDate > until || (startDate && b.dueDate < startDate)) continue;
      out.push({
        type: 'bill',
        key: `bill:${plan.month}:${b.item.id}`,
        month: plan.month,
        fixedItemId: b.item.id,
        name: b.item.name,
        amount: b.remaining,
        paid: b.status === 'partial' ? (b.paidAmount ?? 0) : 0,
        date: b.dueDate,
      });
    }
  }
  for (const s of debts) {
    const due = s.debt.dueDate;
    if (s.remaining <= 0 || !due || due > until) continue;
    out.push({ type: 'debt', key: `debt:${s.debt.id}`, debtId: s.debt.id, person: s.debt.person, direction: s.debt.direction, amount: s.remaining, date: due });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || ORDER[a.type] - ORDER[b.type]);
}
