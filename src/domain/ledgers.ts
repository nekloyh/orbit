/** Vay nợ (F-64) và quỹ mục tiêu (F-65): mọi số dư suy ra từ giao dịch. */
import { diffDays } from './dates';
import type { Debt, Goal, Transaction } from './types';

export interface DebtStatus {
  debt: Debt;
  principal: number;
  paid: number;
  remaining: number;
  /** Số ngày quá hạn (> 0), null nếu chưa quá hạn hoặc không có hạn. */
  overdueDays: number | null;
}

export function debtStatuses(debts: Debt[], txs: Transaction[], today: string): DebtStatus[] {
  const principal = new Map<string, number>();
  const paid = new Map<string, number>();
  for (const t of txs) {
    if (!t.debtId) continue;
    if (t.kind === 'lend' || t.kind === 'borrow') principal.set(t.debtId, (principal.get(t.debtId) ?? 0) + t.amount);
    else if (t.kind === 'repay' || t.kind === 'collect') paid.set(t.debtId, (paid.get(t.debtId) ?? 0) + t.amount);
  }
  return debts.map((debt) => {
    const p = principal.get(debt.id) ?? 0;
    const d = paid.get(debt.id) ?? 0;
    const remaining = Math.max(0, p - d);
    const late = debt.dueDate && remaining > 0 ? diffDays(today, debt.dueDate) : 0;
    return { debt, principal: p, paid: d, remaining, overdueDays: late > 0 ? late : null };
  });
}

export function openDebts(statuses: DebtStatus[]): DebtStatus[] {
  return statuses.filter((s) => s.remaining > 0);
}

/** Tổng đang cho vay / đang nợ (phần còn lại). */
/** So tên người: giữ dấu (Minh khác mình), không phân biệt hoa thường và khoảng trắng thừa. */
export function personKey(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
}

/**
 * Tổng cho vay / đang nợ dùng chung cho Ngân sách và trang Vay nợ (D-60): khoản vay thường tính từng khoản;
 * khoản chia tiền bù trừ theo người, kể cả tiền trả dư, nên ra đúng số của trang Chia tiền (splitTotals ∘ splitNets).
 */
export function debtNetTotals(debts: Debt[], txs: Transaction[], today: string): { lent: number; borrowed: number } {
  const statuses = debtStatuses(debts, txs, today);
  const totals = debtTotals(statuses.filter((s) => !s.debt.split));
  const net = new Map<string, number>();
  for (const s of statuses) {
    if (!s.debt.split) continue;
    const key = personKey(s.debt.person);
    net.set(key, (net.get(key) ?? 0) + (s.debt.direction === 'lent' ? 1 : -1) * (s.principal - s.paid));
  }
  for (const v of net.values()) {
    if (v > 0) totals.lent += v;
    else totals.borrowed -= v;
  }
  return totals;
}

export function debtTotals(statuses: DebtStatus[]): { lent: number; borrowed: number } {
  let lent = 0;
  let borrowed = 0;
  for (const s of statuses) {
    if (s.debt.direction === 'lent') lent += s.remaining;
    else borrowed += s.remaining;
  }
  return { lent, borrowed };
}

/** Số dư quỹ = tổng save − tổng expense gắn quỹ. */
export function goalBalance(goalId: string, txs: Transaction[]): number {
  let sum = 0;
  for (const t of txs) {
    if (t.goalId !== goalId) continue;
    if (t.kind === 'save') sum += t.amount;
    else if (t.kind === 'expense') sum -= t.amount;
  }
  return sum;
}

export interface GoalStatus {
  goal: Goal;
  balance: number;
  ratio: number;
}

export function goalStatuses(goals: Goal[], txs: Transaction[]): GoalStatus[] {
  return goals.map((goal) => {
    const balance = goalBalance(goal.id, txs);
    return { goal, balance, ratio: goal.target > 0 ? balance / goal.target : 0 };
  });
}

/** Tết Nguyên Đán 2027 là thứ Bảy 06/02/2027. */
export const TET_2027 = '2027-02-06';

export const GOAL_TEMPLATES = {
  tet: { name: 'Quỹ Tết', deadline: TET_2027 },
  emergency: { name: 'Quỹ khẩn cấp' },
} as const;
