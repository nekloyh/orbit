import { describe, expect, it } from 'vitest';
import { lookBack, weekRangeLabel } from './lookBack';
import { weekCompare, weeklyReview } from './summary';
import { plan, tx } from './testing';

// Hôm nay thứ Ba 1/12/2026: tuần trước là 23–29/11, tháng trước là tháng 11.
const TODAY = '2026-12-01';
// Kế hoạch tháng 11: 6tr tiền để tiêu → 1,4tr cho 7 ngày.
const nov = plan({ month: '2026-11', expectedIncome: 6_000_000 });

describe('v0.16.3: mục "Nhìn lại" ở Thống kê', () => {
  it('tuần trước: khoảng ngày và kết luận so với kế hoạch, đúng như trang Tuần (weeklyReview, weekCompare)', () => {
    const over = [tx({ amount: 1_500_000, date: '2026-11-24' })];
    const r = lookBack(TODAY, '2026-11-20', over, [nov]);
    expect(r.week).toEqual({ weekStart: '2026-11-23', range: '23–29/11', verdict: 'vượt kế hoạch' });
    expect(weekCompare(weeklyReview('2026-11-23', over, [], [nov], '2026-11-20'))).toMatchObject({ by: 'plan', over: true });
    // Chi đúng bằng kế hoạch 7 ngày vẫn là trong kế hoạch, như trang Tuần.
    expect(lookBack(TODAY, '2026-11-20', [tx({ amount: 1_400_000, date: '2026-11-24' })], [nov]).week?.verdict).toBe('trong kế hoạch');
  });

  it('tháng trước: "Tổng kết tháng N"', () => {
    expect(lookBack(TODAY, '2026-11-20', [], [nov]).month).toEqual({ month: '2026-11', title: 'Tổng kết tháng 11' });
    expect(lookBack('2027-01-05', '2026-11-20', [], []).month).toEqual({ month: '2026-12', title: 'Tổng kết tháng 12' });
  });

  it('trang Tuần không so với kế hoạch (không có kế hoạch, hoặc đủ 3 tuần lịch sử) thì chỉ có khoảng ngày', () => {
    expect(lookBack(TODAY, '2026-11-20', [tx({ amount: 1_500_000, date: '2026-11-24' })], []).week?.verdict).toBeNull();
    expect(lookBack(TODAY, '2026-10-01', [tx({ amount: 1_500_000, date: '2026-11-24' })], [nov]).week).toEqual({
      weekStart: '2026-11-23',
      range: '23–29/11',
      verdict: null,
    });
  });

  it('bắt đầu dùng sau tuần trước hay sau tháng trước thì không có hàng đó', () => {
    // Bắt đầu 30/11: tuần 23–29/11 chưa dùng app, tháng 11 có một ngày.
    expect(lookBack(TODAY, '2026-11-30', [], [nov])).toEqual({ week: null, month: { month: '2026-11', title: 'Tổng kết tháng 11' } });
    expect(lookBack(TODAY, '2026-12-01', [], [nov])).toEqual({ week: null, month: null });
    // Bắt đầu đúng Chủ nhật cuối tuần trước: có hàng tuần.
    expect(lookBack(TODAY, '2026-11-29', [], []).week?.weekStart).toBe('2026-11-23');
  });

  it('Chủ nhật vẫn là tuần trước (không phải tuần đang chạy); tuần vắt hai tháng ghi đủ hai tháng', () => {
    expect(lookBack('2026-12-06', '2026-11-01', [], []).week?.weekStart).toBe('2026-11-23');
    expect(lookBack('2026-12-08', '2026-11-01', [], []).week?.range).toBe('30/11–6/12');
    expect(weekRangeLabel('2026-12-07')).toBe('7–13/12');
  });
});
