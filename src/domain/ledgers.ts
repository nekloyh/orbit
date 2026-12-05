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

/**
 * Phần một giao dịch góp vào số dư quỹ và khoản vay. Nguồn DUY NHẤT của quy tắc: số dư tính từ danh sách giao dịch
 * (goalBalance, debtStatuses…) và tổng giữ sẵn trong bảng ledgerSums (middleware ở src/db/ledgerSums.ts) đều đi qua đây.
 * - `goal`: số dư quỹ = góp (save) − chi từ quỹ (expense gắn quỹ).
 * - `principal`: gốc khoản vay (lend, borrow); `paid`: đã trả (repay, collect).
 */
export type LinkedPart = 'goal' | 'principal' | 'paid';

export interface LinkedDelta {
  part: LinkedPart;
  id: string;
  amount: number;
}

export function linkedDelta(t: Transaction): LinkedDelta[] {
  const out: LinkedDelta[] = [];
  if (t.goalId) {
    if (t.kind === 'save') out.push({ part: 'goal', id: t.goalId, amount: t.amount });
    else if (t.kind === 'expense') out.push({ part: 'goal', id: t.goalId, amount: -t.amount });
  }
  if (t.debtId) {
    if (t.kind === 'lend' || t.kind === 'borrow') out.push({ part: 'principal', id: t.debtId, amount: t.amount });
    else if (t.kind === 'repay' || t.kind === 'collect') out.push({ part: 'paid', id: t.debtId, amount: t.amount });
  }
  return out;
}

/** Tổng cộng sẵn của mọi quỹ và khoản vay (v0.15): đủ để tính số dư mà không cần đọc giao dịch. Chưa có mục = 0. */
export interface LinkedSums {
  goals: Record<string, number>;
  debts: Record<string, { principal: number; paid: number }>;
}

/** Đối tượng không có prototype: id lạ từ file sao lưu (như "constructor") không đụng thuộc tính sẵn có. */
export function emptyLinkedSums(): LinkedSums {
  return { goals: Object.create(null) as Record<string, number>, debts: Object.create(null) as LinkedSums['debts'] };
}

/** Cộng (sign = 1) hoặc trừ (sign = −1) phần của một giao dịch vào `sums` (sửa tại chỗ). */
export function addLinked(sums: LinkedSums, t: Transaction, sign: 1 | -1): void {
  for (const d of linkedDelta(t)) addLinkedPart(sums, d.part, d.id, sign * d.amount);
}

export function addLinkedPart(sums: LinkedSums, part: LinkedPart, id: string, amount: number): void {
  if (part === 'goal') {
    sums.goals[id] = (sums.goals[id] ?? 0) + amount;
    return;
  }
  const d = (sums.debts[id] ??= { principal: 0, paid: 0 });
  d[part] += amount;
}

export function linkedSumsOf(txs: readonly Transaction[]): LinkedSums {
  const sums = emptyLinkedSums();
  for (const t of txs) addLinked(sums, t, 1);
  return sums;
}

export function debtStatuses(debts: Debt[], txs: Transaction[], today: string): DebtStatus[] {
  return debtStatusesFrom(debts, linkedSumsOf(txs), today);
}

/** Như debtStatuses nhưng nhận tổng cộng sẵn. */
export function debtStatusesFrom(debts: Debt[], sums: LinkedSums, today: string): DebtStatus[] {
  return debts.map((debt) => {
    const s = Object.hasOwn(sums.debts, debt.id) ? sums.debts[debt.id] : undefined;
    const p = s?.principal ?? 0;
    const d = s?.paid ?? 0;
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
  return debtNetTotalsFrom(debts, linkedSumsOf(txs), today);
}

/** Như debtNetTotals nhưng nhận tổng cộng sẵn. */
export function debtNetTotalsFrom(debts: Debt[], sums: LinkedSums, today: string): { lent: number; borrowed: number } {
  const statuses = debtStatusesFrom(debts, sums, today);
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
  return goalBalanceFrom(linkedSumsOf(txs), goalId);
}

/** Như goalBalance nhưng nhận tổng cộng sẵn. */
export function goalBalanceFrom(sums: LinkedSums, goalId: string): number {
  return (Object.hasOwn(sums.goals, goalId) ? sums.goals[goalId] : undefined) ?? 0;
}

export interface GoalStatus {
  goal: Goal;
  balance: number;
  ratio: number;
}

export function goalStatuses(goals: Goal[], txs: Transaction[]): GoalStatus[] {
  return goalStatusesFrom(goals, linkedSumsOf(txs));
}

/** Như goalStatuses nhưng nhận tổng cộng sẵn. */
export function goalStatusesFrom(goals: Goal[], sums: LinkedSums): GoalStatus[] {
  return goals.map((goal) => {
    const balance = goalBalanceFrom(sums, goal.id);
    return { goal, balance, ratio: goal.target > 0 ? balance / goal.target : 0 };
  });
}

/** Tết Nguyên Đán 2027 là thứ Bảy 06/02/2027. */
export const TET_2027 = '2027-02-06';

export const GOAL_TEMPLATES = {
  tet: { name: 'Quỹ Tết', deadline: TET_2027 },
  emergency: { name: 'Quỹ khẩn cấp' },
} as const;
