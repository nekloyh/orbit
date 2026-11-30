import { type ReactNode, useState } from 'react';
import { amountFromInput, formatNumber, inputFromAmount, pressKey } from '../domain/money';
import { Button } from './controls';
import { Keypad } from './Keypad';
import { Sheet } from './Sheet';

/** Cỡ chữ số lớn co theo độ dài để không tràn màn 375px. */
export function amountSize(text: string, base: number): number {
  const len = text.length;
  if (len <= 9) return base;
  if (len <= 11) return Math.round(base * 0.82);
  return Math.round(base * 0.68);
}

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
  const text = formatNumber(amount);
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <Button block disabled={!allowZero && amount <= 0} onClick={() => onDone(amount)}>
          {confirmLabel}
        </Button>
      }
    >
      <div className="mb-3 flex items-baseline justify-center gap-1.5 bg-vang py-2" aria-live="polite">
        <span className="font-so leading-none font-extrabold tracking-[-1px] tabular" style={{ fontSize: amountSize(text, 64) }} data-testid="amount-sheet-preview">
          {text}
        </span>
        <span className="text-[22px] font-bold">₫</span>
      </div>
      {children}
      <Keypad onKey={(k) => setInput((i) => pressKey(i, k))} />
    </Sheet>
  );
}

/** Ô số tiền trong biểu mẫu: nhãn 13/600, dòng kẻ dưới; chạm để mở bàn phím. */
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
      <button type="button" onClick={() => setOpen(true)} data-testid={testId} className="flex w-full flex-col gap-0.5 text-left">
        <span className="text-[13px] leading-[18px] font-semibold">{label}</span>
        <span className={`flex h-11 w-full items-center justify-between border-b border-muc text-[16px] font-semibold tabular ${value ? '' : 'text-chu-phu'}`}>
          {formatNumber(value)} ₫
        </span>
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
