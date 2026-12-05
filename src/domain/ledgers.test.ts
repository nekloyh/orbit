import { describe, expect, it } from 'vitest';
import { monthTotals } from './budget';
import { diffDays } from './dates';
import {
  addLinked,
  debtNetTotals,
  debtNetTotalsFrom,
  debtStatuses,
  debtStatusesFrom,
  debtTotals,
  emptyLinkedSums,
  goalBalance,
  goalBalanceFrom,
  goalStatuses,
  goalStatusesFrom,
  linkedDelta,
  linkedSumsOf,
  openDebts,
  personKey,
} from './ledgers';
import { tx } from './testing';
import { type Debt, type Goal, TX_KINDS, type Transaction } from './types';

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

/**
 * Bản cũ (trước v0.15), chép nguyên văn làm chuẩn so: số dư quỹ và khoản vay tính thẳng từ giao dịch. Bản mới đi qua
 * linkedDelta / LinkedSums; mọi con số người dùng thấy phải bằng đúng bản cũ.
 */
const old = {
  debtStatuses(debts: Debt[], txs: Transaction[], today: string) {
    const principal = new Map<string, number>();
    const paid = new Map<string, number>();
    for (const t of txs) {
      if (!t.debtId) continue;
      if (t.kind === 'lend' || t.kind === 'borrow') principal.set(t.debtId, (principal.get(t.debtId) ?? 0) + t.amount);
      else if (t.kind === 'repay' || t.kind === 'collect') paid.set(t.debtId, (paid.get(t.debtId) ?? 0) + t.amount);
    }
    return debts.map((debt) => {
      const p = principal.get(debt.id) ?? 0;
      const d = paid.get(debt.id) ?? 0;
      const remaining = Math.max(0, p - d);
      const late = debt.dueDate && remaining > 0 ? diffDays(today, debt.dueDate) : 0;
      return { debt, principal: p, paid: d, remaining, overdueDays: late > 0 ? late : null };
    });
  },
  debtNetTotals(debts: Debt[], txs: Transaction[], today: string) {
    const statuses = old.debtStatuses(debts, txs, today);
    const totals = debtTotals(statuses.filter((s) => !s.debt.split));
    const net = new Map<string, number>();
    for (const s of statuses) {
      if (!s.debt.split) continue;
      const key = personKey(s.debt.person);
      net.set(key, (net.get(key) ?? 0) + (s.debt.direction === 'lent' ? 1 : -1) * (s.principal - s.paid));
    }
    for (const v of net.values()) {
      if (v > 0) totals.lent += v;
      else totals.borrowed -= v;
    }
    return totals;
  },
  goalBalance(goalId: string, txs: Transaction[]) {
    let sum = 0;
    for (const t of txs) {
      if (t.goalId !== goalId) continue;
      if (t.kind === 'save') sum += t.amount;
      else if (t.kind === 'expense') sum -= t.amount;
    }
    return sum;
  },
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

describe('LinkedSums: số dư quỹ và khoản vay bằng đúng bản cũ tính từ giao dịch (test vi sai)', () => {
  const GOALS: Goal[] = ['g1', 'g2', 'g3'].map((id, i) => ({ id, name: id, target: [0, 5_000_000, 1_000_000][i]!, archived: false, createdAt: i }));
  const DEBT_IDS = ['d1', 'd2', 'd3', 'd4', 'd5'];

  function world(seed: number) {
    const r = mulberry32(seed);
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
    const debts: Debt[] = DEBT_IDS.map((id, i) => ({
      id,
      person: pick(['Minh', 'minh ', 'Lan', 'Mình']),
      direction: r() < 0.5 ? 'lent' : 'borrowed',
      note: '',
      createdAt: i,
      ...(r() < 0.5 ? { dueDate: `2026-${String(1 + Math.floor(r() * 12)).padStart(2, '0')}-15` } : {}),
      ...(r() < 0.5 ? { split: true } : {}),
    }));
    const txs: Transaction[] = Array.from({ length: Math.floor(r() * 120) }, (_, i) => {
      const t = tx({ id: `x${i}`, kind: pick(TX_KINDS), amount: 1_000 * (1 + Math.floor(r() * 3_000)), date: '2026-06-01' });
      // Cả liên kết lệch loại (góp quỹ gắn khoản vay, chi gắn cả hai), id rỗng và id không còn tồn tại.
      if (r() < 0.5) t.goalId = pick(['g1', 'g2', 'g3', 'g-mat', '']);
      if (r() < 0.5) t.debtId = pick([...DEBT_IDS, 'd-mat', '']);
      return t;
    });
    return { debts, txs };
  }

  it.each(Array.from({ length: 40 }, (_, i) => i + 1))('hạt giống %i', (seed) => {
    const { debts, txs } = world(seed);
    const sums = linkedSumsOf(txs);
    for (const today of ['2026-01-01', '2026-07-20', '2027-03-01']) {
      const want = old.debtStatuses(debts, txs, today);
      expect(debtStatuses(debts, txs, today)).toEqual(want);
      expect(debtStatusesFrom(debts, sums, today)).toEqual(want);
      expect(debtNetTotals(debts, txs, today)).toEqual(old.debtNetTotals(debts, txs, today));
      expect(debtNetTotalsFrom(debts, sums, today)).toEqual(old.debtNetTotals(debts, txs, today));
    }
    for (const g of GOALS) {
      expect(goalBalance(g.id, txs)).toBe(old.goalBalance(g.id, txs));
      expect(goalBalanceFrom(sums, g.id)).toBe(old.goalBalance(g.id, txs));
    }
    const want = GOALS.map((goal) => {
      const balance = old.goalBalance(goal.id, txs);
      return { goal, balance, ratio: goal.target > 0 ? balance / goal.target : 0 };
    });
    expect(goalStatuses(GOALS, txs)).toEqual(want);
    expect(goalStatusesFrom(GOALS, sums)).toEqual(want);
  });

  it('cộng dồn từng giao dịch rồi trừ ngược (như middleware khi sửa, xóa) ra đúng số của phần còn lại', () => {
    const { debts, txs } = world(99);
    const sums = emptyLinkedSums();
    for (const t of txs) addLinked(sums, t, 1);
    for (const t of txs.filter((_, i) => i % 3 === 0)) addLinked(sums, t, -1);
    const rest = txs.filter((_, i) => i % 3 !== 0);
    for (const g of GOALS) expect(goalBalanceFrom(sums, g.id)).toBe(old.goalBalance(g.id, rest));
    expect(debtStatusesFrom(debts, sums, '2026-07-01')).toEqual(old.debtStatuses(debts, rest, '2026-07-01'));
    expect(debtNetTotalsFrom(debts, sums, '2026-07-01')).toEqual(old.debtNetTotals(debts, rest, '2026-07-01'));
  });

  it('linkedDelta: chỉ save/expense gắn quỹ và lend/borrow/repay/collect gắn khoản vay mới góp; một khoản gắn cả hai góp cả hai', () => {
    const d = '2026-01-01';
    expect(linkedDelta(tx({ kind: 'save', amount: 5, date: d, goalId: 'g' }))).toEqual([{ part: 'goal', id: 'g', amount: 5 }]);
    expect(linkedDelta(tx({ kind: 'expense', amount: 5, date: d, goalId: 'g' }))).toEqual([{ part: 'goal', id: 'g', amount: -5 }]);
    expect(linkedDelta(tx({ kind: 'income', amount: 5, date: d, goalId: 'g' }))).toEqual([]);
    expect(linkedDelta(tx({ kind: 'borrow', amount: 5, date: d, debtId: 'd' }))).toEqual([{ part: 'principal', id: 'd', amount: 5 }]);
    expect(linkedDelta(tx({ kind: 'collect', amount: 5, date: d, debtId: 'd' }))).toEqual([{ part: 'paid', id: 'd', amount: 5 }]);
    expect(linkedDelta(tx({ kind: 'transfer', amount: 5, date: d, debtId: 'd' }))).toEqual([]);
    expect(linkedDelta(tx({ kind: 'expense', amount: 5, date: d, debtId: '', goalId: '' }))).toEqual([]);
    expect(linkedDelta(tx({ kind: 'expense', amount: 5, date: d, debtId: 'd', goalId: 'g' }))).toEqual([{ part: 'goal', id: 'g', amount: -5 }]);
  });

  it('id trùng tên thuộc tính có sẵn của đối tượng (file sao lưu lạ) vẫn tính đúng', () => {
    const debt: Debt = { id: 'constructor', person: 'A', direction: 'lent', note: '', createdAt: 0 };
    expect(goalBalanceFrom(linkedSumsOf([]), 'toString')).toBe(0);
    expect(debtStatusesFrom([debt], { goals: {}, debts: {} }, '2026-01-01')[0]).toMatchObject({ principal: 0, paid: 0 });
    const txs = [tx({ kind: 'save', amount: 7, date: '2026-01-01', goalId: '__proto__' }), tx({ kind: 'lend', amount: 9, date: '2026-01-01', debtId: 'constructor' })];
    expect(goalBalance('__proto__', txs)).toBe(7);
    expect(debtStatuses([debt], txs, '2026-01-01')[0]).toMatchObject({ principal: 9, paid: 0, remaining: 9 });
  });
});
