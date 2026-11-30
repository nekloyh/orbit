/** F-43 gợi ý khi gõ ghi chú và F-40 sắp danh mục theo tần suất. */
import { addDays } from './dates';
import { normalizeText } from './text';
import type { Category, Transaction } from './types';

export interface NoteSuggestion {
  note: string;
  categoryId: string;
  kind: 'expense' | 'income';
  /** Số tiền của lần gần nhất. */
  amount: number;
  count: number;
}

/** "phở" → [{ note: 'phở', categoryId: 'an-uong', amount: 40000 }]: ghi chú bắt đầu bằng từ gõ được ưu tiên, rồi theo số lần dùng. */
export function noteSuggestions(query: string, txs: Transaction[], categories: Category[], limit = 4): NoteSuggestion[] {
  const q = normalizeText(query);
  if (!q) return [];
  const active = new Set(categories.filter((c) => !c.archived).map((c) => c.id));
  const groups = new Map<string, { s: NoteSuggestion; cats: Map<string, number>; lastAt: number; starts: boolean }>();
  for (const t of txs) {
    if ((t.kind !== 'expense' && t.kind !== 'income') || !t.categoryId || !active.has(t.categoryId) || t.goalId) continue;
    const key = normalizeText(t.note);
    if (!key || !key.includes(q)) continue;
    let g = groups.get(key);
    if (!g) {
      g = { s: { note: t.note, categoryId: t.categoryId, kind: t.kind, amount: t.amount, count: 0 }, cats: new Map(), lastAt: 0, starts: key.startsWith(q) };
      groups.set(key, g);
    }
    g.s.count += 1;
    g.cats.set(t.categoryId, (g.cats.get(t.categoryId) ?? 0) + 1);
    const at = Date.parse(t.date) + t.createdAt / 1e13;
    if (at >= g.lastAt) {
      g.lastAt = at;
      g.s.amount = t.amount;
      g.s.note = t.note;
    }
  }
  for (const g of groups.values()) {
    let best = g.s.categoryId;
    let max = 0;
    for (const [id, n] of g.cats) if (n > max) [best, max] = [id, n];
    g.s.categoryId = best;
    g.s.kind = categories.find((c) => c.id === best)?.type ?? 'expense';
  }
  return [...groups.values()]
    .sort((a, b) => Number(b.starts) - Number(a.starts) || b.s.count - a.s.count || b.lastAt - a.lastAt)
    .slice(0, limit)
    .map((g) => g.s);
}

/** F-40: danh mục (chưa ẩn) theo loại, sắp theo số lần dùng trong 30 ngày gần nhất, hòa thì theo thứ tự. */
export function categoriesByUsage(categories: Category[], txs: Transaction[], type: 'expense' | 'income', today: string): Category[] {
  const from = addDays(today, -29);
  const uses = new Map<string, number>();
  for (const t of txs) {
    if (!t.categoryId || t.date < from || t.date > today) continue;
    uses.set(t.categoryId, (uses.get(t.categoryId) ?? 0) + 1);
  }
  return categories
    .filter((c) => c.type === type && !c.archived)
    .sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || a.order - b.order);
}
