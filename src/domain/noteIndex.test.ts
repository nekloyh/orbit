import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from './defaults';
import { NoteIndex } from './noteIndex';
import { guessCategory, historyCategory, parseLine } from './parseLine';
import { noteSuggestions } from './suggest';
import { normalizeText } from './text';
import type { Category, Transaction, TxKind } from './types';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

/** Ghi chú lặp lại, khác dấu, khác hoa thường, thừa khoảng trắng, rỗng. */
const NOTES = [
  'phở', 'Phở', 'PHỞ', 'pho', 'phở bò', 'phở  bò ', 'Phở Bò', 'bún bò', 'bún chả', 'trà sữa', 'Trà Sữa', 'tra sua', 'trà sữa trân châu',
  'cà phê', 'ca phe', 'cà phê sữa đá', 'đi chợ', 'di cho', 'Đi Chợ', 'grab', 'Grab', 'gửi xe', 'lương', 'luong', 'thưởng tết',
  'quà sinh nhật', 'sách', 'xăng', '', ' ', 'a', 'ab', 'phở 45k', 'cơm', 'cơm tấm', 'Cơm tấm sườn',
];
const CATS = ['an-uong', 'ca-phe', 'di-lai', 'mua-sam', 'luong', 'thuong', 'khac-chi', 'cu-da-xoa', null];
const KINDS: TxKind[] = ['expense', 'expense', 'expense', 'income', 'refund', 'save', 'transfer', 'lend'];
const DATES = ['2026-11-01', '2026-11-01', '2026-11-02', '2026-11-15', '2026-12-01'];

function randomTx(r: () => number, id: string): Transaction {
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  return {
    id,
    kind: pick(KINDS),
    amount: Math.round(r() * 100) * 1000,
    categoryId: pick(CATS),
    walletId: 'cash',
    ...(r() < 0.1 ? { goalId: 'g1' } : {}),
    note: pick(NOTES),
    date: pick(DATES),
    // Ít giá trị để có hòa cả ngày lẫn giờ tạo.
    createdAt: Math.floor(r() * 4),
    updatedAt: 0,
  };
}

/** Danh mục mặc định, ẩn vài cái theo hạt giống. */
function categoriesFor(r: () => number): Category[] {
  return DEFAULT_CATEGORIES.map((c) => (r() < 0.2 ? { ...c, archived: true } : c));
}

/** Thứ tự của `db.transactions.toArray()`: theo khóa chính. */
const byId = (m: Map<string, Transaction>) => [...m.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

function checkSame(index: NoteIndex, table: Map<string, Transaction>, r: () => number, step: string) {
  const txs = byId(table);
  const catSets = [DEFAULT_CATEGORIES, categoriesFor(r), categoriesFor(r)];
  // Gõ từng ký tự của vài ghi chú, kèm chuỗi lạ.
  const typed = [...NOTES.filter(() => r() < 0.4), 'ph', 'zz', 'ơ', 'Ò', '  b'];
  for (const cats of catSets) {
    for (const word of typed) {
      for (let i = 1; i <= word.length; i++) {
        const q = word.slice(0, i);
        for (const limit of [3, 4]) {
          expect(index.suggest(q, cats, limit), `${step} suggest "${q}" ${limit}`).toEqual(noteSuggestions(q, txs, cats, limit));
        }
      }
    }
    for (const kind of ['expense', 'income'] as const) {
      const ofKind = cats.filter((c) => c.type === kind);
      const active = new Set(ofKind.filter((c) => !c.archived).map((c) => c.id));
      for (const note of NOTES) {
        const key = normalizeText(note);
        expect(index.historyCategory(key, active), `${step} history "${note}"`).toBe(historyCategory(key, txs, active));
        expect(guessCategory(note, ofKind, index), `${step} guess "${note}"`).toBe(guessCategory(note, ofKind, txs));
        expect(parseLine(`${note} 45k`, cats, index), `${step} parse "${note}"`).toEqual(parseLine(`${note} 45k`, cats, txs));
      }
    }
  }
}

describe('F1 chỉ mục ghi chú ≡ noteSuggestions / historyCategory trên cả bảng', () => {
  for (const seed of [1, 2, 3, 7, 42]) {
    it(`hạt giống ${seed}: thêm, sửa, xóa xen kẽ`, () => {
      const r = rng(seed);
      const index = new NoteIndex();
      const table = new Map<string, Transaction>();
      const newId = () => Math.floor(r() * 1e9).toString(36).padStart(6, '0');
      for (let round = 0; round < 6; round++) {
        for (let k = 0; k < 60; k++) {
          const ids = [...table.keys()];
          const op = r();
          if (op < 0.6 || ids.length === 0) {
            const t = randomTx(r, newId());
            table.set(t.id, t);
            index.add(t);
          } else if (op < 0.85) {
            // Sửa: giữ id, đổi ghi chú / danh mục / ngày (sửa = remove + add, hoặc add đè).
            const id = ids[Math.floor(r() * ids.length)]!;
            const t = { ...randomTx(r, id), createdAt: table.get(id)!.createdAt };
            if (r() < 0.5) index.remove(table.get(id)!);
            table.set(id, t);
            index.add(t);
          } else {
            const id = ids[Math.floor(r() * ids.length)]!;
            index.remove(table.get(id)!);
            table.delete(id);
          }
        }
        expect(index.size).toBe(table.size);
        checkSame(index, table, r, `seed ${seed} vòng ${round}`);
      }
      // Xóa hết rồi dựng lại.
      index.clear();
      expect(index.suggest('ph', DEFAULT_CATEGORIES)).toEqual([]);
      for (const t of table.values()) index.add(t);
      checkSame(index, table, r, `seed ${seed} dựng lại`);
    });
  }

  it('hòa: nhóm có giao dịch sớm hơn theo khóa chính đứng trước, danh mục gặp trước thắng', () => {
    const base = { kind: 'expense' as const, amount: 1000, walletId: 'cash', date: '2026-11-01', createdAt: 1, updatedAt: 1 };
    const txs: Transaction[] = [
      { ...base, id: 'b', note: 'trà', categoryId: 'ca-phe' },
      { ...base, id: 'a', note: 'trà đá', categoryId: 'an-uong' },
      { ...base, id: 'c', note: 'Trà đá', categoryId: 'ca-phe' },
    ];
    const index = new NoteIndex();
    for (const t of txs) index.add(t);
    const sorted = [...txs].sort((x, y) => (x.id < y.id ? -1 : 1));
    expect(index.suggest('tra', DEFAULT_CATEGORIES)).toEqual(noteSuggestions('tra', sorted, DEFAULT_CATEGORIES));
    expect(index.suggest('tra', DEFAULT_CATEGORIES)[0]).toMatchObject({ note: 'Trà đá', categoryId: 'an-uong', count: 2 });
  });
});
