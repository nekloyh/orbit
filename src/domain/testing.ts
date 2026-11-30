/** Hàm tạo dữ liệu mẫu cho test — không import từ code của app. */
import type { MonthPlan, Transaction } from './types';

let seq = 0;

export function tx(partial: Partial<Transaction> & Pick<Transaction, 'amount' | 'date'>): Transaction {
  seq += 1;
  return {
    id: partial.id ?? `t${seq}`,
    kind: 'expense',
    categoryId: partial.kind && !['expense', 'income', 'refund'].includes(partial.kind) ? null : 'an-uong',
    walletId: 'cash',
    note: '',
    createdAt: seq,
    updatedAt: seq,
    ...partial,
  };
}

export function plan(partial: Partial<MonthPlan> & Pick<MonthPlan, 'month'>): MonthPlan {
  return { expectedIncome: 0, fixedItems: [], savingTarget: 0, categoryLimits: {}, carryOver: 0, ...partial };
}
