import { describe, expect, it } from 'vitest';
import { calendarMonth, dailyMean, dayFlows, dayNet, defaultDay, heatLevel } from './calendar';
import { formatCell, formatSigned } from './money';
import { categoryShares, elapsedDays, monthSeries, monthTotal } from './stats';
import { tx } from './testing';

describe('Lịch nhiệt (quy tắc của thiết kế)', () => {
  it('mức màu theo m: không chi, dưới 0,4m, 0,4–1,6m, 1,6–3,2m, trên 3,2m', () => {
    const m = 375_000; // dữ liệu mẫu của thiết kế: ba ngưỡng rơi vào 150k, 600k, 1,2tr
    expect(heatLevel(0, m)).toBe(0);
    expect(heatLevel(95_000, m)).toBe(1);
    expect(heatLevel(149_999, m)).toBe(1);
    expect(heatLevel(150_000, m)).toBe(2);
    expect(heatLevel(520_000, m)).toBe(2);
    expect(heatLevel(640_000, m)).toBe(3);
    expect(heatLevel(1_300_000, m)).toBe(4);
    expect(heatLevel(50_000, 0)).toBe(2);
  });

  it('m là trung bình 30 ngày gần nhất tính cả hôm nay; hoàn tiền trừ vào chi; vay nợ, góp quỹ không tính', () => {
    const txs = [
      tx({ amount: 300_000, date: '2026-11-30' }),
      tx({ amount: 600_000, date: '2026-11-01' }),
      tx({ amount: 900_000, date: '2026-10-31' }), // ngoài 30 ngày
      tx({ kind: 'refund', amount: 100_000, date: '2026-11-30' }),
      tx({ kind: 'lend', amount: 5_000_000, date: '2026-11-15', categoryId: null }),
    ];
    const flows = dayFlows(txs);
    expect(flows.get('2026-11-30')).toEqual({ spend: 200_000, income: 0 });
    expect(dailyMean(flows, '2026-11-30')).toBeCloseTo(800_000 / 30);
  });

  it('tháng 12/2026 bắt đầu thứ Ba: 1 ô trống trước ngày 1; đánh dấu hôm nay, ngày sau, ngày có thu', () => {
    const cal = calendarMonth([tx({ kind: 'income', amount: 15_000_000, date: '2026-12-01', categoryId: 'luong' })], '2026-12', '2026-12-01');
    expect(cal.leading).toBe(1);
    expect(cal.cells).toHaveLength(31);
    expect(cal.cells[0]).toMatchObject({ day: 1, income: 15_000_000, level: 0, isToday: true, isFuture: false });
    expect(cal.cells[1]!.isFuture).toBe(true);
    expect(calendarMonth([], '2026-11', '2026-11-30').leading).toBe(6); // 1/11/2026 là Chủ nhật
  });

  it('tổng ngày = thu − chi + hoàn tiền; ngày chọn sẵn', () => {
    const txs = [
      tx({ kind: 'income', amount: 3_500_000, date: '2026-11-28', categoryId: 'luong' }),
      tx({ amount: 90_000, date: '2026-11-28' }),
      tx({ amount: 40_000, date: '2026-11-14' }),
    ];
    expect(dayNet(txs, '2026-11-28')).toBe(3_410_000);
    expect(defaultDay(txs, '2026-12', '2026-12-01')).toBe('2026-12-01');
    expect(defaultDay(txs, '2026-11', '2026-12-01')).toBe('2026-11-28');
    expect(defaultDay(txs, '2026-10', '2026-12-01')).toBe('2026-10-01');
  });
});

describe('Cách viết số tiền (thiết kế)', () => {
  it('ô lịch: theo nghìn dưới 1 triệu, một chữ số thập phân từ 1 triệu', () => {
    expect(formatCell(520_000)).toBe('520k');
    expect(formatCell(95_400)).toBe('95k');
    expect(formatCell(400)).toBe('1k');
    expect(formatCell(999_600)).toBe('1tr');
    expect(formatCell(1_900_000)).toBe('1,9tr');
    expect(formatCell(1_349_000)).toBe('1,3tr');
    expect(formatCell(12_000_000)).toBe('12tr');
  });
  it('cột: chi có dấu trừ, thu có dấu cộng', () => {
    expect(formatSigned(-55_000)).toBe('−55.000');
    expect(formatSigned(3_500_000)).toBe('+3.500.000');
    expect(formatSigned(0)).toBe('0');
  });
});

describe('Thống kê', () => {
  const txs = [
    tx({ amount: 3_900_000, date: '2026-11-10', categoryId: 'an-uong' }),
    tx({ amount: 2_600_000, date: '2026-11-12', categoryId: 'hoa-don' }),
    tx({ kind: 'refund', amount: 100_000, date: '2026-11-13', categoryId: 'an-uong' }),
    tx({ amount: 10_900_000, date: '2026-10-05', categoryId: 'mua-sam' }),
    tx({ kind: 'income', amount: 15_000_000, date: '2026-11-01', categoryId: 'luong' }),
    tx({ kind: 'income', amount: 3_500_000, date: '2026-11-28', categoryId: 'thu-nhap-phu' }),
    tx({ kind: 'save', amount: 1_000_000, date: '2026-11-02', categoryId: null }),
  ];
  it('tổng tháng chi (trừ hoàn tiền) và thu; không tính góp quỹ', () => {
    expect(monthTotal(txs, '2026-11', 'expense')).toBe(6_400_000);
    expect(monthTotal(txs, '2026-11', 'income')).toBe(18_500_000);
  });
  it('chuỗi 6 tháng, cũ trước mới sau', () => {
    const s = monthSeries(txs, '2026-11', 6, 'expense');
    expect(s.map((x) => x.month)).toEqual(['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11']);
    expect(s.at(-2)!.total).toBe(10_900_000);
  });
  it('tỷ trọng theo danh mục, lớn trước', () => {
    expect(categoryShares(txs, '2026-11', 'expense')).toEqual([
      { categoryId: 'an-uong', amount: 3_800_000, share: 3_800_000 / 6_400_000 },
      { categoryId: 'hoa-don', amount: 2_600_000, share: 2_600_000 / 6_400_000 },
    ]);
    expect(categoryShares(txs, '2026-11', 'income').map((r) => r.categoryId)).toEqual(['luong', 'thu-nhap-phu']);
  });
  it('số ngày tính trung bình', () => {
    expect(elapsedDays('2026-11', '2026-11-30')).toBe(30);
    expect(elapsedDays('2026-12', '2026-12-01')).toBe(1);
    expect(elapsedDays('2026-10', '2026-12-01')).toBe(31);
    expect(elapsedDays('2027-01', '2026-12-01')).toBe(0);
  });
});
