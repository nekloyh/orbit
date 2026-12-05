import { describe, expect, it } from 'vitest';
import { addDays } from './dates';
import { type Records, type RecordsSeen, computeRecords, needsDailyCheck, needsRefresh, newRecordText, parseRecordsCache, recordsSeen, refreshedCache } from './records';
import { plan, tx } from './testing';
import type { Transaction } from './types';

// Tháng 11/2026: 3.000.000 ₫ tiền để tiêu, 30 ngày, hạn mức đầu tháng 100k/ngày.
const NOV = plan({ month: '2026-11', expectedIncome: 3_000_000 });
const DEC = plan({ month: '2026-12', expectedIncome: 3_100_000 });
const START = '2026-11-02'; // thứ Hai

function each(from: string, to: string, amount: (date: string) => number): Transaction[] {
  const out: Transaction[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const a = amount(d);
    if (a > 0) out.push(tx({ amount: a, date: d }));
  }
  return out;
}

describe('K-01 chuỗi ngày trong mức', () => {
  it('đếm ngày có ghi và không quá hạn mức, tới hôm qua', () => {
    const txs = each('2026-11-02', '2026-11-11', () => 50_000);
    const r = computeRecords(txs, [NOV], [], '2026-11-12', START);
    expect(r.streak).toEqual({ current: 10, best: 10, bestEnd: '2026-11-11' });
  });

  it('ngày không ghi cắt chuỗi; ngày đánh dấu không tiêu thì tính', () => {
    const txs = each('2026-11-02', '2026-11-11', (d) => (d === '2026-11-05' || d === '2026-11-08' ? 0 : 50_000));
    const r = computeRecords(txs, [NOV], ['2026-11-08'], '2026-11-12', START);
    expect(r.streak.best).toBe(6); // 06 … 11
    expect(r.streak.current).toBe(6);
  });

  it('ngày quá hạn mức cắt chuỗi; không có kế hoạch thì không tính', () => {
    const txs = each('2026-11-02', '2026-11-11', (d) => (d === '2026-11-07' ? 400_000 : 50_000));
    const r = computeRecords(txs, [NOV], [], '2026-11-12', START);
    expect(r.streak).toEqual({ current: 4, best: 5, bestEnd: '2026-11-06' });
    expect(computeRecords(txs, [], [], '2026-11-12', START).streak.best).toBe(0);
  });

  it('khoản cố định trong kế hoạch không làm quá hạn mức', () => {
    const p = plan({ month: '2026-11', expectedIncome: 8_000_000, fixedItems: [{ id: 'nha', name: 'Nhà', amount: 5_000_000, dueDay: 5, categoryId: 'nha-o' }] });
    const txs = [...each('2026-11-02', '2026-11-11', () => 50_000), tx({ amount: 5_000_000, date: '2026-11-05', fixedItemId: 'nha' })];
    expect(computeRecords(txs, [p], [], '2026-11-12', START).streak.best).toBe(10);
  });
});

describe('K-02 tuần tiêu nhẹ nhất', () => {
  it('chỉ tuần trọn đã qua, có ghi từ 5 ngày', () => {
    const txs = [
      ...each('2026-11-02', '2026-11-08', () => 100_000), // 700k
      ...each('2026-11-09', '2026-11-15', () => 60_000), // 420k
      ...each('2026-11-16', '2026-11-19', () => 10_000), // 4 ngày: không đủ
      ...each('2026-11-23', '2026-11-29', () => 80_000), // 560k
      ...each('2026-11-30', '2026-12-02', () => 1_000), // tuần chưa hết
    ];
    const r = computeRecords(txs, [NOV, DEC], [], '2026-12-03', START);
    expect(r.lightWeek).toEqual({ start: '2026-11-09', amount: 420_000, weeks: 3 });
  });
});

describe('K-03 tháng nhiều ngày không chi', () => {
  it('đếm như Hết vòng từ ngày bắt đầu, tháng đang chạy tới hôm qua', () => {
    const txs = [
      ...each('2026-11-02', '2026-11-30', (d) => (['2026-11-10', '2026-11-20'].includes(d) ? 0 : 50_000)),
      ...each('2026-12-01', '2026-12-09', (d) => (d <= '2026-12-03' ? 0 : 50_000)),
    ];
    const r = computeRecords(txs, [NOV, DEC], [], '2026-12-10', START);
    expect(r.zeroMonth).toEqual({ month: '2026-12', days: 3, months: 2 });
  });
});

describe('Báo kỷ lục mới', () => {
  const txs = each('2026-11-02', '2026-11-11', () => 50_000);
  const r = computeRecords(txs, [NOV], [], '2026-11-12', START);
  const NONE: RecordsSeen = { streak: 0, streakFrom: null, lightWeek: null, zeroMonth: 0, zeroMonthOf: null };

  it('lần đầu chỉ ghi nhớ, không báo', () => {
    expect(newRecordText(r, null, '2026-11-12')).toBeNull();
  });

  it('chuỗi dài hơn đã ghi nhớ và đang chạy thì báo một lần', () => {
    expect(newRecordText(r, { ...NONE, streak: 6, streakFrom: '2026-10-01' }, '2026-11-12')).toBe('Kỷ lục mới: 10 ngày liền trong mức.');
    expect(newRecordText(r, recordsSeen(r), '2026-11-12')).toBeNull();
    // Hôm sau chuỗi dài thêm một ngày: cùng chuỗi, không báo lại.
    const next = computeRecords([...txs, tx({ amount: 50_000, date: '2026-11-12' })], [NOV], [], '2026-11-13', START);
    expect(next.streak.best).toBe(11);
    expect(newRecordText(next, recordsSeen(r), '2026-11-13')).toBeNull();
  });

  it('chuỗi đã đứt thì không báo gì', () => {
    const broken = computeRecords(txs, [NOV], [], '2026-11-14', START); // 12, 13 không ghi
    expect(broken.streak.current).toBe(0);
    expect(newRecordText(broken, { ...NONE, streak: 6 }, '2026-11-14')).toBeNull();
  });

  it('tuần vừa qua nhẹ nhất (đã có từ 3 tuần để so) thì báo', () => {
    const weeks = [
      ...each('2026-11-02', '2026-11-08', () => 100_000),
      ...each('2026-11-09', '2026-11-15', () => 90_000),
      ...each('2026-11-16', '2026-11-22', () => 40_000),
    ];
    const w = computeRecords(weeks, [], [], '2026-11-24', START);
    expect(newRecordText(w, { ...NONE, lightWeek: '2026-11-09' }, '2026-11-24')).toBe('Kỷ lục mới: tuần tiêu nhẹ nhất, 280k.');
  });
});

describe('Báo kỷ lục tháng', () => {
  it('tháng đang chạy vượt tháng trước thì báo một lần, thêm ngày không báo lại', () => {
    const NOV_TXS = each('2026-11-02', '2026-11-30', (d) => (['2026-11-10', '2026-11-20'].includes(d) ? 0 : 50_000));
    const day3 = computeRecords([...NOV_TXS, ...each('2026-12-04', '2026-12-09', () => 50_000)], [NOV, DEC], [], '2026-12-10', START);
    const seenNov = { streak: 99, streakFrom: null, lightWeek: day3.lightWeek?.start ?? null, zeroMonth: 2, zeroMonthOf: '2026-11' };
    expect(newRecordText(day3, seenNov, '2026-12-10')).toBe('Kỷ lục mới: 3 ngày không chi trong tháng 12.');
    const day4 = computeRecords([...NOV_TXS, ...each('2026-12-05', '2026-12-10', () => 50_000)], [NOV, DEC], [], '2026-12-11', START);
    expect(day4.zeroMonth?.days).toBe(4);
    expect(newRecordText(day4, recordsSeen(day3), '2026-12-11')).toBeNull();
  });
});

describe('đệm kỷ lục (v0.15)', () => {
  const records: Records = { streak: { current: 2, best: 5, bestEnd: '2026-11-20' }, lightWeek: null, zeroMonth: { month: '2026-11', days: 3, months: 2 } };
  const cache = { today: '2026-12-10', rev: 7, epoch: 3, records, checked: true, announced: true };

  it('đọc lại được đệm đã ghi; JSON hỏng hay sai hình dạng thì coi như chưa có', () => {
    expect(parseRecordsCache(JSON.parse(JSON.stringify(cache)))).toEqual(cache);
    for (const bad of [null, 1, 'x', {}, { ...cache, rev: '7' }, { ...cache, epoch: undefined }, { ...cache, checked: undefined }, { ...cache, announced: undefined }, { ...cache, records: { streak: {} } }, { ...cache, records: { streak: records.streak } }]) {
      expect(parseRecordsCache(bad)).toBeNull();
    }
  });

  it('kiểm khi mở app một lần mỗi ngày; tab Thống kê tính lại khi rev hoặc ngày đổi', () => {
    expect(needsDailyCheck(null, '2026-12-10', 3)).toBe(true);
    expect(needsDailyCheck(cache, '2026-12-10', 3)).toBe(false);
    expect(needsDailyCheck({ ...cache, checked: false }, '2026-12-10', 3)).toBe(true);
    expect(needsDailyCheck(cache, '2026-12-11', 3)).toBe(true);
    expect(needsDailyCheck(cache, '2026-12-10', 9)).toBe(true); // vừa khôi phục sao lưu
    expect(needsRefresh(null, '2026-12-10', 7)).toBe(true);
    expect(needsRefresh(cache, '2026-12-10', 7)).toBe(false);
    expect(needsRefresh(cache, '2026-12-10', 8)).toBe(true);
    expect(needsRefresh(cache, '2026-12-11', 7)).toBe(true);
  });

  it('tính lại ở tab Thống kê giữ dấu đã kiểm khi cùng ngày, cùng dữ liệu; bỏ khi sang ngày hoặc dữ liệu bị thay', () => {
    expect(refreshedCache(cache, '2026-12-10', 8, 3, records)).toEqual({ ...cache, rev: 8 });
    expect(refreshedCache(cache, '2026-12-11', 8, 3, records)).toMatchObject({ checked: false, announced: false });
    expect(refreshedCache(cache, '2026-12-10', 8, 4, records).checked).toBe(false);
    expect(refreshedCache(null, '2026-12-10', 8, 3, records).checked).toBe(false);
  });
});
