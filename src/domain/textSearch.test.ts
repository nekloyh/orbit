import { describe, expect, it } from 'vitest';
import { normalizeText } from './text';
import { createTextSearch } from './textSearch';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

const WORDS = ['Phở', 'phở bò', 'PHO', 'trà sữa', 'Trà  Sữa', 'cà phê', 'Đi chợ', 'di cho', 'grab', 'Lương', 'Ăn uống', 'Quỹ du lịch', '', ' '];

describe('F3 tìm theo chuỗi con ≡ normalizeText(...).includes(q)', () => {
  for (const seed of [1, 9, 33]) {
    it(`hạt giống ${seed}: gõ, xóa, gõ lại từng ký tự`, () => {
      const r = rng(seed);
      const pick = () => WORDS[Math.floor(r() * WORDS.length)]!;
      const items = Array.from({ length: 400 }, () => `${pick()} ${pick()}`);
      const search = createTextSearch(items, (s) => s);
      const expected = (q: string) => items.flatMap((s, i) => (normalizeText(s).includes(q) ? [i] : []));
      const got = (q: string) => {
        const hit = search.match(q);
        return items.flatMap((_, i) => (hit(i) ? [i] : []));
      };
      const typed = ['phở bò', 'tra sua', 'ca', 'đi chợ', 'zz', 'o', 'uong', 'quỹ'];
      for (const word of typed) {
        const w = normalizeText(word);
        // Gõ thêm từng ký tự, rồi xóa lùi, rồi đổi sang từ khác (chuỗi mới không chứa chuỗi cũ).
        for (let i = 1; i <= w.length; i++) expect(got(w.slice(0, i)), w.slice(0, i)).toEqual(expected(w.slice(0, i)));
        for (let i = w.length - 1; i >= 1; i--) expect(got(w.slice(0, i)), w.slice(0, i)).toEqual(expected(w.slice(0, i)));
        expect(got(w.slice(1)), w.slice(1)).toEqual(expected(w.slice(1)));
      }
    });
  }
});
