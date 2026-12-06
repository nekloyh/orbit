import { describe, expect, it } from 'vitest';
import { canDuplicate, deleteScopeOf, isDebtPrincipal, mayDeleteMore } from './txLinks';
import type { Debt, Transaction } from './types';

const base: Transaction = { id: 't', kind: 'expense', amount: 10_000, categoryId: 'an-uong', walletId: 'cash', note: '', date: '2026-12-01', createdAt: 1, updatedAt: 1 };
const tx = (patch: Partial<Transaction>): Transaction => ({ ...base, ...patch });
const debt: Debt = { id: 'd', person: 'Hoàng', direction: 'lent', note: '', createdAt: 1 };

describe('v0.16.3 giao dịch gắn khoản vay, lần chia', () => {
  it('F-42: khoản gắn khoản vay hay lần chia không nhân bản được', () => {
    expect(canDuplicate(base)).toBe(true);
    expect(canDuplicate(tx({ kind: 'transfer', toWalletId: 'bank', categoryId: null }))).toBe(true);
    expect(canDuplicate(tx({ kind: 'lend', debtId: 'd', categoryId: null }))).toBe(false);
    expect(canDuplicate(tx({ kind: 'collect', debtId: 'd', categoryId: null }))).toBe(false);
    expect(canDuplicate(tx({ splitId: 's' }))).toBe(false);
  });

  it('khoản gốc duy nhất của khoản vay thường: xóa cả khoản vay', () => {
    const root = tx({ id: 'r', kind: 'lend', debtId: 'd', categoryId: null });
    const pay = tx({ id: 'p', kind: 'collect', debtId: 'd', categoryId: null });
    expect(isDebtPrincipal(root)).toBe(true);
    expect(deleteScopeOf(root, debt, [root, pay])).toBe('debt');
    expect(deleteScopeOf(pay, debt, [root, pay])).toBe('one'); // xóa một lần trả: như cũ
    expect(mayDeleteMore(root)).toBe(true);
    expect(mayDeleteMore(pay)).toBe(false);
  });

  it('khoản gốc thừa (nhân bản ở bản cũ), khoản vay đã mất, sổ Chia tiền: chỉ xóa giao dịch đó', () => {
    const a = tx({ id: 'a', kind: 'lend', debtId: 'd', categoryId: null });
    const b = tx({ id: 'b', kind: 'lend', debtId: 'd', categoryId: null });
    expect(deleteScopeOf(b, debt, [a, b])).toBe('one');
    expect(deleteScopeOf(a, undefined, [])).toBe('one');
    // Khoản trả dư được trả lại bằng "cho vay thêm" trên khoản chia tiền (D-46): không phải khoản gốc của khoản vay thường.
    expect(deleteScopeOf(a, { ...debt, split: true }, [a])).toBe('one');
  });

  it('khoản của lần chia: xóa cả lần chia', () => {
    const mine = tx({ splitId: 's' });
    const lent = tx({ kind: 'lend', debtId: 'd', categoryId: null, splitId: 's' });
    expect(deleteScopeOf(mine, undefined, [])).toBe('split');
    expect(deleteScopeOf(lent, { ...debt, split: true }, [lent])).toBe('split');
    expect(mayDeleteMore(mine)).toBe(true);
    expect(mayDeleteMore(base)).toBe(false);
  });
});
