/**
 * Màn Ghi, nền đất: phần chọn của ba loại khoản ít dùng hơn (Chuyển ví: Từ / Đến; Quỹ: góp hay chi, các quỹ, quỹ mới;
 * Vay nợ: khoản đang mở, khoản mới). Tải khi cần để gói khởi đầu không lớn thêm (đợt 6, v0.16.3); app tải sẵn khi rảnh
 * (Overlays, kindPanels), nên lúc chuyển sang các loại này thường đã có sẵn.
 */
import type { Dispatch, ReactNode } from 'react';
import type { AddAction, AddForm } from '../../domain/addForm';
import { NEW_GOAL } from '../../domain/addSave';
import { formatDayShort } from '../../domain/dates';
import type { DebtStatus } from '../../domain/ledgers';
import { formatCompact } from '../../domain/money';
import type { Goal, TxKind } from '../../domain/types';
import type { Wallet } from '../../domain/wallets';
import { Chip, DateChip, InlineNameChip, Segmented } from '../../ui/controls';

type Act = Dispatch<AddAction>;

/** Từ / Đến. Chọn trùng ví ở đầu kia thì đổi chỗ hai ví. `other`: một ví khác ví đã cho. */
export function TransferPanel({ wallets, wallet, target, act, other }: { wallets: Wallet[]; wallet: string; target: string | null; act: Act; other: (from: string) => string }) {
  return (
    <div className="flex flex-col gap-2.5">
      {(['from', 'to'] as const).map((end) => (
        <div key={end} className="flex flex-wrap items-center gap-2" role="group" aria-label={end === 'from' ? 'Từ ví' : 'Đến ví'}>
          <span className="w-8 text-[13px] font-semibold">{end === 'from' ? 'Từ' : 'Đến'}</span>
          {wallets.map((w) => (
            <Chip
              key={w.id}
              selected={end === 'from' ? w.id === wallet : w.id === target}
              onClick={() => act(end === 'from' ? { type: 'from', id: w.id, wallet } : { type: 'to', id: w.id, wallet, other: other(w.id) })}
            >
              {w.name}
            </Chip>
          ))}
        </div>
      ))}
    </div>
  );
}

/** `goal`: quỹ đầu tiên còn dùng (đổi sang Chi từ quỹ khi đang chọn quỹ mới). `editKind`: loại của giao dịch đang sửa. */
export function GoalPanel({
  form,
  act,
  goals,
  balance,
  goal,
  editKind,
  knobs,
}: {
  form: AddForm;
  act: Act;
  goals: Goal[];
  balance: (id: string) => number;
  goal: string | null;
  editKind: TxKind | undefined;
  knobs: ReactNode;
}) {
  const newOk = !form.edit && form.kind === 'save';
  return (
    <>
      <Segmented
        label="Góp hay chi quỹ"
        value={form.kind === 'expense' ? 'expense' : 'save'}
        onChange={(mode) => act({ type: 'goalMode', mode, goal })}
        options={(
          [
            { value: 'save', label: 'Góp vào quỹ' },
            { value: 'expense', label: 'Chi từ quỹ' },
          ] as const
        ).filter((o) => !editKind || (o.value === 'save') === (editKind === 'save'))}
        className="mb-2.5"
      />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Quỹ">
        {goals.map((g) => (
          <Chip key={g.id} selected={g.id === form.target} onClick={() => act({ type: 'target', target: g.id })}>
            {g.name} <span className="opacity-70">{formatCompact(balance(g.id))}</span>
          </Chip>
        ))}
        {newOk && form.newGoal && (
          <Chip selected={form.target === NEW_GOAL} onClick={() => act({ type: 'target', target: NEW_GOAL })}>
            {form.newGoal} <span className="opacity-70">quỹ mới</span>
          </Chip>
        )}
        {newOk && <InlineNameChip label="+ Quỹ mới" placeholder="Tên quỹ" onSubmit={(name) => act({ type: 'newGoal', name })} />}
      </div>
      {form.kind === 'expense' && (
        <>
          <p className="chu-thich mt-2 mb-2 text-chu-phu">{goals.length ? 'Không trừ vào tiền tiêu tháng này.' : 'Chưa có quỹ.'}</p>
          {knobs}
        </>
      )}
    </>
  );
}

/** Khoản mới: cho vay hay đi vay, người, hẹn trả. Khoản đang mở: chạm để ghi trả hay thu (điền sẵn số còn lại). */
export function DebtPanel({
  form,
  act,
  open,
  people,
  today,
  onNewPerson,
}: {
  form: AddForm;
  act: Act;
  open: DebtStatus[];
  people: string[];
  today: string;
  onNewPerson: (name: string) => void;
}) {
  const newLoan = form.kind === 'lend' || form.kind === 'borrow';
  return (
    <>
      {open.length > 0 && (
        <>
          <p className="chu-thich m-0 mb-1.5 text-chu-phu">Đang mở</p>
          <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Khoản đang mở">
            {open.map((st) => (
              <Chip key={st.debt.id} selected={st.debt.id === form.target} onClick={() => act({ type: 'openDebt', debt: st })}>
                {st.debt.direction === 'lent' ? 'Thu' : 'Trả'} · {st.debt.person}{' '}
                <span className="opacity-70">
                  còn {formatCompact(st.remaining)}
                  {st.debt.split ? ' · chia tiền' : ''}
                </span>
              </Chip>
            ))}
          </div>
        </>
      )}
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <p className="chu-thich m-0 text-chu-phu">Khoản mới</p>
        {/* Đang ghi trả/thu một khoản đang mở thì không ô nào sáng, tránh tưởng là khoản cho vay mới. */}
        <Segmented
          label="Khoản vay mới"
          value={newLoan ? form.loanDir : null}
          onChange={(dir) => act({ type: 'loanDir', dir })}
          options={[
            { value: 'lend', label: 'Cho vay' },
            { value: 'borrow', label: 'Đi vay' },
          ]}
        />
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Người">
        {people.map((p) => (
          <Chip key={p} selected={newLoan && p === form.target} onClick={() => act({ type: 'person', name: p })}>
            {p}
          </Chip>
        ))}
        <InlineNameChip label="+ Người mới" placeholder="Tên người" onSubmit={onNewPerson} />
        {newLoan && (
          <DateChip value={form.due} min={form.date} onChange={(due) => act({ type: 'due', due })} label="Ngày hẹn trả" selected={!!form.due}>
            {form.due ? `Hẹn ${formatDayShort(form.due, today)}` : 'Hẹn trả'}
          </DateChip>
        )}
      </div>
    </>
  );
}
