import { describe, expect, it } from 'vitest';
import type { DebtStatus } from './ledgers';
import { plan, tx } from './testing';
import { dueTodos } from './todo';
import type { Debt } from './types';

const rent = { id: 'rent', name: 'Tiền nhà', amount: 5_000_000, dueDay: 5, categoryId: 'hoa-don' };
const power = { id: 'power', name: 'Tiền điện', amount: 600_000, dueDay: 20, categoryId: 'hoa-don' };
const dec = plan({ month: '2026-12', expectedIncome: 15_000_000, incomeDay: 1, fixedItems: [rent, power] });

function debt(id: string, dueDate: string | undefined, remaining: number, direction: Debt['direction'] = 'lent'): DebtStatus {
  return { debt: { id, person: id, direction, dueDate, note: '', createdAt: 0 }, principal: remaining, paid: 0, remaining, overdueDays: null };
}

describe('D-58 Cần làm', () => {
  it('thu nhập tới ngày nhận, khoản cố định và khoản vay tới hạn trong 3 ngày, xếp theo ngày', () => {
    const todos = dueTodos(dec, [], [debt('lan', '2026-12-04', 500_000), debt('minh', '2026-12-05', 100_000, 'borrowed')], '2026-12-02');
    expect(todos.map((t) => t.key)).toEqual(['income:2026-12', 'debt:lan', 'bill:2026-12:rent', 'debt:minh']);
    expect(todos[2]).toMatchObject({ type: 'bill', name: 'Tiền nhà', amount: 5_000_000, date: '2026-12-05', fixedItemId: 'rent' });
    expect(todos[3]).toMatchObject({ type: 'debt', direction: 'borrowed', amount: 100_000 });
  });

  it('đã trả, đã nhận, đã trả hết nợ, chưa tới hạn hay không hẹn ngày thì không nhắc', () => {
    const txs = [
      tx({ kind: 'expense', amount: 5_000_000, date: '2026-12-01', fixedItemId: 'rent', categoryId: 'hoa-don' }),
      tx({ kind: 'income', amount: 15_000_000, date: '2026-12-01', incomeMonth: '2026-12' }),
    ];
    const debts = [debt('xong', '2026-12-01', 0), debt('xa', '2026-12-06', 100_000), debt('khong-hen', undefined, 100_000)];
    expect(dueTodos(dec, txs, debts, '2026-12-02')).toEqual([]);
  });

  it('thu nhập chưa tới ngày nhận thì chưa nhắc; ngày nhận trước ngày bắt đầu dùng thì không nhắc', () => {
    const later = { ...dec, incomeDay: 10, fixedItems: [] };
    expect(dueTodos(later, [], [], '2026-12-09')).toEqual([]);
    expect(dueTodos(later, [], [], '2026-12-10').map((t) => t.type)).toEqual(['income']);
    expect(dueTodos(dec, [], [], '2026-12-02', '2026-12-02').filter((t) => t.type === 'income')).toEqual([]);
  });

  it('khoản cố định có hạn trước ngày bắt đầu dùng thì không nhắc; đúng ngày bắt đầu vẫn nhắc', () => {
    expect(dueTodos(dec, [], [], '2026-12-10', '2026-12-10').filter((t) => t.type === 'bill')).toEqual([]);
    expect(dueTodos(dec, [], [], '2026-12-05', '2026-12-05').map((t) => t.key)).toContain('bill:2026-12:rent');
  });

  it('quyết định 1: khoản cố định trả một phần vẫn nhắc với số còn lại; "Đủ rồi" thì thôi nhắc', () => {
    const part = [tx({ kind: 'expense', amount: 1_000_000, date: '2026-12-01', fixedItemId: 'rent', categoryId: 'hoa-don' })];
    const bill = dueTodos(dec, part, [], '2026-12-04').find((t) => t.type === 'bill');
    expect(bill).toMatchObject({ key: 'bill:2026-12:rent', amount: 4_000_000, paid: 1_000_000 });
    expect(dueTodos({ ...dec, settledFixedIds: ['rent'] }, part, [], '2026-12-04').filter((t) => t.type === 'bill')).toEqual([]);
  });

  it('khoản cố định quá hạn vẫn nhắc; không có kế hoạch thì chỉ còn khoản vay', () => {
    expect(dueTodos(dec, [], [], '2026-12-25').map((t) => t.key)).toEqual(['income:2026-12', 'bill:2026-12:rent', 'bill:2026-12:power']);
    expect(dueTodos(null, [], [debt('lan', '2026-11-30', 50_000)], '2026-12-02').map((t) => t.key)).toEqual(['debt:lan']);
  });
});
