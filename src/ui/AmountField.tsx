import { type ReactNode, useCallback, useState } from 'react';
import { type KeypadKey, altEntry, entryOf, formatNumber, pressEntry } from '../domain/money';
import { AltAmountButton, amountSize, entryView, FRESH_TINT, FreshCaption } from './AmountParts';
import { Button } from './controls';
import { Keypad } from './Keypad';
import { Sheet } from './Sheet';

export { AltAmountButton, amountSize, entryView, FRESH_TINT, FreshCaption, HERO } from './AmountParts';

/**
 * Trạng thái bàn phím số của bảng số tiền kèm nút đổi cách hiểu của B-01 (luật ở domain/money.ts, chung với màn Ghi).
 * Nút "Hay là 2.500 ₫?" hiện khi gõ 4 chữ số không bấm 000; đã đổi thì hiện nút đổi ngược cho tới khi gõ tiếp.
 * D-54: số điền sẵn (`initial`) đang được chọn (`fresh`): phím đầu tiên thay số đó thay vì gõ nối vào.
 */
export function useAmountInput(initial = 0) {
  const [entry, setEntry] = useState(() => entryOf(initial));
  const press = useCallback((k: KeypadKey) => setEntry((e) => pressEntry(e, k)), []);
  return { ...entryView(entry, () => setEntry(altEntry)), press };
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
  const { amount, press, alt, fresh } = useAmountInput(initial);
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
          <span
            className={`font-so leading-none font-extrabold tracking-[-1px] tabular ${fresh ? FRESH_TINT : ''}`}
            style={{ fontSize: amountSize(text) }}
            data-testid="amount-sheet-preview"
            data-fresh={fresh || undefined}
          >
            {text}
          </span>
          <span className="don-vi">₫</span>
        </div>
        {alt ? <AltAmountButton alt={alt} /> : fresh && <FreshCaption />}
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
  const openSheet = () => {
    // iOS không bỏ tiêu điểm ô chữ khi chạm nút: bàn phím iOS sẽ che bàn phím số và nút Xong của bảng (D-56).
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setOpen(true);
  };
  return (
    <>
      <button type="button" onClick={openSheet} data-testid={testId} className="flex w-full flex-col gap-0.5 text-left">
        <span className="text-[13px] leading-[18px] font-semibold">{label}</span>
        <span className={`flex h-11 w-full items-center justify-between border-b border-ke-nhat text-[15px] font-semibold tabular ${value ? '' : 'text-chu-phu'}`}>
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
