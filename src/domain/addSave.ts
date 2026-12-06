/**
 * Màn Ghi (v0.16.3): còn thiếu gì để lưu. Một luật cho cả hai việc: nút Lưu chỉ sáng khi hàm trả `null`, và đã có số
 * tiền mà còn thiếu thì câu trả về hiện ngay trên nút, để nút xám không bao giờ im lặng.
 */
import type { TxKind } from './types';

/** Quỹ mới gõ tên ngay trong màn Ghi; quỹ chỉ được tạo khi lưu (D-55). */
export const NEW_GOAL = 'new-goal';

export interface SaveInput {
  amount: number;
  kind: TxKind;
  categoryId: string | null;
  /** Tab Quỹ, "Chi từ quỹ". */
  fromGoal: boolean;
  /** Quỹ, người, khoản nợ hoặc ví nhận; `NEW_GOAL` là quỹ mới đang gõ tên. */
  target: string | null;
  newGoal: string | null;
  /** Ví đi. */
  wallet: string;
  /** Số quỹ và số ví đang chọn được. */
  goals: number;
  wallets: number;
}

/** `null`: lưu được. `''`: chưa có số tiền (không cần nói). Còn lại: câu ngắn nói điều còn thiếu. */
export function missingForSave(s: SaveInput): string | null {
  if (s.amount <= 0) return '';
  const pickGoal = s.goals ? 'Chọn quỹ' : null;
  switch (s.kind) {
    case 'expense':
    case 'income':
    case 'refund':
      if (s.fromGoal && (!s.target || s.target === NEW_GOAL)) return pickGoal ?? 'Chưa có quỹ nào. Tạo quỹ ở Ngân sách → Quỹ';
      return s.categoryId ? null : 'Chọn danh mục';
    case 'transfer':
      return s.target && s.target !== s.wallet ? null : s.wallets < 2 ? 'Chỉ có một ví. Thêm ví ở Ngân sách → Ví' : 'Chọn ví nhận';
    case 'save':
      return s.target && (s.target !== NEW_GOAL || s.newGoal) ? null : (pickGoal ?? 'Tạo quỹ mới');
    default:
      return s.target ? null : 'Chọn người';
  }
}
