/**
 * Tên ngắn của từng loại giao dịch: danh sách giao dịch, màn Ghi, sổ vay nợ, file CSV. Nằm riêng để gói khởi đầu không
 * mang phần xuất CSV và file nhắc (exportFormats.ts) chỉ vì bảng tên này (đợt 6, v0.16.3).
 */
import type { TxKind } from './types';

export const KIND_LABELS: Record<TxKind, string> = {
  expense: 'Chi',
  income: 'Thu',
  refund: 'Hoàn tiền',
  save: 'Góp quỹ',
  lend: 'Cho vay',
  borrow: 'Đi vay',
  repay: 'Trả nợ',
  collect: 'Thu nợ',
  transfer: 'Chuyển ví',
};
