import { describe, expect, it } from 'vitest';
import { dailyReminderICS, transactionsToCSV } from './exportFormats';
import { flexSpendIn, monthSummary, prevPeriodUsable, weeklyReview } from './summary';
import { plan, tx } from './testing';

describe('F-66 tổng kết tháng', () => {
  it('tổng, top 3, so với tháng trước, tiền dư', () => {
    const p = plan({ month: '2026-12', expectedIncome: 10_000_000 });
    const txs = [
      tx({ amount: 1_000_000, date: '2026-11-10', categoryId: 'an-uong' }),
      tx({ kind: 'income', amount: 10_000_000, date: '2026-12-01', categoryId: 'luong' }),
      tx({ amount: 600_000, date: '2026-12-02', categoryId: 'an-uong' }),
      tx({ amount: 300_000, date: '2026-12-03', categoryId: 'di-lai' }),
      tx({ amount: 200_000, date: '2026-12-04', categoryId: 'mua-sam' }),
      tx({ amount: 100_000, date: '2026-12-05', categoryId: 'giai-tri' }),
      tx({ kind: 'refund', amount: 100_000, date: '2026-12-06', categoryId: 'an-uong' }),
    ];
    const s = monthSummary('2026-12', txs, p, '2027-01-01');
    expect(s.income).toBe(10_000_000);
    expect(s.expense).toBe(1_100_000);
    expect(s.top).toEqual([
      { categoryId: 'an-uong', amount: 500_000 },
      { categoryId: 'di-lai', amount: 300_000 },
      { categoryId: 'mua-sam', amount: 200_000 },
    ]);
    expect(s.expenseChange).toBeCloseTo(0.1);
    expect(s.leftover).toBe(8_900_000);
  });
});

describe('N-13 xem lại tuần', () => {
  it('tổng chi, so tuần trước, danh mục tăng mạnh nhất, số ngày đã ghi', () => {
    const txs = [
      tx({ amount: 100_000, date: '2026-11-17', categoryId: 'an-uong' }),
      tx({ amount: 100_000, date: '2026-11-23', categoryId: 'an-uong' }),
      tx({ amount: 50_000, date: '2026-11-24', categoryId: 'di-lai' }),
      tx({ amount: 300_000, date: '2026-11-25', categoryId: 'mua-sam' }),
      tx({ kind: 'income', amount: 1_000_000, date: '2026-11-26', categoryId: 'luong' }),
    ];
    const r = weeklyReview('2026-11-23', txs, [{ date: '2026-11-28', noSpend: true }], undefined, false);
    expect(r.weekEnd).toBe('2026-11-29');
    expect(r.expense).toBe(450_000);
    expect(r.prevExpense).toBe(100_000);
    expect(r.change).toBeCloseTo(3.5);
    expect(r.topIncrease).toEqual({ categoryId: 'mua-sam', delta: 300_000 });
    expect(r.daysLogged).toBe(5);
    expect(r.planWeekly).toBeNull();
  });

  it('chưa đủ lịch sử: so với phần kế hoạch của tuần', () => {
    const p = plan({ month: '2026-11', expectedIncome: 6_000_000 });
    expect(weeklyReview('2026-11-23', [], [], p, true).planWeekly).toBe(1_400_000);
  });
});

describe('M-21 chi linh hoạt của tuần', () => {
  it('tiền nhà (khoản cố định) và chi từ quỹ không tính vào chi linh hoạt; hoàn tiền trừ ra', () => {
    const txs = [
      tx({ amount: 5_000_000, date: '2026-11-23', categoryId: 'hoa-don', fixedItemId: 'nha' }),
      tx({ amount: 1_000_000, date: '2026-11-24', categoryId: 'an-uong' }),
      tx({ amount: 300_000, date: '2026-11-25', categoryId: 'mua-sam' }),
      tx({ kind: 'refund', amount: 100_000, date: '2026-11-26', categoryId: 'mua-sam' }),
      tx({ amount: 800_000, date: '2026-11-27', categoryId: 'mua-sam', goalId: 'quy' }),
    ];
    const r = weeklyReview('2026-11-23', txs, [], plan({ month: '2026-11', expectedIncome: 6_000_000 }), true);
    expect(r.expense).toBe(7_000_000);
    expect(r.flexExpense).toBe(1_200_000);
    expect(r.planWeekly).toBe(1_400_000);
    expect(flexSpendIn(txs, '2026-11-23', '2026-11-29')).toBe(1_200_000);
  });
});

describe('M-22 kỳ trước dùng được để so', () => {
  it('cần có chi và ngày bắt đầu dùng không sau ngày đầu kỳ trước', () => {
    expect(prevPeriodUsable(400_000, '2026-10-01', '2026-10-01')).toBe(true);
    expect(prevPeriodUsable(400_000, '2026-10-01', '2026-09-15')).toBe(true);
    expect(prevPeriodUsable(400_000, '2026-10-01', '2026-10-20')).toBe(false);
    expect(prevPeriodUsable(0, '2026-10-01', '2026-01-01')).toBe(false);
  });
});

describe('xuất file', () => {
  it('CSV có BOM, thoát dấu phẩy và ngoặc kép', () => {
    const csv = transactionsToCSV(
      [tx({ id: 'x', amount: 45_000, date: '2026-12-01', note: 'phở, "đặc biệt"' })],
      [{ id: 'an-uong', name: 'Ăn uống', icon: '🍜', type: 'expense', order: 0, archived: false }],
      [],
      [],
    );
    expect(csv.startsWith('﻿Ngày,Loại,Số tiền (đ)')).toBe(true);
    expect(csv).toContain('2026-12-01,Chi,45000,Ăn uống,"phở, ""đặc biệt""",,,Tiền mặt,x');
  });

  it('CSV ghi ví; khoản chuyển ví ghi cả hai đầu', () => {
    const csv = transactionsToCSV(
      [tx({ id: 'y', kind: 'transfer', amount: 2_000_000, date: '2026-12-02', walletId: 'bank', toWalletId: 'cash', categoryId: null })],
      [],
      [],
      [],
    );
    expect(csv).toContain('2026-12-02,Chuyển ví,2000000,,,,,Ngân hàng → Tiền mặt,y');
  });

  it('.ics lặp hằng ngày lúc 21:00 giờ máy', () => {
    const ics = dailyReminderICS({ startDate: '2026-12-01', url: 'https://x.github.io/orbit/', now: new Date(Date.UTC(2026, 10, 30)) });
    expect(ics).toContain('DTSTART:20261201T210000\r\n');
    expect(ics).toContain('RRULE:FREQ=DAILY');
    expect(ics).toContain('TRIGGER:PT0M');
    expect(ics).toContain('DTSTAMP:20261130T000000Z');
  });
});
