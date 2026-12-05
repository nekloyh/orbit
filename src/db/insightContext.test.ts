/**
 * loadInsightContext (v0.15): nạp đúng tập của sliceForInsights, tổng quỹ / khoản vay của cả lịch sử (ledgerSums) và ngày
 * sớm nhất, không đọc cả bảng giao dịch.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, diffDays } from '../domain/dates';
import { insightWindowStart, sliceForInsights } from '../domain/insights/window';
import { linkedSumsOf } from '../domain/ledgers';
import type { Transaction } from '../domain/types';
import * as repo from './repo';
import { db } from './schema';

const NOW = new Date('2026-12-06T09:00:00').getTime();
const TODAY = '2026-12-06';

beforeEach(async () => {
  await repo.wipeAllData();
  await repo.ensureSeed(NOW);
});

function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a * 1_103_515_245 + 12_345) % 2_147_483_648;
    return a / 2_147_483_648;
  };
}

/** 600 giao dịch trải 2 năm, khóa ngẫu nhiên (thứ tự khóa khác thứ tự ngày), một phần gắn quỹ hoặc khoản vay. */
function history(seed: number): Transaction[] {
  const r = rng(seed);
  const out: Transaction[] = [];
  for (let i = 0; i < 600; i++) {
    const date = addDays(TODAY, -Math.floor(r() * 730) + 3);
    const link = r();
    out.push({
      id: `${Math.floor(r() * 1e9).toString(36)}-${i}`,
      kind: link < 0.1 ? 'save' : link < 0.2 ? 'lend' : 'expense',
      amount: 10_000 + Math.floor(r() * 100) * 1_000,
      categoryId: link < 0.2 ? null : 'an-uong',
      walletId: 'cash',
      ...(link < 0.1 ? { goalId: `g${i % 3}` } : link < 0.2 ? { debtId: `d${i % 4}` } : {}),
      note: '',
      date,
      createdAt: i,
      updatedAt: i,
    });
  }
  return out;
}

describe('loadInsightContext', () => {
  it('cơ sở dữ liệu chưa có giao dịch: txs rỗng, firstDate null', async () => {
    const ctx = await repo.loadInsightContext(NOW);
    expect(ctx.txs).toEqual([]);
    expect(ctx.firstDate).toBeNull();
    expect(ctx.today).toBe(TODAY);
    expect(ctx.linked).toEqual({ goals: {}, debts: {} });
  });

  it('nạp giao dịch từ đầu khoảng ngày theo thứ tự khóa chính, tổng quỹ / khoản vay của cả lịch sử, ngày sớm nhất', async () => {
    const txs = history(7);
    await db.transactions.bulkAdd(txs);
    const all = await db.transactions.toArray();
    const ctx = await repo.loadInsightContext(NOW);
    const from = insightWindowStart(TODAY);
    expect(from).toBe('2026-09-01');
    expect(ctx.txs).toEqual(sliceForInsights(all, from));
    expect(ctx.txs.length).toBeLessThan(all.length);
    expect(ctx.txs.every((t) => t.date >= from)).toBe(true);
    // Giao dịch gắn quỹ / khoản vay cũ không nạp nữa, nhưng vẫn có trong tổng.
    expect(all.some((t) => t.date < from && t.goalId) && all.some((t) => t.date < from && t.debtId)).toBe(true);
    expect(ctx.linked).toEqual(linkedSumsOf(all));
    expect(ctx.firstDate).toBe(txs.map((t) => t.date).sort()[0]);
  });

  it('có aroundDate cũ thì lùi đầu khoảng về insightWindowStart của ngày đó', async () => {
    await db.transactions.bulkAdd(history(11));
    const all = await db.transactions.toArray();
    const around = '2025-07-15';
    const ctx = await repo.loadInsightContext(NOW, around);
    expect(ctx.txs).toEqual(sliceForInsights(all, insightWindowStart(around)));
    expect(ctx.txs.some((t) => diffDays(around, t.date) > 100 && !t.goalId && !t.debtId)).toBe(true);
    // aroundDate gần đây hơn khoảng của hôm nay thì không thu hẹp khoảng.
    const near = await repo.loadInsightContext(NOW, TODAY);
    expect(near.txs).toEqual(sliceForInsights(all, insightWindowStart(TODAY)));
  });

  it('chỉ còn giao dịch cũ hơn khoảng ngày: txs rỗng nhưng firstDate vẫn là ngày sớm nhất', async () => {
    await repo.addTransaction({ kind: 'expense', amount: 50_000, categoryId: 'an-uong', date: '2025-01-10' }, NOW);
    const ctx = await repo.loadInsightContext(NOW);
    expect(ctx.txs).toEqual([]);
    expect(ctx.firstDate).toBe('2025-01-10');
  });
});
