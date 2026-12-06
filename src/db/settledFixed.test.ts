import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { billsOf, computeBudget } from '../domain/budget';
import { exportBackup, importBackup, parseBackupText } from './backup';
import * as repo from './repo';
import { db } from './schema';

const NOW = new Date('2026-12-10T09:00:00').getTime();

beforeEach(async () => {
  await repo.wipeAllData();
  await repo.ensureSeed(NOW);
  await repo.savePlan({
    month: '2026-12',
    expectedIncome: 10_000_000,
    fixedItems: [{ id: 'rent', name: 'Tiền nhà', amount: 5_000_000, dueDay: 5, categoryId: 'hoa-don' }],
    savingTarget: 0,
    categoryLimits: {},
    carryOver: 0,
  });
  await repo.payBill('2026-12', 'rent', 4_000_000, '2026-12-05', NOW);
});

describe('Quyết định 1: "Đủ rồi" cho khoản cố định trả một phần', () => {
  it('chốt thì phần thiếu về tiền để tiêu; hoàn tác bỏ chốt; chốt hai lần không nhân đôi', async () => {
    const left = async () => computeBudget((await db.monthPlans.get('2026-12'))!, await repo.transactionsInMonth('2026-12'), '2026-12-10').flexLeft;
    expect(await left()).toBe(5_000_000);
    await repo.setFixedSettled('2026-12', 'rent', true);
    await repo.setFixedSettled('2026-12', 'rent', true);
    expect((await db.monthPlans.get('2026-12'))!.settledFixedIds).toEqual(['rent']);
    expect(await left()).toBe(6_000_000);
    const plan = (await db.monthPlans.get('2026-12'))!;
    expect(billsOf(plan, await repo.transactionsInMonth('2026-12'), '2026-12-10')[0]?.status).toBe('paid');
    await repo.setFixedSettled('2026-12', 'rent', false);
    expect('settledFixedIds' in (await db.monthPlans.get('2026-12'))!).toBe(false);
    expect(await left()).toBe(5_000_000);
  });

  it('kế hoạch tháng sau không chép "Đủ rồi"', async () => {
    await repo.setFixedSettled('2026-12', 'rent', true);
    const jan = await repo.draftPlan('2027-01');
    expect('settledFixedIds' in jan).toBe(false);
    // Tiền dư dời sang tính cả phần trả thiếu 1tr.
    expect(jan.carryOver).toBe(6_000_000);
  });

  it('sao lưu rồi khôi phục giữ được "Đủ rồi"', async () => {
    await repo.setFixedSettled('2026-12', 'rent', true);
    const text = JSON.stringify(await exportBackup(NOW));
    await repo.wipeAllData();
    await importBackup(parseBackupText(text));
    expect((await db.monthPlans.get('2026-12'))!.settledFixedIds).toEqual(['rent']);
  });
});
