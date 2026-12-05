import { describe, expect, it } from 'vitest';
import { monthTotals } from './budget';
import { dayFlows, dayNet } from './calendar';
import { categoryShares } from './stats';
import { tx } from './testing';
import { activeWallets, balancesFromNets, openingFromActual, setWalletRegistry, usableWallet, walletBalances, walletDelta, walletListOf, walletName, walletNameProblem, walletNet, walletNets } from './wallets';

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

describe('D-59 danh sách ví tùy chỉnh', () => {
  const list = [
    { id: 'cash', name: 'Tiền mặt' },
    { id: 'bank', name: 'Techcombank' },
    { id: 'w-1', name: 'Vietcombank' },
    { id: 'w-2', name: 'MoMo', archived: true },
  ];

  it('chưa sửa gì thì là ba ví có sẵn; tên theo danh sách đang dùng, ví lạ có tên riêng', () => {
    expect(walletListOf(undefined).map((w) => w.id)).toEqual(['cash', 'bank', 'ewallet']);
    setWalletRegistry(list);
    expect(walletName('bank')).toBe('Techcombank');
    expect(walletName('w-2')).toBe('MoMo'); // đã ẩn vẫn giữ tên cho giao dịch cũ
    expect(walletName('w-9')).toBe('Ví đã xóa');
    expect(activeWallets().map((w) => w.id)).toEqual(['cash', 'bank', 'w-1']);
    setWalletRegistry(undefined);
    expect(walletName('bank')).toBe('Ngân hàng');
  });

  it('số dư tính cho cả ví thêm và ví đã ẩn, vẫn có đủ ba ví có sẵn', () => {
    const txs = [tx({ kind: 'income', amount: 1_000_000, date: '2026-12-01', walletId: 'w-1' }), tx({ kind: 'expense', amount: 50_000, date: '2026-12-01', walletId: 'w-2' })];
    expect(walletBalances(txs, { 'w-2': 200_000 }, list)).toEqual({ cash: 0, bank: 0, ewallet: 0, 'w-1': 1_000_000, 'w-2': 150_000 });
  });

  it('ví đã ẩn hay không có thì giao dịch mới dùng Tiền mặt', () => {
    expect(usableWallet('w-1', list)).toBe('w-1');
    expect(usableWallet('w-2', list)).toBe('cash');
    expect(usableWallet('w-9', list)).toBe('cash');
    expect(usableWallet(undefined, list)).toBe('cash');
  });

  it('tên ví: không rỗng, không quá dài, không trùng ví chưa ẩn (không phân biệt hoa thường); đổi lại tên chính mình được', () => {
    expect(walletNameProblem('  ', list)).toBe('Chưa đặt tên ví');
    expect(walletNameProblem('x'.repeat(25), list)).toMatch(/tối đa/);
    expect(walletNameProblem('techcombank', list)).toBe('Đã có ví tên này');
    expect(walletNameProblem('Techcombank', list, 'bank')).toBeNull();
    expect(walletNameProblem('MoMo', list)).toBeNull(); // trùng ví đã ẩn thì được
  });
});

describe('balancesFromNets (v0.15): số dư từ tổng thay đổi cộng sẵn', () => {
  it('cho đúng kết quả của walletBalances với mọi loại giao dịch, ví lạ, số dư đầu và danh sách ví tự đặt', () => {
    const list = [{ id: 'cash', name: 'Tiền mặt' }, { id: 'tcb', name: 'Techcombank' }, { id: 'old', name: 'Ví cũ', archived: true }];
    const txs = [
      tx({ kind: 'income', amount: 10_000_000, date: '2026-12-01', walletId: 'bank' }),
      tx({ kind: 'expense', amount: 45_000, date: '2026-12-01', walletId: 'tcb' }),
      tx({ kind: 'transfer', amount: 300_000, date: '2026-12-02', walletId: 'bank', toWalletId: 'momo', categoryId: null }),
      tx({ kind: 'transfer', amount: 1_000, date: '2026-12-02', walletId: 'cash', toWalletId: 'cash', categoryId: null }),
      tx({ kind: 'save', amount: 1_000_000, date: '2026-12-02', walletId: 'bank', goalId: 'tet' }),
      tx({ kind: 'lend', amount: 300_000, date: '2026-12-03', walletId: 'old', debtId: 'd1' }),
      tx({ kind: 'repay', amount: 200_000, date: '2026-12-05', walletId: 'ewallet', debtId: 'd2' }),
      tx({ kind: 'refund', amount: 5_000, date: '2026-12-05', walletId: 'ghost' }),
      tx({ kind: 'expense', amount: 5_000, date: '2026-12-06', walletId: 'ghost' }),
    ];
    const opening = { cash: 1_000_000, tcb: 50_000, lost: 7 };
    for (const [o, l] of [[undefined, undefined], [opening, undefined], [opening, list], [{}, list]] as const) {
      expect(balancesFromNets(walletNets(txs), o, l)).toEqual(walletBalances(txs, o, l));
    }
    expect(balancesFromNets({})).toEqual(walletBalances([]));
  });
});
