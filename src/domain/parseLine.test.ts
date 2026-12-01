import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from './defaults';
import { guessCategory, parseLine } from './parseLine';
import { tx } from './testing';

const cats = DEFAULT_CATEGORIES;

describe('F-63 nhập 1 dòng', () => {
  it.each([
    ['trà sữa 45', 45_000, 'trà sữa', 'ca-phe', 'expense'],
    ['phở 40k', 40_000, 'phở', 'an-uong', 'expense'],
    ['grab 35', 35_000, 'grab', 'di-lai', 'expense'],
    ['lương 15tr', 15_000_000, 'lương', 'luong', 'income'],
    ['điện 600', 600_000, 'điện', 'hoa-don', 'expense'],
    ['1,5tr mua giày', 1_500_000, 'mua giày', 'mua-sam', 'expense'],
    ['45.000 cơm', 45_000, 'cơm', 'an-uong', 'expense'],
    ['gửi xe 5', 5_000, 'gửi xe', 'di-lai', 'expense'],
    ['tiền nước 120', 120_000, 'tiền nước', 'hoa-don', 'expense'],
    ['1tr5 tiền nhà', 1_500_000, 'tiền nhà', 'hoa-don', 'expense'],
    ['tiền nhà 1tr200', 1_200_000, 'tiền nhà', 'hoa-don', 'expense'],
    ['gửi xe 2k5', 2_500, 'gửi xe', 'di-lai', 'expense'],
    ['điện 1 triệu 2', 1_200_000, 'điện', 'hoa-don', 'expense'],
    ['điện 1tr 25', 1_250_000, 'điện', 'hoa-don', 'expense'],
    ['45 k phở', 45_000, 'phở', 'an-uong', 'expense'],
    ['Cà Phê 29000', 29_000, 'Cà Phê', 'ca-phe', 'expense'],
    ['quà cho bé 200', 200_000, 'quà cho bé', 'hieu-hi', 'expense'],
    ['đám cưới 500k', 500_000, 'đám cưới', 'hieu-hi', 'expense'],
    ['2 ly trà sữa 60', 60_000, '2 ly trà sữa', 'ca-phe', 'expense'],
  ])('"%s"', (line, amount, note, categoryId, kind) => {
    expect(parseLine(line, cats, [])).toEqual({ amount, note, categoryId, kind });
  });

  it('không có số tiền → null', () => {
    expect(parseLine('cà phê', cats, [])).toBeNull();
    expect(parseLine('', cats, [])).toBeNull();
  });

  it('chỉ có số tiền → chưa có danh mục', () => {
    expect(parseLine('45', cats, [])).toEqual({ amount: 45_000, note: '', categoryId: null, kind: 'expense' });
  });

  it('lịch sử của chính ghi chú đó thắng từ khóa', () => {
    const history = [1, 2, 3].map((d) => tx({ amount: 50_000, date: `2026-11-0${d}`, note: 'Phở', categoryId: 'khac-chi' }));
    expect(parseLine('phở 50', cats, history)?.categoryId).toBe('khac-chi');
  });

  it('không gợi ý danh mục đã ẩn', () => {
    const archived = cats.map((c) => (c.id === 'ca-phe' ? { ...c, archived: true } : c));
    expect(parseLine('trà sữa 45', archived, [])?.categoryId).toBeNull();
  });
});

describe('Đoán danh mục từ ghi chú (lưu thẳng khi đang gõ ghi chú)', () => {
  it('theo từ khóa, không cần số tiền; bỏ dấu kiểu cũ/mới đều nhận', () => {
    expect(guessCategory('phở bò', cats, [])).toBe('an-uong');
    expect(guessCategory('hoá đơn điện', cats, [])).toBe('hoa-don');
    expect(guessCategory('hóa đơn điện', cats, [])).toBe('hoa-don');
    expect(guessCategory('   ', cats, [])).toBeNull();
    expect(guessCategory('linh tinh', cats, [])).toBeNull();
  });
  it('lịch sử của đúng ghi chú đó thắng từ khóa', () => {
    const history = [
      tx({ note: 'Phở bò', categoryId: 'giai-tri', amount: 50_000, date: '2026-11-20' }),
      tx({ note: 'phở bò', categoryId: 'giai-tri', amount: 50_000, date: '2026-11-21' }),
    ];
    expect(guessCategory('phở bò', cats, history)).toBe('giai-tri');
  });
});
