import { type ReactNode, type RefObject, useCallback, useRef, useState } from 'react';
import { type AmountInput, type KeypadKey, altInput, amountFromInput, formatNumber, inputFromAmount, pressFresh } from '../domain/money';
import { Button } from './controls';
import { Keypad } from './Keypad';
import { Sheet } from './Sheet';

/** Cỡ số chính của mọi màn (D-61, D-69): so-lon 64; số dài thì nhỏ lại để vừa một dòng trên màn 375. */
export const HERO = 64;

export function amountSize(text: string, base = HERO): number {
  const len = text.length;
  if (len <= 9) return base;
  if (len <= 11) return Math.round(base * 0.82);
  return Math.round(base * 0.68);
}

/**
 * Trạng thái bàn phím số dùng chung (màn Thêm, bảng số tiền) kèm nút đổi cách hiểu của B-01.
 * Nút "Hay là 2.500 ₫?" hiện khi gõ 4 chữ số không bấm 000; đã đổi thì hiện nút đổi ngược cho tới khi gõ tiếp.
 * D-54: số điền sẵn (initial, prefill) đang được chọn (`fresh`): phím đầu tiên thay số đó thay vì gõ nối vào.
 */
export function useAmountInput(initial = 0) {
  const [state, setState] = useState<{ input: AmountInput; fresh: boolean }>(() => ({ input: inputFromAmount(initial), fresh: initial > 0 }));
  const [toggled, setToggled] = useState(false);
  const { input, fresh } = state;
  const setInput = useCallback((next: AmountInput) => {
    setState({ input: next, fresh: false });
    setToggled(false);
  }, []);
  /** Điền sẵn một số (từ ghi chú, kế hoạch, khoản còn nợ): đang được chọn, gõ là thay. */
  const prefill = useCallback((amount: number) => {
    setState({ input: inputFromAmount(amount), fresh: amount > 0 });
    setToggled(false);
  }, []);
  const press = useCallback((k: KeypadKey) => {
    setState((s) => ({ input: pressFresh(s.input, k, s.fresh), fresh: false }));
    setToggled(false);
  }, []);
  const other = altInput(input);
  const option = other && (input.unit === '' || toggled) ? other : null;
  return {
    input,
    amount: amountFromInput(input),
    fresh: fresh && amountFromInput(input) > 0,
    setInput,
    prefill,
    press,
    alt: option
      ? {
          amount: amountFromInput(option),
          apply: () => {
            setState({ input: option, fresh: false });
            setToggled(true);
          },
        }
      : null,
  };
}

/** Nền mờ sau số đang được chọn (D-54), như chữ được bôi đen trên iOS. */
export const FRESH_TINT = 'rounded-md bg-muc/10 px-1';

/** Dòng giải thích dưới số đang được chọn (D-54). */
export function FreshCaption() {
  return <p className="chu-thich m-0 mt-1 text-center text-chu-phu">Gõ số mới để thay, ⌫ để xóa</p>;
}

/** Nút nhỏ dưới số tiền: "Hay là 2.500 ₫?". Vùng chạm cao 44, phần nhìn thấy cao 32. */
export function AltAmountButton({ alt }: { alt: { amount: number; apply: () => void } | null }) {
  if (!alt) return null;
  return (
    <button type="button" onClick={alt.apply} className="press -mb-1.5 flex h-11 items-center self-center" data-testid="amount-alt">
      <span className="flex h-8 items-center rounded-full bg-muc/[0.06] px-3 text-[13px] font-semibold tabular">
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
  returnFocus,
}: {
  title: string;
  initial?: number;
  onDone: (amount: number) => void;
  onClose: () => void;
  confirmLabel?: string;
  allowZero?: boolean;
  children?: ReactNode;
  returnFocus?: RefObject<HTMLElement | null>;
}) {
  const { amount, press, alt, fresh } = useAmountInput(initial);
  const text = formatNumber(amount);
  return (
    <Sheet
      title={title}
      onClose={onClose}
      returnFocus={returnFocus}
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
  const button = useRef<HTMLButtonElement>(null);
  const openSheet = () => {
    // iOS không bỏ tiêu điểm ô chữ khi chạm nút: bàn phím iOS sẽ che bàn phím số và nút Xong của bảng (D-56).
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setOpen(true);
  };
  return (
    <>
      <button ref={button} type="button" onClick={openSheet} data-testid={testId} className="flex w-full flex-col gap-0.5 text-left">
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
          // Nút đã tự bỏ tiêu điểm trước khi mở (D-56): đóng bảng thì tiêu điểm về lại nút này (M-26).
          returnFocus={button}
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
