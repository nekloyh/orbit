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

const check = (today: string, allowed: boolean, opts: { onboarded?: boolean; resume?: boolean } = {}) =>
  dailyRecordCheck(today, { onboarded: opts.onboarded ?? true, resume: opts.resume ?? false, canAnnounce: async () => allowed });

describe('kỷ lục tính một lần mỗi ngày (v0.15)', () => {
  it('lần đầu trong ngày: đọc cả bảng, kiểm và sửa tổng từng ví, ghi đệm; lần sau cùng ngày không đọc gì', async () => {
    await db.ledgerSums.put({ id: WALLET_PREFIX + 'bank', value: 1 });
    const read = vi.spyOn(db.transactions, 'toArray');
    expect(await check('2026-12-10', true)).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
    expect(await repo.readWalletNets()).toMatchObject({ bank: 500_000 });
    expect(console.warn).toHaveBeenCalled();
    expect(readRecordsCache()).toMatchObject({ today: '2026-12-10', rev: await repo.readLedgerRev(), checked: true, announced: true });
    expect(store.has('orbit.records')).toBe(true);

    await repo.addTransaction({ kind: 'expense', amount: 1_000, categoryId: 'an-uong', date: '2026-12-10' }, NOW);
    expect(await check('2026-12-10', true)).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
    await check('2026-12-11', true);
    expect(read).toHaveBeenCalledTimes(2);
    // Khôi phục sao lưu (xóa hết rồi ghi lại) cùng ngày: dữ liệu đã thay cả, lần mở sau kiểm lại.
    await db.transaction('rw', db.transactions, async () => {
      await db.transactions.clear();
      await db.transactions.add({ id: 'b', kind: 'income', amount: 1, categoryId: null, date: '2026-12-01', note: '', walletId: 'cash', createdAt: 0, updatedAt: 0 });
    });
    await check('2026-12-11', true);
    expect(read).toHaveBeenCalledTimes(3);
    await check('2026-12-11', true);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('không được báo (Hết vòng đang chờ, Thói quen): vẫn chỉ đọc cả bảng một lần mỗi ngày; được báo sau đó thì báo từ đệm', async () => {
    // Chuỗi 3 ngày trong mức tới hôm qua (09/12), đã ghi nhớ chuỗi 0.
    await repo.savePlan({ month: '2026-12', expectedIncome: 3_000_000, fixedItems: [], savingTarget: 0, categoryLimits: {}, carryOver: 0 });
    for (const d of ['2026-12-07', '2026-12-08', '2026-12-09']) await repo.addTransaction({ kind: 'expense', amount: 1_000, categoryId: 'an-uong', date: d }, NOW);
    store.set('orbit.records', JSON.stringify({ streak: 0, streakFrom: null, lightWeek: null, zeroMonth: 0, zeroMonthOf: null }));
    const read = vi.spyOn(db.transactions, 'toArray');
    expect(await check('2026-12-10', false)).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
    expect(readRecordsCache()).toMatchObject({ checked: true, announced: false });
    expect(await check('2026-12-10', false)).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
    expect(JSON.parse(store.get('orbit.records')!).streak).toBe(0);
    // Chuyển về Tài chính (lần quay lại app): báo từ đệm, không đọc lại.
    expect(await check('2026-12-10', true, { resume: true })).toMatch(/^Kỷ lục mới: \d+ ngày liền trong mức\.$/);
    expect(read).toHaveBeenCalledTimes(1);
    expect(await check('2026-12-10', true)).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('chưa xong onboarding: không đọc gì, không ghi đệm', async () => {
    const read = vi.spyOn(db.transactions, 'toArray');
    const count = vi.spyOn(db.transactions, 'count');
    expect(await check('2026-12-10', true, { onboarded: false })).toBeNull();
    expect(read).not.toHaveBeenCalled();
    expect(count).not.toHaveBeenCalled();
    expect(readRecordsCache()).toBeNull();
  });

  it('lúc quay lại app: chỉ đếm dòng; đếm lệch (thẻ chạy bản cũ) thì kiểm và sửa tổng ngay', async () => {
    await check('2026-12-10', true);
    const read = vi.spyOn(db.transactions, 'toArray');
    await check('2026-12-10', true, { resume: true });
    expect(read).not.toHaveBeenCalled();
    await db.ledgerSums.delete('n');
    await db.ledgerSums.put({ id: WALLET_PREFIX + 'bank', value: 7 });
    await check('2026-12-10', true, { resume: true });
    expect(read).toHaveBeenCalledTimes(1);
    expect(await repo.readWalletNets()).toMatchObject({ bank: 500_000 });
    expect(await repo.ledgerCountDrift()).toBe(false);
  });

  it('tab Thống kê tính lại: ghi đệm với rev hiện tại, giữ dấu đã kiểm; localStorage hỏng thì coi như chưa có đệm', async () => {
    await check('2026-12-10', true);
    await repo.markNoSpend('2026-12-09');
    const c = await refreshRecordsCache('2026-12-10');
    expect(c).toMatchObject({ rev: await repo.readLedgerRev(), checked: true, announced: true });
    store.set('orbit.records.cache', '{hỏng');
    expect(readRecordsCache()).toBeNull();
  });
});
