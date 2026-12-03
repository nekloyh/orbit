import { describe, expect, it } from 'vitest';
import { roundDue, roundSentence, roundSummary } from './round';
import { plan, tx } from './testing';

const rent = { id: 'rent', name: 'Tiền nhà', amount: 2_000_000, dueDay: 5, categoryId: 'hoa-don' };
// Tiền để tiêu tháng 11 = 6,2tr − 2tr = 4,2tr.
const nov = plan({ month: '2026-11', expectedIncome: 6_200_000, fixedItems: [rent], savingTarget: 0 });
const TODAY = '2026-12-01';

describe('D-67 Hết vòng: tóm tắt tháng vừa hết', () => {
  const txs = [
    tx({ amount: 2_000_000, date: '2026-11-05', fixedItemId: 'rent' }), // khoản cố định: không tính vào tiền để tiêu
    tx({ amount: 420_000, date: '2026-11-16' }),
    tx({ amount: 100_000, date: '2026-11-16', goalId: 'g1' }), // chi từ quỹ: không tính
    tx({ amount: 3_140_000, date: '2026-11-20' }),
    tx({ kind: 'refund', amount: 40_000, date: '2026-11-20' }),
    tx({ kind: 'income', amount: 6_200_000, date: '2026-11-05' }),
    tx({ amount: 999_000, date: '2026-12-01' }), // tháng khác: bỏ
  ];
  const r = roundSummary(nov, txs, TODAY)!;

  it('đã tiêu, còn dư, phần vòng đã đi theo tiền để tiêu', () => {
    expect(r.flexMonth).toBe(4_200_000);
    expect(r.flexSpent).toBe(3_520_000);
    expect(r.left).toBe(680_000);
    expect(r.spent).toBeCloseTo(3_520_000 / 4_200_000);
  });

  it('ngày tiêu nhiều nhất theo phần linh hoạt; ngày không chi đếm cả ngày chỉ có thu', () => {
    expect(r.topDay).toEqual({ date: '2026-11-20', amount: 3_100_000 });
    // 30 ngày, có chi ở 05, 16, 20.
    expect(r.zeroDays).toBe(27);
  });

  it('ngày không chi chỉ tính từ ngày bắt đầu dùng Orbit (ngày trước đó chưa ghi, không phải không chi)', () => {
    // Bắt đầu 16/11: từ 16 tới 30 là 15 ngày, có chi ngày 16 và 20.
    expect(roundSummary(nov, txs, TODAY, '2026-11-16')!.zeroDays).toBe(13);
    // Cài ngày 28/11 và ghi chi cả ba ngày cuối tháng: không có ngày không chi.
    const late = [28, 29, 30].map((d) => tx({ amount: 50_000, date: `2026-11-${d}` }));
    expect(roundSummary(nov, late, TODAY, '2026-11-28')!.zeroDays).toBe(0);
    // Bắt đầu sau tháng đó: 0.
    expect(roundSummary(nov, [], TODAY, '2026-12-01')!.zeroDays).toBe(0);
  });

  it('câu đi kèm luôn có số', () => {
    expect(roundSentence(r)).toBe('Tháng 11 dư 680.000 ₫.');
    expect(roundSentence({ ...r, left: -120_000 })).toBe('Tháng 11 vượt 120.000 ₫.');
    expect(roundSentence({ ...r, left: 0 })).toBe('Tháng 11 tiêu vừa đủ tiền để tiêu.');
  });

  it('không có tiền để tiêu thì không có vòng', () => {
    expect(roundSummary(plan({ month: '2026-11', expectedIncome: 1_000_000, fixedItems: [rent] }), [], TODAY)).toBeNull();
  });

  it('tháng không tiêu gì: không có ngày tiêu nhiều nhất', () => {
    const empty = roundSummary(nov, [], TODAY)!;
    expect(empty.topDay).toBeNull();
    expect(empty.zeroDays).toBe(30);
    expect(empty.left).toBe(4_200_000);
  });
});

describe('D-67 khi nào hiện Hết vòng', () => {
  it('tháng trước có kế hoạch và chưa xem', () => {
    expect(roundDue(TODAY, undefined, nov)).toBe('2026-11');
    expect(roundDue('2026-12-18', '2026-10', nov)).toBe('2026-11');
  });
  it('đã xem, hoặc tháng trước không có kế hoạch', () => {
    expect(roundDue(TODAY, '2026-11', nov)).toBeNull();
    expect(roundDue(TODAY, undefined, null)).toBeNull();
    expect(roundDue(TODAY, undefined, undefined)).toBeNull();
    expect(roundDue(TODAY, undefined, { ...nov, month: '2026-10' })).toBeNull();
  });
  it('qua năm mới', () => {
    expect(roundDue('2027-01-02', '2026-11', { ...nov, month: '2026-12' })).toBe('2026-12');
  });
});
