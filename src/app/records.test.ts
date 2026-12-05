import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WALLET_PREFIX } from '../db/ledgerSums';
import * as repo from '../db/repo';
import { db } from '../db/schema';
import { dailyRecordCheck, readRecordsCache, refreshRecordsCache } from './records';

const NOW = new Date('2026-12-10T09:00:00').getTime();
const store = new Map<string, string>();

beforeEach(async () => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  await repo.wipeAllData();
  await repo.ensureSeed(NOW);
  await repo.addTransaction({ kind: 'income', amount: 500_000, categoryId: 'luong', date: '2026-12-01', walletId: 'bank' }, NOW);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('kỷ lục tính một lần mỗi ngày (v0.15)', () => {
  it('lần đầu trong ngày: đọc cả bảng, kiểm và sửa tổng từng ví, ghi đệm; lần sau cùng ngày không đọc gì', async () => {
    await db.ledgerSums.put({ id: WALLET_PREFIX + 'bank', value: 1 });
    const read = vi.spyOn(db.transactions, 'toArray');
    expect(await dailyRecordCheck('2026-12-10', async () => true)).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
    expect(await repo.readWalletNets()).toMatchObject({ bank: 500_000 });
    expect(console.warn).toHaveBeenCalled();
    expect(readRecordsCache()).toMatchObject({ today: '2026-12-10', rev: await repo.readLedgerRev(), checked: true });
    expect(store.has('orbit.records')).toBe(true);

    await repo.addTransaction({ kind: 'expense', amount: 1_000, categoryId: 'an-uong', date: '2026-12-10' }, NOW);
    expect(await dailyRecordCheck('2026-12-10', async () => true)).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
    await dailyRecordCheck('2026-12-11', async () => true);
    expect(read).toHaveBeenCalledTimes(2);
    // Khôi phục sao lưu (xóa hết rồi ghi lại) cùng ngày: dữ liệu đã thay cả, lần mở sau kiểm lại.
    await db.transaction('rw', db.transactions, async () => {
      await db.transactions.clear();
      await db.transactions.add({ id: 'b', kind: 'income', amount: 1, categoryId: null, date: '2026-12-01', note: '', walletId: 'cash', createdAt: 0, updatedAt: 0 });
    });
    await dailyRecordCheck('2026-12-11', async () => true);
    expect(read).toHaveBeenCalledTimes(3);
    await dailyRecordCheck('2026-12-11', async () => true);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('không được báo (Hết vòng đang chờ, Thói quen): không ghi nhớ kỷ lục, lần mở sau kiểm lại', async () => {
    await dailyRecordCheck('2026-12-10', async () => false);
    expect(store.has('orbit.records')).toBe(false);
    expect(readRecordsCache()?.checked).toBe(false);
    await dailyRecordCheck('2026-12-10', async () => true);
    expect(store.has('orbit.records')).toBe(true);
    expect(readRecordsCache()?.checked).toBe(true);
  });

  it('tab Thống kê tính lại: ghi đệm với rev hiện tại, giữ dấu đã kiểm; localStorage hỏng thì coi như chưa có đệm', async () => {
    await dailyRecordCheck('2026-12-10', async () => true);
    await repo.markNoSpend('2026-12-09');
    const c = await refreshRecordsCache('2026-12-10');
    expect(c).toMatchObject({ rev: await repo.readLedgerRev(), checked: true });
    store.set('orbit.records.cache', '{hỏng');
    expect(readRecordsCache()).toBeNull();
  });
});
