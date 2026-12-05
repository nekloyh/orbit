import 'fake-indexeddb/auto';
import Dexie, { liveQuery } from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { TX_KINDS, type Transaction } from '../domain/types';
import { balancesFromNets, walletBalances, walletListOf, walletNets } from '../domain/wallets';
import { exportBackup, importBackup, parseBackupText } from './backup';
import fixture from './fixtures/backup-v1.json';
import fixtureV2 from './fixtures/backup-v2.json';
import { COUNT_ID, EPOCH_ID, LEDGER_SUMS, type LedgerSum, REV_ID, WALLET_PREFIX, netsFromRows } from './ledgerSums';
import * as repo from './repo';
import { OrbitDB, db } from './schema';

const NOW = new Date('2026-12-10T09:00:00').getTime();

beforeEach(async () => {
  await repo.wipeAllData();
});

/** Bỏ các ví có tổng 0: ledgerSums giữ dòng của ví đã từng bị chạm, walletNets chỉ có ví còn giao dịch. */
function nonZero(nets: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(nets).filter(([, v]) => v !== 0));
}

async function storedNets(d: OrbitDB = db): Promise<Record<string, number>> {
  return netsFromRows(await d.ledgerSums.toArray());
}

async function expectSumsMatch(d: OrbitDB = db, step = ''): Promise<void> {
  const txs = await d.transactions.toArray();
  expect(nonZero(await storedNets(d)), step).toEqual(nonZero(walletNets(txs)));
  expect((await d.ledgerSums.get(COUNT_ID))?.value, `${step}: dòng n`).toBe(txs.length);
}

/** Một kết nối chạy mã v0.14 (schema 4, không có middleware): Dexie mở được cơ sở dữ liệu đã lên version 5. */
async function oldTabWrite(name: string, write: (t: Dexie.Table) => Promise<unknown>): Promise<void> {
  const old = new Dexie(name);
  old.version(4).stores({ transactions: 'id, date, kind, categoryId, fixedItemId, goalId, debtId, recurringId, splitId', settings: 'id' });
  await write(old.table('transactions'));
  old.close();
}

/** PRNG có hạt giống (mulberry32): lỗi tái hiện được. */
function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number) => Math.floor(next() * n);
  const pick = <T,>(xs: readonly T[]): T => xs[int(xs.length)]!;
  return { next, int, pick };
}

const WALLETS = ['cash', 'bank', 'ewallet', 'momo'];

function randomTx(r: ReturnType<typeof rng>, id?: string): Transaction {
  const kind = r.pick(TX_KINDS);
  const walletId = r.pick(WALLETS);
  const t: Transaction = {
    id: id ?? `t${r.int(40)}`,
    kind,
    amount: 1_000 * (1 + r.int(500)),
    categoryId: ['expense', 'income', 'refund'].includes(kind) ? 'an-uong' : null,
    date: `2026-${String(1 + r.int(12)).padStart(2, '0')}-${String(1 + r.int(28)).padStart(2, '0')}`,
    note: '',
    walletId,
    createdAt: NOW,
    updatedAt: NOW,
  };
  if (kind === 'transfer') t.toWalletId = r.next() < 0.15 ? walletId : r.pick(WALLETS);
  if (r.next() < 0.3) t.debtId = r.pick(['d1', 'd2']);
  return t;
}

describe('ledgerSums: tổng từng ví luôn bằng tính lại từ cả bảng (test vi sai)', () => {
  it.each([1, 2, 3])('hạt giống %i: vài trăm thao tác trộn mọi API ghi', async (seed) => {
    const r = rng(seed);
    const existingId = async () => (await db.transactions.toCollection().primaryKeys())[0] as string | undefined;
    const ops: [string, () => Promise<unknown>][] = [
      ['add', () => db.transactions.add(randomTx(r)).catch(() => undefined)],
      ['bulkAdd (có khóa trùng: một phần thất bại)', () => db.transactions.bulkAdd([randomTx(r), randomTx(r), randomTx(r)]).catch(() => undefined)],
      ['put', () => db.transactions.put(randomTx(r))],
      ['bulkPut (cùng khóa hai lần)', () => {
        const a = randomTx(r);
        return db.transactions.bulkPut([randomTx(r), a, { ...randomTx(r), id: a.id }]);
      }],
      ['update: đổi ví', async () => {
        const id = await existingId();
        if (id) await db.transactions.update(id, { walletId: r.pick(WALLETS) });
      }],
      ['update: đổi loại và số tiền', async () => {
        const id = await existingId();
        if (id) await db.transactions.update(id, { kind: r.pick(TX_KINDS), amount: 1_000 * (1 + r.int(900)) });
      }],
      ['update: thành chuyển ví', async () => {
        const id = await existingId();
        if (id) await db.transactions.update(id, { kind: 'transfer', toWalletId: r.pick(WALLETS) });
      }],
      ['where().modify()', () => db.transactions.where('kind').equals(r.pick(TX_KINDS)).modify({ walletId: r.pick(WALLETS) })],
      ['delete', () => db.transactions.delete(`t${r.int(40)}`)],
      ['bulkDelete (có khóa không tồn tại)', () => db.transactions.bulkDelete([`t${r.int(40)}`, `t${r.int(40)}`, 'khong-co'])],
      ['where(chỉ mục).delete()', () => db.transactions.where('debtId').equals(r.pick(['d1', 'd2'])).delete()],
      ['where(khóa chính).between().delete()', () => db.transactions.where('id').between('t1', `t${1 + r.int(4)}`).delete()],
      ['clear', () => (r.next() < 0.3 ? db.transactions.clear() : Promise.resolve())],
      ['Promise.all trong một giao dịch', () =>
        db.transaction('rw', db.transactions, () =>
          Promise.all([
            db.transactions.add(randomTx(r, `p${r.int(1e9)}`)),
            db.transactions.add(randomTx(r, `p${r.int(1e9)}`)),
            db.transactions.put(randomTx(r)),
            db.transactions.put(randomTx(r)),
            db.transactions.delete(`t${r.int(40)}`),
            db.transactions.update(`t${r.int(40)}`, { amount: 7_000 }),
          ]),
        )],
      ['giao dịch bị hủy giữa chừng', () =>
        db
          .transaction('rw', db.transactions, db.dayMarks, async () => {
            await db.transactions.add(randomTx(r, `x${r.int(1e9)}`));
            await db.transactions.put(randomTx(r));
            await db.transactions.clear();
            throw new Error('hủy');
          })
          .catch(() => undefined)],
      ['repo: ghi, sửa, xóa, chuyển ví', async () => {
        const t = await repo.addTransaction({ kind: r.pick(['expense', 'income'] as const), amount: 50_000, categoryId: 'an-uong', date: '2026-12-01', walletId: r.pick(WALLETS) }, NOW);
        await repo.updateTransaction(t.id, { walletId: r.pick(WALLETS), amount: 60_000 }, NOW);
        await repo.addTransfer('cash', 'bank', 10_000, '2026-12-02', '', NOW);
        if (r.next() < 0.5) await repo.deleteTransaction(t.id);
      }],
    ];
    for (let step = 0; step < 300; step++) {
      const [name, op] = ops[r.int(ops.length)]!;
      await op();
      await expectSumsMatch(db, `bước ${step}: ${name}`);
    }
  });

  it('khôi phục file sao lưu (v1, v2) rồi xuất lại: số dư đúng', async () => {
    for (const f of [fixture, fixtureV2]) {
      await repo.addTransaction({ kind: 'income', amount: 99_000, categoryId: 'luong', date: '2026-12-01', walletId: 'momo' }, NOW);
      await importBackup(parseBackupText(JSON.stringify(f)));
      await expectSumsMatch();
      const s = await repo.getSettings();
      const txs = await db.transactions.toArray();
      const list = walletListOf(s.wallets);
      expect(nonZero(balancesFromNets(await storedNets(), s.walletOpening, list))).toEqual(nonZero(walletBalances(txs, s.walletOpening, list)));
      const file = await exportBackup(NOW);
      expect(JSON.stringify(file)).not.toContain(LEDGER_SUMS);
    }
  });

  it('xóa toàn bộ dữ liệu: số dư về 0, rev vẫn tăng tiếp', async () => {
    await repo.addTransaction({ kind: 'income', amount: 99_000, categoryId: 'luong', date: '2026-12-01', walletId: 'bank' }, NOW);
    const rev = await repo.readLedgerRev();
    await repo.wipeAllData();
    expect(nonZero(await storedNets())).toEqual({});
    expect(await repo.readLedgerRev()).toBeGreaterThan(rev);
    expect((await db.ledgerSums.get(EPOCH_ID))?.value).toBeGreaterThan(rev);
  });

  it('rev tăng khi sửa transactions, dayMarks, monthPlans; không tăng khi sửa bảng khác', async () => {
    let rev = await repo.readLedgerRev();
    const bumped = async () => {
      const now = await repo.readLedgerRev();
      const up = now > rev;
      rev = now;
      return up;
    };
    await repo.addTransaction({ kind: 'expense', amount: 1_000, categoryId: 'an-uong', date: '2026-12-01' }, NOW);
    expect(await bumped()).toBe(true);
    await repo.markNoSpend('2026-12-03');
    expect(await bumped()).toBe(true);
    await repo.savePlan({ month: '2026-12', expectedIncome: 1, fixedItems: [], savingTarget: 0, categoryLimits: {}, carryOver: 0 });
    expect(await bumped()).toBe(true);
    await db.monthPlans.update('2026-12', { expectedIncome: 2 });
    expect(await bumped()).toBe(true);
    await repo.updateSettings({ onboardingDone: true });
    await repo.addCategory({ name: 'Thú cưng', icon: '🐶', type: 'expense' });
    expect(await bumped()).toBe(false);
    // Giao dịch hủy: rev quay lui cùng dữ liệu.
    await db
      .transaction('rw', db.dayMarks, async () => {
        await db.dayMarks.put({ date: '2026-12-04' } as never);
        throw new Error('hủy');
      })
      .catch(() => undefined);
    expect(await bumped()).toBe(false);
  });

  it('setWalletActual: số dư đầu = số thực − tổng của ví, không cần đọc transactions', async () => {
    await repo.addTransaction({ kind: 'income', amount: 500_000, categoryId: 'luong', date: '2026-12-01', walletId: 'bank' }, NOW);
    await repo.addTransaction({ kind: 'expense', amount: 120_000, categoryId: 'an-uong', date: '2026-12-02', walletId: 'bank' }, NOW);
    await repo.setWalletActual('bank', 1_000_000);
    await repo.setWalletActual('ewallet', 30_000);
    const s = await repo.getSettings();
    expect(s.walletOpening).toMatchObject({ bank: 620_000, ewallet: 30_000 });
    expect(walletBalances(await db.transactions.toArray(), s.walletOpening)).toMatchObject({ bank: 1_000_000, ewallet: 30_000 });
  });

  it('verifyLedgerSums: ghi giá trị tuyệt đối, trả ví lệch; không lệch thì trả rỗng; sửa cả giá trị không hữu hạn', async () => {
    await repo.addTransaction({ kind: 'income', amount: 500_000, categoryId: 'luong', date: '2026-12-01', walletId: 'bank' }, NOW);
    expect(await repo.verifyLedgerSums()).toEqual({ fixed: [], skipped: false });
    await db.ledgerSums.put({ id: WALLET_PREFIX + 'bank', value: Number.NaN });
    await db.ledgerSums.put({ id: WALLET_PREFIX + 'ghost', value: 5 });
    await db.ledgerSums.delete(COUNT_ID);
    const r = await repo.verifyLedgerSums();
    expect(r.skipped).toBe(false);
    expect(r.fixed.sort()).toEqual(['bank', 'ghost']);
    await expectSumsMatch();
  });

  it('verifyLedgerSums chạy hai lần từ cùng một ảnh chụp (hai thẻ cùng mở lần đầu trong ngày): không sửa hai lần', async () => {
    await db.transactions.add({ id: 'a', kind: 'income', amount: 500, categoryId: null, date: '2026-12-01', note: '', walletId: 'bank', createdAt: 0, updatedAt: 0 });
    await db.ledgerSums.put({ id: WALLET_PREFIX + 'bank', value: 100 });
    const [s1, s2] = await Promise.all([repo.readLedgerSnapshot(), repo.readLedgerSnapshot()]);
    await repo.verifyLedgerSums(s1);
    await repo.verifyLedgerSums(s2);
    await expectSumsMatch();
  });

  it('verifyLedgerSums: dữ liệu đổi giữa lúc chụp và lúc sửa (ghi mới, khôi phục sao lưu) thì bỏ qua, lần sau làm lại', async () => {
    await db.transactions.add({ id: 'a', kind: 'income', amount: 500, categoryId: null, date: '2026-12-01', note: '', walletId: 'bank', createdAt: 0, updatedAt: 0 });
    await db.ledgerSums.put({ id: WALLET_PREFIX + 'bank', value: 100 });
    const snap = await repo.readLedgerSnapshot();
    await importBackup(parseBackupText(JSON.stringify(fixture)));
    expect(await repo.verifyLedgerSums(snap)).toEqual({ fixed: [], skipped: true });
    await expectSumsMatch();
    const snap2 = await repo.readLedgerSnapshot();
    await repo.addTransaction({ kind: 'expense', amount: 20_000, categoryId: 'an-uong', date: '2026-12-02', walletId: 'bank' }, NOW);
    expect((await repo.verifyLedgerSums(snap2)).skipped).toBe(true);
    await expectSumsMatch();
  });

  it('thẻ chạy bản cũ ghi thẳng: phát hiện lệch bằng đếm dòng; setWalletActual sửa tổng trước rồi mới tính số dư đầu', async () => {
    await repo.addTransaction({ kind: 'income', amount: 500_000, categoryId: 'luong', date: '2026-12-01', walletId: 'bank' }, NOW);
    expect(await repo.ledgerCountDrift()).toBe(false);
    await oldTabWrite('orbit', (t) => t.add({ id: 'x', kind: 'expense', amount: 200_000, categoryId: 'an-uong', date: '2026-12-02', note: '', walletId: 'bank', createdAt: 2, updatedAt: 2 }));
    expect(await repo.ledgerCountDrift()).toBe(true);
    await repo.setWalletActual('bank', 1_000_000);
    const shown = async () => balancesFromNets(await repo.readWalletNets(), (await repo.getSettings()).walletOpening).bank;
    expect(await shown()).toBe(1_000_000);
    expect(await repo.ledgerCountDrift()).toBe(false);
    await repo.verifyLedgerSums();
    expect(await shown()).toBe(1_000_000);
    expect(walletBalances(await db.transactions.toArray(), (await repo.getSettings()).walletOpening).bank).toBe(1_000_000);
  });

  it('chưa có dòng n (cơ sở dữ liệu lên version 5 trước khi có n): coi là chưa biết, lần kiểm sau ghi lại', async () => {
    await repo.addTransaction({ kind: 'income', amount: 1_000, categoryId: 'luong', date: '2026-12-01' }, NOW);
    await db.ledgerSums.delete(COUNT_ID);
    await repo.addTransaction({ kind: 'income', amount: 1_000, categoryId: 'luong', date: '2026-12-01' }, NOW);
    expect(await db.ledgerSums.get(COUNT_ID)).toBeUndefined();
    expect(await repo.ledgerCountDrift()).toBe(true);
    await repo.verifyLedgerSums();
    await expectSumsMatch();
  });

  it('liveQuery thấy tổng đổi sau khi ghi, cả trong giao dịch ngầm lẫn giao dịch tường minh', async () => {
    const seen: Record<string, number>[] = [];
    const sub = liveQuery(() => repo.readWalletNets()).subscribe((v) => seen.push(v));
    // Có thêm một truy vấn trên transactions để tầng Cache của Dexie đi đường lạc quan.
    const sub2 = liveQuery(() => db.transactions.toArray()).subscribe(() => undefined);
    const waitFor = async (pred: (v: Record<string, number>) => boolean) => {
      for (let i = 0; i < 100 && !(seen.length && pred(seen[seen.length - 1]!)); i++) await new Promise((r) => setTimeout(r, 10));
      expect(pred(seen[seen.length - 1]!)).toBe(true);
    };
    await waitFor(() => true);
    await db.transactions.put({ id: 'a', kind: 'income', amount: 7_000, categoryId: null, date: '2026-12-01', note: '', walletId: 'cash', createdAt: 0, updatedAt: 0 });
    await waitFor((v) => v.cash === 7_000);
    await repo.addTransaction({ kind: 'expense', amount: 2_000, categoryId: 'an-uong', date: '2026-12-01', walletId: 'cash' }, NOW);
    await waitFor((v) => v.cash === 5_000);
    await db.transactions.delete('a');
    await waitFor((v) => v.cash === -2_000);
    sub.unsubscribe();
    sub2.unsubscribe();
  });

  it('hai kết nối (hai thẻ) ghi xen nhau: tổng vẫn đúng', async () => {
    const other = new OrbitDB('orbit');
    const r = rng(9);
    await Promise.all(Array.from({ length: 40 }, (_, i) => (i % 2 ? db : other).transactions.put(randomTx(r))));
    await expectSumsMatch();
    other.close();
  });
});

describe('nâng cấp từ cơ sở dữ liệu version 4', () => {
  it('bước nâng cấp tính tổng từng ví từ giao dịch có sẵn; sau đó middleware chạy tiếp', async () => {
    const name = 'orbit-v4-upgrade';
    const old = new Dexie(name);
    old.version(1).stores({
      transactions: 'id, date, kind, categoryId, fixedItemId, goalId, debtId, recurringId',
      categories: 'id, type',
      monthPlans: 'month',
      dayMarks: 'date',
      quickAdds: 'id',
      recurrings: 'id, nextDate',
      debts: 'id',
      goals: 'id',
      insightLogs: 'id, ruleId, shownAt',
      settings: 'id',
    });
    old.version(2).stores({ secrets: 'id', aiUsage: 'id, date', aiCache: 'key, feature, createdAt' });
    old.version(3).stores({ habits: 'id, order', habitLogs: 'id, habitId, date' });
    old.version(4).stores({
      transactions: 'id, date, kind, categoryId, fixedItemId, goalId, debtId, recurringId, splitId',
      splits: 'id, date, createdAt',
      splitGroups: 'id',
    });
    const r = rng(4);
    const txs = Array.from({ length: 200 }, (_, i) => randomTx(r, `u${i}`));
    await old.table('transactions').bulkAdd(txs);
    old.close();

    const upgraded = new OrbitDB(name);
    expect(upgraded.verno).toBe(5);
    expect(nonZero(await storedNets(upgraded))).toEqual(nonZero(walletNets(txs)));
    expect(walletNets(txs)).not.toEqual({});
    await upgraded.transactions.put(randomTx(r, 'u0'));
    await upgraded.transactions.where('debtId').equals('d1').delete();
    await expectSumsMatch(upgraded);
    const rev = (await upgraded.table<LedgerSum>(LEDGER_SUMS).get(REV_ID))?.value;
    expect(rev).toBe(2);
    upgraded.close();
  });
});
