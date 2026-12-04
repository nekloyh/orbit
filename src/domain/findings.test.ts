import { describe, expect, it } from 'vitest';
import { addDays, weekday } from './dates';
import { DEFAULT_CATEGORIES } from './defaults';
import { FINDING_GAP_WEEKS, findingCandidates, weekFinding } from './findings';
import { tx } from './testing';
import type { Transaction } from './types';

const START = '2026-11-02'; // thứ Hai
/** Mỗi ngày từ `from` tới `to` một khoản, số tiền theo hàm của ngày (0 = không ghi). */
function each(from: string, to: string, amount: (date: string) => number, extra: Partial<Transaction> = {}): Transaction[] {
  const out: Transaction[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const a = amount(d);
    if (a > 0) out.push(tx({ amount: a, date: d, ...extra }));
  }
  return out;
}
const pick = (txs: Transaction[], weekEnd: string, code: string) => findingCandidates(txs, DEFAULT_CATEGORIES, weekEnd, START).find((f) => f.code === code);

describe('Phát hiện', () => {
  it('P-01: thứ Sáu tiêu gấp 3 lần ngày thường', () => {
    const txs = each(START, '2026-11-29', (d) => (weekday(d) === 5 ? 300_000 : 100_000));
    const f = pick(txs, '2026-11-29', 'P-01')!;
    expect(f.text).toBe('Thứ Sáu bạn tiêu gấp 3 lần ngày thường.');
    expect(f.detail).toBe('Trung bình 4 thứ sáu gần nhất 300k, các ngày khác 100k.');
  });

  it('P-01 bỏ khoản cố định và chi từ quỹ; dưới 1,5 lần thì không nói', () => {
    const base = each(START, '2026-11-29', () => 100_000);
    const rent = [5, 12, 19, 26].map((d) => tx({ amount: 5_000_000, date: `2026-11-${String(d).padStart(2, '0')}`, fixedItemId: 'rent' }));
    expect(pick([...base, ...rent], '2026-11-29', 'P-01')).toBeUndefined();
    const mild = each(START, '2026-11-29', (d) => (weekday(d) === 5 ? 140_000 : 100_000));
    expect(pick(mild, '2026-11-29', 'P-01')).toBeUndefined();
  });

  it('P-02: 3 ngày chiếm phần lớn một danh mục trong tháng', () => {
    const txs = [
      ...['2026-12-01', '2026-12-05', '2026-12-12'].map((date) => tx({ amount: 200_000, date, categoryId: 'an-uong' })),
      ...['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-08', '2026-12-09'].map((date) => tx({ amount: 30_000, date, categoryId: 'an-uong' })),
    ];
    const f = pick(txs, '2026-12-13', 'P-02')!;
    expect(f.text).toBe('80% tiền Ăn uống tháng 12 rơi vào 3 ngày.');
    expect(f.categoryId).toBe('an-uong');
  });

  it('P-03: danh mục tuần này cao hơn 4 tuần trước; chưa đủ 4 tuần lịch sử thì không nói', () => {
    const txs = [
      ...each('2026-11-02', '2026-11-29', () => 30_000, { categoryId: 'ca-phe' }),
      ...each('2026-11-30', '2026-12-06', () => 60_000, { categoryId: 'ca-phe' }),
    ];
    const f = pick(txs, '2026-12-06', 'P-03')!;
    expect(f.text).toBe('Cà phê/Đồ uống tuần này 420k, thường là 210k.');
    expect(findingCandidates(txs, DEFAULT_CATEGORIES, '2026-12-06', '2026-11-09').find((x) => x.code === 'P-03')).toBeUndefined();
  });

  it('P-04: cùng một ghi chú từ 4 lần trong tháng, không phân biệt hoa thường', () => {
    const txs = ['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-07', '2026-12-09'].map((date, i) =>
      tx({ amount: 55_000 + i * 5_000, date, categoryId: 'ca-phe', note: i % 2 ? 'highlands' : 'Highlands' }),
    );
    const f = pick(txs, '2026-12-13', 'P-04')!;
    expect(f.text).toBe('"Highlands" 5 lần trong tháng 12, tổng 325k.');
    expect(pick(txs.slice(0, 3), '2026-12-13', 'P-04')).toBeUndefined();
  });

  it('P-05: cuối tuần chiếm phần lớn tiền tiêu 3 tuần', () => {
    const txs = each('2026-11-09', '2026-11-29', (d) => (weekday(d) === 0 || weekday(d) === 6 ? 200_000 : 20_000));
    expect(pick(txs, '2026-11-29', 'P-05')?.text).toBe('Cuối tuần bạn tiêu 80% tiền cả tuần.');
  });

  it('mỗi tuần một phát hiện, cùng một mẫu không lặp trong 4 tuần', () => {
    // Dữ liệu đạt nhiều mẫu cùng lúc, tuần nào cũng vậy.
    const txs = [
      ...each(START, '2027-01-31', (d) => (weekday(d) === 6 || weekday(d) === 0 ? 250_000 : weekday(d) === 5 ? 180_000 : 40_000)),
      ...each(START, '2027-01-31', (d) => (weekday(d) === 3 ? 60_000 : 0), { note: 'Highlands', categoryId: 'ca-phe' }),
    ];
    const codes: (string | null)[] = [];
    for (let w = '2026-11-23'; w <= '2027-01-25'; w = addDays(w, 7)) codes.push(weekFinding(txs, DEFAULT_CATEGORIES, w, START)?.code ?? null);
    expect(codes.filter(Boolean).length).toBeGreaterThan(3);
    codes.forEach((c, i) => {
      if (c) expect(codes.slice(Math.max(0, i - FINDING_GAP_WEEKS), i)).not.toContain(c);
    });
  });

  it('chưa có gì đáng nói thì null', () => {
    const flat = each(START, '2026-11-29', () => 100_000);
    expect(weekFinding(flat, DEFAULT_CATEGORIES, '2026-11-23', START)).toBeNull();
    expect(weekFinding([], DEFAULT_CATEGORIES, '2026-11-23', START)).toBeNull();
  });
});
