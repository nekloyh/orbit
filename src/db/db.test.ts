import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { computeBudget } from '../domain/budget';
import { debtStatuses } from '../domain/ledgers';
import { BackupError, backupStats, exportBackup, importBackup, parseBackupText } from './backup';
import fixture from './fixtures/backup-v1.json';
import fixtureV2 from './fixtures/backup-v2.json';
import * as repo from './repo';
import { createSplit, deleteSplit, deleteSplitGroup, restoreSplitGroup, saveSplitGroup, settleSplitPerson } from './splits';
import { monthTotals } from '../domain/budget';
import { settleLines, splitNets } from '../domain/split';
import { walletBalances } from '../domain/wallets';
import Dexie from 'dexie';
import { OrbitDB, db } from './schema';

const NOW = new Date('2026-12-10T09:00:00').getTime();

beforeEach(async () => {
  await repo.wipeAllData();
});

async function seedEverything() {
  await repo.ensureSeed(NOW);
  await repo.savePlan({
    month: '2026-12',
    expectedIncome: 15_000_000,
    incomeDay: 5,
    incomeWalletId: 'bank',
    fixedItems: [{ id: 'rent', name: 'Tiền nhà', amount: 5_000_000, dueDay: 5, categoryId: 'hoa-don' }],
    savingTarget: 2_000_000,
    categoryLimits: { 'an-uong': 3_000_000, 'giai-tri': 500_000 },
    carryOver: 0,
  });
  await repo.addTransaction({ kind: 'expense', amount: 45_000, categoryId: 'an-uong', date: '2026-12-01', note: ' phở ' }, NOW);
  await repo.addTransaction({ kind: 'income', amount: 15_000_000, categoryId: 'luong', date: '2026-12-05' }, NOW);
  await repo.receiveIncome('2026-11', 14_000_000, '2026-11-05', 'bank', NOW);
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
  const read = await repo.createHabit({ name: 'Đọc sách', perWeek: 7 }, '2026-12-01', NOW);
  await repo.createHabit({ name: 'Gym', perWeek: 3 }, '2026-12-01', NOW);
  await repo.setHabitDone(read.id, '2026-12-02', true, NOW);
  await repo.setActiveTracker('habits');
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

  it('"Đã nhận" thu nhập dự kiến: khoản thu vào ví nhận, danh mục Lương, gắn tháng; Lương đã ẩn thì dùng danh mục thu đầu tiên', async () => {
    await repo.ensureSeed(NOW);
    const t = await repo.receiveIncome('2026-12', 14_800_000, '2026-12-05', 'cash', NOW);
    expect(t).toMatchObject({ kind: 'income', amount: 14_800_000, categoryId: 'luong', walletId: 'cash', incomeMonth: '2026-12', note: 'Thu nhập tháng 12' });
    await db.categories.update('luong', { archived: true });
    expect((await repo.receiveIncome('2026-12', 1, '2026-12-05', 'bank', NOW)).categoryId).toBe('thuong');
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
    await createSplit({ date: '2026-12-07', note: 'Trà sữa', total: 120_000, categoryId: 'ca-phe', walletId: 'bank', mode: 'parts', myParts: 2, others: [{ name: 'Minh', parts: 1 }, { name: 'Lan', parts: 1 }], payer: null }, NOW);
    await createSplit({ date: '2026-12-08', note: 'Cơm', total: 150_000, categoryId: 'an-uong', walletId: 'cash', mode: 'equal', myParts: 1, others: [{ name: 'Lan', parts: 1 }, { name: '', parts: 1 }], payer: 'Lan' }, NOW + 5);
    await saveSplitGroup({ name: 'Cà phê', members: ['Minh', 'Lan'] }, NOW);
    const before = await exportBackup(NOW);
    const text = JSON.stringify(before);
    await repo.wipeAllData();
    expect(await db.transactions.count()).toBe(0);
    await importBackup(parseBackupText(text));
    const after = await exportBackup(NOW);
    expect(after).toStrictEqual(before);
    expect(after.data.transactions.length).toBeGreaterThan(5);
    expect([after.data.splits.length, after.data.splitGroups.length, after.data.debts.filter((d) => d.split).length]).toEqual([2, 1, 3]);
    expect(after.data.transactions.filter((t) => t.splitId)).toHaveLength(5);
  });

  it('nhập được file sao lưu mẫu của phiên bản 1', async () => {
    const file = parseBackupText(JSON.stringify(fixture));
    await importBackup(file);
    expect(await db.transactions.count()).toBe(6);
    expect(backupStats(file)).toEqual({ transactions: 6, from: '2026-11-05', to: '2026-11-15' });
    expect((await repo.getSettings()).mutedRules).toEqual(['S-01']);
  });

  it('DL-02: file version 1 nhập được với thói quen rỗng; file mẫu version 2 nhập đủ thói quen và tracker đang mở', async () => {
    await seedEverything();
    expect(await db.habits.count()).toBe(2);
    await importBackup(parseBackupText(JSON.stringify(fixture)));
    expect(await db.habits.count()).toBe(0);
    expect(await db.habitLogs.count()).toBe(0);
    expect((await repo.getSettings()).activeTracker).toBeUndefined();

    const v2 = parseBackupText(JSON.stringify(fixtureV2));
    expect(v2.version).toBe(3); // file version 2 được nâng lên version 3 (chưa có Chia tiền)
    expect([v2.data.splits, v2.data.splitGroups]).toEqual([[], []]);
    await importBackup(v2);
    expect(await db.transactions.count()).toBe(6);
    expect((await db.habits.orderBy('order').toArray()).map((h) => [h.name, h.perWeek, h.archived])).toEqual([
      ['Đọc sách 20 phút', 7, false],
      ['Tập gym', 3, false],
      ['Thiền', 7, true],
    ]);
    expect(await db.habitLogs.where('habitId').equals('h-read').count()).toBe(4);
    expect((await repo.getSettings()).activeTracker).toBe('habits');
    expect((await exportBackup(NOW)).version).toBe(3);
  });

  it('DL-02: từ chối nhật ký thói quen sai id hoặc trỏ tới thói quen không có', async () => {
    const wrongId = structuredClone(fixtureV2);
    wrongId.data.habitLogs[0]!.id = 'x';
    expect(() => parseBackupText(JSON.stringify(wrongId))).toThrow(/habitLogs\.0\.id/);
    const orphan = structuredClone(fixtureV2);
    orphan.data.habitLogs[0] = { id: 'h-none:2026-11-27', habitId: 'h-none', date: '2026-11-27', createdAt: 1 };
    expect(() => parseBackupText(JSON.stringify(orphan))).toThrow('không có thói quen này');
    const badGoal = structuredClone(fixtureV2);
    badGoal.data.habits[0]!.perWeek = 9;
    expect(() => parseBackupText(JSON.stringify(badGoal))).toThrow(/habits\.0\.perWeek/);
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

describe('D-59 danh sách ví', () => {
  it('thêm, đổi tên, ẩn ví; tên trùng hay rỗng bị chặn; Tiền mặt không ẩn được; sao lưu giữ danh sách ví', async () => {
    const id = await repo.addWallet('  Vietcombank ');
    await repo.addWallet('MoMo');
    await expect(repo.addWallet('vietcombank')).rejects.toThrow('Đã có ví tên này');
    await expect(repo.addWallet('   ')).rejects.toThrow('Chưa đặt tên ví');
    await repo.renameWallet('bank', 'Techcombank');
    await repo.setWalletArchived(id, true);
    await expect(repo.setWalletArchived('cash', true)).rejects.toThrow('Tiền mặt');
    // Hiện lại một ví trùng tên với ví đang dùng thì bị chặn.
    await repo.addWallet('Vietcombank');
    await expect(repo.setWalletArchived(id, false)).rejects.toThrow('Đã có ví tên này');

    const before = await exportBackup(NOW);
    expect((await repo.getSettings()).wallets?.map((w) => [w.name, !!w.archived])).toEqual([
      ['Tiền mặt', false],
      ['Techcombank', false],
      ['Ví điện tử', false],
      ['Vietcombank', true],
      ['MoMo', false],
      ['Vietcombank', false],
    ]);
    await importBackup(parseBackupText(JSON.stringify(before)));
    expect(await exportBackup(NOW)).toStrictEqual(before);
  });

  it('D-60: ví đã ẩn không nhận khoản mới qua ví lần trước hay Nhân bản; hiện lại ví vẫn giữ giới hạn số ví', async () => {
    await repo.ensureSeed(NOW);
    const momo = await repo.addWallet('MoMo');
    await repo.updateSettings({ lastWalletId: momo });
    const kept = await repo.addTransaction({ kind: 'expense', amount: 30_000, categoryId: 'an-uong', date: '2026-12-01', walletId: momo });
    await repo.addTransaction({ kind: 'income', amount: 30_000, categoryId: 'thuong', date: '2026-12-01', walletId: momo });
    await repo.setWalletArchived(momo, true);
    const auto = await repo.addTransaction({ kind: 'expense', amount: 100_000, categoryId: 'an-uong', date: '2026-12-02' });
    expect(auto.walletId).toBe('cash');
    const copy = await repo.duplicateTransaction(kept.id, '2026-12-02');
    expect(copy?.walletId).toBe('cash');

    for (let i = (await repo.getSettings()).wallets!.filter((w) => !w.archived).length; i < 12; i++) await repo.addWallet(`Ví ${i}`);
    await expect(repo.setWalletArchived(momo, false)).rejects.toThrow('Tối đa 12 ví');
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

describe('H-02, H-03 thói quen trong kho dữ liệu', () => {
  it('tạo theo thứ tự, sửa, ẩn; mục tiêu kẹp trong 1–7 ngày mỗi tuần', async () => {
    const a = await repo.createHabit({ name: ' Đọc sách ', perWeek: 7 }, '2026-12-01', NOW);
    const b = await repo.createHabit({ name: 'Gym', perWeek: 12 }, '2026-12-01', NOW);
    expect([a.order, b.order, a.name, b.perWeek]).toEqual([0, 1, 'Đọc sách', 7]);
    await repo.updateHabit(b.id, { name: '  ', perWeek: 0, archived: true });
    expect(await db.habits.get(b.id)).toMatchObject({ name: 'Gym', perWeek: 1, archived: true });
  });

  it('check-in: chạm lại để bỏ, không tạo trùng; check-in bù trước ngày bắt đầu lùi ngày bắt đầu, bỏ check-in bù thì tiến lại', async () => {
    const h = await repo.createHabit({ name: 'Chạy', perWeek: 7 }, '2026-12-10', NOW); // NOW là 10/12
    expect(await repo.setHabitDone(h.id, '2026-12-10', true, NOW)).toBeNull();
    await repo.setHabitDone(h.id, '2026-12-10', true, NOW);
    expect(await db.habitLogs.count()).toBe(1);
    await repo.setHabitDone(h.id, '2026-12-10', false, NOW);
    expect(await db.habitLogs.count()).toBe(0);
    expect((await db.habits.get(h.id))?.startDate).toBe('2026-12-10');

    expect(await repo.setHabitDone(h.id, '2026-12-08', true, NOW)).toBe('2026-12-10');
    expect(await repo.setHabitDone(h.id, '2026-12-07', true, NOW)).toBe('2026-12-08');
    expect((await db.habits.get(h.id))?.startDate).toBe('2026-12-07');
    // Bỏ 07/12: ngày bắt đầu tiến tới check-in bù sớm nhất còn lại (08/12); bỏ nốt thì về ngày tạo.
    await repo.setHabitDone(h.id, '2026-12-07', false, NOW);
    expect((await db.habits.get(h.id))?.startDate).toBe('2026-12-08');
    await repo.setHabitDone(h.id, '2026-12-08', false, NOW);
    expect((await db.habits.get(h.id))?.startDate).toBe('2026-12-10');
  });

  it('ẩn ghi ngày ẩn, hiện lại xóa ngày ẩn; mục tiêu không phải số thì giữ giá trị cũ', async () => {
    const h = await repo.createHabit({ name: 'Gym', perWeek: Number.NaN }, '2026-12-01', NOW);
    expect(h.perWeek).toBe(7);
    await repo.updateHabit(h.id, { perWeek: 3 });
    await repo.updateHabit(h.id, { perWeek: Number.NaN, archived: true }, '2026-12-05');
    expect(await db.habits.get(h.id)).toMatchObject({ perWeek: 3, archived: true, archivedAt: '2026-12-05' });
    await repo.updateHabit(h.id, { archived: true }, '2026-12-09');
    expect((await db.habits.get(h.id))?.archivedAt).toBe('2026-12-05'); // ẩn lại không đổi ngày ẩn
    await repo.updateHabit(h.id, { archived: false });
    const shown = await db.habits.get(h.id);
    expect(shown?.archived).toBe(false);
    expect(shown && 'archivedAt' in shown).toBe(false);
    const file = parseBackupText(JSON.stringify(await exportBackup(NOW)));
    expect(file.data.habits[0]?.perWeek).toBe(3);
  });

  it('nhớ tracker đang mở; xóa dữ liệu xóa cả thói quen', async () => {
    await repo.ensureSeed(NOW);
    await repo.setActiveTracker('habits');
    expect((await repo.getSettings()).activeTracker).toBe('habits');
    await repo.createHabit({ name: 'Đọc', perWeek: 7 }, '2026-12-01', NOW);
    await repo.wipeAllData();
    expect(await db.habits.count()).toBe(0);
  });
});

describe('G-10 chia tiền trong kho dữ liệu', () => {
  const base = { date: '2026-12-07', note: 'Trà sữa', categoryId: 'ca-phe', walletId: 'bank', mode: 'equal' as const, myParts: 1 };

  it('mình trả 120k chia 3: chi phần mình 40k, cho Minh và Lan vay mỗi người 40k; chỉ 40k tính vào chi tiêu, ví trừ đủ 120k', async () => {
    await repo.ensureSeed(NOW);
    const { split, txs } = await createSplit({ ...base, total: 120_000, others: [{ name: 'Minh', parts: 1 }, { name: 'Lan', parts: 1 }], payer: null }, NOW);
    expect(txs.map((t) => [t.kind, t.amount, t.walletId, t.splitId === split.id, t.note])).toEqual([
      ['expense', 40_000, 'bank', true, 'Trà sữa'],
      ['lend', 40_000, 'bank', true, 'Trà sữa'],
      ['lend', 40_000, 'bank', true, 'Trà sữa'],
    ]);
    expect(split).toMatchObject({ myShare: 40_000, members: [{ name: 'Minh', amount: 40_000 }, { name: 'Lan', amount: 40_000 }] });
    const all = await db.transactions.toArray();
    expect(monthTotals(all, '2026-12').expense).toBe(40_000);
    expect(walletBalances(all).bank).toBe(-120_000);
    const debts = await db.debts.toArray();
    expect(debts.map((d) => [d.person, d.direction, d.split])).toEqual(expect.arrayContaining([['Minh', 'lent', true], ['Lan', 'lent', true]]));
  });

  it('người khác trả: chi phần mình, đi vay phần mình với người trả; ví không đổi; lần chia sau cộng vào khoản chia tiền cũ của người đó', async () => {
    await repo.ensureSeed(NOW);
    await createSplit({ ...base, total: 120_000, others: [{ name: 'Minh', parts: 1 }, { name: 'Lan', parts: 1 }], payer: null }, NOW);
    const { txs } = await createSplit({ ...base, note: 'Cơm', total: 150_000, others: [{ name: 'lan', parts: 1 }, { name: '', parts: 1 }], payer: 'lan' }, NOW + 10);
    expect(txs.map((t) => [t.kind, t.amount])).toEqual([['expense', 50_000], ['borrow', 50_000]]);
    await createSplit({ ...base, note: 'Bánh', total: 60_000, others: [{ name: 'LAN', parts: 1 }], payer: null }, NOW + 20);
    // Một khoản cho vay chia tiền cho Lan (cộng dồn 40k + 30k), một khoản đi vay chia tiền với Lan, không tạo khoản Lan mới.
    expect((await db.debts.toArray()).filter((d) => d.person.toLowerCase() === 'lan').map((d) => d.direction).sort()).toEqual(['borrowed', 'lent']);
    const all = await db.transactions.toArray();
    expect(walletBalances(all).bank).toBe(-120_000 - 60_000); // khoản người khác trả không làm đổi ví
    expect(monthTotals(all, '2026-12').expense).toBe(40_000 + 50_000 + 30_000);
    const lan = splitNets(await db.debts.toArray(), all).find((p) => p.person.toLowerCase() === 'lan')!;
    expect([lan.owedToMe, lan.iOwe, lan.net]).toEqual([70_000, 50_000, 20_000]);
  });

  it('"Đã nhận đủ": thu và trả bù trừ trong một lần, ví đổi đúng số ròng; hoàn tác xóa cả hai', async () => {
    await repo.ensureSeed(NOW);
    await createSplit({ ...base, total: 120_000, others: [{ name: 'Minh', parts: 1 }, { name: 'Lan', parts: 1 }], payer: null }, NOW);
    await createSplit({ ...base, note: 'Cơm', total: 150_000, others: [{ name: 'Lan', parts: 1 }, { name: '', parts: 1 }], payer: 'Lan' }, NOW + 10);
    const nets = splitNets(await db.debts.toArray(), await db.transactions.toArray());
    const lan = nets.find((p) => p.person === 'Lan')!;
    expect(lan.net).toBe(-10_000);
    const before = walletBalances(await db.transactions.toArray()).cash;
    const settled = await settleSplitPerson(settleLines(lan), '2026-12-09', 'cash', NOW + 20);
    expect(settled.map((t) => [t.kind, t.amount, t.walletId])).toEqual([['collect', 40_000, 'cash'], ['repay', 50_000, 'cash']]);
    const after = await db.transactions.toArray();
    expect(walletBalances(after).cash - before).toBe(-10_000);
    expect(splitNets(await db.debts.toArray(), after).map((p) => p.person)).toEqual(['Minh']);
    expect(monthTotals(after, '2026-12').expense).toBe(90_000); // thu, trả nợ không tính vào chi tiêu
    await repo.deleteTransactions(settled.map((t) => t.id));
    expect(splitNets(await db.debts.toArray(), await db.transactions.toArray()).find((p) => p.person === 'Lan')?.net).toBe(-10_000);
  });

  it('xóa cả lần chia đã trả đủ: tiền đã nhận thành tiền trả dư; tất toán trả lại, ví và khoản về 0', async () => {
    await repo.ensureSeed(NOW);
    const { split } = await createSplit({ ...base, total: 60_000, others: [{ name: 'Minh', parts: 1 }], payer: null, walletId: 'cash' }, NOW);
    const [minh] = splitNets(await db.debts.toArray(), await db.transactions.toArray());
    await settleSplitPerson(settleLines(minh!), '2026-12-08', 'cash', NOW + 1);
    expect(splitNets(await db.debts.toArray(), await db.transactions.toArray())).toEqual([]);
    await deleteSplit(split.id);
    const [credit] = splitNets(await db.debts.toArray(), await db.transactions.toArray());
    expect(credit).toMatchObject({ person: 'Minh', iOwe: 30_000, net: -30_000 });
    expect(walletBalances(await db.transactions.toArray()).cash).toBe(30_000);
    await settleSplitPerson(settleLines(credit!), '2026-12-09', 'cash', NOW + 2);
    const all = await db.transactions.toArray();
    expect(walletBalances(all).cash).toBe(0);
    expect(splitNets(await db.debts.toArray(), all)).toEqual([]);
    expect(debtStatuses(await db.debts.toArray(), all, '2026-12-09')[0]).toMatchObject({ remaining: 0 });
    expect(monthTotals(all, '2026-12').expense).toBe(0);
  });

  it('hoàn tác một lần chia xóa hết giao dịch của lần chia và khoản chia tiền chỉ có lần đó; khoản đã có từ trước thì giữ', async () => {
    await repo.ensureSeed(NOW);
    const first = await createSplit({ ...base, total: 90_000, others: [{ name: 'Minh', parts: 1 }], payer: null }, NOW);
    const second = await createSplit({ ...base, total: 120_000, others: [{ name: 'Minh', parts: 1 }, { name: 'Lan', parts: 1 }], payer: null }, NOW + 10);
    await deleteSplit(second.split.id);
    expect((await db.transactions.toArray()).map((t) => t.splitId)).toEqual([first.split.id, first.split.id]);
    expect((await db.debts.toArray()).map((d) => d.person)).toEqual(['Minh']);
    expect(await db.splits.count()).toBe(1);
    await deleteSplit(first.split.id);
    expect([await db.transactions.count(), await db.debts.count(), await db.splits.count()]).toEqual([0, 0, 0]);
  });

  it('thiếu tên khi mình trả thì không ghi gì; khoản vay thường của cùng người không bị dùng chung', async () => {
    await repo.ensureSeed(NOW);
    await repo.createDebt({ person: 'Minh', direction: 'lent' }, 500_000, '2026-12-01', NOW);
    await expect(createSplit({ ...base, total: 90_000, others: [{ name: 'Minh', parts: 1 }, { name: '', parts: 1 }], payer: null }, NOW)).rejects.toThrow('Nhập tên người còn lại');
    expect([await db.splits.count(), await db.transactions.count()]).toEqual([0, 1]);
    await createSplit({ ...base, total: 90_000, others: [{ name: 'Minh', parts: 1 }], payer: null }, NOW);
    expect((await db.debts.toArray()).map((d) => !!d.split).sort()).toEqual([false, true]);
  });

  it('nhóm: lưu, sửa tên và người (bỏ trùng), xóa và khôi phục', async () => {
    const g = await saveSplitGroup({ name: ' Cà phê ', members: ['Minh', 'Lan', ' minh '] }, NOW);
    expect(g).toMatchObject({ name: 'Cà phê', members: ['Minh', 'Lan'] });
    const edited = await saveSplitGroup({ id: g.id, name: 'Cà phê sáng', members: ['Minh', 'Lan', 'Tú'] }, NOW + 1);
    expect(edited).toMatchObject({ id: g.id, createdAt: NOW, members: ['Minh', 'Lan', 'Tú'] });
    expect(await db.splitGroups.count()).toBe(1);
    const removed = await deleteSplitGroup(g.id);
    expect(await db.splitGroups.count()).toBe(0);
    await restoreSplitGroup(removed!);
    expect(await db.splitGroups.get(g.id)).toEqual(edited);
  });
});

describe('DL-01 nâng cấp IndexedDB lên version 4', () => {
  it('mở dữ liệu version 3 (v0.3, có thói quen) bằng version 4: giữ nguyên, có bảng Chia tiền rỗng, tìm được theo splitId', async () => {
    const name = 'orbit-nang-cap-v3';
    await Dexie.delete(name);
    const old = new Dexie(name);
    old.version(1).stores({ transactions: 'id, date, kind, categoryId, fixedItemId, goalId, debtId, recurringId', settings: 'id' });
    old.version(3).stores({ habits: 'id, order', habitLogs: 'id, habitId, date' });
    await old.open();
    await old.table('transactions').add({ id: 't1', kind: 'expense', amount: 45_000, categoryId: 'an-uong', walletId: 'cash', note: 'phở', date: '2026-11-30', createdAt: 1, updatedAt: 1 });
    await old.table('habits').add({ id: 'h', name: 'Đọc', perWeek: 7, startDate: '2026-11-01', archived: false, order: 0, createdAt: 1 });
    old.close();
    const next = new OrbitDB(name);
    await next.open();
    expect(next.verno).toBe(5);
    expect(await next.ledgerSums.get('w:cash')).toEqual({ id: 'w:cash', value: -45_000 });
    expect(await next.transactions.get('t1')).toMatchObject({ note: 'phở' });
    expect(await next.habits.count()).toBe(1);
    expect([await next.splits.count(), await next.splitGroups.count(), await next.transactions.where('splitId').equals('x').count()]).toEqual([0, 0, 0]);
    next.close();
    await Dexie.delete(name);
  });
});

describe('DL-01 nâng cấp IndexedDB lên version 3', () => {
  it('mở dữ liệu version 2 (có key AI, bộ đếm) bằng version 3: giữ nguyên mọi thứ, có thêm bảng thói quen rỗng', async () => {
    const name = 'orbit-nang-cap';
    await Dexie.delete(name);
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
    await old.open();
    await old.table('transactions').add({ id: 't1', kind: 'expense', amount: 45_000, categoryId: 'an-uong', walletId: 'cash', note: 'phở', date: '2026-11-30', createdAt: 1, updatedAt: 1 });
    await old.table('secrets').add({ id: 'openai', value: 'sk-test-khong-phai-key-that', savedAt: 1 });
    await old.table('aiUsage').add({ id: '2026-11-30:small', date: '2026-11-30', tier: 'small', tokens: 420, calls: 1 });
    await old.table('settings').add({ id: 'app', installedAt: 1, mutedRules: [], onboardingDone: true, lastKind: 'expense', schemaVersion: 2 });
    old.close();

    const next = new OrbitDB(name);
    await next.open();
    expect(next.verno).toBe(5);
    expect(await next.transactions.get('t1')).toMatchObject({ amount: 45_000, note: 'phở' });
    expect((await next.secrets.get('openai'))?.value).toBe('sk-test-khong-phai-key-that');
    expect((await next.aiUsage.get('2026-11-30:small'))?.tokens).toBe(420);
    expect(await next.habits.count()).toBe(0);
    expect(await next.habitLogs.count()).toBe(0);
    next.close();
    await Dexie.delete(name);
  });

  it('mở dữ liệu version 1 (v0.1) bằng version 3: giữ giao dịch, có đủ bảng AI và thói quen', async () => {
    const name = 'orbit-nang-cap-v1';
    await Dexie.delete(name);
    const old = new Dexie(name);
    old.version(1).stores({ transactions: 'id, date, kind, categoryId, fixedItemId, goalId, debtId, recurringId', settings: 'id' });
    await old.open();
    await old.table('transactions').add({ id: 't1', kind: 'income', amount: 15_000_000, categoryId: 'luong', walletId: 'cash', note: '', date: '2026-11-05', createdAt: 1, updatedAt: 1 });
    old.close();
    const next = new OrbitDB(name);
    await next.open();
    expect((await next.transactions.get('t1'))?.amount).toBe(15_000_000);
    expect([await next.secrets.count(), await next.habits.count()]).toEqual([0, 0]);
    next.close();
    await Dexie.delete(name);
  });
});
