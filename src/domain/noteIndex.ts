/**
 * Chỉ mục ghi chú (v0.16, F1): giao dịch nhóm theo ghi chú đã chuẩn hóa, để mỗi phím ở ô ghi chú chỉ duyệt các ghi chú
 * khác nhau (thường vài trăm) thay vì cả lịch sử.
 *
 * Hai hàm đọc cho ĐÚNG kết quả của hàm cũ trên cả bảng xếp theo khóa chính (`db.transactions.toArray()`):
 * - `suggest` ≡ `noteSuggestions` (src/domain/suggest.ts);
 * - `historyCategory` ≡ `historyCategory` (src/domain/parseLine.ts).
 * Hàm cũ phụ thuộc thứ tự mảng khi hòa (nhóm nào trước, danh mục nào trước, lần gần nhất nào thắng), nên mỗi nhóm giữ
 * các mục xếp theo id và tính lại tổng hợp bằng đúng vòng lặp của hàm cũ trên các mục đó (lưu đệm tới lần đổi kế tiếp).
 */
import type { NoteHistory } from './parseLine';
import type { NoteSuggestion } from './suggest';
import { normalizeText } from './text';
import type { Category, Transaction, TxKind } from './types';

interface Entry {
  id: string;
  kind: TxKind;
  categoryId: string | null;
  goalId?: string;
  amount: number;
  date: string;
  createdAt: number;
  note: string;
}

/** Tổng hợp của một nhóm cho gợi ý, với một tập danh mục chưa ẩn (`sig`). `count` = 0: không có mục nào dùng được. */
interface Agg {
  sig: string;
  count: number;
  categoryId: string;
  amount: number;
  note: string;
  lastAt: number;
  /** id của mục dùng được đầu tiên: thứ tự nhóm khi hòa ở hàm cũ. */
  firstId: string;
}

interface Group {
  key: string;
  /** Xếp theo id tăng dần (thứ tự khóa chính của IndexedDB). */
  entries: Entry[];
  agg?: Agg;
  hist?: { sig: string; id: string | null };
}

const entryOf = (t: Transaction): Entry => ({
  id: t.id,
  kind: t.kind,
  categoryId: t.categoryId,
  goalId: t.goalId,
  amount: t.amount,
  date: t.date,
  createdAt: t.createdAt,
  note: t.note,
});

/** Vị trí đầu tiên có id >= `id`. */
function lowerBound(entries: Entry[], id: string): number {
  let lo = 0;
  let hi = entries.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (entries[mid]!.id < id) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

const sigOf = (active: Set<string>) => [...active].join('\n');

/** Đúng vòng lặp của noteSuggestions, trên các mục của một nhóm. */
function aggregate(entries: Entry[], active: Set<string>, sig: string): Agg {
  const agg: Agg = { sig, count: 0, categoryId: '', amount: 0, note: '', lastAt: 0, firstId: '' };
  const cats = new Map<string, number>();
  for (const t of entries) {
    if ((t.kind !== 'expense' && t.kind !== 'income') || !t.categoryId || !active.has(t.categoryId) || t.goalId) continue;
    if (agg.count === 0) [agg.note, agg.categoryId, agg.amount, agg.firstId] = [t.note, t.categoryId, t.amount, t.id];
    agg.count += 1;
    cats.set(t.categoryId, (cats.get(t.categoryId) ?? 0) + 1);
    const at = Date.parse(t.date) + t.createdAt / 1e13;
    if (at >= agg.lastAt) [agg.lastAt, agg.amount, agg.note] = [at, t.amount, t.note];
  }
  let max = 0;
  for (const [id, n] of cats) if (n > max) [agg.categoryId, max] = [id, n];
  return agg;
}

/** Thứ tự của noteSuggestions: bắt đầu bằng từ gõ, nhiều lần, gần đây; hòa thì nhóm có mục sớm hơn trong bảng. */
type Hit = { agg: Agg; starts: boolean };
const before = (a: Hit, b: Hit) =>
  (Number(b.starts) - Number(a.starts) || b.agg.count - a.agg.count || b.agg.lastAt - a.agg.lastAt || (a.agg.firstId < b.agg.firstId ? -1 : 1)) < 0;

export class NoteIndex implements NoteHistory {
  private groups = new Map<string, Group>();
  private keyOf = new Map<string, string>();

  /** Số giao dịch trong chỉ mục. */
  get size(): number {
    return this.keyOf.size;
  }

  /** Thêm một giao dịch; id đã có thì thay (sửa = thay). */
  add(t: Transaction): void {
    if (this.keyOf.has(t.id)) this.remove(t);
    const key = normalizeText(t.note);
    this.keyOf.set(t.id, key);
    let g = this.groups.get(key);
    if (!g) this.groups.set(key, (g = { key, entries: [] }));
    const e = entryOf(t);
    const list = g.entries;
    if (list.length === 0 || list[list.length - 1]!.id < e.id) list.push(e);
    else list.splice(lowerBound(list, e.id), 0, e);
    g.agg = g.hist = undefined;
  }

  /** Bỏ giao dịch có id này (giá trị cũ không cần khớp bản đang giữ). */
  remove(t: Pick<Transaction, 'id'>): void {
    const key = this.keyOf.get(t.id);
    if (key === undefined) return;
    this.keyOf.delete(t.id);
    const g = this.groups.get(key)!;
    g.entries.splice(lowerBound(g.entries, t.id), 1);
    if (g.entries.length === 0) this.groups.delete(key);
    else g.agg = g.hist = undefined;
  }

  clear(): void {
    this.groups.clear();
    this.keyOf.clear();
  }

  /** ≡ noteSuggestions(query, cả bảng, categories, limit). */
  suggest(query: string, categories: Category[], limit = 4): NoteSuggestion[] {
    const q = normalizeText(query);
    if (!q || !(limit > 0)) return [];
    const active = new Set(categories.filter((c) => !c.archived).map((c) => c.id));
    const sig = sigOf(active);
    // Giữ `limit` nhóm đứng đầu (chèn có thứ tự): không cần xếp cả danh sách khớp.
    const top: Hit[] = [];
    for (const g of this.groups.values()) {
      if (!g.key || !g.key.includes(q)) continue;
      if (g.agg?.sig !== sig) g.agg = aggregate(g.entries, active, sig);
      if (g.agg.count === 0) continue;
      const hit = { agg: g.agg, starts: g.key.startsWith(q) };
      if (top.length >= limit && !before(hit, top[top.length - 1]!)) continue;
      let i = top.length;
      while (i > 0 && before(hit, top[i - 1]!)) i--;
      top.splice(i, 0, hit);
      if (top.length > limit) top.pop();
    }
    return top.map(({ agg }) => ({
      note: agg.note,
      categoryId: agg.categoryId,
      kind: categories.find((c) => c.id === agg.categoryId)?.type ?? 'expense',
      amount: agg.amount,
      count: agg.count,
    }));
  }

  /** ≡ historyCategory(noteKey, cả bảng, active): danh mục dùng nhiều nhất cho đúng ghi chú này, hòa thì gặp trước. */
  historyCategory(noteKey: string, active: Set<string>): string | null {
    const g = this.groups.get(noteKey);
    if (!g) return null;
    const sig = sigOf(active);
    if (g.hist?.sig === sig) return g.hist.id;
    const counts = new Map<string, number>();
    for (const t of g.entries) {
      if (!t.categoryId || !active.has(t.categoryId)) continue;
      counts.set(t.categoryId, (counts.get(t.categoryId) ?? 0) + 1);
    }
    let best: string | null = null;
    let max = 0;
    for (const [id, n] of counts) if (n > max) [best, max] = [id, n];
    g.hist = { sig, id: best };
    return best;
  }
}
