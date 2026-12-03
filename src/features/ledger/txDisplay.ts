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

/** Nhãn liên kết của một khoản: chi từ quỹ, khoản cố định, định kỳ, chia tiền. */
function txLinks(t: Transaction, l: TxLookup): string[] {
  const parts: string[] = [];
  if (t.kind === 'expense' && t.goalId) parts.push(`từ ${l.goals.get(t.goalId)?.name ?? 'quỹ'}`);
  if (t.fixedItemId) parts.push('khoản cố định');
  if (t.recurringId) parts.push('định kỳ');
  if (t.splitId) parts.push('chia tiền');
  return parts;
}

/** Nhãn phụ: tên danh mục/loại khi dòng chính đang là ghi chú, kèm các nhãn liên kết. */
export function txDetail(t: Transaction, l: TxLookup): string {
  return [...(t.note.trim() ? [txTitle(t, l)] : []), ...txLinks(t, l)].join(', ');
}

/** Hình đầu dòng (D-62). `in`: vòng xanh nhạt, chỉ cho tiền kiếm được (GAIN_KINDS). */
export interface TxGlyph {
  char: string;
  tone: 'in' | 'plain';
}

/** Hình của danh mục: emoji người dùng chọn; không có thì chữ cái đầu của tên. */
export function glyphOf(icon: string, name: string): string {
  const i = icon.trim();
  if (i) return i;
  const first = Array.from(name.trim())[0];
  return first ? first.toLocaleUpperCase('vi') : '•';
}

export function txGlyph(t: Transaction, l: TxLookup): TxGlyph {
  const tone = GAIN_KINDS.has(t.kind) ? 'in' : 'plain';
  switch (t.kind) {
    case 'expense':
    case 'income':
    case 'refund': {
      const c = t.categoryId ? l.categories.get(t.categoryId) : undefined;
      return { char: c ? glyphOf(c.icon, c.name) : '•', tone };
    }
    case 'save':
      return { char: '🎯', tone };
    case 'transfer':
      return { char: '⇄', tone };
    default:
      return { char: '🤝', tone };
  }
}

/**
 * Tên danh mục cho VoiceOver khi hình đầu dòng (ẩn với trình đọc) thay cho nó: khoản chi/thu có ghi chú thì dòng chính là
 * ghi chú và dòng phụ không lặp tên danh mục, nên chỉ trình đọc màn hình nghe tên danh mục. Loại khác đã nói ở dòng phụ.
 */
export function txHiddenLabel(t: Transaction, l: TxLookup): string | undefined {
  return t.note.trim() && (t.kind === 'expense' || t.kind === 'income') ? txTitle(t, l) || undefined : undefined;
}

/**
 * Dòng phụ khi đầu dòng đã có hình (D-62): hình nói thay tên danh mục, nên chi và thu không lặp tên danh mục;
 * loại khác (hoàn tiền, góp quỹ, chuyển ví, vay nợ) vẫn nói loại khi dòng chính là ghi chú. Kèm nhãn liên kết.
 */
export function txSub(t: Transaction, l: TxLookup): string {
  const parts: string[] = [];
  const note = t.note.trim();
  // Vay nợ: ghi chú thường chính là tên người (màn Thêm điền sẵn), khi đó dòng phụ chỉ nói loại, không lặp tên.
  const person = t.debtId ? l.debts.get(t.debtId)?.person.trim().toLowerCase() : undefined;
  if (note && person && note.toLowerCase() === person) parts.push(KIND_LABELS[t.kind]);
  else if (note && t.kind !== 'expense' && t.kind !== 'income') parts.push(t.kind === 'refund' ? 'Hoàn tiền' : txTitle(t, l));
  return [...parts, ...txLinks(t, l)].join(', ');
}

