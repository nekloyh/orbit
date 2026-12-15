import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { computeBudget } from '../domain/budget';
import { debtStatuses } from '../domain/ledgers';
import {
  BackupError,
  MAX_BACKUP_BYTES,
  backupProblem,
  backupStats,
  exportBackup,
  hasOwnData,
  importBackup,
  parseBackupText,
  previewRestore,
  readBackupFile,
  restoreErrorText,
  undoImport,
} from './backup';
import fixture from './fixtures/backup-v1.json';
import fixtureV2 from './fixtures/backup-v2.json';
import fixtureV3 from './fixtures/backup-v3.json';
import type { BodyMetric, Exercise, ExerciseLog, MachineSetup, Session, SetLog, StoredPlan } from '../domain/health/types';
import type {
  AiSettings,
  BackupData,
  BackupFile,
  Debt,
  Goal,
  Habit,
  InsightLog,
  MonthPlan,
  Recurring,
  Settings,
  Split,
  Transaction,
} from '../domain/types';
import * as repo from './repo';
import { createSplit, deleteSplit, deleteSplitGroup, restoreSplitGroup, saveSplitGroup, settleSplitPerson } from './splits';
import { monthTotals } from '../domain/budget';
import { settleLines, splitNets } from '../domain/split';
import { walletBalances } from '../domain/wallets';
import Dexie from 'dexie';
import { OrbitDB, SCHEMA_VERSION, db } from './schema';
import { COUNT_ID, LEDGER_SUMS, REV_ID, sumRowsOf } from './ledgerSums';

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
    expect(await repo.answerRecurring(r.id, '2026-12-08', true, NOW)).toBeTruthy();
    expect(await repo.answerRecurring(r.id, '2026-12-08', true, NOW)).toBeNull();
    expect(await repo.answerRecurring(r.id, '2026-12-09', false, NOW)).toBeTruthy();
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
    expect(backupStats(file.file)).toEqual({ transactions: 6, from: '2026-11-05', to: '2026-11-15' });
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
    expect(v2.file.version).toBe(4); // file version 2 được nâng lên version 4 (chưa có Chia tiền, Sức khỏe)
    expect([v2.file.data.splits, v2.file.data.splitGroups]).toEqual([[], []]);
    await importBackup(v2);
    expect(await db.transactions.count()).toBe(6);
    expect((await db.habits.orderBy('order').toArray()).map((h) => [h.name, h.perWeek, h.archived])).toEqual([
      ['Đọc sách 20 phút', 7, false],
      ['Tập gym', 3, false],
      ['Thiền', 7, true],
    ]);
    expect(await db.habitLogs.where('habitId').equals('h-read').count()).toBe(4);
    expect((await repo.getSettings()).activeTracker).toBe('habits');
    expect((await exportBackup(NOW)).version).toBe(4);
  });

  it('DL-02: từ chối nhật ký thói quen sai id hoặc trỏ tới thói quen không có', async () => {
    const wrongId = structuredClone(fixtureV2);
    wrongId.data.habitLogs[0]!.id = 'x';
    expect(() => parseBackupText(JSON.stringify(wrongId))).toThrow('lần đánh dấu thói quen thứ 1: mã phải là mã thói quen:ngày');
    const orphan = structuredClone(fixtureV2);
    orphan.data.habitLogs[0] = { id: 'h-none:2026-11-27', habitId: 'h-none', date: '2026-11-27', createdAt: 1 };
    expect(() => parseBackupText(JSON.stringify(orphan))).toThrow('lần đánh dấu thói quen thứ 1: thói quen không có trong file');
    const badGoal = structuredClone(fixtureV2);
    badGoal.data.habits[0]!.perWeek = 9;
    expect(() => parseBackupText(JSON.stringify(badGoal))).toThrow('thói quen thứ 1: perWeek phải từ 7 trở xuống');
  });

  it('từ chối file không hợp lệ và giữ nguyên dữ liệu hiện có', async () => {
    await seedEverything();
    const count = await db.transactions.count();
    expect(() => parseBackupText('không phải json')).toThrow(BackupError);
    expect(() => parseBackupText(JSON.stringify({ app: 'khac', version: 1 }))).toThrow('không phải file sao lưu của Orbit');
    expect(() => parseBackupText(JSON.stringify({ ...fixture, version: 99 }))).toThrow('bản Orbit mới hơn');
    const broken = structuredClone(fixture);
    (broken.data.transactions[0] as { amount: unknown }).amount = -5;
    expect(() => parseBackupText(JSON.stringify(broken))).toThrow('File sao lưu bị lỗi ở giao dịch thứ 1 (05/11/2026');
    expect(() => parseBackupText(JSON.stringify(broken))).toThrow('số tiền phải từ 1 trở lên');
    expect(await db.transactions.count()).toBe(count);
  });
});


/**
 * File có mọi trường tùy chọn của mọi bảng. Kiểu Required<…>: thêm trường tùy chọn vào src/domain/types.ts mà quên ở đây
 * thì test không biên dịch được. Một giao dịch mang đủ mọi trường (kể cả trường hiếm khi đi cùng nhau) vẫn hợp lệ.
 */
function everyField(): BackupFile {
  const ai: Required<AiSettings> = {
    smallModel: 'gpt-5.4-mini',
    largeModel: 'gpt-5',
    smallLimit: 2_500_000,
    largeLimit: 250_000,
    features: { parse: true, categorize: true, review: false, ask: true, habits: false, photo: true, voice: false },
    tone: 'thang',
  };
  const wallet: Required<NonNullable<Settings['wallets']>[number]> = { id: 'w-momo', name: 'MoMo', archived: true };
  const settings: Required<Settings> = {
    id: 'app',
    installedAt: 1,
    lastBackupAt: NOW,
    mutedRules: ['S-01'],
    onboardingDone: true,
    lastKind: 'save',
    schemaVersion: 5,
    persisted: true,
    diagMarker: 7,
    name: 'Lan',
    lastWalletId: 'w-momo',
    walletOpening: { cash: 100_000, 'w-momo': -5_000 },
    wallets: [{ id: 'cash', name: 'Tiền mặt' }, { id: 'bank', name: 'Ngân hàng' }, wallet],
    ai,
    activeTracker: 'habits',
    roundSeen: '2026-11',
  };
  const tx: Required<Transaction> = {
    id: 't-all',
    kind: 'transfer',
    amount: 50_000,
    categoryId: 'an-uong',
    walletId: 'cash',
    toWalletId: 'w-momo',
    fixedItemId: 'rent',
    goalId: 'g1',
    debtId: 'd1',
    recurringId: 'r1',
    incomeMonth: '2026-12',
    splitId: 's1',
    note: 'đủ trường',
    date: '2026-12-05',
    createdAt: NOW,
    updatedAt: NOW + 1,
  };
  const plan: Required<MonthPlan> = {
    month: '2026-12',
    expectedIncome: 15_000_000,
    incomeDay: 5,
    incomeWalletId: 'bank',
    fixedItems: [{ id: 'rent', name: 'Nhà', amount: 5_000_000, dueDay: 5, categoryId: 'hoa-don' }],
    savingTarget: 1_000_000,
    categoryLimits: { 'an-uong': 3_000_000 },
    carryOver: -200_000,
    settledFixedIds: ['rent'],
  };
  const recurring: Required<Recurring> = {
    id: 'r1',
    template: { kind: 'expense', amount: 260_000, categoryId: 'giai-tri', note: 'Netflix' },
    rule: 'monthly',
    dayOfMonth: 31,
    nextDate: '2026-12-31',
    active: true,
  };
  const debt: Required<Debt> = { id: 'd1', person: 'Minh', direction: 'lent', dueDate: '2026-12-20', note: 'n', createdAt: NOW, split: true };
  const goal: Required<Goal> = { id: 'g1', name: 'Tết', target: 6_000_000, deadline: '2027-02-06', archived: false, template: 'tet', createdAt: NOW };
  const insight: Required<InsightLog> = { id: 'i1', ruleId: 'W-08', subject: 'backup', txId: 't-all', shownAt: NOW, dismissed: true };
  const habit: Required<Habit> = { id: 'h1', name: 'Đọc', perWeek: 7, startDate: '2026-12-01', archived: true, archivedAt: '2026-12-09', order: 0, createdAt: NOW };
  const split: Required<Split> = {
    id: 's1',
    date: '2026-12-07',
    note: 'Cơm',
    total: 150_000,
    categoryId: 'an-uong',
    mode: 'parts',
    payer: 'Lan',
    myParts: 1,
    myShare: 50_000,
    members: [{ name: 'Lan', parts: 2, amount: 100_000 }],
    createdAt: NOW,
  };
  // Sức khỏe (file version 4): mọi trường tùy chọn, kể cả các trường dành sẵn chưa màn nào ghi (M-32).
  const exercise: Required<Exercise> = {
    id: 'dap-dui',
    name: 'Đạp đùi máy',
    equipment: 'máy',
    unit: 'kg',
    step: 5,
    setup: ['ghế'],
    regions: ['gối'],
    cues: ['Lưng sát ghế'],
    alternatives: ['plank'],
    next: 'plank',
    image: { kind: 'svg', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>' },
  };
  const storedPlan: Required<StoredPlan> = {
    id: 'p1',
    importedAt: NOW - 86_400_000,
    active: true,
    plan: {
      format: 'orbit.workout',
      version: 1,
      title: 'Lịch 2 buổi',
      weeks: 4,
      startDate: '2026-12-01',
      schedule: { daysPerWeek: 2, weekdays: [1, 4] },
      exercises: [exercise, { id: 'plank', name: 'Plank', equipment: 'thân người', unit: 'thân', step: 0, setup: [], regions: [], cues: [], alternatives: [], image: { kind: 'catalog', id: 'plank' } }],
      days: [
        {
          id: 'A',
          name: 'Buổi A',
          items: [
            { exercise: 'dap-dui', sets: 3, reps: [10, 12], load: 50, restSec: 90 },
            { exercise: 'plank', sets: 2, sec: 30, load: null, restSec: 45 },
          ],
        },
      ],
      deloadWeeks: [4],
      notes: 'Khởi động 5 phút',
    },
  };
  const setLog: Required<SetLog> = { reps: 12, load: 50, done: true, entered: true, kind: 'khởi động', extra: true };
  const exerciseLog: Required<ExerciseLog> = {
    exercise: 'dap-dui',
    planned: 'dap-dui',
    row: 0,
    sets: [setLog, { reps: 10, load: null, done: false }],
    effort: 1,
    skipped: 'khác',
    extra: true,
    group: 'A1',
    note: 'ghế số 4',
  };
  const workout: Required<Session> = {
    id: 'w1',
    planId: 'p1',
    index: 0,
    date: '2026-12-08',
    readiness: { kind: 'đau', regions: ['vai', 'gối'] },
    exercises: [exerciseLog],
    status: 'xong',
    startedAt: NOW - 7_200_000,
    finishedAt: NOW - 3_600_000,
    note: 'hơi mệt',
    kind: 'tự do',
    editedAt: NOW - 60_000,
  };
  const current: Session = {
    id: 'w2',
    planId: 'p1',
    index: 1,
    date: '2026-12-10',
    readiness: { kind: 'khỏe' },
    exercises: [{ exercise: 'dap-dui', planned: 'dap-dui', row: 0, sets: [{ reps: 10, load: 50, done: false }] }],
    status: 'đang tập',
    startedAt: NOW - 600_000,
  };
  const metric: Required<BodyMetric> = { id: 'm1', date: '2026-12-09', kg: 70.5, waistCm: 82 };
  const prefs: Required<MachineSetup> = { exercise: 'dap-dui', values: { ghế: '4' }, unit: 'nấc', step: 1, restSec: 90, note: 'máy gần cửa sổ' };
  return {
    app: 'orbit',
    version: 4,
    exportedAt: NOW,
    data: {
      transactions: [tx],
      categories: [
        { id: 'an-uong', name: 'Ăn uống', icon: '🍜', type: 'expense', order: 0, archived: false },
        { id: 'hoa-don', name: 'Hóa đơn', icon: '🏠', type: 'expense', order: 1, archived: true },
      ],
      monthPlans: [plan],
      dayMarks: [{ date: '2026-12-03', noSpend: true }],
      quickAdds: [{ id: 'q1', label: 'Gửi xe', amount: 5_000, categoryId: 'di-lai', note: 'gửi xe', order: 0 }],
      recurrings: [recurring],
      debts: [debt],
      goals: [goal],
      insightLogs: [insight],
      settings: [settings],
      habits: [habit],
      habitLogs: [{ id: 'h1:2026-12-02', habitId: 'h1', date: '2026-12-02', createdAt: NOW }],
      splits: [split],
      splitGroups: [{ id: 'sg1', name: 'Cà phê', members: ['Minh', 'Lan'], createdAt: NOW }],
      healthPlans: [storedPlan],
      workouts: [workout],
      healthCurrent: [current],
      bodyMetrics: [metric],
      exercisePrefs: [prefs],
      healthBroken: [{ key: 'orbit.health.sessions', raw: '{"v":1,"data":[' }],
    },
  };
}

const TABLES: Record<keyof BackupData, string> = {
  transactions: 'giao dịch',
  categories: 'danh mục',
  monthPlans: 'kế hoạch tháng',
  dayMarks: 'ngày không tiêu',
  quickAdds: 'nút ghi nhanh',
  recurrings: 'khoản định kỳ',
  debts: 'khoản vay',
  goals: 'quỹ',
  insightLogs: 'lưu ý',
  settings: 'cài đặt',
  habits: 'thói quen',
  habitLogs: 'lần đánh dấu thói quen',
  splits: 'lần chia tiền',
  splitGroups: 'nhóm chia tiền',
  healthPlans: 'lịch tập',
  workouts: 'buổi tập',
  healthCurrent: 'buổi đang tập',
  bodyMetrics: 'lần cân',
  exercisePrefs: 'số chỉnh máy',
  healthBroken: 'bản gốc dữ liệu Sức khỏe hỏng',
};

/** Sửa một bản sao của everyField() rồi kiểm: trả lời báo lỗi, hoặc null nếu file được nhận. */
function problemOf(edit: (d: BackupData, f: BackupFile) => void): string | null {
  const f = everyField();
  edit(f.data, f);
  try {
    parseBackupText(JSON.stringify(f));
    return null;
  } catch (e) {
    expect(e).toBeInstanceOf(BackupError);
    return (e as Error).message;
  }
}

describe('sao lưu v0.16.3: không thể làm mất dữ liệu', () => {
  it('xuất rồi nhập lại giữ đủ từng trường tùy chọn của mọi bảng', async () => {
    const file = everyField();
    await importBackup(parseBackupText(JSON.stringify(file)));
    const after = await exportBackup(NOW);
    for (const table of Object.keys(TABLES) as (keyof BackupData)[]) {
      expect((file.data[table] as unknown[]).length, table).toBeGreaterThan(0);
      expect(after.data[table], table).toStrictEqual(file.data[table]);
    }
    expect(after).toStrictEqual(file);
  });

  it('trường bản này chưa biết (file của bản mới hơn) được báo, không bỏ im lặng', () => {
    const f = everyField() as unknown as { data: { settings: Record<string, unknown>[]; transactions: Record<string, unknown>[] } };
    f.data.settings[0]!.tuongLai = 1;
    f.data.transactions[0]!.tags = ['a'];
    const checked = parseBackupText(JSON.stringify({ ...f, ghiChu: 'x' }));
    expect(checked.unknown.sort()).toEqual(['ghiChu', 'settings.tuongLai', 'transactions.tags']);
    expect(parseBackupText(JSON.stringify(everyField()))).toMatchObject({ unknown: [], invalid: [] });
  });

  it('nhập được file version 3 của bản v0.4 – v0.10: chưa có công tắc Đọc ảnh, Giọng nói thì tắt sẵn', async () => {
    const checked = parseBackupText(JSON.stringify(fixtureV3));
    expect(checked.unknown).toEqual([]);
    await importBackup(checked);
    expect(await db.transactions.count()).toBe(11);
    expect(await db.splits.count()).toBe(1);
    expect((await repo.getSettings()).ai?.features).toEqual({ parse: true, categorize: true, review: true, ask: false, habits: true, photo: false, voice: false });
    expect((await repo.verifyLedgerSums()).fixed).toEqual([]);
  });

  it('khôi phục trả bản chụp dữ liệu ngay trước đó; Hoàn tác đặt lại đúng như cũ, kể cả cài đặt AI và lần sao lưu', async () => {
    await seedEverything();
    const ai = everyField().data.settings[0]!.ai!;
    await repo.updateSettings({ ai });
    const before = await exportBackup(NOW);
    expect(hasOwnData(before.data)).toBe(true);
    // Chọn nhầm file cũ (v0.1): dữ liệu bị thay, cài đặt AI của máy giữ lại vì file không có.
    const snapshot = await importBackup(parseBackupText(JSON.stringify(fixture)));
    expect(snapshot.data).toStrictEqual(before.data);
    expect(await db.transactions.count()).toBe(6);
    expect((await repo.getSettings()).ai).toEqual(ai);
    const restored = await undoImport(snapshot);
    expect(await exportBackup(NOW)).toStrictEqual(before);
    expect(restored.data.transactions).toHaveLength(6);
    expect((await repo.verifyLedgerSums()).fixed).toEqual([]);
    // Hoàn tác của Hoàn tác (thông báo "Đã trở lại…" có Hoàn tác): về lại dữ liệu của file.
    await undoImport(restored);
    expect(await db.transactions.count()).toBe(6);
  });

  it('màn chào (chưa có dữ liệu) không cần Hoàn tác', async () => {
    await repo.ensureSeed(NOW);
    expect(hasOwnData((await exportBackup(NOW)).data)).toBe(false);
    await repo.addTransaction({ kind: 'expense', amount: 1_000, categoryId: 'an-uong', date: '2026-12-01' }, NOW);
    expect(hasOwnData((await exportBackup(NOW)).data)).toBe(true);
  });

  it('bảng xác nhận so file với dữ liệu trên máy; file cũ hơn thì báo số khoản ghi sau lúc xuất', async () => {
    await seedEverything();
    const old = await exportBackup(NOW);
    const n = old.data.transactions.length;
    await repo.addTransaction({ kind: 'expense', amount: 30_000, categoryId: 'an-uong', date: '2026-12-12' }, NOW + 60_000);
    const current = await exportBackup(NOW + 120_000);
    expect(previewRestore(old, current)).toEqual({
      file: { transactions: n, from: '2026-11-05', to: '2026-12-08' },
      current: { transactions: n + 1, from: '2026-11-05', to: '2026-12-12' },
      newer: 1,
      older: true,
      health: { moved: true, file: { plans: 0, workouts: 0, metrics: 0, current: false }, current: { plans: 0, workouts: 0, metrics: 0, current: false }, currentHas: false, lost: { workouts: 0, metrics: 0, plans: 0, setups: 0 } },
    });
    expect(previewRestore(current, old)).toMatchObject({ newer: 0, older: false });
    expect(previewRestore(current, current)).toMatchObject({ newer: 0, older: false });
    await repo.wipeAllData();
    await repo.ensureSeed(NOW + 200_000);
    expect(previewRestore(old, await exportBackup(NOW + 300_000))).toMatchObject({ current: { transactions: 0, to: null }, older: false });
  });

  it('khôi phục ghi lần sao lưu gần nhất là lúc xuất file: thẻ W-08 không nhắc ngay sau khi khôi phục', async () => {
    await repo.ensureSeed(NOW);
    await repo.updateSettings({ onboardingDone: true, lastBackupAt: NOW - 86_400_000 });
    const f = await exportBackup(NOW); // như "Sao lưu ngay": xuất file trước, ghi lastBackupAt sau
    await repo.updateSettings({ lastBackupAt: NOW });
    await importBackup(parseBackupText(JSON.stringify(f)));
    expect((await repo.getSettings()).lastBackupAt).toBe(NOW);
    const later = { ...f, data: { ...f.data, settings: [{ ...f.data.settings[0]!, lastBackupAt: NOW + 5 }] } };
    await importBackup(parseBackupText(JSON.stringify(later)));
    expect((await repo.getSettings()).lastBackupAt).toBe(NOW + 5);
  });

  it('từ chối mã trùng ở mọi bảng, kèm tên bảng và số dòng; kiểm xong trước khi xóa gì', async () => {
    for (const [table, name] of Object.entries(TABLES) as [keyof BackupData, string][]) {
      const row = (everyField().data[table] as unknown[]).length + 1;
      const message = problemOf((d) => (d[table] as unknown[]).push(structuredClone((d[table] as unknown[])[0])));
      expect(message, table).toMatch(new RegExp(`^File sao lưu bị lỗi ở ${name} thứ ${row}( \\(.*\\))?: trùng mã với ${name} thứ 1\\.$`));
    }
    // Tái hiện: id trùng từng lọt qua kiểm tra rồi bulkAdd ném "BulkError … ConstraintError".
    await seedEverything();
    const before = await exportBackup(NOW);
    const bad = structuredClone(before);
    bad.data.transactions.push({ ...bad.data.transactions[0]!, amount: 999 });
    expect(() => parseBackupText(JSON.stringify(bad))).toThrow('trùng mã với giao dịch thứ 1');
    expect(await exportBackup(NOW)).toStrictEqual(before);
  });

  it('từ chối ngày không có thật, khoản chuyển tiền thiếu hay trùng ví, ví, quỹ, khoản vay không có; nhận danh mục đã xóa', () => {
    const tx = (d: BackupData) => d.transactions[0]!;
    expect(problemOf((d) => (tx(d).date = '2026-02-31'))).toBe('File sao lưu bị lỗi ở giao dịch thứ 1 (đủ trường): ngày 2026-02-31 không có thật.');
    expect(problemOf((d) => (d.habits[0]!.startDate = '2026-1-1'))).toBe('File sao lưu bị lỗi ở thói quen thứ 1: startDate "2026-1-1" phải có dạng năm-tháng-ngày.');
    expect(problemOf((d) => (d.monthPlans[0]!.month = '2026-13'))).toBe('File sao lưu bị lỗi ở kế hoạch tháng thứ 1: tháng "2026-13" phải có dạng năm-tháng.');
    expect(problemOf((d) => delete tx(d).toWalletId)).toBe('File sao lưu bị lỗi ở giao dịch thứ 1 (05/12/2026, đủ trường): ví đến thiếu ở khoản chuyển tiền.');
    expect(problemOf((d) => (tx(d).toWalletId = 'cash'))).toBe('File sao lưu bị lỗi ở giao dịch thứ 1 (05/12/2026, đủ trường): ví đến trùng ví đi.');
    expect(problemOf((d) => (tx(d).walletId = 'ví-ma'))).toBe('File sao lưu bị lỗi ở giao dịch thứ 1 (05/12/2026, đủ trường): ví "ví-ma" không có trong danh sách ví.');
    expect(problemOf((d) => (d.settings[0]!.wallets = undefined))).toBe('File sao lưu bị lỗi ở giao dịch thứ 1 (05/12/2026, đủ trường): ví đến "w-momo" không có trong danh sách ví.');
    expect(problemOf((d) => (tx(d).goalId = 'không-có'))).toBe('File sao lưu bị lỗi ở giao dịch thứ 1 (05/12/2026, đủ trường): quỹ không có trong file.');
    expect(problemOf((d) => (tx(d).debtId = 'không-có'))).toBe('File sao lưu bị lỗi ở giao dịch thứ 1 (05/12/2026, đủ trường): khoản vay không có trong file.');
    expect(problemOf((d) => (tx(d).categoryId = 'danh-muc-da-xoa'))).toBeNull();
    expect(problemOf((d) => (d.quickAdds[0]!.categoryId = 'danh-muc-da-xoa'))).toBeNull();
    expect(problemOf((d) => ((tx(d).goalId = 'x'), (tx(d).debtId = 'y')))).toBe(
      'File sao lưu bị lỗi ở giao dịch thứ 1 (05/12/2026, đủ trường): quỹ không có trong file. Còn 1 lỗi khác.',
    );
    // Lời báo không có chữ tiếng Anh của zod.
    expect(problemOf((d) => ((tx(d) as { kind: string }).kind = 'gift'))).toBe('File sao lưu bị lỗi ở giao dịch thứ 1 (05/12/2026, đủ trường): loại có giá trị lạ.');
    expect(problemOf((d) => delete (tx(d) as Partial<Transaction>).note)).toBe('File sao lưu bị lỗi ở giao dịch thứ 1 (05/12/2026): note thiếu.');
  });

  it('số tiền lẻ từ 1 đồng: làm tròn về đồng và đếm; dưới 1 đồng, bằng 0, âm, rỗng thì từ chối', async () => {
    const f = everyField();
    f.data.transactions[0]!.amount = 100.5;
    f.data.settings[0]!.walletOpening = { cash: 100.4, 'w-momo': -99.5 };
    f.data.monthPlans[0]!.fixedItems[0]!.amount = 5_000_000.7;
    const checked = parseBackupText(JSON.stringify(f));
    expect(checked.rounded).toBe(4);
    expect(checked.file.data.transactions[0]!.amount).toBe(101);
    expect(checked.file.data.settings[0]!.walletOpening).toEqual({ cash: 100, 'w-momo': -99 });
    expect(checked.file.data.monthPlans[0]!.fixedItems[0]!.amount).toBe(5_000_001);
    expect(parseBackupText(JSON.stringify(everyField())).rounded).toBe(0);
    for (const bad of [0.5, 0, -5]) {
      expect(problemOf((d) => (d.transactions[0]!.amount = bad)), String(bad)).toBe(
        'File sao lưu bị lỗi ở giao dịch thứ 1 (05/12/2026, đủ trường): số tiền phải từ 1 trở lên.',
      );
    }
    // NaN và Infinity thành null trong JSON.
    expect(problemOf((d) => (d.transactions[0]!.amount = Number.NaN))).toBe('File sao lưu bị lỗi ở giao dịch thứ 1 (05/12/2026, đủ trường): số tiền sai kiểu.');
    // Tái hiện: số dư thực có 100,5 từng làm cả file bị từ chối với "expected int". Từ v0.16.3 repo chặn số lẻ khi ghi
    // (amountCheck), nên ghi thẳng vào kho như dữ liệu bản cũ để lại.
    await repo.ensureSeed(NOW);
    await expect(repo.setWalletActual('cash', 100.5)).rejects.toThrow('số nguyên đồng');
    await db.settings.update('app', { walletOpening: { cash: 100.5 } });
    expect(parseBackupText(JSON.stringify(await exportBackup(NOW))).rounded).toBe(1);
  });

  it('lúc sao lưu chạy đúng phần kiểm của khôi phục trên file vừa xuất', async () => {
    await seedEverything();
    expect(backupProblem(JSON.stringify(await exportBackup(NOW)))).toBeNull();
    await db.transactions.add({ id: 'x', kind: 'save', amount: 100, categoryId: null, walletId: 'cash', goalId: 'không-có', note: 'góp quỹ ma', date: '2026-12-01', createdAt: 1, updatedAt: 1 });
    expect(backupProblem(JSON.stringify(await exportBackup(NOW)))).toMatch(
      /^File sao lưu có dòng lỗi: giao dịch thứ \d+ \(01\/12\/2026, góp quỹ ma\): quỹ không có trong file\.$/,
    );
  });

  it('từ chối file quá 50 MB trước khi đọc; file đọc lỗi báo bằng lời tiếng Việt', async () => {
    let read = false;
    const huge = { size: MAX_BACKUP_BYTES + 1, text: async () => ((read = true), '') };
    await expect(readBackupFile(huge)).rejects.toThrow('quá lớn để là file sao lưu của Orbit');
    expect(read).toBe(false);
    await expect(readBackupFile({ size: 10, text: () => Promise.reject(new DOMException('x', 'NotReadableError')) })).rejects.toThrow(
      'Không đọc được file. File nằm trên iCloud Drive hay Drive thì tải về máy trước rồi chọn lại.',
    );
    expect((await readBackupFile(new Blob([JSON.stringify(fixture)]))).file.data.transactions).toHaveLength(6);
  });

  it('lỗi lúc ghi khôi phục thành lời tiếng Việt theo từng loại, không in câu lỗi tiếng Anh', () => {
    const quota = new Dexie.AbortError('Transaction aborted', new DOMException('quota', 'QuotaExceededError'));
    expect(restoreErrorText(quota)).toBe('Máy hết chỗ lưu nên chưa khôi phục được. Dữ liệu hiện tại giữ nguyên. Giải phóng bộ nhớ máy rồi thử lại.');
    expect(restoreErrorText(new Dexie.DatabaseClosedError())).toContain('Orbit vừa cập nhật ở cửa sổ khác');
    const bulk = new Dexie.BulkError('transactions.bulkAdd(): 1 of 2 operations failed', { 1: new DOMException('c', 'ConstraintError') });
    expect(restoreErrorText(bulk)).toBe('File có hai dòng trùng mã nên chưa khôi phục được. Dữ liệu hiện tại giữ nguyên.');
    expect(restoreErrorText(new Error('boom'))).toBe('Khôi phục lỗi, chưa đổi gì. Dữ liệu hiện tại giữ nguyên. Đóng app, mở lại rồi thử lại.');
  });
});

describe('D-xx hai cửa sổ cùng mở kho dữ liệu', () => {
  it('bản đang chạy gặp cửa sổ mở bản mới hơn: đóng kho, báo cần tải lại, không chặn bản mới', async () => {
    const name = 'orbit-hai-cua-so';
    await Dexie.delete(name);
    const running = new OrbitDB(name);
    await running.open();
    expect(running.access).toBe('open');
    const changes: string[] = [];
    running.onAccessChange(() => changes.push(running.access));
    class NextDB extends OrbitDB {
      constructor(n: string) {
        super(n);
        this.version(7).stores({ notes: 'id' });
      }
    }
    const next = new NextDB(name);
    await next.open(); // không treo ở bước nâng cấp
    expect(next.verno).toBe(7);
    expect(changes).toEqual(['stale']);
    // Kho đã đóng hẳn: mã cũ không tự mở lại trên lược đồ mới.
    await expect(running.transactions.count()).rejects.toMatchObject({ name: 'DatabaseClosedError' });
    next.close();
    await Dexie.delete(name);
  });

  it('cửa sổ khác giữ bản cũ mà không nhường (thẻ đang ngủ): báo "blocked", tự mở tiếp khi cửa sổ đó đóng', async () => {
    const name = 'orbit-bi-chan';
    await Dexie.delete(name);
    const old = new Dexie(name);
    old.version(4).stores({ transactions: 'id, date', settings: 'id' });
    old.on('versionchange', () => false); // thẻ ngủ không chạy được lệnh đóng
    await old.open();
    const app = new OrbitDB(name);
    const blocked = new Promise<void>((resolve) => app.onAccessChange(() => app.access === 'blocked' && resolve()));
    const opening = app.open();
    await blocked;
    old.close();
    await opening;
    expect(app.access).toBe('open');
    expect(app.verno).toBe(6);
    app.close();
    await Dexie.delete(name);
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
    expect(await repo.answerRecurring(r.id, '2026-12-15', true, NOW)).toBeTruthy();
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
    // Khôi phục ghi lần sao lưu gần nhất là lúc xuất file (v0.16.3); mọi trường khác giữ nguyên.
    expect(await exportBackup(NOW)).toStrictEqual({ ...before, data: { ...before.data, settings: [{ ...before.data.settings[0]!, lastBackupAt: NOW }] } });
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
    const { file } = parseBackupText(JSON.stringify(await exportBackup(NOW)));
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

describe('DL-01 nâng cấp IndexedDB lên version 6 (M-32, Sức khỏe vào IndexedDB)', () => {
  const HEALTH_TABLES = ['healthPlans', 'workouts', 'healthCurrent', 'bodyMetrics', 'exercisePrefs', 'healthBroken', 'healthMeta'];

  it('mở dữ liệu version 5 (v0.15 – v0.17.4, có dữ liệu tài chính) bằng version 6: giữ nguyên mọi bảng và các tổng, thêm bảy bảng Sức khỏe rỗng', async () => {
    const name = 'orbit-nang-cap-v5';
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
    old.version(3).stores({ habits: 'id, order', habitLogs: 'id, habitId, date' });
    old.version(4).stores({
      transactions: 'id, date, kind, categoryId, fixedItemId, goalId, debtId, recurringId, splitId',
      splits: 'id, date, createdAt',
      splitGroups: 'id',
    });
    old.version(5).stores({ ledgerSums: 'id' });
    await old.open();
    const txs: Transaction[] = [
      { id: 't1', kind: 'expense', amount: 45_000, categoryId: 'an-uong', walletId: 'cash', note: 'phở', date: '2026-11-30', createdAt: 1, updatedAt: 1 },
      { id: 't2', kind: 'income', amount: 15_000_000, categoryId: 'luong', walletId: 'bank', note: '', date: '2026-12-05', incomeMonth: '2026-12', createdAt: 2, updatedAt: 2 },
      { id: 't3', kind: 'save', amount: 1_000_000, categoryId: null, walletId: 'bank', goalId: 'g1', note: '', date: '2026-12-06', createdAt: 3, updatedAt: 3 },
      { id: 't4', kind: 'lend', amount: 500_000, categoryId: null, walletId: 'cash', debtId: 'd1', note: 'Minh', date: '2026-12-02', createdAt: 4, updatedAt: 4 },
      { id: 't5', kind: 'transfer', amount: 200_000, categoryId: null, walletId: 'bank', toWalletId: 'cash', note: '', date: '2026-12-07', createdAt: 5, updatedAt: 5 },
    ];
    const sums = [...Object.entries(sumRowsOf(txs)).map(([id, value]) => ({ id, value })), { id: COUNT_ID, value: txs.length }, { id: REV_ID, value: 7 }];
    await old.table('transactions').bulkAdd(txs);
    await old.table(LEDGER_SUMS).bulkAdd(sums);
    await old.table('goals').add({ id: 'g1', name: 'Quỹ Tết', target: 6_000_000, createdAt: 1 });
    await old.table('debts').add({ id: 'd1', person: 'Minh', direction: 'lent', createdAt: 1 });
    await old.table('habits').add({ id: 'h', name: 'Đọc', perWeek: 7, startDate: '2026-11-01', archived: false, order: 0, createdAt: 1 });
    await old.table('secrets').add({ id: 'openai', value: 'sk-test-khong-phai-key-that', savedAt: 1 });
    await old.table('settings').add({ id: 'app', installedAt: 1, mutedRules: [], onboardingDone: true, lastKind: 'expense', schemaVersion: 5 });
    old.close();

    const next = new OrbitDB(name);
    await next.open();
    expect(SCHEMA_VERSION).toBe(6);
    expect(next.verno).toBe(SCHEMA_VERSION);
    expect(await next.transactions.orderBy('id').toArray()).toEqual(txs);
    const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
    expect(await next.ledgerSums.toArray()).toEqual([...sums].sort(byId));
    expect(await next.goals.get('g1')).toMatchObject({ name: 'Quỹ Tết' });
    expect(await next.debts.get('d1')).toMatchObject({ person: 'Minh' });
    expect(await next.habits.count()).toBe(1);
    expect((await next.secrets.get('openai'))?.value).toBe('sk-test-khong-phai-key-that');
    expect((await next.settings.get('app'))?.schemaVersion).toBe(5);
    expect(next.tables.map((t) => t.name)).toEqual(expect.arrayContaining(HEALTH_TABLES));
    expect(await Promise.all(HEALTH_TABLES.map((t) => next.table(t).count()))).toEqual(HEALTH_TABLES.map(() => 0));

    // Các tổng vẫn chạy trên lược đồ mới: ghi thêm một khoản thì tổng ví và số dòng đổi theo.
    const cash = (await next.ledgerSums.get('w:cash'))!.value;
    await next.transactions.add({ id: 't6', kind: 'expense', amount: 30_000, categoryId: 'an-uong', walletId: 'cash', note: '', date: '2026-12-08', createdAt: 6, updatedAt: 6 });
    expect((await next.ledgerSums.get('w:cash'))!.value).toBe(cash - 30_000);
    expect((await next.ledgerSums.get(COUNT_ID))!.value).toBe(txs.length + 1);
    next.close();
    await Dexie.delete(name);
  });

  it('bảng Sức khỏe theo đúng khóa chính và chỉ mục; cân hai lần cùng ngày vẫn là hai dòng (dữ liệu cũ có thể có)', async () => {
    const name = 'orbit-bang-suc-khoe';
    await Dexie.delete(name);
    const d = new OrbitDB(name);
    await d.open();
    const schemaOf = (t: string) => {
      const s = d.table(t).schema;
      return [s.primKey.keyPath, ...s.indexes.map((i) => i.keyPath)];
    };
    expect(HEALTH_TABLES.map(schemaOf)).toEqual([['id', 'importedAt'], ['id', 'planId', 'date'], ['id'], ['id', 'date'], ['exercise'], ['key'], ['key']]);
    await d.bodyMetrics.bulkAdd([
      { id: 'm1', date: '2026-12-10', kg: 70 },
      { id: 'm2', date: '2026-12-10', kg: 70.4, waistCm: 82 },
    ]);
    expect(await d.bodyMetrics.where('date').equals('2026-12-10').count()).toBe(2);
    await d.exercisePrefs.put({ exercise: 'keo-xo-may', values: { ghế: '4' }, restSec: 90 });
    expect(await d.exercisePrefs.get('keo-xo-may')).toEqual({ exercise: 'keo-xo-may', values: { ghế: '4' }, restSec: 90 });
    await d.healthMeta.put({ key: 'rev', by: 'cua-so-1' });
    expect(await d.healthMeta.get('rev')).toEqual({ key: 'rev', by: 'cua-so-1' });
    d.close();
    await Dexie.delete(name);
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
    expect(next.verno).toBe(6);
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
    expect(next.verno).toBe(6);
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
