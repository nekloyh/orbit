import { type ReactNode, useState } from 'react';
import { amountFromInput, formatInput, formatVND, inputFromAmount, pressKey } from '../domain/money';
import { Button } from './controls';
import { Keypad } from './Keypad';
import { Sheet } from './Sheet';

/** Nhập số tiền bằng bàn phím trong app, luôn xem trước số đầy đủ (F-03, F-04). */
export function AmountSheet({
  title,
  initial = 0,
  onDone,
  onClose,
  confirmLabel = 'Xong',
  allowZero = false,
  children,
}: {
  title: string;
  initial?: number;
  onDone: (amount: number) => void;
  onClose: () => void;
  confirmLabel?: string;
  allowZero?: boolean;
  children?: ReactNode;
}) {
  const [input, setInput] = useState(() => inputFromAmount(initial));
  const amount = amountFromInput(input);
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="mb-3 text-center">
        <div className="h-5 text-[13px] text-muted">{formatInput(input) || ' '}</div>
        <div className={`tabular text-[34px] leading-tight font-bold ${amount ? '' : 'text-muted'}`} data-testid="amount-sheet-preview">
          {formatVND(amount)}
        </div>
      </div>
      {children}
      <Keypad dense onKey={(k) => setInput((i) => pressKey(i, k))} />
      <Button block className="mt-3" disabled={!allowZero && amount <= 0} onClick={() => onDone(amount)}>
        {confirmLabel}
      </Button>
    </Sheet>
  );
}

export function AmountField({
  label,
  value,
  onChange,
  allowZero = true,
  testId,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  allowZero?: boolean;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-testid={testId}
        className="flex h-11 w-full items-center justify-between rounded-xl border border-line bg-surface px-3 text-left"
      >
        <span className="text-[15px] text-muted">{label}</span>
        <span className={`tabular text-[16px] font-semibold ${value ? '' : 'text-muted'}`}>{formatVND(value)}</span>
      </button>
      {open && (
        <AmountSheet
          title={label}
          initial={value}
          allowZero={allowZero}
          onClose={() => setOpen(false)}
          onDone={(v) => {
            onChange(v);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}
