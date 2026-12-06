/**
 * Giao dịch gắn với khoản vay hay lần chia: nhân bản được không, xóa thì xóa những gì (v0.16.3).
 * Màn Sửa, vuốt ở tab Giao dịch và repo dùng chung các hàm này.
 */
import type { Debt, Transaction } from './types';

/** Khoản gốc của khoản vay: cho vay, đi vay, gắn một khoản vay. */
export function isDebtPrincipal(t: Transaction): boolean {
  return (t.kind === 'lend' || t.kind === 'borrow') && !!t.debtId;
}

/**
 * F-42: khoản gắn khoản vay hay lần chia không nhân bản được. Bản sao của "Cho vay Hoàng 500k" cộng thêm 500k vào gốc của
 * khoản vay cũ; bản sao của một khoản trong lần chia là một khoản lẻ mà bản ghi lần chia không biết.
 */
export function canDuplicate(t: Transaction): boolean {
  return !t.debtId && !t.splitId;
}

export type DeleteScope = 'one' | 'split' | 'debt';

/**
 * Xóa một giao dịch thì xóa những gì:
 * - khoản của lần chia: cả lần chia (D-44: xóa riêng một khoản để bản ghi lần chia lệch với các khoản còn lại);
 * - khoản gốc duy nhất của một khoản vay thường: cả khoản vay cùng mọi lần trả (khoản vay không còn gốc hiện như đã trả xong
 *   và không có chỗ nào để xóa);
 * - còn lại (lần trả nợ, khoản tất toán của sổ Chia tiền, khoản gốc thừa do nhân bản ở bản cũ): chỉ giao dịch đó.
 * `debtTxs`: mọi giao dịch đang gắn với `debt`.
 */
export function deleteScopeOf(t: Transaction, debt: Debt | undefined, debtTxs: Transaction[]): DeleteScope {
  if (t.splitId) return 'split';
  if (!isDebtPrincipal(t) || !debt || debt.split || debt.id !== t.debtId) return 'one';
  return debtTxs.filter(isDebtPrincipal).length > 1 ? 'one' : 'debt';
}

/** Xóa có thể kéo theo giao dịch khác nên phải hỏi lại trước (phạm vi thật tính bằng `deleteScopeOf` khi đã đọc kho). */
export function mayDeleteMore(t: Transaction): boolean {
  return !!t.splitId || isDebtPrincipal(t);
}
