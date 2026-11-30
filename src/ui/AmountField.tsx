import { type ReactNode, useCallback, useState } from 'react';
import { type AmountInput, type KeypadKey, altInput, amountFromInput, formatNumber, inputFromAmount, pressKey } from '../domain/money';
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

/**
 * Trạng thái bàn phím số dùng chung (màn Thêm, bảng số tiền) kèm nút đổi cách hiểu của B-01.
 * Nút "Hay là 2.500 ₫?" hiện khi gõ 4 chữ số không bấm 000; đã đổi thì hiện nút đổi ngược cho tới khi gõ tiếp.
 */
export function useAmountInput(initial = 0) {
  const [input, setRaw] = useState<AmountInput>(() => inputFromAmount(initial));
  const [toggled, setToggled] = useState(false);
  const setInput = useCallback((next: AmountInput) => {
    setRaw(next);
    setToggled(false);
  }, []);
  const press = useCallback((k: KeypadKey) => {
    setRaw((i) => pressKey(i, k));
    setToggled(false);
  }, []);
  const other = altInput(input);
  const option = other && (input.unit === '' || toggled) ? other : null;
  return {
    input,
    amount: amountFromInput(input),
    setInput,
    press,
    alt: option
      ? {
          amount: amountFromInput(option),
          apply: () => {
            setRaw(option);
            setToggled(true);
          },
        }
      : null,
  };
}

/** Nút nhỏ dưới số tiền: "Hay là 2.500 ₫?". Vùng chạm cao 44, phần nhìn thấy cao 32. */
export function AltAmountButton({ alt }: { alt: { amount: number; apply: () => void } | null }) {
  if (!alt) return null;
  return (
    <button type="button" onClick={alt.apply} className="press -mb-1.5 flex h-11 items-center self-center" data-testid="amount-alt">
      <span className="flex h-8 items-center rounded-full border-[1.5px] border-muc px-3 text-[13px] font-semibold tabular">
        Hay là {formatNumber(alt.amount)} ₫?
      </span>
    </button>
  );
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
  const { amount, press, alt } = useAmountInput(initial);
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
      <div className="mb-3 flex flex-col bg-vang py-2">
        <div className="flex items-baseline justify-center gap-1.5" aria-live="polite">
          <span className="font-so leading-none font-extrabold tracking-[-1px] tabular" style={{ fontSize: amountSize(text, 64) }} data-testid="amount-sheet-preview">
            {text}
          </span>
          <span className="text-[22px] font-bold">₫</span>
        </div>
        <AltAmountButton alt={alt} />
      </div>
      {children}
      <Keypad onKey={press} />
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
