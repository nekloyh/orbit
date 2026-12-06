/** v0.16.3 "Không mất tiền, không sai tiền": các đường ghi của repo giữ dữ liệu nhất quán, đọc được lại từ file sao lưu. */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InvalidAmountError } from '../domain/amountCheck';
import { debtStatuses } from '../domain/ledgers';
import { splitNets } from '../domain/split';
import { exportBackup, parseBackupText } from './backup';
import * as repo from './repo';
import { db } from './schema';
import { planDelete, runDelete } from './linkedDelete';
import { createSplit, deleteSplit, restoreSplit } from './splits';

const NOW = new Date('2026-12-10T09:00:00').getTime();

beforeEach(async () => {
  await repo.wipeAllData();
  await repo.ensureSeed(NOW);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const split = { date: '2026-12-07', note: 'Trà sữa', categoryId: 'an-uong', walletId: 'cash', mode: 'equal' as const, myParts: 1 };

describe('F-42 nhân bản: không nhân bản khoản gắn khoản vay hay lần chia', () => {
  it('nhân bản "Cho vay Hoàng 500k" trả null, khoản vay vẫn 500k', async () => {
    const { debt, tx } = await repo.createDebt({ person: 'Hoàng', direction: 'lent' }, 500_000, '2026-12-01', NOW);
    const pay = await repo.recordDebtPayment(debt.id, 100_000, '2026-12-02', NOW);
    expect(await repo.duplicateTransaction(tx.id, '2026-12-10', NOW)).toBeNull();
    expect(await repo.duplicateTransaction(pay.id, '2026-12-10', NOW)).toBeNull();
    const [status] = debtStatuses(await db.debts.toArray(), await db.transactions.toArray(), '2026-12-10');
    expect(status).toMatchObject({ principal: 500_000, paid: 100_000 });
    expect(await db.transactions.count()).toBe(2);
  });

  it('khoản của lần chia trả null; khoản thường vẫn nhân bản được', async () => {
    const { txs } = await createSplit({ ...split, total: 90_000, others: [{ name: 'Minh', parts: 1 }, { name: 'Lan', parts: 1 }], payer: null }, NOW);
    for (const t of txs) expect(await repo.duplicateTransaction(t.id, '2026-12-10', NOW)).toBeNull();
    const plain = await repo.addTransaction({ kind: 'expense', amount: 30_000, categoryId: 'an-uong', date: '2026-12-01' }, NOW);
    expect(await repo.duplicateTransaction(plain.id, '2026-12-10', NOW)).toMatchObject({ amount: 30_000, date: '2026-12-10' });
    expect(await repo.duplicateTransaction('không-có', '2026-12-10', NOW)).toBeNull();
  });
});

describe('Xóa khoản vay từ giao dịch gốc', () => {
  it('xóa khoản vay cùng mọi lần trả; hoàn tác trả lại đủ khoản vay và giao dịch', async () => {
    const { debt } = await repo.createDebt({ person: 'Hoàng', direction: 'lent', dueDate: '2026-12-20' }, 500_000, '2026-12-01', NOW);
    await repo.recordDebtPayment(debt.id, 100_000, '2026-12-02', NOW);
    await repo.recordDebtPayment(debt.id, 50_000, '2026-12-03', NOW);
    await repo.addTransaction({ kind: 'expense', amount: 30_000, categoryId: 'an-uong', date: '2026-12-01' }, NOW);
    const before = await exportBackup(NOW);
    const sumsBefore = await repo.readLinkedSums();

    const removed = await repo.deleteDebt(debt.id);
    expect(removed.debt?.id).toBe(debt.id);
    expect(removed.txs).toHaveLength(3);
    expect(await db.debts.count()).toBe(0);
    expect(await db.transactions.count()).toBe(1);

    await repo.restoreDebt(removed);
    expect(await exportBackup(NOW)).toStrictEqual(before);
    expect(await repo.readLinkedSums()).toEqual(sumsBefore);
  });

  it('hoàn tác chạy trong một giao dịch Dexie: lỗi giữa chừng thì không khôi phục nửa vời', async () => {
    const { debt } = await repo.createDebt({ person: 'Hoàng', direction: 'lent' }, 500_000, '2026-12-01', NOW);
    await repo.recordDebtPayment(debt.id, 100_000, '2026-12-02', NOW);
    const removed = await repo.deleteDebt(debt.id);
    vi.spyOn(db.transactions, 'put').mockRejectedValueOnce(new Error('ổ đầy'));
    await expect(repo.restoreDebt(removed)).rejects.toThrow('ổ đầy');
    expect(await db.debts.count()).toBe(0);
    expect(await db.transactions.count()).toBe(0);
  });
});

describe('Xóa từ màn Sửa hay vuốt Xóa: kế hoạch xóa và Hoàn tác', () => {
  it('khoản gốc: cả khoản vay; một lần trả: chỉ lần đó; khoản của lần chia: cả lần chia', async () => {
    const { debt, tx } = await repo.createDebt({ person: 'Hoàng', direction: 'lent' }, 500_000, '2026-12-01', NOW);
    const pay = await repo.recordDebtPayment(debt.id, 100_000, '2026-12-02', NOW);
    expect(await planDelete(pay)).toMatchObject({ scope: 'one', count: 1 });
    const plan = await planDelete(tx);
    expect(plan).toMatchObject({ scope: 'debt', count: 2, debt: { id: debt.id } });
    const done = (await runDelete(plan))!;
    expect(done.text).toBe('Đã xóa khoản vay Hoàng (2 giao dịch)');
    expect(await db.debts.count()).toBe(0);
    expect(await db.transactions.count()).toBe(0);
    await done.undo();
    expect(await db.debts.count()).toBe(1);
    expect(await db.transactions.count()).toBe(2);

    const { split: s, txs } = await createSplit({ ...split, total: 90_000, others: [{ name: 'Minh', parts: 1 }, { name: 'Lan', parts: 1 }], payer: null }, NOW);
    const sp = await planDelete(txs[1]!);
    expect(sp).toMatchObject({ scope: 'split', count: 3, splitNote: 'Trà sữa' });
    const gone = (await runDelete(sp))!;
    expect(gone.text).toBe('Đã xóa lần chia "Trà sữa" (3 khoản)');
    expect(await db.splits.count()).toBe(0);
    await gone.undo();
    expect(await db.transactions.where('splitId').equals(s.id).count()).toBe(3);
    expect(await db.splits.get(s.id)).toEqual(s);
  });
});

describe('G-10 xóa khoản của lần chia', () => {
  it('repo không cho xóa riêng một khoản của lần chia (bản ghi lần chia sẽ lệch)', async () => {
    const { split: s, txs } = await createSplit({ ...split, total: 90_000, others: [{ name: 'Minh', parts: 1 }, { name: 'Lan', parts: 1 }], payer: null }, NOW);
    await expect(repo.deleteTransaction(txs[1]!.id)).rejects.toThrow('lần chia');
    expect((await db.splits.get(s.id))!.members).toHaveLength(2);
    expect(await db.transactions.where('splitId').equals(s.id).count()).toBe(3);
  });

  it('D-45: hoàn tác xóa lần chia sau khi đã chia lại với cùng người, cùng chiều thì gộp vào khoản chia tiền đang có', async () => {
    const first = await createSplit({ ...split, total: 90_000, others: [{ name: 'Minh', parts: 1 }, { name: 'Lan', parts: 1 }], payer: null }, NOW);
    const removed = await deleteSplit(first.split.id);
    expect(await db.debts.count()).toBe(0);
    // Trong lúc thông báo "Hoàn tác" còn hiện: chia lần mới với Minh (mình trả), tạo khoản chia tiền mới cho Minh.
    await createSplit({ ...split, note: 'Cơm', total: 60_000, others: [{ name: 'minh', parts: 1 }], payer: null }, NOW + 10);
    await restoreSplit(removed);
    const debts = await db.debts.toArray();
    // Mỗi người mỗi chiều một khoản: Minh (cho vay) và Lan (cho vay).
    expect(debts.map((d) => `${d.person}:${d.direction}`).sort()).toEqual(['Lan:lent', 'minh:lent']);
    const minh = debts.find((d) => d.person === 'minh')!;
    const txs = await db.transactions.toArray();
    expect(txs.filter((t) => t.debtId === minh.id).map((t) => t.amount).sort()).toEqual([30_000, 30_000]);
    expect(txs.every((t) => !t.debtId || debts.some((d) => d.id === t.debtId))).toBe(true);
    const nets = splitNets(debts, txs);
    expect(nets.find((p) => p.person === 'minh')?.net).toBe(60_000);
    // Xóa lại lần chia đã khôi phục: khoản của Minh còn lần chia "Cơm" nên giữ.
    await deleteSplit(first.split.id);
    expect((await db.debts.toArray()).map((d) => d.person)).toEqual(['minh']);
  });
});

describe('N-08 dấu "Hôm nay không tiêu gì" đi theo khoản chi', () => {
  it('hoàn tác khoản chi trả lại dấu mà lúc ghi đã bỏ', async () => {
    await repo.markNoSpend('2026-12-01');
    const t = await repo.addTransaction({ kind: 'expense', amount: 10_000, categoryId: 'an-uong', date: '2026-12-01' }, NOW);
    expect(await db.dayMarks.get('2026-12-01')).toBeUndefined();
    await repo.deleteTransaction(t.id); // Hoàn tác
    expect(await db.dayMarks.get('2026-12-01')).toEqual({ date: '2026-12-01', noSpend: true });
  });

  it('ngày còn khoản chi khác thì không trả dấu; ngày chưa đánh dấu thì không tự đánh dấu', async () => {
    await repo.markNoSpend('2026-12-01');
    const a = await repo.addTransaction({ kind: 'expense', amount: 10_000, categoryId: 'an-uong', date: '2026-12-01' }, NOW);
    await repo.addTransaction({ kind: 'expense', amount: 20_000, categoryId: 'an-uong', date: '2026-12-01' }, NOW);
    await repo.deleteTransaction(a.id);
    expect(await db.dayMarks.get('2026-12-01')).toBeUndefined();
    const b = await repo.addTransaction({ kind: 'expense', amount: 10_000, categoryId: 'an-uong', date: '2026-12-02' }, NOW);
    await repo.deleteTransaction(b.id);
    expect(await db.dayMarks.get('2026-12-02')).toBeUndefined();
  });

  it('sửa khoản thu thành khoản chi thì bỏ dấu; hoàn tác lần sửa trả lại dấu', async () => {
    await repo.markNoSpend('2026-12-02');
    const u = await repo.addTransaction({ kind: 'income', amount: 10_000, categoryId: 'luong', date: '2026-12-02' }, NOW);
    expect(await db.dayMarks.get('2026-12-02')).toBeDefined();
    const before = (await db.transactions.get(u.id))!;
    await repo.updateTransaction(u.id, { kind: 'expense', categoryId: 'an-uong' }, NOW + 1);
    expect(await db.dayMarks.get('2026-12-02')).toBeUndefined();
    await repo.restoreTransaction(before); // Hoàn tác lần sửa
    expect(await db.dayMarks.get('2026-12-02')).toEqual({ date: '2026-12-02', noSpend: true });
    expect(await db.transactions.get(u.id)).toEqual(before);
  });

  it('dời khoản chi sang ngày đã đánh dấu thì bỏ dấu ngày mới, trả dấu ngày cũ', async () => {
    await repo.markNoSpend('2026-12-03');
    const t = await repo.addTransaction({ kind: 'expense', amount: 10_000, categoryId: 'an-uong', date: '2026-12-03' }, NOW);
    await repo.markNoSpend('2026-12-04');
    await repo.updateTransaction(t.id, { date: '2026-12-04' }, NOW + 1);
    expect(await db.dayMarks.get('2026-12-04')).toBeUndefined();
    expect(await db.dayMarks.get('2026-12-03')).toBeDefined();
  });

  it('xóa và hoàn tác cả lần chia giữ đúng dấu', async () => {
    await repo.markNoSpend('2026-12-07');
    const { split: s } = await createSplit({ ...split, total: 90_000, others: [{ name: 'Minh', parts: 1 }], payer: null }, NOW);
    expect(await db.dayMarks.get('2026-12-07')).toBeUndefined();
    const removed = await deleteSplit(s.id);
    expect(await db.dayMarks.get('2026-12-07')).toBeDefined();
    await restoreSplit(removed);
    expect(await db.dayMarks.get('2026-12-07')).toBeUndefined();
  });
});

describe('Ghi nhiều bảng trong một giao dịch Dexie', () => {
  it('"Tạo định kỳ" từ khoản đã có: lỗi khi gắn khoản thì không còn khoản định kỳ trơ trọi', async () => {
    const a = await repo.addTransaction({ kind: 'expense', amount: 260_000, categoryId: 'giai-tri', note: 'Netflix', date: '2026-11-15' }, NOW);
    const b = await repo.addTransaction({ kind: 'expense', amount: 260_000, categoryId: 'giai-tri', note: 'Netflix', date: '2026-12-15' }, NOW);
    const r0 = { template: { kind: 'expense' as const, amount: 260_000, categoryId: 'giai-tri', note: 'Netflix' }, rule: 'monthly' as const, dayOfMonth: 15, nextDate: '2027-01-15', active: true };
    vi.spyOn(db.transactions, 'put').mockResolvedValueOnce(a.id).mockRejectedValueOnce(new Error('mất kết nối'));
    await expect(repo.addRecurring(r0, [a.id, b.id])).rejects.toThrow('mất kết nối');
    expect(await db.recurrings.count()).toBe(0);
    expect((await db.transactions.toArray()).every((t) => !t.recurringId)).toBe(true);
    vi.restoreAllMocks();
    const r = await repo.addRecurring(r0, [a.id, b.id]);
    expect((await db.transactions.toArray()).map((t) => t.recurringId)).toEqual([r.id, r.id]);
  });

  it('"Góp quỹ mới": lỗi khi ghi khoản góp thì không còn quỹ rỗng; hoàn tác xóa cả quỹ', async () => {
    vi.spyOn(db.transactions, 'add').mockRejectedValueOnce(new Error('ổ đầy'));
    await expect(repo.createGoalAndSave({ name: 'Laptop', target: 0 }, { amount: 500_000, date: '2026-12-01' }, NOW)).rejects.toThrow('ổ đầy');
    expect(await db.goals.count()).toBe(0);
    vi.restoreAllMocks();
    const { goal, tx } = await repo.createGoalAndSave({ name: ' Laptop ', target: 0 }, { amount: 500_000, date: '2026-12-01', walletId: 'bank' }, NOW);
    expect(goal.name).toBe('Laptop');
    expect(tx).toMatchObject({ kind: 'save', goalId: goal.id, amount: 500_000, walletId: 'bank', note: 'Laptop' });
    await repo.deleteGoal(goal.id);
    expect(await db.goals.count()).toBe(0);
    expect(await db.transactions.count()).toBe(0);
    // Không góp: chỉ tạo quỹ.
    expect((await repo.createGoalAndSave({ name: 'Tết', target: 1_000_000 }, null, NOW)).tx).toBeUndefined();
  });
});

describe('Hoàn tác các lần ghi còn thiếu', () => {
  it('"Ghi" khoản định kỳ: hoàn tác xóa khoản vừa ghi và hỏi lại lần đến hạn đó', async () => {
    const r = await repo.addRecurring({ template: { kind: 'expense', amount: 30_000, categoryId: 'ca-phe', note: 'cà phê' }, rule: 'daily', nextDate: '2026-12-08', active: true });
    const a = await repo.answerRecurring(r.id, '2026-12-08', true, NOW);
    const b = await repo.answerRecurring(r.id, '2026-12-09', true, NOW);
    expect(a?.tx).toMatchObject({ date: '2026-12-08', recurringId: r.id });
    expect(await repo.answerRecurring(r.id, '2026-12-09', true, NOW)).toBeNull();
    await repo.undoRecurringAnswers([a!, b!]);
    expect(await db.transactions.count()).toBe(0);
    expect((await db.recurrings.get(r.id))?.nextDate).toBe('2026-12-08');
  });

  it('xóa nút ghi nhanh, khoản định kỳ: hoàn tác trả lại đúng bản cũ', async () => {
    const q = await repo.addQuickAdd({ label: 'Gửi xe 5k', amount: 5_000, categoryId: 'di-lai', note: 'gửi xe' });
    const r = await repo.addRecurring({ template: { kind: 'expense', amount: 260_000, categoryId: 'giai-tri', note: 'Netflix' }, rule: 'monthly', dayOfMonth: 15, nextDate: '2026-12-15', active: true });
    const before = await exportBackup(NOW);
    const rq = await repo.deleteQuickAdd(q.id);
    const rr = await repo.deleteRecurring(r.id);
    expect(await db.quickAdds.count()).toBe(0);
    expect(await db.recurrings.count()).toBe(0);
    await repo.restoreQuickAdd(rq!);
    await repo.restoreRecurring(rr!);
    expect(await exportBackup(NOW)).toStrictEqual(before);
  });
});

describe('Số tiền ở tầng ghi: số nguyên đồng, giao dịch dương', () => {
  it('số lẻ, 0, âm, NaN bị từ chối bằng lỗi có tên; không ghi gì', async () => {
    for (const amount of [0.5, 0, -1, Number.NaN]) {
      await expect(repo.addTransaction({ kind: 'expense', amount, categoryId: 'an-uong', date: '2026-12-01' }, NOW)).rejects.toThrow(InvalidAmountError);
    }
    await expect(repo.setWalletActual('cash', 100.5)).rejects.toThrow(InvalidAmountError);
    await expect(repo.createDebt({ person: 'A', direction: 'lent' }, 0.5, '2026-12-01', NOW)).rejects.toThrow(InvalidAmountError);
    const t = await repo.addTransaction({ kind: 'expense', amount: 10_000, categoryId: 'an-uong', date: '2026-12-01' }, NOW);
    await expect(repo.updateTransaction(t.id, { amount: 10_000.5 })).rejects.toThrow(InvalidAmountError);
    await expect(repo.addQuickAdd({ label: 'x', amount: 0.5, categoryId: 'an-uong', note: '' })).rejects.toThrow(InvalidAmountError);
    await expect(
      repo.addRecurring({ template: { kind: 'expense', amount: 1.5, categoryId: 'an-uong', note: '' }, rule: 'daily', nextDate: '2026-12-01', active: true }),
    ).rejects.toThrow(InvalidAmountError);
    await expect(repo.createGoal({ name: 'Q', target: 0.5 }, NOW)).rejects.toThrow(InvalidAmountError);
    await expect(
      repo.savePlan({ month: '2026-12', expectedIncome: 1.5, fixedItems: [], savingTarget: 0, categoryLimits: {}, carryOver: 0 }),
    ).rejects.toThrow(InvalidAmountError);
    await expect(
      repo.savePlan({ month: '2026-12', expectedIncome: 0, fixedItems: [{ id: 'f', name: 'Nhà', amount: 0.5, dueDay: 5, categoryId: 'hoa-don' }], savingTarget: 0, categoryLimits: {}, carryOver: 0 }),
    ).rejects.toThrow(InvalidAmountError);
    await expect(repo.createGoalAndSave({ name: 'Q', target: 0 }, { amount: 0.5, date: '2026-12-01' }, NOW)).rejects.toThrow(InvalidAmountError);
    expect(await db.goals.count()).toBe(0);
    expect(await db.debts.count()).toBe(0); // khoản vay và khoản gốc ghi cùng một giao dịch Dexie
    expect(await db.transactions.count()).toBe(1);
    // Mọi thứ đã ghi vẫn ra một file sao lưu đọc lại được.
    const file = await exportBackup(NOW);
    expect(() => parseBackupText(JSON.stringify(file))).not.toThrow();
  });

  it('số dư đầu được âm; file sao lưu xuất ra luôn đọc lại được', async () => {
    await repo.addTransaction({ kind: 'expense', amount: 80_000, categoryId: 'an-uong', date: '2026-12-01', walletId: 'cash' }, NOW);
    await repo.setWalletActual('cash', -50_000);
    expect((await repo.getSettings()).walletOpening).toEqual({ cash: 30_000 });
    await repo.setWalletActual('cash', 0);
    expect((await repo.getSettings()).walletOpening).toEqual({ cash: 80_000 });
    const file = await exportBackup(NOW);
    expect(() => parseBackupText(JSON.stringify(file))).not.toThrow();
  });

  it('chia tiền: tổng lẻ làm tròn trước khi kiểm, tổng dưới 1 đồng không ghi', async () => {
    await expect(createSplit({ ...split, total: 0.4, others: [{ name: 'Minh', parts: 1 }], payer: null }, NOW)).rejects.toThrow('Nhập tổng số tiền.');
    const { split: s, txs } = await createSplit({ ...split, mode: 'parts', myParts: 1.4, total: 100_000.6, others: [{ name: 'Minh', parts: 2.2 }], payer: null }, NOW);
    expect(s.total).toBe(100_001);
    for (const t of txs) expect(Number.isInteger(t.amount)).toBe(true);
    expect(txs.reduce((sum, t) => sum + t.amount, 0)).toBe(100_001);
  });
});
