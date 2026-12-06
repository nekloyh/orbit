/**
 * Phần hiển thị số tiền dùng ở gói khởi đầu (Tổng quan, màn Ghi): cỡ số, nền số điền sẵn, nút "Hay là …?". Bảng nhập số
 * tiền và ô số tiền của biểu mẫu (AmountField.tsx) chỉ có ở các trang tải khi cần, nên tách riêng để không nằm trong gói
 * khởi đầu (đợt 6, v0.16.3).
 */
import { type AmountEntry, amountFromInput, entryAlt, formatNumber } from '../domain/money';

/** Cỡ số chính của mọi màn (D-61, D-69): so-lon 64; số dài thì nhỏ lại để vừa một dòng trên màn 375. */
export const HERO = 64;

export function amountSize(text: string, base = HERO): number {
  const len = text.length;
  if (len <= 9) return base;
  if (len <= 11) return Math.round(base * 0.82);
  return Math.round(base * 0.68);
}

/** Số, cờ đang chọn và nút "Hay là …?" của một ô số (màn Ghi giữ ô số trong trạng thái của biểu mẫu). */
export function entryView(entry: AmountEntry, applyAlt: () => void) {
  const amount = amountFromInput(entry.input);
  const option = entryAlt(entry);
  return { amount, fresh: entry.fresh && amount > 0, alt: option ? { amount: amountFromInput(option), apply: applyAlt } : null };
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

