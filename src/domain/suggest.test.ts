import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from './defaults';
import { categoriesByUsage, noteSuggestions } from './suggest';
import { tx } from './testing';

describe('F-43 gợi ý ghi chú', () => {
  const txs = [
    tx({ amount: 35_000, date: '2026-11-01', note: 'Phở', categoryId: 'an-uong' }),
    tx({ amount: 40_000, date: '2026-11-20', note: 'phở', categoryId: 'an-uong' }),
    tx({ amount: 60_000, date: '2026-11-10', note: 'phở cuốn', categoryId: 'an-uong' }),
    tx({ amount: 25_000, date: '2026-11-11', note: 'cà phê phố', categoryId: 'ca-phe' }),
  ];

  it('"phở" → Ăn uống, 40k (số của lần gần nhất), ghi chú bắt đầu bằng từ gõ đứng trước', () => {
    const s = noteSuggestions('pho', txs, DEFAULT_CATEGORIES);
    expect(s[0]).toEqual({ note: 'phở', categoryId: 'an-uong', kind: 'expense', amount: 40_000, count: 2 });
    expect(s.map((x) => x.note)).toEqual(['phở', 'phở cuốn', 'cà phê phố']);
  });

  it('không gợi ý khi chưa gõ gì hoặc danh mục đã ẩn', () => {
    expect(noteSuggestions(' ', txs, DEFAULT_CATEGORIES)).toEqual([]);
    const archived = DEFAULT_CATEGORIES.map((c) => (c.id === 'an-uong' ? { ...c, archived: true } : c));
    expect(noteSuggestions('phở', txs, archived).map((x) => x.note)).toEqual(['cà phê phố']);
  });
});

describe('F-40 danh mục theo tần suất 30 ngày', () => {
  it('dùng nhiều đứng trước, hòa theo thứ tự mặc định, bỏ danh mục ẩn và giao dịch quá 30 ngày', () => {
    const txs = [
      tx({ amount: 1, date: '2026-11-29', categoryId: 'di-lai' }),
      tx({ amount: 1, date: '2026-11-28', categoryId: 'di-lai' }),
      tx({ amount: 1, date: '2026-11-27', categoryId: 'giai-tri' }),
      tx({ amount: 1, date: '2026-10-01', categoryId: 'hoc-tap' }),
      tx({ amount: 1, date: '2026-10-02', categoryId: 'hoc-tap' }),
    ];
    const cats = DEFAULT_CATEGORIES.map((c) => (c.id === 'mua-sam' ? { ...c, archived: true } : c));
    const ids = categoriesByUsage(cats, txs, 'expense', '2026-11-30').map((c) => c.id);
    expect(ids.slice(0, 4)).toEqual(['di-lai', 'giai-tri', 'an-uong', 'ca-phe']);
    expect(ids).not.toContain('mua-sam');
    expect(ids).toHaveLength(9);
  });
});
