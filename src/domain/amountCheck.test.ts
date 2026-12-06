import { describe, expect, it } from 'vitest';
import { InvalidAmountError, checkAmount, checkMoney } from './amountCheck';
import { amountFromInput } from './money';
import { splitShares } from './split';

describe('v0.16.3 kiểm số tiền ở tầng ghi', () => {
  it('số tiền giao dịch: số nguyên đồng lớn hơn 0', () => {
    expect(checkAmount(45_000)).toBe(45_000);
    for (const bad of [0.5, 100.5, 0, -5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 60]) {
      expect(() => checkAmount(bad)).toThrow(InvalidAmountError);
    }
    expect(() => checkAmount(0.5)).toThrow(/Số tiền không hợp lệ \(0\.5\)/);
  });

  it('số dư đầu, kế hoạch, mục tiêu: số nguyên, được âm và bằng 0', () => {
    expect(checkMoney(-50_000, 'Số dư đầu')).toBe(-50_000);
    expect(checkMoney(0)).toBe(0);
    expect(() => checkMoney(100.5, 'Số dư đầu')).toThrow('Số dư đầu không hợp lệ (100.5): phải là số nguyên đồng');
    expect(() => checkMoney(Number.NaN)).toThrow(InvalidAmountError);
  });

  it('lỗi có tên riêng để nơi bắt lỗi phân biệt được', () => {
    try {
      checkAmount(0.5);
    } catch (e) {
      expect((e as Error).name).toBe('InvalidAmountError');
    }
  });

  it('đường nhập của giao diện làm tròn về đồng ngay ở chỗ tính: bàn phím số, chia theo phần', () => {
    // Bàn phím số: phần thập phân tới 3 chữ số, nhân đơn vị rồi làm tròn.
    for (const digits of ['1,234', '0,001', '2,5', '999,999']) {
      for (const unit of ['', 'k', 'tr', 'd'] as const) {
        const n = amountFromInput({ digits, unit });
        expect(Number.isInteger(n), `${digits}${unit}`).toBe(true);
      }
    }
    // Chia theo phần: tổng lẻ, số phần lẻ, ai trả: mọi phần là số nguyên và cộng lại bằng tổng đã làm tròn.
    for (const payer of [null, 'Minh']) {
      const plan = splitShares({ total: 100_000.4, mode: 'parts', myParts: 1.6, others: [{ name: 'Minh', parts: 2.4 }, { name: 'Lan', parts: 3 }], payer });
      for (const n of [plan.myShare, ...plan.shares, plan.extra]) expect(Number.isInteger(n)).toBe(true);
      expect(plan.myShare + plan.shares.reduce((s, x) => s + x, 0)).toBe(100_000);
    }
  });
});
