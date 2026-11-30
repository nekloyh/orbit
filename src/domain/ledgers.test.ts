import { describe, expect, it } from 'vitest';
import { monthTotals } from './budget';
import { debtStatuses, debtTotals, goalBalance, openDebts } from './ledgers';
import { tx } from './testing';
import type { Debt } from './types';

const minh: Debt = { id: 'd1', person: 'Minh', direction: 'lent', dueDate: '2026-12-10', note: '', createdAt: 1 };
const lan: Debt = { id: 'd2', person: 'Lan', direction: 'borrowed', note: '', createdAt: 2 };

describe('F-64 vay nợ', () => {
  const txs = [
    tx({ kind: 'lend', amount: 500_000, date: '2026-12-01', debtId: 'd1' }),
    tx({ kind: 'collect', amount: 200_000, date: '2026-12-05', debtId: 'd1' }),
    tx({ kind: 'borrow', amount: 1_000_000, date: '2026-12-02', debtId: 'd2' }),
    tx({ kind: 'repay', amount: 1_000_000, date: '2026-12-08', debtId: 'd2' }),
  ];

  it('trả từng phần cập nhật đúng số còn lại; quá hạn tính theo ngày hẹn', () => {
    const [a, b] = debtStatuses([minh, lan], txs, '2026-12-13');
    expect(a).toMatchObject({ principal: 500_000, paid: 200_000, remaining: 300_000, overdueDays: 3 });
    expect(b).toMatchObject({ principal: 1_000_000, paid: 1_000_000, remaining: 0, overdueDays: null });
  });

  it('danh sách đang mở và tổng', () => {
    const statuses = debtStatuses([minh, lan], txs, '2026-12-09');
    expect(openDebts(statuses).map((s) => s.debt.id)).toEqual(['d1']);
    expect(debtTotals(statuses)).toEqual({ lent: 300_000, borrowed: 0 });
  });

  it('không lọt vào tổng thu/chi', () => {
    expect(monthTotals(txs, '2026-12')).toEqual({ income: 0, expense: 0, byCategory: {} });
  });
});

describe('F-65 quỹ', () => {
  it('số dư = góp − chi từ quỹ', () => {
    const txs = [
      tx({ kind: 'save', amount: 2_000_000, date: '2026-12-01', goalId: 'tet' }),
      tx({ kind: 'save', amount: 1_000_000, date: '2026-12-15', goalId: 'tet' }),
      tx({ amount: 400_000, date: '2026-12-20', goalId: 'tet' }),
      tx({ kind: 'save', amount: 999_000, date: '2026-12-15', goalId: 'other' }),
    ];
    expect(goalBalance('tet', txs)).toBe(2_600_000);
  });
});
