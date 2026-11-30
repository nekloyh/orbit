/** F-11: sửa mọi trường của giao dịch; xóa có hoàn tác; nhân bản (F-42). */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useCategories, useDebts, useGoals } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { KIND_LABELS } from '../../domain/exportFormats';
import { formatVND } from '../../domain/money';
import type { Transaction, TxKind } from '../../domain/types';
import { deleteTransaction, duplicateTransaction, restoreTransaction, updateTransaction } from '../../db/repo';
import { db } from '../../db/schema';
import { AmountField } from '../../ui/AmountField';
import { Button, Segmented, SelectField, TextField } from '../../ui/controls';
import { Sheet } from '../../ui/Sheet';

const EDITABLE_KINDS: TxKind[] = ['expense', 'income', 'refund'];

export function EditTxSheet({ txId, onClose }: { txId: string; onClose: () => void }) {
  const { today, showToast } = useUI();
  const tx = useLiveQuery(() => db.transactions.get(txId).then((t) => t ?? null), [txId]);
  const categories = useCategories();
  const goals = useGoals();
  const debts = useDebts();
  const [draft, setDraft] = useState<Transaction | null>(null);

  useEffect(() => {
    if (tx && !draft) setDraft(tx);
  }, [tx, draft]);

  if (tx === undefined) return null;
  if (tx === null || !draft) {
    return (
      <Sheet title="Giao dịch" onClose={onClose}>
        <p className="py-6 text-center text-muted">Giao dịch không còn tồn tại.</p>
      </Sheet>
    );
  }

  const set = (patch: Partial<Transaction>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const type = draft.kind === 'income' ? 'income' : 'expense';
  const catOptions = categories.filter((c) => c.type === type && (!c.archived || c.id === draft.categoryId));
  const debt = draft.debtId ? debts.find((d) => d.id === draft.debtId) : undefined;
  const fixed = Boolean(draft.fixedItemId);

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
    });
    showToast({ text: 'Đã lưu thay đổi' });
    onClose();
  };
  const remove = async () => {
    const removed = await deleteTransaction(txId);
    if (removed) showToast({ text: `Đã xóa ${formatVND(removed.amount)}`, undo: () => restoreTransaction(removed) });
    onClose();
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
          <Button variant="danger" onClick={remove}>
            Xóa
          </Button>
          <Button variant="secondary" onClick={duplicate}>
            Nhân bản
          </Button>
          <Button className="flex-1" disabled={draft.amount <= 0 || !draft.date} onClick={save}>
            Lưu
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        {EDITABLE_KINDS.includes(draft.kind) && !fixed ? (
          <Segmented
            label="Loại giao dịch"
            value={draft.kind}
            options={EDITABLE_KINDS.map((k) => ({ value: k, label: KIND_LABELS[k] }))}
            onChange={changeKind}
          />
        ) : (
          <p className="text-[15px]">
            <b>{KIND_LABELS[draft.kind]}</b>
            {debt ? ` · ${debt.person}` : ''}
            {fixed ? ' · khoản cố định của kế hoạch' : ''}
          </p>
        )}
        <AmountField label="Số tiền" value={draft.amount} onChange={(amount) => set({ amount })} allowZero={false} testId="edit-amount" />
        {EDITABLE_KINDS.includes(draft.kind) && (
          <div>
            <span className="mb-1 block text-[13px] font-medium text-muted">Danh mục</span>
            <div className="grid grid-cols-3 gap-1.5">
              {catOptions.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => set({ categoryId: c.id })}
                  className={`flex h-11 items-center gap-1.5 rounded-xl px-2 text-left text-[13px] ${draft.categoryId === c.id ? 'bg-primary text-on-primary' : 'bg-surface'}`}
                >
                  <span className="text-[17px]">{c.icon}</span>
                  <span className="line-clamp-2 leading-tight">{c.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {draft.kind === 'expense' && !fixed && goals.some((g) => !g.archived || g.id === draft.goalId) && (
          <SelectField
            label="Nguồn tiền"
            value={draft.goalId ?? ''}
            options={[
              { value: '', label: 'Tiền linh hoạt' },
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
        <TextField label="Ngày" type="date" value={draft.date} max={today} onChange={(date) => date && set({ date })} />
        <TextField label="Ghi chú" value={draft.note} onChange={(note) => set({ note })} />
      </div>
    </Sheet>
  );
}
