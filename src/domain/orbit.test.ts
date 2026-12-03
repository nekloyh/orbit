import { describe, expect, it } from 'vitest';
import { computeBudget } from './budget';
import { orbitPath, orbitPoint, paceOf, paceWords } from './orbit';
import { plan, tx } from './testing';

/** Kế hoạch mẫu: thu 6,2tr, không khoản cố định, không tiết kiệm → để tiêu 6,2tr (200k/ngày trong tháng 12). */
const P = plan({ month: '2026-12', expectedIncome: 6_200_000 });

describe('Vòng nhịp tiêu (D-64)', () => {
  it('ổn khi phần đã tiêu không vượt phần tháng đã qua; nhanh khi vượt; vượt khi quá tiền để tiêu', () => {
    const today = '2026-12-12'; // 12/31 tháng đã qua ≈ 39%
    const on = paceOf(computeBudget(P, [tx({ amount: 2_000_000, date: '2026-12-10' })], today), today)!;
    expect(on.state).toBe('on');
    expect(on.elapsed).toBeCloseTo(12 / 31);
    expect(on.spent).toBeCloseTo(2 / 6.2);
    const fast = paceOf(computeBudget(P, [tx({ amount: 3_200_000, date: '2026-12-10' })], today), today)!;
    expect(fast.state).toBe('fast');
    const over = paceOf(computeBudget(P, [tx({ amount: 6_500_000, date: '2026-12-10' })], today), today)!;
    expect(over.state).toBe('over');
  });

  it('câu khi chạm: hai từ thương hiệu, luôn kèm số', () => {
    const today = '2026-12-12';
    const b1 = computeBudget(P, [tx({ amount: 2_000_000, date: '2026-12-10' })], today);
    expect(paceWords(paceOf(b1, today)!, b1)).toEqual({ title: 'Đúng quỹ đạo', text: 'Đã tiêu 32% khi tháng qua 39%.' });
    const b2 = computeBudget(P, [tx({ amount: 3_200_000, date: '2026-12-10' })], today);
    const w2 = paceWords(paceOf(b2, today)!, b2);
    expect(w2.title).toBe('Lệch quỹ đạo');
    expect(w2.text).toBe('Đã tiêu 52% khi tháng mới qua 39%.');
    const b3 = computeBudget(P, [tx({ amount: 6_500_000, date: '2026-12-10' })], today);
    expect(paceWords(paceOf(b3, today)!, b3)).toEqual({ title: 'Lệch quỹ đạo', text: 'Đã tiêu 105% tiền để tiêu, vượt 300k.' });
  });

  it('trạng thái theo đúng số phần trăm hiện ra; đã vượt thì không ghi 100%', () => {
    const today = '2026-12-10'; // 10/31 ≈ 32,26%
    const b = computeBudget(P, [tx({ amount: 2_002_000, date: '2026-12-09' })], today); // 32,29%: cùng làm tròn thành 32%
    const p = paceOf(b, today)!;
    expect(p.state).toBe('on');
    expect(paceWords(p, b).text).toBe('Đã tiêu 32% khi tháng qua 32%.');
    const b2 = computeBudget(P, [tx({ amount: 6_201_000, date: '2026-12-09' })], today);
    expect(paceWords(paceOf(b2, today)!, b2).text).toBe('Đã tiêu 101% tiền để tiêu, vượt 1k.');
  });

  it('tháng đã qua: vòng tính cả tháng; chưa có tiền để tiêu thì không có vòng', () => {
    const b = computeBudget(P, [tx({ amount: 5_000_000, date: '2026-12-10' })], '2027-01-03');
    const p = paceOf(b, '2027-01-03')!;
    expect(p).toMatchObject({ elapsed: 1, past: true, state: 'on' });
    expect(paceWords(p, b).text).toBe('Cả tháng đã tiêu 81% tiền để tiêu.');
    expect(paceOf(computeBudget(plan({ month: '2026-12', expectedIncome: 0 }), [], '2026-12-12'), '2026-12-12')).toBeNull();
  });

  it('hình vòng: t = 0 ở mép trái, nửa vòng ở mép phải, cả vòng khép kín', () => {
    const [x0, y0] = orbitPoint(0);
    const [x5, y5] = orbitPoint(0.5);
    expect(x0).toBeLessThan(10);
    expect(x5).toBeGreaterThan(74);
    expect(x0 + x5).toBeCloseTo(84); // đối xứng qua tâm 42
    expect(y0 + y5).toBeCloseTo(84);
    // Đi theo chiều kim đồng hồ qua đỉnh: một phần tư vòng nằm trên tâm.
    expect(orbitPoint(0.25)[1]).toBeLessThan(42);
    expect(orbitPath(1).endsWith('Z')).toBe(true);
    expect(orbitPath(0.3).endsWith('Z')).toBe(false);
    expect(orbitPath(0.3).startsWith(`M${x0.toFixed(1)} ${y0.toFixed(1)}`)).toBe(true);
  });
});
