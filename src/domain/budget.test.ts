import { describe, expect, it } from 'vitest';
import {
  type Budget,
  billsOf,
  categorySpend,
  computeBudget,
  dailyRangeLabel,
  flexMonthOf,
  flexSpentOf,
  incomeStatus,
  keptIncomeMonth,
  fixedIdsOf,
  flexAmount,
  isFlexSpend,
  leftoverOf,
  monthTotals,
  planFromPrevious,
  rangeForRemainingDays,
  todayLeft,
} from './budget';
import { plan, tx } from './testing';

const rent = { id: 'rent', name: 'Tiền nhà', amount: 5_000_000, dueDay: 5, categoryId: 'hoa-don' };
const power = { id: 'power', name: 'Tiền điện', amount: 600_000, dueDay: 10, categoryId: 'hoa-don' };
const dec = plan({
  month: '2026-12',
  expectedIncome: 15_000_000,
  fixedItems: [rent, power],
  savingTarget: 2_000_000,
});

describe('F-21 tiền linh hoạt', () => {
  it('linhHoatThang = thu dự kiến + tiền dư − cố định − tiết kiệm', () => {
    expect(flexMonthOf(dec)).toBe(7_400_000);
    expect(flexMonthOf({ ...dec, carryOver: 800_000 })).toBe(8_200_000);
  });

  it('chi linh hoạt trừ hoàn tiền; bỏ thu, vay nợ, góp quỹ trong mục tiêu', () => {
    const txs = [
      tx({ amount: 100_000, date: '2026-12-02' }),
      tx({ kind: 'refund', amount: 30_000, date: '2026-12-03' }),
      tx({ kind: 'income', amount: 15_000_000, date: '2026-12-01' }),
      tx({ kind: 'lend', amount: 500_000, date: '2026-12-02' }),
      tx({ kind: 'borrow', amount: 300_000, date: '2026-12-02' }),
      tx({ kind: 'repay', amount: 100_000, date: '2026-12-02' }),
      tx({ kind: 'collect', amount: 100_000, date: '2026-12-02' }),
      tx({ kind: 'save', amount: 2_000_000, date: '2026-12-02', goalId: 'g1' }),
      tx({ amount: 999_000, date: '2026-11-30' }), // tháng khác
    ];
    expect(flexSpentOf(dec, txs)).toBe(70_000);
  });

  it('khoản cố định trả đúng kế hoạch không đổi tiền linh hoạt; trả lệch thì tính phần chênh', () => {
    const exact = [tx({ amount: 5_000_000, date: '2026-12-05', fixedItemId: 'rent', categoryId: 'hoa-don' })];
    expect(flexSpentOf(dec, exact)).toBe(0);
    const over = [tx({ amount: 720_000, date: '2026-12-10', fixedItemId: 'power', categoryId: 'hoa-don' })];
    expect(flexSpentOf(dec, over)).toBe(120_000);
    // Trả thiếu: tháng chưa hết thì phần chưa trả vẫn giữ chỗ; tháng đã qua thì phần thiếu được trả lại (quyết định 1).
    const under = [tx({ amount: 450_000, date: '2026-12-10', fixedItemId: 'power', categoryId: 'hoa-don' })];
    expect(flexSpentOf(dec, under)).toBe(0);
    expect(flexSpentOf(dec, under, true)).toBe(-150_000);
  });

  it('khoản cố định chưa trả không làm tiền linh hoạt trông nhiều hơn', () => {
    expect(computeBudget(dec, [], '2026-12-01').flexLeft).toBe(7_400_000);
  });

  it('giao dịch gắn khoản cố định đã bị xóa khỏi kế hoạch tính là chi linh hoạt', () => {
    const txs = [tx({ amount: 200_000, date: '2026-12-05', fixedItemId: 'gym' })];
    expect(flexSpentOf(dec, txs)).toBe(200_000);
  });

  it('N-03: chi từ quỹ không trừ tiền linh hoạt', () => {
    const txs = [tx({ amount: 3_000_000, date: '2026-12-20', goalId: 'tet' })];
    expect(flexSpentOf(dec, txs)).toBe(0);
  });

  it('góp quỹ vượt mục tiêu tiết kiệm thì phần vượt trừ vào tiền linh hoạt', () => {
    const txs = [
      tx({ kind: 'save', amount: 1_500_000, date: '2026-12-02', goalId: 'g1' }),
      tx({ kind: 'save', amount: 1_000_000, date: '2026-12-20', goalId: 'g2' }),
    ];
    expect(flexSpentOf(dec, txs)).toBe(500_000);
  });
});

describe('v0.16.3: một luật "chi linh hoạt" (isFlexSpend)', () => {
  const ids = new Set(['rent']);
  it('chi và hoàn tiền; không tính thu, vay nợ, góp quỹ, chi từ quỹ, khoản trả khoản cố định còn trong kế hoạch', () => {
    expect(flexAmount(tx({ amount: 50_000, date: '2026-12-01' }), ids)).toBe(50_000);
    expect(flexAmount(tx({ kind: 'refund', amount: 20_000, date: '2026-12-01' }), ids)).toBe(-20_000);
    for (const t of [
      tx({ kind: 'income', amount: 1, date: '2026-12-01' }),
      tx({ kind: 'lend', amount: 1, date: '2026-12-01' }),
      tx({ kind: 'save', amount: 1, date: '2026-12-01', goalId: 'g' }),
      tx({ amount: 1, date: '2026-12-01', goalId: 'g' }),
      tx({ amount: 1, date: '2026-12-01', fixedItemId: 'rent' }),
    ])
      expect(isFlexSpend(t, ids)).toBe(false);
  });
  it('khoản gắn khoản cố định không còn trong kế hoạch là chi linh hoạt; không biết kế hoạch thì tin dấu gắn', () => {
    const gym = tx({ amount: 200_000, date: '2026-12-05', fixedItemId: 'gym' });
    expect(isFlexSpend(gym, ids)).toBe(true);
    expect(isFlexSpend(gym, null)).toBe(false);
    const by = fixedIdsOf([dec, undefined]);
    expect([by('2026-12')?.has('rent'), by('2026-11')]).toEqual([true, null]);
  });
});

describe('Quyết định 1 (v0.16.3): trả một phần khoản cố định', () => {
  // Kế hoạch thu 10tr, tiền nhà 5tr: tiền để tiêu 5tr.
  const p10 = plan({ month: '2026-12', expectedIncome: 10_000_000, fixedItems: [rent] });
  const pay = (amount: number, date = '2026-12-05') => tx({ amount, date, fixedItemId: 'rent', categoryId: 'hoa-don' });

  it('trả trước 1tr tiền nhà 5tr không làm Còn để tiêu tăng lên', () => {
    expect(computeBudget(p10, [], '2026-12-05').flexLeft).toBe(5_000_000);
    expect(computeBudget(p10, [pay(1_000_000)], '2026-12-05').flexLeft).toBe(5_000_000);
  });

  it('trả đủ rồi hoàn lại cả khoản: tiền nhà về lại chưa trả, Còn để tiêu không lên 10tr', () => {
    const txs = [pay(5_000_000), tx({ kind: 'refund', amount: 5_000_000, date: '2026-12-06', fixedItemId: 'rent', categoryId: 'hoa-don' })];
    expect(computeBudget(p10, txs, '2026-12-06').flexLeft).toBe(5_000_000);
    expect(billsOf(p10, txs, '2026-12-06')[0]).toMatchObject({ status: 'unpaid', remaining: 5_000_000 });
  });

  it('trả vượt vẫn tính phần vượt vào chi linh hoạt ngay trong tháng', () => {
    expect(computeBudget(p10, [pay(5_400_000)], '2026-12-05').flexLeft).toBe(4_600_000);
  });

  it('trả 4tr rồi "Đủ rồi": phần thiếu 1tr trở về tiền để tiêu, hóa đơn thành đã trả', () => {
    const settled = { ...p10, settledFixedIds: ['rent'] };
    expect(computeBudget(p10, [pay(4_000_000)], '2026-12-08').flexLeft).toBe(5_000_000);
    expect(computeBudget(settled, [pay(4_000_000)], '2026-12-08').flexLeft).toBe(6_000_000);
    expect(billsOf(settled, [pay(4_000_000)], '2026-12-08')[0]).toMatchObject({ status: 'paid', paidAmount: 4_000_000, remaining: 0 });
  });

  it('"Đủ rồi" mà chưa có khoản trả nào thì chưa có hiệu lực: tiền nhà vẫn giữ chỗ, vẫn là chưa trả', () => {
    const settled = { ...p10, settledFixedIds: ['rent'] };
    expect(computeBudget(settled, [], '2026-12-08').flexLeft).toBe(5_000_000);
    expect(billsOf(settled, [], '2026-12-08')[0]).toMatchObject({ status: 'unpaid', remaining: 5_000_000 });
  });

  it('hết tháng mà mới trả 4tr: tiền dư dời sang tháng sau tính cả phần thiếu 1tr', () => {
    expect(leftoverOf(p10, [pay(4_000_000)])).toBe(6_000_000);
    // Xem lại tháng cũ (Tổng kết, S-05) cùng một số.
    expect(computeBudget(p10, [pay(4_000_000)], '2027-01-02').flexLeft).toBe(6_000_000);
    // Khoản chưa có giao dịch nào vẫn giữ chỗ (có thể đã trả trước khi dùng Orbit).
    expect(leftoverOf(p10, [])).toBe(5_000_000);
  });

  it('trạng thái hóa đơn: chưa trả, trả một phần (kèm số còn lại), đã trả', () => {
    const bill = (txs: ReturnType<typeof pay>[]) => billsOf(p10, txs, '2026-12-05')[0];
    expect(bill([])).toMatchObject({ status: 'unpaid', paidAmount: null, remaining: 5_000_000 });
    expect(bill([pay(1_000_000)])).toMatchObject({ status: 'partial', paidAmount: 1_000_000, remaining: 4_000_000 });
    expect(bill([pay(1_000_000), pay(4_000_000, '2026-12-06')])).toMatchObject({ status: 'paid', paidAmount: 5_000_000, remaining: 0 });
    expect(bill([pay(5_400_000)])).toMatchObject({ status: 'paid', remaining: 0 });
  });

  it('"Đủ rồi" là của riêng tháng đó: kế hoạch tháng sau không chép theo', () => {
    const jan = planFromPrevious({ ...p10, settledFixedIds: ['rent'] }, '2027-01', 0);
    expect('settledFixedIds' in jan).toBe(false);
  });
});

describe('F-22 hạn mức ngày', () => {
  const p = plan({ month: '2026-11', expectedIncome: 6_000_000 });

  it('ví dụ spec: 6 triệu cho 30 ngày → 180k–200k', () => {
    const b = computeBudget(p, [], '2026-11-01');
    expect(b.daysLeft).toBe(30);
    expect(b.daily).toEqual({ upper: 200_000, lower: 180_000 });
  });

  it('hạn mức hôm nay cố định theo số dư đầu ngày', () => {
    const txs = [tx({ amount: 150_000, date: '2026-11-01' })];
    const b = computeBudget(p, txs, '2026-11-01');
    expect(b.daily).toEqual({ upper: 200_000, lower: 180_000 });
    expect(b.todayFlexSpent).toBe(150_000);
    expect(b.flexLeft).toBe(5_850_000);
  });

  it('ngày hôm sau tính lại theo số còn lại', () => {
    const txs = [tx({ amount: 1_000_000, date: '2026-11-01' })];
    // 5.000.000 / 29 = 172.413 → 170k; 170k × 0,9 = 153k → 150k
    expect(computeBudget(p, txs, '2026-11-02').daily).toEqual({ upper: 170_000, lower: 150_000 });
  });

  it('ngày cuối tháng 28 và 31 ngày', () => {
    const feb = plan({ month: '2027-02', expectedIncome: 2_800_000 });
    expect(computeBudget(feb, [], '2027-02-28').daily).toEqual({ upper: 2_800_000, lower: 2_520_000 });
    const jan = plan({ month: '2027-01', expectedIncome: 3_100_000 });
    expect(computeBudget(jan, [], '2027-01-01').daily).toEqual({ upper: 100_000, lower: 90_000 });
  });

  it('dưới 10k/ngày thì cận trên là 0 nhưng chưa vượt', () => {
    const tight = plan({ month: '2026-11', expectedIncome: 50_000 });
    const b = computeBudget(tight, [], '2026-11-21');
    expect(b.overspent).toBe(false);
    expect(b.daily).toEqual({ upper: 0, lower: 0 });
  });

  it('linhHoatConLai ≤ 0 → đã vượt kế hoạch, không có khoảng', () => {
    const txs = [tx({ amount: 6_000_000, date: '2026-11-03' })];
    const b = computeBudget(p, txs, '2026-11-03');
    expect(b.overspent).toBe(true);
    expect(b.daily).toBeNull();
  });

  it('tiền linh hoạt âm ngay từ kế hoạch', () => {
    const neg = plan({ month: '2026-11', expectedIncome: 5_000_000, savingTarget: 6_000_000 });
    const b = computeBudget(neg, [], '2026-11-10');
    expect(b.flexMonth).toBe(-1_000_000);
    expect(b.overspent).toBe(true);
    expect(b.pctSpent).toBeNull();
  });

  it('tháng đã qua: không có hạn mức ngày, thời gian 100%', () => {
    const b = computeBudget(p, [], '2026-12-05');
    expect(b.daily).toBeNull();
    expect(b.daysLeft).toBe(0);
    expect(b.pctTime).toBe(1);
  });

  it('khoảng cho các ngày còn lại (W-05)', () => {
    expect(rangeForRemainingDays(3_400_000, '2026-11-11')).toEqual({ upper: 170_000, lower: 150_000 });
    expect(rangeForRemainingDays(500_000, '2026-11-30')).toBeNull();
    expect(rangeForRemainingDays(0, '2026-11-10')).toBeNull();
  });
});

describe('F-23 nhịp chi', () => {
  it('%chi và %thời gian', () => {
    const p = plan({ month: '2026-11', expectedIncome: 6_000_000 });
    const b = computeBudget(p, [tx({ amount: 2_700_000, date: '2026-11-05' })], '2026-11-09');
    expect(b.pctSpent).toBeCloseTo(0.45);
    expect(b.pctTime).toBeCloseTo(0.3);
  });
});

describe('F-24 tổng thu, tổng chi', () => {
  it('không tính vay nợ, góp quỹ; hoàn tiền trừ vào chi của danh mục', () => {
    const txs = [
      tx({ kind: 'income', amount: 15_000_000, date: '2026-12-01', categoryId: 'luong' }),
      tx({ amount: 400_000, date: '2026-12-02', categoryId: 'mua-sam' }),
      tx({ kind: 'refund', amount: 100_000, date: '2026-12-04', categoryId: 'mua-sam' }),
      tx({ amount: 50_000, date: '2026-12-02', categoryId: 'an-uong' }),
      tx({ kind: 'lend', amount: 500_000, date: '2026-12-02' }),
      tx({ kind: 'collect', amount: 500_000, date: '2026-12-09' }),
      tx({ kind: 'borrow', amount: 1_000_000, date: '2026-12-02' }),
      tx({ kind: 'repay', amount: 1_000_000, date: '2026-12-09' }),
      tx({ kind: 'save', amount: 2_000_000, date: '2026-12-02', goalId: 'g' }),
    ];
    expect(monthTotals(txs, '2026-12')).toEqual({
      income: 15_000_000,
      expense: 350_000,
      byCategory: { 'mua-sam': 300_000, 'an-uong': 50_000 },
    });
  });

  it('chi của danh mục để so hạn mức bỏ khoản chi từ quỹ', () => {
    const txs = [
      tx({ amount: 300_000, date: '2026-12-02', categoryId: 'mua-sam' }),
      tx({ amount: 900_000, date: '2026-12-03', categoryId: 'mua-sam', goalId: 'tet' }),
    ];
    expect(categorySpend(txs, '2026-12', 'mua-sam')).toBe(300_000);
  });
});

describe('F-50 hóa đơn, F-20 copy kế hoạch, S-09 tiền dư', () => {
  it('hóa đơn sắp theo ngày đến hạn, có trạng thái đã trả', () => {
    const txs = [tx({ amount: 5_000_000, date: '2026-12-04', fixedItemId: 'rent' })];
    const bills = billsOf(dec, txs, '2026-12-08');
    expect(bills.map((b) => [b.item.id, b.paidAmount, b.daysUntilDue])).toEqual([
      ['rent', 5_000_000, -3],
      ['power', null, 2],
    ]);
  });

  it('copy kế hoạch tháng trước, giữ id khoản cố định, nhận tiền dư', () => {
    const jan = planFromPrevious(dec, '2027-01', 800_000);
    expect(jan.month).toBe('2027-01');
    expect(jan.fixedItems.map((f) => f.id)).toEqual(['rent', 'power']);
    expect(jan.carryOver).toBe(800_000);
    expect(jan.fixedItems[0]).not.toBe(dec.fixedItems[0]);
  });

  it('thu nhập dự kiến: ngày và ví nhận được chép sang tháng sau', () => {
    const jan = planFromPrevious({ ...dec, incomeDay: 31, incomeWalletId: 'cash' }, '2027-01', 0);
    expect([jan.incomeDay, jan.incomeWalletId]).toEqual([31, 'cash']);
    expect('incomeDay' in planFromPrevious(dec, '2027-01', 0)).toBe(false);
  });

  it('chỉ dời phần dư dương', () => {
    expect(leftoverOf(dec, [tx({ amount: 7_000_000, date: '2026-12-02' })])).toBe(400_000);
    expect(leftoverOf(dec, [tx({ amount: 8_000_000, date: '2026-12-02' })])).toBe(0);
    expect(leftoverOf(undefined, [])).toBe(0);
  });
});

describe('Thu nhập dự kiến: ngày nhận, ví nhận, đã nhận', () => {
  it('chưa có dự kiến thì không có trạng thái; chưa đặt ngày thì không có ngày', () => {
    expect(incomeStatus({ ...dec, expectedIncome: 0 }, [], '2026-12-10')).toBeNull();
    expect(incomeStatus(dec, [], '2026-12-10')).toEqual({
      amount: 15_000_000,
      date: null,
      walletId: 'bank',
      received: null,
      recorded: 0,
      beforeStart: false,
      covered: false,
      daysUntil: null,
    });
  });

  it('ngày nhận theo tháng, tháng ngắn thì ngày cuối tháng; đếm ngày tới ngày nhận', () => {
    const feb = { ...dec, month: '2027-02', incomeDay: 31, incomeWalletId: 'cash' };
    expect(incomeStatus(feb, [], '2027-02-20')).toMatchObject({ date: '2027-02-28', walletId: 'cash', daysUntil: 8 });
    expect(incomeStatus({ ...dec, incomeDay: 5 }, [], '2026-12-10')?.daysUntil).toBe(-5);
  });

  it('đã nhận = tổng khoản thu gắn đúng tháng; khoản thu gõ tay hay của tháng khác không tính', () => {
    const p = { ...dec, incomeDay: 5 };
    const txs = [
      tx({ kind: 'income', amount: 14_500_000, date: '2026-12-05', categoryId: 'luong', incomeMonth: '2026-12' }),
      tx({ kind: 'income', amount: 500_000, date: '2026-12-06', categoryId: 'thuong' }),
      tx({ kind: 'income', amount: 1_000_000, date: '2026-12-01', categoryId: 'luong', incomeMonth: '2026-11' }),
    ];
    expect(incomeStatus(p, txs, '2026-12-10')).toMatchObject({ received: 14_500_000, recorded: 16_000_000, covered: true });
  });

  it('khoản gõ tay từ 80% dự kiến là đã đủ; khoản "Đã nhận" sửa sang tháng khác không còn tính', () => {
    const p = { ...dec, incomeDay: 5 };
    const manual = tx({ kind: 'income', amount: 12_000_000, date: '2026-12-05', categoryId: 'luong' });
    expect(incomeStatus(p, [manual], '2026-12-10')).toMatchObject({ received: null, recorded: 12_000_000, covered: true });
    expect(incomeStatus(p, [{ ...manual, amount: 11_000_000 }], '2026-12-10')?.covered).toBe(false);
    const moved = tx({ kind: 'income', amount: 15_000_000, date: '2026-11-30', categoryId: 'luong', incomeMonth: '2026-12' });
    expect(incomeStatus(p, [moved], '2026-12-10')).toMatchObject({ received: null, covered: false });
  });

  it('ngày nhận trước ngày bắt đầu dùng Orbit: coi như đã có trong số dư ví, không nhắc', () => {
    const p = { ...dec, incomeDay: 5 };
    expect(incomeStatus(p, [], '2026-12-10', '2026-12-10')).toMatchObject({ beforeStart: true, covered: true });
    expect(incomeStatus(p, [], '2026-12-10', '2026-12-05')).toMatchObject({ beforeStart: false, covered: false });
    expect(incomeStatus({ ...dec, month: '2027-01', incomeDay: 5 }, [], '2027-01-05', '2026-12-10')?.beforeStart).toBe(false);
  });

  it('sửa khoản "Đã nhận": đổi sang chi hay sang tháng khác thì bỏ dấu', () => {
    const t = { kind: 'income' as const, date: '2026-12-05', incomeMonth: '2026-12' };
    expect(keptIncomeMonth(t)).toBe('2026-12');
    expect(keptIncomeMonth({ ...t, date: '2026-11-30' })).toBeUndefined();
    expect(keptIncomeMonth({ ...t, kind: 'expense' })).toBeUndefined();
    expect(keptIncomeMonth({ kind: 'income', date: '2026-12-05' })).toBeUndefined();
  });
});


describe('dailyRangeLabel: nhãn hạn mức hôm nay (D-61 gọn, rà soát Sprint 25)', () => {
  const b = (lower: number, upper: number, overspent = false) => ({ daily: { lower, upper }, overspent }) as unknown as Budget;
  it('dưới 1tr: số chính xác theo bước 10k', () => expect(dailyRangeLabel(b(220_000, 250_000))).toBe('220k–250k'));
  it('từ 1tr: làm tròn xuống 100k, cận trên hiện ra không bao giờ cao hơn cận thật', () => {
    expect(dailyRangeLabel(b(1_150_000, 1_280_000))).toBe('1,1tr–1,2tr');
    expect(dailyRangeLabel(b(1_120_000, 1_250_000))).toBe('1,1tr–1,2tr');
    expect(dailyRangeLabel(b(940_000, 1_050_000))).toBe('940k–1tr');
  });
  it('cận dưới bằng 0: chỉ nói "dưới" cận trên, không trộn đơn vị', () => {
    expect(dailyRangeLabel(b(0, 15_000))).toBe('dưới 15k');
    expect(dailyRangeLabel(b(0, 5_000))).toBe('dưới 10k');
  });
  it('vượt kế hoạch hoặc không có hạn mức', () => {
    expect(dailyRangeLabel(b(0, 0, true))).toBe('Đã vượt kế hoạch tháng');
    expect(dailyRangeLabel({ daily: null, overspent: false } as unknown as Budget)).toBe('—');
  });
});

describe('todayLeft: dòng "hôm nay" ở Tổng quan (D-70)', () => {
  const b = (lower: number, upper: number, todayFlexSpent: number) => ({ daily: { lower, upper }, overspent: false, todayFlexSpent }) as unknown as Budget;
  it('chưa tiêu gì hôm nay: đúng bằng hạn mức hôm nay', () => expect(todayLeft(b(110_000, 130_000, 0))).toEqual({ kind: 'left', label: '110k–130k' }));
  it('đã tiêu một phần: trừ vào cả hai cận, làm tròn xuống bước 10k', () => {
    expect(todayLeft(b(110_000, 130_000, 100_000))).toEqual({ kind: 'left', label: '10k–30k' });
    expect(todayLeft(b(110_000, 130_000, 105_000))).toEqual({ kind: 'left', label: 'dưới 20k' });
    expect(todayLeft(b(110_000, 130_000, 125_000))).toEqual({ kind: 'left', label: 'dưới 10k' });
  });
  it('tiêu đúng bằng cận trên: hết phần của hôm nay; quá cận trên: nói phần quá', () => {
    expect(todayLeft(b(110_000, 130_000, 130_000))).toEqual({ kind: 'done' });
    expect(todayLeft(b(110_000, 130_000, 160_000))).toEqual({ kind: 'over', label: '30k' });
  });
  it('phần chia mỗi ngày dưới 10k (cận trên làm tròn thành 0): so với phần chia chưa làm tròn', () => {
    // Còn 90k cho 10 ngày (tính cả hôm nay): mỗi ngày 9k.
    const small = (todayFlexSpent: number) =>
      ({ daily: { lower: 0, upper: 0 }, overspent: false, flexMonth: 1_000_000, flexSpent: 910_000 + todayFlexSpent, todayFlexSpent, daysLeft: 10 }) as unknown as Budget;
    expect(todayLeft(small(0))).toEqual({ kind: 'left', label: 'dưới 10k' });
    expect(todayLeft(small(5_000))).toEqual({ kind: 'left', label: 'dưới 10k' });
    expect(todayLeft(small(9_000))).toEqual({ kind: 'done' });
    expect(todayLeft(small(15_000))).toEqual({ kind: 'over', label: '6k' });
  });
  it('phần chia lẻ (9.000,2 ₫): tiêu 9.000 ₫ là hết phần của hôm nay, so sau khi làm tròn về đồng', () => {
    const odd = (todayFlexSpent: number) =>
      ({ daily: { lower: 0, upper: 0 }, overspent: false, flexMonth: 1_000_000, flexSpent: 909_998 + todayFlexSpent, todayFlexSpent, daysLeft: 10 }) as unknown as Budget;
    expect(todayLeft(odd(8_999))).toEqual({ kind: 'left', label: 'dưới 10k' });
    expect(todayLeft(odd(9_000))).toEqual({ kind: 'done' });
    expect(todayLeft(odd(9_001))).toEqual({ kind: 'over', label: '1 ₫' });
  });
  it('không có hạn mức hôm nay (tháng khác, đã vượt kế hoạch): không có dòng này', () =>
    expect(todayLeft({ daily: null, overspent: true, todayFlexSpent: 0 } as unknown as Budget)).toBeNull());
});
