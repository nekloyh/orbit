import { describe, expect, it } from 'vitest';
import {
  altInput,
  type AmountInput,
  EMPTY_AMOUNT,
  type KeypadKey,
  amountFromInput,
  formatCompact,
  formatInput,
  formatNumber,
  formatVND,
  inputFromAmount,
  pressFresh,
  pressKey,
} from './money';

const type = (...keys: KeypadKey[]): AmountInput => keys.reduce(pressKey, EMPTY_AMOUNT);
const typed = (s: string): AmountInput => type(...(s.match(/000|tr|[0-9,k]/g) as KeypadKey[]));

describe('F-03 nhập số kiểu Việt', () => {
  it.each([
    ['35', 35_000],
    ['1500', 1_500_000],
    ['35000', 35_000],
    ['9999', 9_999_000],
    ['10000', 10_000],
    ['1,5tr', 1_500_000],
    ['45k', 45_000],
    ['15tr', 15_000_000],
    ['2,5', 2_500],
    ['0,5', 500],
    ['35000k', 35_000_000],
  ])('%s → %i đ', (keys, expected) => {
    expect(amountFromInput(typed(keys))).toBe(expected);
  });

  it('nút 000 nối thêm ba số 0', () => {
    expect(type('3', '5', '000')).toEqual({ digits: '35000', unit: 'd' });
    expect(type('000')).toEqual(EMPTY_AMOUNT);
  });

  it('không có số 0 thừa ở đầu, dấu phẩy chỉ một lần, tối đa 3 số lẻ', () => {
    expect(type('0', '0', '5').digits).toBe('5');
    expect(type(',', '5').digits).toBe('0,5');
    expect(type('1', ',', '5', ',').digits).toBe('1,5');
    expect(type('1', ',', '2', '3', '4', '5').digits).toBe('1,234');
  });

  it('bấm lại đơn vị thì bỏ đơn vị; xóa lùi bỏ đơn vị trước', () => {
    expect(type('5', 'k', 'k').unit).toBe('');
    expect(type('5', 'k', 'tr').unit).toBe('tr');
    expect(type('5', 'tr', 'back')).toEqual({ digits: '5', unit: '' });
    expect(type('5', '5', 'back')).toEqual({ digits: '5', unit: '' });
  });

  it('chặn số quá lớn', () => {
    const big = type('9', '9', '9', '9', '9', '9', 'tr');
    expect(amountFromInput(big)).toBe(999_999_000_000);
    expect(pressKey(big, '9')).toBe(big);
  });

  it('inputFromAmount cho lại đúng số đã lưu', () => {
    for (const n of [500, 1_234, 5_000, 9_999, 10_000, 35_000, 1_500_000, 999_999_999_999]) {
      expect(amountFromInput(inputFromAmount(n))).toBe(n);
    }
  });
});

describe('F-04 hiển thị', () => {
  it('dấu chấm ngăn cách nghìn', () => {
    expect(formatVND(1_500_000)).toBe('1.500.000 ₫');
    expect(formatVND(0)).toBe('0 ₫');
    expect(formatVND(-120_000)).toBe('−120.000 ₫');
    expect(formatInput(typed('1,5tr'))).toBe('1,5 tr');
    expect(formatInput(typed('35000'))).toBe('35.000');
  });

  it('dạng gọn', () => {
    expect(formatCompact(180_000)).toBe('180k');
    expect(formatCompact(1_500_000)).toBe('1,5tr');
    expect(formatCompact(15_000_000)).toBe('15tr');
    expect(formatCompact(500)).toBe('500 ₫');
    expect(formatCompact(999_999)).toBe('1tr');
    expect(formatCompact(7_920_000, { long: true })).toBe('7,9 triệu');
    expect(formatCompact(2_500_000_000)).toBe('2,5 tỷ');
  });

  it('không có "−0" hay "NaN": số làm tròn về 0 thì không dấu trừ; số không hữu hạn hiện "—"', () => {
    expect(formatNumber(-0.4)).toBe('0');
    expect(formatNumber(-0)).toBe('0');
    expect(formatNumber(-0.6)).toBe('−1');
    expect(formatCompact(-0.4)).toBe('0 ₫');
    expect(formatCompact(-0.4, { long: true })).toBe('0 ₫');
    expect(formatCompact(-1_500)).toBe('−1,5k');
    for (const n of [NaN, Infinity, -Infinity]) {
      expect(formatNumber(n)).toBe('—');
      expect(formatCompact(n)).toBe('—');
    }
    expect(formatVND(NaN)).toBe('—');
  });
});

describe('Phím 000 (bàn phím của thiết kế): đã bấm 000 là gõ đúng số đồng', () => {
  const type = (keys: KeypadKey[]) => keys.reduce(pressKey, EMPTY_AMOUNT);
  it('5 + 000 = 5.000đ, không thành 5 triệu', () => {
    expect(amountFromInput(type(['5', '000']))).toBe(5_000);
    expect(amountFromInput(type(['6', '5', '000']))).toBe(65_000);
    expect(amountFromInput(type(['1', '5', '0', '0', '000']))).toBe(1_500_000);
    expect(amountFromInput(type(['2', '000', '5']))).toBe(20_005);
  });
  it('không bấm 000 thì giữ quy tắc cũ', () => {
    expect(amountFromInput(type(['3', '5']))).toBe(35_000);
    expect(amountFromInput(type(['1', '5', '0', '0']))).toBe(1_500_000);
  });
  it('xóa lùi vẫn ở chế độ số đồng; xóa hết thì về trạng thái trống', () => {
    expect(amountFromInput(type(['5', '000', 'back']))).toBe(500);
    expect(type(['5', '000', 'back', 'back', 'back', 'back'])).toEqual(EMPTY_AMOUNT);
  });
  it('hiển thị chuỗi đã gõ không kèm đơn vị d', () => {
    expect(formatInput(type(['5', '000']))).toBe('5.000');
  });
});

describe('B-01 cách hiểu còn lại của số 4 chữ số', () => {
  it('2500 không đơn vị (2.500.000 ₫) có cách hiểu khác là 2.500 ₫', () => {
    const input = { digits: '2500', unit: '' as const };
    expect(amountFromInput(input)).toBe(2_500_000);
    const alt = altInput(input);
    expect(alt).toEqual({ digits: '2500', unit: 'd' });
    expect(amountFromInput(alt!)).toBe(2_500);
  });
  it('đổi ngược lại từ 2.500 ₫ về 2.500.000 ₫', () => {
    expect(altInput({ digits: '2500', unit: 'd' })).toEqual({ digits: '2500', unit: '' });
  });
  it('chỉ số từ 1.000 đến 9.999 mới có hai cách hiểu', () => {
    expect(altInput({ digits: '999', unit: '' })).toBeNull();
    expect(altInput({ digits: '10000', unit: '' })).toBeNull();
    expect(altInput({ digits: '', unit: '' })).toBeNull();
    expect(altInput({ digits: '1,5', unit: '' })).toBeNull();
    expect(altInput({ digits: '1500', unit: 'k' })).toBeNull();
  });
});

describe('D-54 gõ là thay: số điền sẵn đang được chọn', () => {
  /** Bấm lần lượt các phím từ số điền sẵn; phím đầu tiên gặp trạng thái "đang chọn". */
  const fromPrefill = (amount: number, ...keys: KeypadKey[]) => {
    let input = inputFromAmount(amount);
    let fresh = amount > 0;
    for (const k of keys) {
      input = pressFresh(input, k, fresh);
      fresh = false;
    }
    return amountFromInput(input);
  };

  it('gõ số thì thay số cũ, không nối vào sau', () => {
    expect(fromPrefill(30_000, '3', '5')).toBe(35_000);
    expect(fromPrefill(15_000_000, '1', '4', '8', '0', '0', '000')).toBe(14_800_000);
    expect(fromPrefill(30_000, '5')).toBe(5_000); // trước đây thành 300.005 ₫
  });

  it('⌫ hay xóa hết khi đang chọn thì về 0; phím sau gõ như thường', () => {
    expect(fromPrefill(30_000, 'back')).toBe(0); // trước đây thành 3.000.000 ₫
    expect(fromPrefill(30_000, 'clear')).toBe(0);
    expect(fromPrefill(30_000, 'back', '4', '5')).toBe(45_000);
  });

  it('000 khi đang chọn không để lại số rác', () => {
    expect(fromPrefill(30_000, '000')).toBe(0);
    expect(fromPrefill(30_000, '000', '7')).toBe(7_000);
  });

  it('k, tr áp lên số đang có; sau phím đầu thì gõ tiếp như thường', () => {
    expect(fromPrefill(5_000, 'tr')).toBe(5_000_000);
    expect(fromPrefill(30_000, '3', 'back', '4')).toBe(4_000);
  });

  it('không có số điền sẵn thì giống pressKey', () => {
    expect(amountFromInput(pressFresh(EMPTY_AMOUNT, '7', false))).toBe(7_000);
    expect(pressFresh(typed('35'), '5', false)).toEqual(pressKey(typed('35'), '5'));
  });
});
