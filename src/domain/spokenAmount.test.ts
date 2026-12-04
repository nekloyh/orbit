import { describe, expect, it } from 'vitest';
import { parseSentence } from './parseSentence';
import { DEFAULT_CATEGORIES } from './defaults';
import { normalizeSpokenAmounts, spokenNumber } from './spokenAmount';

const n = (s: string) => spokenNumber(s.split(' '))?.value ?? null;

describe('số nói bằng chữ', () => {
  it('hàng chục, hàng trăm', () => {
    expect(n('bốn mươi lăm')).toBe(45);
    expect(n('bốn lăm')).toBe(45);
    expect(n('hai mốt')).toBe(21);
    expect(n('sáu chục')).toBe(60);
    expect(n('mười lăm')).toBe(15);
    expect(n('mười')).toBe(10);
    expect(n('ba trăm hai')).toBe(320);
    expect(n('ba trăm hai mươi lăm')).toBe(325);
    expect(n('một trăm linh năm')).toBe(105);
    expect(n('hai trăm rưỡi')).toBe(250);
    expect(n('năm trăm')).toBe(500);
  });

  it('nghìn, triệu, rưỡi, kiểu nói tắt sau triệu', () => {
    expect(n('bốn mươi lăm nghìn')).toBe(45_000);
    expect(n('hai nghìn rưỡi')).toBe(2_500);
    expect(n('một triệu hai')).toBe(1_200_000);
    expect(n('một triệu rưỡi')).toBe(1_500_000);
    expect(n('một triệu hai trăm')).toBe(1_200_000);
    expect(n('hai triệu ba trăm năm mươi nghìn')).toBe(2_350_000);
    expect(n('một củ hai')).toBe(1_200_000);
    expect(n('ba trăm nghìn')).toBe(300_000);
  });

  it('cụm không đọc được thì null', () => {
    expect(n('trăm')).toBeNull();
    expect(n('nghìn')).toBeNull();
    expect(n('mươi lăm')).toBeNull();
  });
});

describe('đổi trong câu', () => {
  it('câu chuyển từ giọng nói có số bằng chữ và dấu phẩy trước số', () => {
    expect(normalizeSpokenAmounts('Sáng ăn phở, bốn mươi lăm nghìn, đi Grab sáu chục, tối đi siêu thị, ba trăm hai.')).toBe(
      'Sáng ăn phở 45.000, đi Grab 60, tối đi siêu thị 320.',
    );
  });

  it('giữ nguyên chữ thường và số đã viết', () => {
    expect(normalizeSpokenAmounts('một ly trà sữa 45')).toBe('một ly trà sữa 45');
    expect(normalizeSpokenAmounts('năm nay mua hai cái áo 300')).toBe('năm nay mua hai cái áo 300');
    expect(normalizeSpokenAmounts('Sáng ăn phở 45 nghìn, đi Grab 60')).toBe('Sáng ăn phở 45 nghìn, đi Grab 60');
  });

  it('bộ tách câu trên máy đọc được câu đã đổi', () => {
    const text = normalizeSpokenAmounts('sáng ăn phở, bốn mươi lăm nghìn, đi grab sáu chục, tối đi siêu thị, ba trăm hai, được thưởng hai triệu');
    const r = parseSentence(text, DEFAULT_CATEGORIES, [], '2026-12-04');
    expect(r.items.map((i) => i.amount)).toEqual([45_000, 60_000, 320_000, 2_000_000]);
    expect(r.skipped).toEqual([]);
  });
});
