/** Số liệu cho màn Thống kê: tổng tháng, chuỗi 6 tháng, tỷ trọng theo danh mục. */
import { addMonths, dayOf, daysInMonth, monthOf } from './dates';
import type { Transaction } from './types';

export type StatType = 'expense' | 'income';

/** Chi = chi − hoàn tiền; Thu = thu. Không tính vay nợ, góp quỹ (SPEC F-24). */
function signed(t: Transaction, type: StatType): number {
  if (type === 'income') return t.kind === 'income' ? t.amount : 0;
  return t.kind === 'expense' ? t.amount : t.kind === 'refund' ? -t.amount : 0;
}

export function monthTotal(txs: Transaction[], month: string, type: StatType): number {
  let sum = 0;
  for (const t of txs) if (monthOf(t.date) === month) sum += signed(t, type);
  return Math.max(0, sum);
}

/** n tháng kết thúc ở `month`, cũ trước mới sau. */
export function monthSeries(txs: Transaction[], month: string, n: number, type: StatType): { month: string; total: number }[] {
  return Array.from({ length: n }, (_, i) => {
    const m = addMonths(month, i - n + 1);
    return { month: m, total: monthTotal(txs, m, type) };
  });
}

export interface Share {
  categoryId: string;
  amount: number;
  share: number;
}

export function categoryShares(txs: Transaction[], month: string, type: StatType): Share[] {
  const by = new Map<string, number>();
  for (const t of txs) {
    if (monthOf(t.date) !== month || !t.categoryId) continue;
    const v = signed(t, type);
    if (v) by.set(t.categoryId, (by.get(t.categoryId) ?? 0) + v);
  }
  const rows = [...by].filter(([, a]) => a > 0).map(([categoryId, amount]) => ({ categoryId, amount }));
  const total = rows.reduce((s, r) => s + r.amount, 0);
  return rows.map((r) => ({ ...r, share: total ? r.amount / total : 0 })).sort((a, b) => b.amount - a.amount);
}

/** Số ngày dùng để tính trung bình mỗi ngày: tháng đang chạy tính đến hôm nay, tháng đã qua tính đủ. */
export function elapsedDays(month: string, today: string): number {
  if (month > monthOf(today)) return 0;
  return month === monthOf(today) ? dayOf(today) : daysInMonth(month);
}
