import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { computeBudget } from '../domain/budget';
import { debtStatuses } from '../domain/ledgers';
import { BackupError, backupStats, exportBackup, importBackup, parseBackupText } from './backup';
import fixture from './fixtures/backup-v1.json';
import * as repo from './repo';
import { db } from './schema';

const NOW = new Date('2026-12-10T09:00:00').getTime();

beforeEach(async () => {
  await repo.wipeAllData();
});

async function seedEverything() {
  await repo.ensureSeed(NOW);
  await repo.savePlan({
    month: '2026-12',
    expectedIncome: 15_000_000,
    fixedItems: [{ id: 'rent', name: 'Tiền nhà', amount: 5_000_000, dueDay: 5, categoryId: 'hoa-don' }],
    savingTarget: 2_000_000,
    categoryLimits: { 'an-uong': 3_000_000, 'giai-tri': 500_000 },
    carryOver: 0,
  });
  await repo.addTransaction({ kind: 'expense', amount: 45_000, categoryId: 'an-uong', date: '2026-12-01', note: ' phở ' }, NOW);
  await repo.addTransaction({ kind: 'income', amount: 15_000_000, categoryId: 'luong', date: '2026-12-05' }, NOW);
  await repo.payBill('2026-12', 'rent', 5_000_000, '2026-12-05', NOW);
  const goal = await repo.createGoal({ name: 'Quỹ Tết', target: 6_000_000, deadline: '2027-02-06', template: 'tet' }, NOW);
  await repo.saveToGoal(goal.id, 1_000_000, '2026-12-06', NOW);
  const { debt } = await repo.createDebt({ person: 'Minh', direction: 'lent', dueDate: '2026-12-20' }, 500_000, '2026-12-02', NOW);
  await repo.recordDebtPayment(debt.id, 200_000, '2026-12-08', NOW);
  await repo.markNoSpend('2026-12-03');
  await repo.addQuickAdd({ label: 'Gửi xe 5k', amount: 5_000, categoryId: 'di-lai', note: 'gửi xe' });
  await repo.addRecurring({
    template: { kind: 'expense', amount: 260_000, categoryId: 'giai-tri', note: 'Netflix' },
    rule: 'monthly',
    dayOfMonth: 15,
    nextDate: '2026-12-15',
    active: true,
  });
  await repo.addCategory({ name: 'Thú cưng', icon: '🐶', type: 'expense' });
  await repo.logInsight({ ruleId: 'W-08', subject: 'backup', text: '', why: '', actions: [] }, NOW);
  await repo.updateSettings({ mutedRules: ['S-01'], onboardingDone: true, lastBackupAt: NOW });
}

describe('lưu trữ', () => {
  it('seed danh mục mặc định và cài đặt, gọi lại không nhân đôi', async () => {
    await repo.ensureSeed(NOW);
    await repo.ensureSeed(NOW);
    expect(await db.categories.count()).toBe(15);
    expect((await repo.getSettings()).installedAt).toBe(NOW);
  });

  it('ghi giao dịch: cắt khoảng trắng ghi chú, không lưu trường undefined, bỏ đánh dấu "không tiêu"', async () => {
    await repo.markNoSpend('2026-12-01');
    const t = await repo.addTransaction({ kind: 'expense', amount: 45_000, categoryId: 'an-uong', date: '2026-12-01', note: ' phở ', goalId: undefined });
    expect(t.note).toBe('phở');
    expect('goalId' in t).toBe(false);
    expect(await db.dayMarks.get('2026-12-01')).toBeUndefined();
  });

  it('sửa được mọi trường, bỏ được trường tùy chọn; xóa rồi hoàn tác', async () => {
    const t = await repo.addTransaction({ kind: 'expense', amount: 45_000, categoryId: 'an-uong', date: '2026-12-01', goalId: 'g' }, NOW);
    await repo.updateTransaction(t.id, { amount: 50_000, goalId: undefined }, NOW + 1);
    const edited = await db.transactions.get(t.id);
    expect(edited).toMatchObject({ amount: 50_000, updatedAt: NOW + 1 });
    expect(edited && 'goalId' in edited).toBe(false);
    const removed = await repo.deleteTransaction(t.id);
    expect(await db.transactions.count()).toBe(0);
    await repo.restoreTransaction(removed!);
    expect(await db.transactions.get(t.id)).toEqual(edited);
  });

  it('nhân bản với ngày hôm nay, không gắn khoản cố định', async () => {
    await seedEverything();
    const bill = (await db.transactions.where('fixedItemId').equals('rent').toArray())[0]!;
    const copy = await repo.duplicateTransaction(bill.id, '2026-12-10', NOW);
    expect(copy).toMatchObject({ amount: 5_000_000, date: '2026-12-10', categoryId: 'hoa-don' });
    expect(copy?.fixedItemId).toBeUndefined();
  });

  it('"Đã trả" đúng số kế hoạch không đổi tiền linh hoạt', async () => {
    await seedEverything();
    const plan = (await db.monthPlans.get('2026-12'))!;
    const txs = await repo.transactionsInMonth('2026-12');
    // chỉ phở 45k là chi linh hoạt; góp quỹ 1tr nằm trong mục tiêu tiết kiệm 2tr
    expect(computeBudget(plan, txs, '2026-12-10').flexSpent).toBe(45_000);
  });

  it('kế hoạch tháng sau copy tháng trước và nhận tiền dư', async () => {
    await seedEverything();
    const jan = await repo.draftPlan('2027-01');
    expect(jan.fixedItems[0]?.id).toBe('rent');
    expect(jan.carryOver).toBe(15_000_000 - 5_000_000 - 2_000_000 - 45_000);
    expect(await repo.draftPlan('2026-10')).toMatchObject({ expectedIncome: 0, carryOver: 0 });
  });

  it('chuyển hạn mức không đổi tổng kế hoạch', async () => {
    await seedEverything();
    await repo.moveLimit('2026-12', 'giai-tri', 'an-uong', 150_000);
    const limits = (await db.monthPlans.get('2026-12'))!.categoryLimits;
    expect(limits).toEqual({ 'an-uong': 3_150_000, 'giai-tri': 350_000 });
  });

  it('định kỳ: mỗi lần đến hạn được ghi đúng một lần, kể cả khi bấm hai lần', async () => {
    const r = await repo.addRecurring({
      template: { kind: 'expense', amount: 30_000, categoryId: 'ca-phe', note: 'cà phê' },
      rule: 'daily',
      nextDate: '2026-12-08',
      active: true,
    });
    expect(await repo.answerRecurring(r.id, '2026-12-08', true, NOW)).toBe(true);
    expect(await repo.answerRecurring(r.id, '2026-12-08', true, NOW)).toBe(false);
    expect(await repo.answerRecurring(r.id, '2026-12-09', false, NOW)).toBe(true);
    const txs = await db.transactions.toArray();
    expect(txs.map((t) => [t.date, t.recurringId])).toEqual([['2026-12-08', r.id]]);
    expect((await db.recurrings.get(r.id))?.nextDate).toBe('2026-12-10');
  });

  it('vay nợ: trả từng phần cập nhật số còn lại', async () => {
    await seedEverything();
    const debts = await db.debts.toArray();
    const [status] = debtStatuses(debts, await db.transactions.toArray(), '2026-12-10');
    expect(status).toMatchObject({ principal: 500_000, paid: 200_000, remaining: 300_000 });
  });
});

describe('sao lưu', () => {
  it('xuất → xóa → nhập lại → khớp 100%', async () => {
    await seedEverything();
    const before = await exportBackup(NOW);
    const text = JSON.stringify(before);
    await repo.wipeAllData();
    expect(await db.transactions.count()).toBe(0);
    await importBackup(parseBackupText(text));
    const after = await exportBackup(NOW);
    expect(after).toStrictEqual(before);
    expect(after.data.transactions.length).toBeGreaterThan(5);
  });

  it('nhập được file sao lưu mẫu của phiên bản 1', async () => {
    const file = parseBackupText(JSON.stringify(fixture));
    await importBackup(file);
    expect(await db.transactions.count()).toBe(6);
    expect(backupStats(file)).toEqual({ transactions: 6, from: '2026-11-05', to: '2026-11-15' });
    expect((await repo.getSettings()).mutedRules).toEqual(['S-01']);
  });

  it('từ chối file không hợp lệ và giữ nguyên dữ liệu hiện có', async () => {
    await seedEverything();
    const count = await db.transactions.count();
    expect(() => parseBackupText('không phải json')).toThrow(BackupError);
    expect(() => parseBackupText(JSON.stringify({ app: 'khac', version: 1 }))).toThrow('không phải file sao lưu của Orbit');
    expect(() => parseBackupText(JSON.stringify({ ...fixture, version: 99 }))).toThrow('bản Orbit mới hơn');
    const broken = structuredClone(fixture);
    (broken.data.transactions[0] as { amount: unknown }).amount = -5;
    expect(() => parseBackupText(JSON.stringify(broken))).toThrow(/transactions\.0\.amount/);
    expect(await db.transactions.count()).toBe(count);
  });
});

describe('B-02, B-03 ví trong kho dữ liệu', () => {
  it('không chỉ định ví thì dùng ví lần trước, kể cả khi ghi trong giao dịch Dexie lồng nhau (vay nợ, định kỳ)', async () => {
    await repo.ensureSeed(NOW);
    await repo.updateSettings({ lastWalletId: 'bank' });
    const t = await repo.addTransaction({ kind: 'expense', amount: 10_000, categoryId: 'an-uong', date: '2026-12-01' }, NOW);
    expect(t.walletId).toBe('bank');
    const { tx } = await repo.createDebt({ person: 'Minh', direction: 'lent' }, 500_000, '2026-12-02', NOW);
    expect(tx.walletId).toBe('bank');
    const { tx: cashLoan } = await repo.createDebt({ person: 'Lan', direction: 'lent' }, 100_000, '2026-12-02', NOW, 'cash');
    expect(cashLoan.walletId).toBe('cash');
    const r = await repo.addRecurring({
      template: { kind: 'expense', amount: 260_000, categoryId: 'giai-tri', note: 'Netflix' },
      rule: 'monthly',
      dayOfMonth: 15,
      nextDate: '2026-12-15',
      active: true,
    });
    expect(await repo.answerRecurring(r.id, '2026-12-15', true, NOW)).toBe(true);
    const netflix = await db.transactions.where('recurringId').equals(r.id).first();
    expect(netflix?.walletId).toBe('bank');
  });

  it('chuyển ví, đặt số dư thực có, nhân bản giữ ví; sao lưu rồi khôi phục giữ nguyên', async () => {
    await repo.ensureSeed(NOW);
    const move = await repo.addTransfer('bank', 'cash', 2_000_000, '2026-12-05', '', NOW);
    expect(move).toMatchObject({ kind: 'transfer', walletId: 'bank', toWalletId: 'cash', categoryId: null });
    await expect(repo.addTransfer('cash', 'cash', 1, '2026-12-05')).rejects.toThrow();
    await repo.setWalletActual('bank', 3_000_000);
    expect((await repo.getSettings()).walletOpening).toEqual({ bank: 5_000_000 });
    const copy = await repo.duplicateTransaction(move.id, '2026-12-06', NOW);
    expect(copy).toMatchObject({ kind: 'transfer', walletId: 'bank', toWalletId: 'cash' });
    const file = await exportBackup(NOW);
    await repo.wipeAllData();
    await importBackup(parseBackupText(JSON.stringify(file)));
    expect((await repo.getSettings()).walletOpening).toEqual({ bank: 5_000_000 });
    expect((await db.transactions.get(move.id))?.toWalletId).toBe('cash');
  });
});

describe('A-03 lưu nhiều khoản', () => {
  it('lưu theo đúng thứ tự trong câu, hoàn tác xóa đủ', async () => {
    await repo.ensureSeed(NOW);
    const saved = await repo.addTransactions(
      [
        { kind: 'expense', amount: 45_000, categoryId: 'an-uong', date: '2026-12-01', note: 'phở' },
        { kind: 'expense', amount: 60_000, categoryId: 'di-lai', date: '2026-12-01', note: 'grab' },
        { kind: 'income', amount: 2_000_000, categoryId: 'thuong', date: '2026-11-30', note: 'thưởng' },
      ],
      NOW,
    );
    expect(saved.map((t) => t.createdAt)).toEqual([NOW, NOW + 1, NOW + 2]);
    expect(await db.transactions.count()).toBe(3);
    await repo.deleteTransactions(saved.map((t) => t.id));
    expect(await db.transactions.count()).toBe(0);
  });
});
