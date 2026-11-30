/** Giao dịch định kỳ (F-60) và phát hiện khoản hằng tháng (F-61). */
import { addDays, addMonths, dateInMonth, dayOf, diffDays, monthOf } from './dates';
import { normalizeText } from './text';
import type { Recurring, RecurringRule, Transaction } from './types';

export const RULE_LABELS: Record<RecurringRule, string> = {
  daily: 'Hằng ngày',
  weekly: 'Hằng tuần',
  monthly: 'Hằng tháng',
  yearly: 'Hằng năm',
};

/** Lần kế tiếp sau `date`. monthly/yearly giữ mốc ngày `anchorDay` (31 → ngày cuối của tháng ngắn). */
export function nextOccurrence(rule: RecurringRule, date: string, anchorDay?: number): string {
  switch (rule) {
    case 'daily':
      return addDays(date, 1);
    case 'weekly':
      return addDays(date, 7);
    case 'monthly':
      return dateInMonth(addMonths(monthOf(date), 1), anchorDay ?? dayOf(date));
    case 'yearly':
      return dateInMonth(addMonths(monthOf(date), 12), anchorDay ?? dayOf(date));
  }
}

/** Các lần đến hạn chưa được hỏi, từ nextDate đến hôm nay, cũ nhất trước. */
export function dueOccurrences(rec: Recurring, today: string, limit = 62): string[] {
  if (!rec.active) return [];
  const out: string[] = [];
  let d = rec.nextDate;
  while (d <= today && out.length < limit) {
    out.push(d);
    d = nextOccurrence(rec.rule, d, rec.dayOfMonth);
  }
  return out;
}

/** Sau khi người dùng trả lời (ghi hoặc bỏ qua) lần đến hạn `answered`. */
export function advanceRecurring(rec: Recurring, answered: string): Recurring {
  return { ...rec, nextDate: nextOccurrence(rec.rule, answered, rec.dayOfMonth) };
}

/** Mốc ngày cần lưu cho quy tắc (monthly/yearly). */
export function anchorFor(rule: RecurringRule, date: string): number | undefined {
  return rule === 'monthly' || rule === 'yearly' ? dayOf(date) : undefined;
}

/**
 * F-61: cùng loại, số tiền và ghi chú, cách 25–35 ngày → trả về giao dịch trước đó.
 * Bỏ qua nếu đã có khoản định kỳ đang chạy giống hệt.
 */
export function detectMonthly(t: Transaction, txs: Transaction[], recurrings: Recurring[]): Transaction | null {
  const key = normalizeText(t.note);
  if (!key || t.recurringId) return null;
  const exists = recurrings.some(
    (r) =>
      r.active &&
      r.template.kind === t.kind &&
      r.template.amount === t.amount &&
      normalizeText(r.template.note) === key,
  );
  if (exists) return null;
  return (
    txs.find((h) => {
      if (h.id === t.id || h.kind !== t.kind || h.amount !== t.amount || normalizeText(h.note) !== key) return false;
      const d = diffDays(t.date, h.date);
      return d >= 25 && d <= 35;
    }) ?? null
  );
}
