import { describe, expect, it } from 'vitest';
import { computeBudget, fixedIdsOf } from './budget';
import { addDays } from './dates';
import { dailyRate, forecastFrom, forecastOf, forecastWords, tryWords } from './forecast';
import { plan, tx } from './testing';
import type { Transaction } from './types';

const rent = { id: 'rent', name: 'Tiền nhà', amount: 5_000_000, dueDay: 5, categoryId: 'hoa-don' };
// Tiền để tiêu 6.200.000, tháng 31 ngày: mức ngày 200k.
const dec = plan({ month: '2026-12', expectedIncome: 11_200_000, fixedItems: [rent] });
// Không có kế hoạch nào trong tay; kế hoạch tháng 12 có tiền nhà (tháng 11 không có trong tay: tin dấu gắn).
const NONE = fixedIdsOf([]);
const FIXED = fixedIdsOf([dec]);

/** Mỗi ngày một khoản chi, từ `from`, theo danh sách số tiền (0 = bỏ ngày đó). */
function daily(from: string, amounts: number[]): Transaction[] {
  return amounts.flatMap((amount, i) => (amount > 0 ? [tx({ amount, date: addDays(from, i) })] : []));
}

describe('nhịp một ngày', () => {
  it('trung bình các ngày trước hôm nay, không tính hôm nay', () => {
    const txs = [...daily('2026-12-01', [100_000, 200_000, 300_000, 200_000, 200_000]), tx({ amount: 900_000, date: '2026-12-06' })];
    expect(dailyRate(txs, '2026-12-06', NONE, '2026-12-01')).toBe(200_000);
  });

  it('chưa đủ 5 ngày có ghi thì chưa có nhịp', () => {
    const txs = daily('2026-12-01', [100_000, 200_000, 300_000, 200_000]);
    expect(dailyRate(txs, '2026-12-05', NONE, '2026-12-01')).toBeNull();
    expect(dailyRate(txs, '2026-12-08', NONE, '2026-12-01')).toBeNull();
  });

  it('ngày không chi sau ngày bắt đầu tính là 0; ngày trước ngày bắt đầu không tính', () => {
    const txs = daily('2026-12-03', [200_000, 0, 200_000, 200_000, 200_000, 200_000]);
    // Cửa sổ 3/12–8/12 là 6 ngày, 5 ngày có ghi.
    expect(dailyRate(txs, '2026-12-09', NONE, '2026-12-03')).toBeCloseTo(1_000_000 / 6);
    // Không biết ngày bắt đầu: đủ 14 ngày 25/11–8/12.
    expect(dailyRate(txs, '2026-12-09', NONE)).toBeCloseTo(1_000_000 / 14);
  });

  it('ngày thu nhập hay vay nợ vẫn là ngày có ghi, nhưng không vào tiền tiêu', () => {
    const txs = [
      ...daily('2026-12-01', [200_000, 200_000, 200_000, 200_000]),
      tx({ kind: 'income', amount: 9_000_000, date: '2026-12-05' }),
      tx({ kind: 'lend', amount: 500_000, date: '2026-12-05' }),
    ];
    expect(dailyRate(txs, '2026-12-06', NONE, '2026-12-01')).toBe(160_000);
  });

  it('bỏ khoản cố định của kế hoạch, hóa đơn của tháng trước và chi từ quỹ; hoàn tiền trừ vào ngày đó', () => {
    const txs = [
      ...daily('2026-11-28', [200_000, 200_000, 200_000, 200_000, 200_000]),
      tx({ amount: 5_000_000, date: '2026-12-02', fixedItemId: 'rent' }),
      tx({ amount: 5_000_000, date: '2026-11-29', fixedItemId: 'rent-thang-11' }),
      tx({ amount: 800_000, date: '2026-12-01', goalId: 'g1' }),
      tx({ kind: 'refund', amount: 50_000, date: '2026-12-01' }),
    ];
    expect(dailyRate(txs, '2026-12-03', FIXED, '2026-11-28')).toBe(190_000);
  });

  it('v0.16.3: khoản gắn khoản cố định đã bỏ khỏi kế hoạch tháng này là tiền tiêu, như ở "Còn để tiêu"', () => {
    const txs = [...daily('2026-12-01', [200_000, 200_000, 200_000, 200_000, 200_000]), tx({ amount: 300_000, date: '2026-12-02', fixedItemId: 'gym' })];
    expect(dailyRate(txs, '2026-12-06', FIXED, '2026-12-01')).toBe(260_000);
  });

  it('ngày tiêu hơn 3 lần ngày thường chỉ tính bằng 3 lần', () => {
    const txs = daily('2026-12-01', [200_000, 200_000, 3_000_000, 200_000, 200_000]);
    // Trung vị các ngày có tiêu là 200k, trần 600k: (4 × 200k + 600k) ÷ 5.
    expect(dailyRate(txs, '2026-12-06', NONE, '2026-12-01')).toBe(280_000);
  });

  it('cửa sổ chỉ 14 ngày', () => {
    const txs = [...daily('2026-11-01', Array(10).fill(900_000)), ...daily('2026-11-27', Array(14).fill(100_000))];
    expect(dailyRate(txs, '2026-12-11', NONE, '2026-11-01')).toBe(100_000);
  });
});

describe('dự báo cuối tháng', () => {
  it('đúng nhịp: đã tiêu + nhịp cho hôm nay và các ngày sau', () => {
    const txs = daily('2026-12-01', Array(11).fill(170_000));
    const b = computeBudget(dec, txs, '2026-12-12');
    const f = forecastOf(b, txs, '2026-12-12', FIXED, '2026-12-01')!;
    expect(f.rate).toBe(170_000);
    expect(f.projected).toBe(170_000 * 31);
    expect(f.left).toBe(6_200_000 - 5_270_000);
    expect(f.landing).toBeCloseTo(0.85);
    expect(f.runOut).toBeNull();
    expect(forecastWords(f, b)).toEqual({ text: 'Với nhịp này, cuối tháng dư khoảng', value: '900k' });
  });

  it('hôm nay đã tiêu hơn nhịp thì lấy số thật của hôm nay', () => {
    const txs = [...daily('2026-12-01', Array(11).fill(170_000)), tx({ amount: 500_000, date: '2026-12-12' })];
    const b = computeBudget(dec, txs, '2026-12-12');
    expect(forecastOf(b, txs, '2026-12-12', FIXED, '2026-12-01')!.projected).toBe(170_000 * 30 + 500_000);
  });

  it('tiêu nhanh: nói ngày hết tiền', () => {
    const txs = daily('2026-12-01', Array(11).fill(260_000));
    const b = computeBudget(dec, txs, '2026-12-12');
    const f = forecastOf(b, txs, '2026-12-12', FIXED, '2026-12-01')!;
    // Hết hôm qua đã tiêu 2.860.000; còn 3.340.000 ÷ 260.000 = 12,8: ngày thứ 13 kể từ hôm nay là 24/12.
    expect(f.runOut).toBe('2026-12-24');
    expect(f.left).toBeLessThan(0);
    expect(forecastWords(f, b)).toEqual({ text: 'Với nhịp này, hết tiền khoảng', value: '24/12', bad: true });
  });

  it('đã vượt từ trước: không có ngày hết tiền, nói số vượt cuối tháng (làm tròn lên)', () => {
    const txs = daily('2026-12-01', Array(19).fill(340_000));
    const b = computeBudget(dec, txs, '2026-12-20');
    const f = forecastOf(b, txs, '2026-12-20', FIXED, '2026-12-01')!;
    expect(b.flexLeft).toBeLessThan(0);
    expect(f.runOut).toBeNull();
    // 340k × 31 = 10.540.000, vượt 4.340.000.
    expect(forecastWords(f, b)).toEqual({ text: 'Với nhịp này, cuối tháng vượt khoảng', value: '4,4tr', bad: true });
  });

  it('lệch dưới 2% tiền để tiêu thì là vừa khít', () => {
    const txs = daily('2026-12-01', Array(11).fill(198_000));
    const b = computeBudget(dec, txs, '2026-12-12');
    expect(forecastWords(forecastOf(b, txs, '2026-12-12', FIXED, '2026-12-01')!, b)).toEqual({ text: 'Với nhịp này, cuối tháng vừa khít' });
  });

  it('ngày cuối tháng và tháng 28 ngày', () => {
    const feb = plan({ month: '2027-02', expectedIncome: 5_600_000 });
    const txs = daily('2027-02-01', Array(27).fill(150_000));
    const b = computeBudget(feb, txs, '2027-02-28');
    const f = forecastOf(b, txs, '2027-02-28', NONE, '2027-02-01')!;
    expect(f.projected).toBe(150_000 * 28);
    expect(f.runOut).toBeNull();
  });

  it('ngày hết tiền không vượt quá ngày cuối tháng', () => {
    const txs = daily('2026-12-01', Array(29).fill(205_000));
    const b = computeBudget(dec, txs, '2026-12-30');
    const f = forecastFrom(b, 205_000, '2026-12-30');
    expect(f.runOut).toBe('2026-12-31');
  });

  it('không dự báo khi tháng xem không phải tháng này, hoặc chưa có tiền để tiêu', () => {
    const txs = daily('2026-11-20', Array(20).fill(170_000));
    expect(forecastOf(computeBudget(plan({ month: '2026-11', expectedIncome: 6_000_000 }), txs, '2026-12-10'), txs, '2026-12-10', NONE)).toBeNull();
    expect(forecastOf(computeBudget(plan({ month: '2026-12' }), txs, '2026-12-10'), txs, '2026-12-10', NONE)).toBeNull();
  });
});

describe('Ghi là thử', () => {
  const txs = daily('2026-12-01', Array(11).fill(170_000));
  const b = computeBudget(dec, txs, '2026-12-12');
  // Còn 4.330.000 cho 20 ngày: phần hôm nay 210k.

  it('khoản trong phần của hôm nay: chỉ nói hôm nay còn bao nhiêu', () => {
    expect(b.daily?.upper).toBe(210_000);
    // Cùng câu với dòng "hôm nay" ở Tổng quan sau khi lưu (todayLeft): hạn mức 180k–210k trừ 65k là 110k–140k.
    expect(tryWords(b, 170_000, '2026-12-12', 65_000)).toEqual([{ text: 'Lưu xong, hôm nay còn', value: '110k–140k' }]);
    expect(tryWords(b, 170_000, '2026-12-12', 210_000)).toEqual([{ text: 'Lưu xong là hết phần của hôm nay' }]);
    // Còn 5k thì Tổng quan nói "còn dưới 10k", không phải "hết phần".
    expect(tryWords(b, 170_000, '2026-12-12', 205_000)).toEqual([{ text: 'Lưu xong, hôm nay còn', value: 'dưới 10k' }]);
  });

  it('phần chia mỗi ngày dưới 10k (còn 90k cho 10 ngày): nói như Tổng quan, so với phần chưa làm tròn 9k', () => {
    const p = plan({ month: '2026-12', expectedIncome: 1_000_000 });
    const b0 = computeBudget(p, [tx({ amount: 910_000, date: '2026-12-01' })], '2026-12-22');
    expect(tryWords(b0, null, '2026-12-22', 5_000)).toEqual([{ text: 'Lưu xong, hôm nay còn', value: 'dưới 10k' }]);
    expect(tryWords(b0, null, '2026-12-22', 9_000)).toEqual([{ text: 'Lưu xong là hết phần của hôm nay' }]);
    expect(tryWords(b0, null, '2026-12-22', 15_000)).toEqual([{ text: 'Quá phần hôm nay', value: '6k' }]);
  });

  it('quá phần hôm nay một ít: nói phần quá và cuối tháng', () => {
    expect(tryWords(b, 170_000, '2026-12-12', 250_000)).toEqual([
      { text: 'Quá phần hôm nay', value: '40k' },
      { text: 'cuối tháng dư còn khoảng', value: '800k' },
    ]);
  });

  it('khoản lớn: quy ra ngày tiêu', () => {
    expect(tryWords(b, 170_000, '2026-12-12', 350_000)?.[0]).toEqual({ text: 'Bằng gần 2 ngày tiêu' });
    expect(tryWords(b, 170_000, '2026-12-12', 1_250_000)?.[0]).toEqual({ text: 'Bằng hơn 6 ngày tiêu' });
    // Dư 930k − (1.200k − 170k) = −100k, dưới 2% của 6.200.000: vừa khít.
    expect(tryWords(b, 170_000, '2026-12-12', 1_200_000)).toEqual([{ text: 'Bằng 6 ngày tiêu' }, { text: 'cuối tháng vừa khít' }]);
    expect(tryWords(b, 170_000, '2026-12-12', 1_300_000)).toEqual([
      { text: 'Bằng gần 7 ngày tiêu' },
      { text: 'cuối tháng thiếu khoảng', value: '200k', bad: true },
    ]);
  });

  it('lớn hơn cả tiền còn lại của tháng', () => {
    expect(tryWords(b, 170_000, '2026-12-12', 5_000_000)?.[1]).toEqual({ text: 'vượt tiền để tiêu của tháng', value: '700k', bad: true });
  });

  it('chưa có nhịp thì không nói về cuối tháng', () => {
    expect(tryWords(b, null, '2026-12-12', 1_200_000)).toEqual([{ text: 'Bằng 6 ngày tiêu' }]);
  });

  it('không nói gì khi chưa gõ số, tháng đã vượt, hoặc không phải tháng này', () => {
    expect(tryWords(b, 170_000, '2026-12-12', 0)).toBeNull();
    const over = computeBudget(dec, daily('2026-12-01', Array(11).fill(700_000)), '2026-12-12');
    expect(tryWords(over, 700_000, '2026-12-12', 50_000)).toBeNull();
    expect(tryWords(computeBudget(dec, txs, '2027-01-02'), 170_000, '2027-01-02', 50_000)).toBeNull();
  });
});
