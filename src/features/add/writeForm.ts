/**
 * Màn Ghi: ghi biểu mẫu vào sổ, một đường cho mỗi loại khoản (D-58). Mọi lần ghi khoản mới đi qua `record` (thông báo có
 * Hoàn tác); sửa giao dịch thì Hoàn tác trả lại bản trước khi sửa. Ghi xong màn mới đóng (v0.16.3): lỗi thì ném ra để
 * màn và số đã gõ giữ nguyên, useOnce báo "Chưa lưu được. Thử lại.".
 */
import type { useRecorder } from '../../app/actions';
import type { useUI } from '../../app/ui';
import { type AddForm, fromGoal, hasCategory } from '../../domain/addForm';
import { NEW_GOAL } from '../../domain/addSave';
import { keptIncomeMonth } from '../../domain/budget';
import { monthOf } from '../../domain/dates';
import type { DebtStatus } from '../../domain/ledgers';
import type { Category, DebtDirection, Goal, MonthPlan, Transaction } from '../../domain/types';
import {
  addTransaction,
  addTransfer,
  createDebt,
  createGoalAndSave,
  deleteDebt,
  deleteGoal,
  dismissInsight,
  payBill,
  receiveIncome,
  recordDebtPayment,
  restoreTransaction,
  saveToGoal,
  updateTransaction,
  walletName,
} from '../../db/repo';

export interface WriteCtx {
  form: AddForm;
  amount: number;
  /** Danh mục sẽ lưu (có thể là danh mục đoán từ ghi chú lúc lưu từ hàng ghi chú, N9). */
  cat: string | null;
  /** Ví đi. */
  wallet: string;
  editTx: Transaction | null | undefined;
  plan: MonthPlan | null | undefined;
  categories: Category[];
  /** Quỹ đang chọn (góp quỹ, chi từ quỹ). */
  goal: Goal | undefined;
  /** Khoản nợ đang chọn (trả nợ, thu nợ). */
  debt: DebtStatus | undefined;
  record: ReturnType<typeof useRecorder>;
  ui: ReturnType<typeof useUI>;
}

export async function writeForm({ form, amount: a, cat, wallet: w, editTx, plan, categories, goal, debt, record, ui }: WriteCtx): Promise<void> {
  const { kind, target, bill, incomeFor, date: d, due } = form;
  const n = form.note.trim();
  const goalSpend = fromGoal(form);
  const catName = categories.find((c) => c.id === cat)?.name ?? '';
  if (editTx) {
    const before = editTx; // bản đầy đủ trước khi sửa, để Hoàn tác trả lại đúng mọi trường
    await updateTransaction(editTx.id, {
      kind,
      amount: a,
      categoryId: hasCategory(kind) ? cat : editTx.categoryId,
      date: d,
      note: n,
      goalId: kind === 'save' || goalSpend ? target! : undefined,
      walletId: w,
      toWalletId: kind === 'transfer' ? target! : undefined,
      incomeMonth: keptIncomeMonth({ kind, date: d, incomeMonth: editTx.incomeMonth }),
    });
    ui.showToast({ text: 'Đã lưu thay đổi', undo: () => restoreTransaction(before) });
    return;
  }
  if (bill && kind === 'expense' && !goalSpend && bill.month === monthOf(d)) {
    const item = plan?.fixedItems.find((f) => f.id === bill.fixedItemId);
    await record(() => payBill(bill.month, bill.fixedItemId, a, d, Date.now(), { walletId: w, note: n, categoryId: cat ?? undefined }), item?.name ?? catName);
  } else if (incomeFor && kind === 'income' && incomeFor === monthOf(d)) {
    await record(() => receiveIncome(incomeFor, a, d, w, Date.now(), { categoryId: cat, note: n }), `Thu nhập tháng ${Number(incomeFor.slice(5, 7))}`);
    // Ghi rồi thì thẻ nhắc W-10 của tháng đó không cần nữa.
    const c = ui.card;
    if (c?.type === 'insight' && c.insight.ruleId === 'W-10' && c.insight.subject === incomeFor) {
      ui.setCard((cur) => (cur?.type === 'insight' && cur.logId === c.logId ? null : cur));
      void dismissInsight(c.logId);
    }
  } else if (hasCategory(kind)) {
    const goalId = goalSpend ? target! : undefined;
    const label = kind === 'refund' ? `Hoàn tiền ${catName}` : goalId ? `${catName} (chi từ quỹ)` : catName;
    await record(() => addTransaction({ kind, amount: a, categoryId: cat, date: d, note: n, goalId, walletId: w }), label);
  } else if (kind === 'save') {
    if (target === NEW_GOAL) {
      const name = form.newGoal!;
      // Quỹ và khoản góp đầu tiên ghi trong một giao dịch Dexie: lỗi giữa chừng không để lại quỹ rỗng.
      await record(
        async () => (await createGoalAndSave({ name, target: 0 }, { amount: a, date: d, walletId: w, note: n })).tx!,
        `Góp ${name} (quỹ mới)`,
        async (t) => deleteGoal(t.goalId!),
      );
    } else {
      await record(() => saveToGoal(target!, a, d, Date.now(), w, n), `Góp ${goal?.name ?? 'quỹ'}`);
    }
  } else if (kind === 'transfer') {
    const to = target!;
    await record(() => addTransfer(w, to, a, d, n), `${walletName(w)} → ${walletName(to)}`);
  } else if (kind === 'lend' || kind === 'borrow') {
    const direction: DebtDirection = kind === 'lend' ? 'lent' : 'borrowed';
    await record(
      async () => (await createDebt({ person: target!, direction, note: n, dueDate: due && due >= d ? due : undefined }, a, d, Date.now(), w)).tx,
      `${kind === 'lend' ? 'Cho vay' : 'Vay'} ${target}`,
      async (t) => void (await deleteDebt(t.debtId!)),
    );
  } else {
    await record(() => recordDebtPayment(target!, a, d, Date.now(), w, n), `${kind === 'repay' ? 'Trả nợ' : 'Thu nợ'} ${debt?.debt.person ?? ''}`);
  }
}
