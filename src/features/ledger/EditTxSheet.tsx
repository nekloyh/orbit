/** F-11: sửa mọi trường của giao dịch; xóa có hoàn tác; nhân bản (F-42). */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useCategories, useDebts, useGoals } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { KIND_LABELS } from '../../domain/exportFormats';
import { formatVND } from '../../domain/money';
import { keptIncomeMonth } from '../../domain/budget';
import type { Transaction, TxKind } from '../../domain/types';
import { WALLETS, deleteTransaction, duplicateTransaction, restoreTransaction, updateTransaction } from '../../db/repo';
import { db } from '../../db/schema';
import { AmountField } from '../../ui/AmountField';
import { Button, Chip, Segmented, SelectField, TextField } from '../../ui/controls';
import { Sheet } from '../../ui/Sheet';

const EDITABLE_KINDS: TxKind[] = ['expense', 'income', 'refund'];

export function EditTxSheet({ txId, onClose }: { txId: string; onClose: () => void }) {
  const { today, showToast } = useUI();
  const tx = useLiveQuery(() => db.transactions.get(txId).then((t) => t ?? null), [txId]);
  const categories = useCategories();
  const goals = useGoals();
  const debts = useDebts();
  const [draft, setDraft] = useState<Transaction | null>(null);
  const [removing, setRemoving] = useState(false);
  const split = useLiveQuery(async () => (tx?.splitId ? await db.splits.get(tx.splitId) : undefined), [tx?.splitId]);

  useEffect(() => {
    if (tx && !draft) setDraft(tx);
  }, [tx, draft]);

  if (tx === undefined) return null;
  if (tx === null || !draft) {
    return (
      <Sheet title="Giao dịch" onClose={onClose}>
        <p className="m-0 py-4 text-[15px] text-chu-phu">Giao dịch không còn tồn tại.</p>
      </Sheet>
    );
  }

  const set = (patch: Partial<Transaction>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const type = draft.kind === 'income' ? 'income' : 'expense';
  const catOptions = categories.filter((c) => c.type === type && (!c.archived || c.id === draft.categoryId));
  const debt = draft.debtId ? debts.find((d) => d.id === draft.debtId) : undefined;
  const fixed = Boolean(draft.fixedItemId);
  const transfer = draft.kind === 'transfer';
  const walletOptions = WALLETS.map((w) => ({ value: w.id as string, label: w.name }));

  const changeKind = (k: TxKind) => {
    const needIncome = k === 'income';
    const current = categories.find((c) => c.id === draft.categoryId);
    const ok = current && (current.type === 'income') === needIncome;
    const fallback = categories.find((c) => c.type === (needIncome ? 'income' : 'expense') && !c.archived);
    set({ kind: k, categoryId: ok ? draft.categoryId : (fallback?.id ?? null), goalId: k === 'expense' ? draft.goalId : undefined });
  };

  const save = async () => {
    await updateTransaction(txId, {
      kind: draft.kind,
      amount: draft.amount,
      categoryId: draft.categoryId,
      date: draft.date,
      note: draft.note.trim(),
      goalId: draft.goalId,
      walletId: draft.walletId,
      toWalletId: draft.kind === 'transfer' ? draft.toWalletId : undefined,
      incomeMonth: keptIncomeMonth(draft),
    });
    showToast({ text: 'Đã lưu thay đổi' });
    onClose();
  };
  const remove = async () => {
    const removed = await deleteTransaction(txId);
    if (removed) showToast({ text: `Đã xóa ${formatVND(removed.amount)}`, undo: () => restoreTransaction(removed) });
    onClose();
  };
  // G-10: khoản của một lần chia. Xóa riêng khoản này làm lệch phần còn lại, nên có nút xóa cả lần chia.
  const removeSplit = async () => {
    if (removing) return; // chạm hai lần: lần sau không còn gì để xóa và sẽ làm mất nút Hoàn tác thật
    setRemoving(true);
    const { deleteSplit, restoreSplit } = await import('../../db/splits');
    const removed = await deleteSplit(draft.splitId!);
    onClose();
    if (removed.txs.length === 0 && !removed.split) return;
    showToast({ text: `Đã xóa lần chia${removed.split?.note ? ` "${removed.split.note}"` : ''} (${removed.txs.length} khoản)`, undo: () => restoreSplit(removed) });
  };
  const duplicate = async () => {
    const copy = await duplicateTransaction(txId, today);
    if (copy) showToast({ text: 'Đã nhân bản sang hôm nay', undo: () => deleteTransaction(copy.id) });
    onClose();
  };

  return (
    <Sheet
      title="Sửa giao dịch"
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <Button variant="danger" className="px-5" onClick={remove}>
            Xóa
          </Button>
          <Button variant="secondary" className="px-5" onClick={duplicate}>
            Nhân bản
          </Button>
          <Button className="flex-1" disabled={draft.amount <= 0 || !draft.date || (transfer && (!draft.toWalletId || draft.toWalletId === draft.walletId))} onClick={save}>
            Lưu
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {EDITABLE_KINDS.includes(draft.kind) && !fixed ? (
          <Segmented
            label="Loại giao dịch"
            value={draft.kind}
            options={EDITABLE_KINDS.map((k) => ({ value: k, label: k === 'expense' ? 'Chi tiêu' : k === 'income' ? 'Thu nhập' : KIND_LABELS[k] }))}
            onChange={changeKind}
          />
        ) : (
          <p className="m-0 text-[15px] leading-[22px]">
            <b>{KIND_LABELS[draft.kind]}</b>
            {debt ? `, ${debt.person}` : ''}
            {fixed ? ', khoản cố định của ngân sách' : ''}
          </p>
        )}
        <AmountField label="Số tiền" value={draft.amount} onChange={(amount) => set({ amount })} allowZero={false} testId="edit-amount" />
        {EDITABLE_KINDS.includes(draft.kind) && (
          <div role="group" aria-label="Danh mục">
            <span className="mb-1.5 block text-[13px] leading-[18px] font-semibold">Danh mục</span>
            <div className="flex flex-wrap gap-2">
              {catOptions.map((c) => (
                <Chip key={c.id} selected={draft.categoryId === c.id} onClick={() => set({ categoryId: c.id })}>
                  {c.name}
                </Chip>
              ))}
            </div>
          </div>
        )}
        {draft.kind === 'expense' && !fixed && goals.some((g) => !g.archived || g.id === draft.goalId) && (
          <SelectField
            label="Nguồn tiền"
            value={draft.goalId ?? ''}
            options={[
              { value: '', label: 'Tiền để tiêu của tháng' },
              ...goals.filter((g) => !g.archived || g.id === draft.goalId).map((g) => ({ value: g.id, label: `Chi từ ${g.name}` })),
            ]}
            onChange={(v) => set({ goalId: v || undefined })}
          />
        )}
        {draft.kind === 'save' && (
          <SelectField
            label="Quỹ"
            value={draft.goalId ?? ''}
            options={goals.map((g) => ({ value: g.id, label: g.name }))}
            onChange={(v) => set({ goalId: v })}
          />
        )}
        <SelectField label={transfer ? 'Từ ví' : 'Ví'} value={draft.walletId} options={walletOptions} onChange={(walletId) => set({ walletId })} />
        {transfer && (
          <SelectField label="Đến ví" value={draft.toWalletId ?? ''} options={walletOptions} onChange={(toWalletId) => set({ toWalletId })} />
        )}
        <TextField label="Ngày" type="date" value={draft.date} max={today} onChange={(date) => date && set({ date })} />
        <TextField label="Ghi chú" value={draft.note} onChange={(note) => set({ note })} />
        {draft.splitId && (
          <div className="flex flex-col items-start gap-1 border-t border-ke-nhat pt-3" data-testid="edit-split">
            <p className="chu-thich m-0 text-chu-phu">
              Khoản này thuộc một lần chia tiền
              {split ? ` (${formatVND(split.total)}, ${split.members.length + 1} người)` : ''}. Nút Xóa ở dưới chỉ xóa riêng khoản này.
            </p>
            <Button variant="ghost" className="text-vuot" disabled={removing} onClick={removeSplit}>
              Xóa cả lần chia
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
