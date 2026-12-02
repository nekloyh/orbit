import { KIND_LABELS } from '../../domain/exportFormats';
import type { Category, Debt, Goal, Transaction, TxKind } from '../../domain/types';
import { walletName } from '../../domain/wallets';

/** Loại làm tăng tiền trong tay (hiện dấu +). */
export const INFLOW_KINDS = new Set<TxKind>(['income', 'refund', 'borrow', 'collect']);
/**
 * Loại là tiền kiếm được thật (màu xanh). Đi vay, thu nợ cũng cộng vào ví nhưng không phải tiền của mình thêm ra,
 * nên giữ màu chữ thường để không đọc nhầm thành thu nhập (D-60).
 */
export const GAIN_KINDS = new Set<TxKind>(['income', 'refund']);

/** Dấu trước số tiền ở danh sách: chuyển ví không có dấu vì tổng tiền không đổi (B-03). */
export function txSign(t: Transaction): '+' | '−' | '' {
  if (t.kind === 'transfer') return '';
  return INFLOW_KINDS.has(t.kind) ? '+' : '−';
}

export interface TxLookup {
  categories: Map<string, Category>;
  goals: Map<string, Goal>;
  debts: Map<string, Debt>;
}

export function txTitle(t: Transaction, l: TxLookup): string {
  const cat = t.categoryId ? (l.categories.get(t.categoryId)?.name ?? 'Danh mục đã xóa') : '';
  switch (t.kind) {
    case 'expense':
      return cat;
    case 'income':
      return cat;
    case 'refund':
      return `Hoàn tiền · ${cat}`;
    case 'save':
      return `Góp quỹ · ${t.goalId ? (l.goals.get(t.goalId)?.name ?? 'Quỹ') : 'Quỹ'}`;
    case 'transfer':
      return `${walletName(t.walletId)} → ${walletName(t.toWalletId)}`;
    default:
      return `${KIND_LABELS[t.kind]} · ${t.debtId ? (l.debts.get(t.debtId)?.person ?? '') : ''}`;
  }
}



/** Tên dòng giao dịch: ghi chú nếu có, không thì tên danh mục/loại. */
export function txName(t: Transaction, l: TxLookup): string {
  return t.note.trim() || txTitle(t, l);
}

/** Nhãn phụ: tên danh mục/loại khi dòng chính đang là ghi chú, kèm các nhãn liên kết. */
export function txDetail(t: Transaction, l: TxLookup): string {
  const parts: string[] = [];
  if (t.note.trim()) parts.push(txTitle(t, l));
  if (t.kind === 'expense' && t.goalId) parts.push(`từ ${l.goals.get(t.goalId)?.name ?? 'quỹ'}`);
  if (t.fixedItemId) parts.push('khoản cố định');
  if (t.recurringId) parts.push('định kỳ');
  if (t.splitId) parts.push('chia tiền');
  return parts.join(', ');
}

export function txTime(t: Transaction): string {
  const d = new Date(t.createdAt);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
