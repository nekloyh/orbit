/**
 * Tìm theo chuỗi con trên một danh sách cố định (v0.16, F3: ô tìm ở tab Giao dịch). Dựng một lần: chuẩn hóa mỗi chuỗi
 * KHÁC NHAU một lần (`normalizeText`), gom các mục cùng chuỗi đã chuẩn hóa. Mỗi lần tìm chỉ `includes` trên các khóa khác
 * nhau; chuỗi tìm mới chứa chuỗi tìm trước (gõ thêm ký tự) thì chỉ lọc tiếp trên các khóa đã khớp.
 *
 * `match(q)` ≡ `(i) => normalizeText(textOf(items[i])).includes(q)`, với `q` đã chuẩn hóa.
 */
import { normalizeText } from './text';

export interface TextSearch {
  match(q: string): (i: number) => boolean;
}

export function createTextSearch<T>(items: readonly T[], textOf: (item: T) => string): TextSearch {
  const rawIds = new Map<string, number>();
  const keyIds = new Map<string, number>();
  const keys: string[] = [];
  const itemKey = new Int32Array(items.length);
  items.forEach((item, i) => {
    const raw = textOf(item);
    let id = rawIds.get(raw);
    if (id === undefined) {
      const key = normalizeText(raw);
      id = keyIds.get(key);
      if (id === undefined) {
        id = keys.length;
        keys.push(key);
        keyIds.set(key, id);
      }
      rawIds.set(raw, id);
    }
    itemKey[i] = id;
  });
  const all = keys.map((_, id) => id);
  let last: { q: string; ids: number[] } | null = null;
  return {
    match(q) {
      const from = last && q.includes(last.q) ? last.ids : all;
      const ids = from.filter((id) => keys[id]!.includes(q));
      last = { q, ids };
      const hit = new Uint8Array(keys.length);
      for (const id of ids) hit[id] = 1;
      return (i) => hit[itemKey[i]!] === 1;
    },
  };
}
