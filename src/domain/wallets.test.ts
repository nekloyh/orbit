import { describe, expect, it } from 'vitest';
import { monthTotals } from './budget';
import { dayFlows, dayNet } from './calendar';
import { categoryShares } from './stats';
import { tx } from './testing';
import { openingFromActual, walletBalances, walletDelta, walletName, walletNet } from './wallets';

describe('B-02 số dư theo ví (SPEC-v0.2 §4)', () => {
  const txs = [
    tx({ kind: 'income', amount: 10_000_000, date: '2026-12-01', walletId: 'bank' }),
    tx({ kind: 'expense', amount: 45_000, date: '2026-12-01', walletId: 'cash' }),
    tx({ kind: 'refund', amount: 5_000, date: '2026-12-02', walletId: 'cash' }),
    tx({ kind: 'save', amount: 1_000_000, date: '2026-12-02', walletId: 'bank', goalId: 'tet' }),
    tx({ kind: 'expense', amount: 200_000, date: '2026-12-03', walletId: 'bank', goalId: 'tet' }),
    tx({ kind: 'lend', amount: 300_000, date: '2026-12-03', walletId: 'cash', debtId: 'd1' }),
    tx({ kind: 'collect', amount: 100_000, date: '2026-12-04', walletId: 'cash', debtId: 'd1' }),
    tx({ kind: 'borrow', amount: 500_000, date: '2026-12-04', walletId: 'ewallet', debtId: 'd2' }),
    tx({ kind: 'repay', amount: 200_000, date: '2026-12-05', walletId: 'ewallet', debtId: 'd2' }),
  ];

  it('thu, hoàn tiền, đi vay, thu nợ cộng; chi, cho vay, trả nợ trừ; góp quỹ không đổi', () => {
    expect(walletBalances(txs)).toEqual({ cash: -240_000, bank: 9_800_000, ewallet: 300_000 });
  });

  it('cộng số dư đầu của từng ví', () => {
    expect(walletBalances(txs, { cash: 1_000_000, bank: 0 })).toEqual({ cash: 760_000, bank: 9_800_000, ewallet: 300_000 });
  });

  it('chi từ quỹ vẫn trừ ví (tiền quỹ nằm trong ví)', () => {
    expect(walletDelta(txs[4]!)).toEqual([['bank', -200_000]]);
  });

  it('ví chưa có giao dịch vẫn có mặt với số dư 0', () => {
    expect(walletBalances([])).toEqual({ cash: 0, bank: 0, ewallet: 0 });
  });

  it('ví lạ từ file sao lưu vẫn được tính, không làm mất tiền', () => {
    const b = walletBalances([tx({ kind: 'income', amount: 1_000, date: '2026-12-01', walletId: 'momo' })]);
    expect(b.momo).toBe(1_000);
  });
});

describe('B-03 chuyển tiền giữa ví', () => {
  const move = tx({ kind: 'transfer', amount: 2_000_000, date: '2026-12-05', walletId: 'bank', toWalletId: 'cash', categoryId: null });

  it('trừ ví đi, cộng ví đến đúng số tiền; tổng mọi ví không đổi', () => {
    expect(walletDelta(move)).toEqual([
      ['bank', -2_000_000],
      ['cash', 2_000_000],
    ]);
    const b = walletBalances([move], { bank: 5_000_000 });
    expect(b).toEqual({ cash: 2_000_000, bank: 3_000_000, ewallet: 0 });
    expect(Object.values(b).reduce((s, v) => s + v, 0)).toBe(5_000_000);
  });

  it('thiếu ví đến hoặc chuyển vào chính nó thì không đổi số dư', () => {
    expect(walletDelta({ ...move, toWalletId: undefined })).toEqual([]);
    expect(walletDelta({ ...move, toWalletId: 'bank' })).toEqual([]);
  });

  it('không tính vào thu, chi, lịch nhiệt, thống kê', () => {
    const spend = tx({ kind: 'expense', amount: 50_000, date: '2026-12-05' });
    expect(monthTotals([move, spend], '2026-12')).toEqual({ income: 0, expense: 50_000, byCategory: { 'an-uong': 50_000 } });
    expect(dayNet([move, spend], '2026-12-05')).toBe(-50_000);
    expect(dayFlows([move]).size).toBe(0);
    expect(categoryShares([move], '2026-12', 'expense')).toEqual([]);
  });

  it('tên hai đầu', () => {
    expect(`${walletName(move.walletId)} → ${walletName(move.toWalletId)}`).toBe('Ngân hàng → Tiền mặt');
  });
});

describe('Sửa số dư theo số thực có', () => {
  it('số dư đầu = số thực có − tổng thay đổi của ví', () => {
    const txs = [tx({ kind: 'expense', amount: 45_000, date: '2026-12-01', walletId: 'cash' })];
    expect(walletNet(txs, 'cash')).toBe(-45_000);
    const opening = openingFromActual(txs, 'cash', 500_000);
    expect(opening).toBe(545_000);
    expect(walletBalances(txs, { cash: opening }).cash).toBe(500_000);
  });
});
