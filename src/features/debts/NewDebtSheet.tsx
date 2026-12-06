import { useState } from 'react';
import { useRecorder } from '../../app/actions';
import { useDebts } from '../../app/hooks';
import { useOnce } from '../../app/once';
import type { DebtDirection } from '../../domain/types';
import { createDebt, deleteDebt } from '../../db/repo';
import { AmountField } from '../../ui/AmountField';
import { Button, TextField } from '../../ui/controls';
import { Sheet } from '../../ui/Sheet';

/** F-64: khoản cho vay / đi vay mới: người, số tiền, ngày hẹn trả. */
export function NewDebtSheet({
  direction,
  amount: initialAmount,
  date,
  person: initialPerson = '',
  onClose,
  onCreated,
  walletId,
}: {
  direction: DebtDirection;
  amount: number;
  date: string;
  person?: string;
  onClose: () => void;
  onCreated?: () => void;
  /** Ví của khoản vay (màn Thêm truyền ví đang chọn); không có thì dùng ví lần trước. */
  walletId?: string;
}) {
  const debts = useDebts();
  const record = useRecorder();
  const [person, setPerson] = useState(initialPerson);
  const [amount, setAmount] = useState(initialAmount);
  const [due, setDue] = useState('');
  const [note, setNote] = useState('');
  const people = [...new Set(debts.map((d) => d.person))];
  const verb = direction === 'lent' ? 'Cho vay' : 'Đi vay';

  // Chạm hai lần không tạo hai khoản vay; lỗi thì bảng giữ nguyên (useOnce).
  const saving = useOnce();
  const save = () =>
    saving.run(async () => {
      const name = person.trim();
      await record(
        async () => (await createDebt({ person: name, direction, dueDate: due || undefined, note }, amount, date, Date.now(), walletId)).tx,
        `${verb} ${name}`,
        async (t) => void (await deleteDebt(t.debtId!)),
      );
      onCreated?.();
      onClose();
    });

  return (
    <Sheet
      title={verb}
      onClose={onClose}
      footer={
        <Button block disabled={!person.trim() || amount <= 0 || saving.busy} onClick={() => void save()}>
          Lưu
        </Button>
      }
    >
      <div className="space-y-3">
        <TextField label={direction === 'lent' ? 'Người vay' : 'Người cho vay'} value={person} onChange={setPerson} placeholder="Tên" />
        {people.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {people.slice(0, 8).map((p) => (
              <button key={p} type="button" onClick={() => setPerson(p)} className="press h-11 rounded-full bg-muc/[0.06] px-[14px] text-[13px] font-semibold">
                {p}
              </button>
            ))}
          </div>
        )}
        <AmountField label="Số tiền" value={amount} onChange={setAmount} />
        <TextField label="Ngày hẹn trả" type="date" value={due} min={date} onChange={setDue} />
        <TextField label="Ghi chú" value={note} onChange={setNote} />
      </div>
    </Sheet>
  );
}
