/**
 * Xóa một giao dịch gắn với khoản vay hay lần chia (v0.16.3): xóa những gì, hỏi lại ra sao, hoàn tác thế nào.
 * Tách khỏi repo.ts như splits.ts để gói chính không mang phần này (chỉ bảng hỏi lại dùng, tải khi cần).
 */
import { formatVND } from '../domain/money';
import { type DeleteScope, deleteScopeOf } from '../domain/txLinks';
import type { Debt, Transaction } from '../domain/types';
import { deleteDebt, deleteTransaction, restoreDebt, restoreTransaction } from './repo';
import { db } from './schema';
import { deleteSplit, restoreSplit } from './splits';

export interface DeletePlan {
  scope: DeleteScope;
  tx: Transaction;
  /** Số giao dịch sẽ bị xóa. */
  count: number;
  debt?: Debt;
  /** Ghi chú của lần chia. */
  splitNote?: string;
}

/** Đọc kho để biết xóa giao dịch này là xóa những gì (deleteScopeOf). */
export async function planDelete(t: Transaction): Promise<DeletePlan> {
  return db.transaction('r', db.transactions, db.debts, db.splits, async () => {
    if (t.splitId) {
      const [count, split] = await Promise.all([db.transactions.where('splitId').equals(t.splitId).count(), db.splits.get(t.splitId)]);
      return { scope: 'split' as const, tx: t, count, splitNote: split?.note ?? t.note };
    }
    const debt = t.debtId ? await db.debts.get(t.debtId) : undefined;
    const debtTxs = debt ? await db.transactions.where('debtId').equals(debt.id).toArray() : [];
    const scope = deleteScopeOf(t, debt, debtTxs);
    return { scope, tx: t, count: scope === 'debt' ? debtTxs.length : 1, debt };
  });
}

/** Xóa theo kế hoạch; trả câu thông báo và việc hoàn tác (trả lại đủ mọi thứ đã xóa), null nếu không còn gì để xóa. */
export async function runDelete(plan: DeletePlan): Promise<{ text: string; undo: () => Promise<void> } | null> {
  if (plan.scope === 'split') {
    const removed = await deleteSplit(plan.tx.splitId!);
    if (removed.txs.length === 0 && !removed.split) return null;
    const note = removed.split?.note;
    return { text: `Đã xóa lần chia${note ? ` "${note}"` : ''} (${removed.txs.length} khoản)`, undo: () => restoreSplit(removed) };
  }
  if (plan.scope === 'debt') {
    const removed = await deleteDebt(plan.debt!.id);
    if (removed.txs.length === 0 && !removed.debt) return null;
    return { text: `Đã xóa khoản vay ${plan.debt!.person} (${removed.txs.length} giao dịch)`, undo: () => restoreDebt(removed) };
  }
  const removed = await deleteTransaction(plan.tx.id);
  if (!removed) return null;
  return { text: `Đã xóa ${formatVND(removed.amount)}`, undo: () => restoreTransaction(removed) };
}
