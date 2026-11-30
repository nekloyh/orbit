import { KIND_LABELS } from '../../domain/exportFormats';
import type { Category, Debt, Goal, Transaction, TxKind } from '../../domain/types';

/** Loại làm tăng tiền trong tay (hiện dấu +). */
export const INFLOW_KINDS = new Set<TxKind>(['income', 'refund', 'borrow', 'collect']);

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
    default:
      return `${KIND_LABELS[t.kind]} · ${t.debtId ? (l.debts.get(t.debtId)?.person ?? '') : ''}`;
  }
}

export function txIcon(t: Transaction, l: TxLookup): string {
  if (t.kind === 'save') return '🎯';
  if (t.debtId) return '👤';
  return (t.categoryId && l.categories.get(t.categoryId)?.icon) || '📦';
}

/** Dòng phụ: ghi chú và các nhãn liên kết. */
export function txSubtitle(t: Transaction, l: TxLookup): string {
  const parts: string[] = [];
  if (t.note && !(t.kind === 'save' || t.debtId)) parts.push(t.note);
  if (t.kind === 'expense' && t.goalId) parts.push(`từ ${l.goals.get(t.goalId)?.name ?? 'quỹ'}`);
  if (t.fixedItemId) parts.push('khoản cố định');
  if (t.recurringId) parts.push('định kỳ');
  if ((t.kind === 'save' || t.debtId) && t.note && t.note !== l.debts.get(t.debtId ?? '')?.person && t.note !== l.goals.get(t.goalId ?? '')?.name) {
    parts.push(t.note);
  }
  return parts.join(' · ');
}
