import { describe, expect, it } from 'vitest';
import { advanceRecurring, detectMonthly, dueOccurrences, nextOccurrence } from './recurring';
import { tx } from './testing';
import type { Recurring } from './types';

const rec = (partial: Partial<Recurring>): Recurring => ({
  id: 'r1',
  template: { kind: 'expense', amount: 260_000, categoryId: 'giai-tri', note: 'Netflix' },
  rule: 'monthly',
  nextDate: '2026-12-15',
  active: true,
  ...partial,
});

describe('F-60 định kỳ', () => {
  it('hằng tháng giữ mốc ngày 31 qua tháng ngắn', () => {
    expect(nextOccurrence('monthly', '2027-01-31', 31)).toBe('2027-02-28');
    expect(nextOccurrence('monthly', '2027-02-28', 31)).toBe('2027-03-31');
  });

  it('hằng năm với 29/02', () => {
    expect(nextOccurrence('yearly', '2028-02-29', 29)).toBe('2029-02-28');
    expect(nextOccurrence('yearly', '2031-02-28', 29)).toBe('2032-02-29');
  });

  it('ngày, tuần', () => {
    expect(nextOccurrence('daily', '2026-12-31')).toBe('2027-01-01');
    expect(nextOccurrence('weekly', '2026-12-28')).toBe('2027-01-04');
  });

  it('nhiều ngày không mở app: mỗi lần đến hạn được liệt kê đúng một lần', () => {
    const daily = rec({ rule: 'daily', nextDate: '2026-12-01' });
    expect(dueOccurrences(daily, '2026-12-04')).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
    const after = advanceRecurring(daily, '2026-12-01');
    expect(dueOccurrences(after, '2026-12-04')).toEqual(['2026-12-02', '2026-12-03', '2026-12-04']);
  });

  it('chưa đến hạn hoặc đã tắt thì không hỏi', () => {
    expect(dueOccurrences(rec({}), '2026-12-14')).toEqual([]);
    expect(dueOccurrences(rec({ active: false }), '2026-12-20')).toEqual([]);
  });
});

describe('F-61 phát hiện khoản hằng tháng', () => {
  const prev = tx({ amount: 260_000, date: '2026-11-15', note: 'Netflix' });

  it('cùng ghi chú và số tiền, cách ~30 ngày → đề xuất', () => {
    const now = tx({ amount: 260_000, date: '2026-12-15', note: 'netflix' });
    expect(detectMonthly(now, [prev, now], [])?.id).toBe(prev.id);
  });

  it('cách quá gần, khác số tiền, không ghi chú, đã có định kỳ → không đề xuất', () => {
    expect(detectMonthly(tx({ amount: 260_000, date: '2026-11-30', note: 'Netflix' }), [prev], [])).toBeNull();
    expect(detectMonthly(tx({ amount: 270_000, date: '2026-12-15', note: 'Netflix' }), [prev], [])).toBeNull();
    expect(detectMonthly(tx({ amount: 260_000, date: '2026-12-15', note: '' }), [prev], [])).toBeNull();
    expect(detectMonthly(tx({ amount: 260_000, date: '2026-12-15', note: 'Netflix' }), [prev], [rec({})])).toBeNull();
  });
});
