import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../domain/defaults';
import {
  acceptCategory,
  acceptParse,
  acceptReview,
  categorizeRequest,
  hashText,
  mentionsDebt,
  monthReviewLines,
  parseRequest,
  reviewRequest,
  weekReviewLines,
} from './features';

const cats = DEFAULT_CATEGORIES;
const TODAY = '2026-12-01';

describe('A-03 tách câu bằng AI', () => {
  it('chỉ gửi câu, ngày hôm nay và tên danh mục; schema liệt kê tên danh mục', () => {
    const r = parseRequest(' sáng phở 45, grab 60 ', cats, TODAY);
    expect(r.user).toBe(
      'Hôm nay: 2026-12-01\nDanh mục chi: Ăn uống; Cà phê/Đồ uống; Đi lại; Mua sắm; Hóa đơn & Nhà ở; Sức khỏe; Giải trí; Học tập; Hiếu hỉ/Quà; Khác\nDanh mục thu: Lương; Thưởng; Thu nhập phụ; Được cho/tặng; Khác\nCâu: sáng phở 45, grab 60',
    );
    const item = (r.schema.properties.items.items as { properties: { category: { enum: string[] } } }).properties.category.enum;
    expect(item.filter((n) => n === 'Khác')).toHaveLength(1);
    expect(item).toContain('Lương');
  });

  it('đổi tên danh mục ra id, danh mục lạ thành Khác, ghi chú bỏ số tiền, ngày theo dayOffset', () => {
    const items = acceptParse(
      {
        items: [
          { note: 'phở 45k', amount: 45000, kind: 'expense', category: 'Ăn uống', dayOffset: 0 },
          { note: 'grab', amount: 60000, kind: 'expense', category: 'Lương', dayOffset: -1 },
          { note: 'thưởng', amount: 2000000, kind: 'income', category: 'Thưởng', dayOffset: 3 },
        ],
      },
      cats,
      TODAY,
    );
    expect(items).toEqual([
      { note: 'phở', amount: 45_000, kind: 'expense', categoryId: 'an-uong', date: TODAY },
      { note: 'grab', amount: 60_000, kind: 'expense', categoryId: 'khac-chi', date: '2026-11-30' },
      { note: 'thưởng', amount: 2_000_000, kind: 'income', categoryId: 'thuong', date: TODAY },
    ]);
  });

  it('kết quả sai dạng thì không dùng', () => {
    expect(acceptParse({ items: [] }, cats, TODAY)).toBeNull();
    expect(acceptParse({ items: [{ note: 'x', amount: -5, kind: 'expense', category: 'Khác', dayOffset: 0 }] }, cats, TODAY)).toBeNull();
    expect(acceptParse({ items: [{ note: 'x', amount: 4.5, kind: 'expense', category: 'Khác', dayOffset: 0 }] }, cats, TODAY)).toBeNull();
    expect(acceptParse({ items: [{ note: 'x', amount: 5, kind: 'transfer', category: 'Khác', dayOffset: 0 }] }, cats, TODAY)).toBeNull();
    expect(acceptParse(null, cats, TODAY)).toBeNull();
  });

  it('ghi chú AI: bỏ số tiền đúng bằng số của khoản, giữ số lượng', () => {
    const notes = (acceptParse(
      {
        items: [
          { note: '2 ly trà sữa', amount: 60000, kind: 'expense', category: 'Ăn uống', dayOffset: 0 },
          { note: 'nhà 1tr2', amount: 1200000, kind: 'expense', category: 'Ăn uống', dayOffset: 0 },
          { note: 'vé xem phim 2 người 200k', amount: 200000, kind: 'expense', category: 'Ăn uống', dayOffset: 0 },
        ],
      },
      cats,
      TODAY,
    ) ?? []).map((i) => i.note);
    expect(notes).toEqual(['2 ly trà sữa', 'nhà', 'vé xem phim 2 người']);
  });

  it('câu có vay nợ không gửi lên AI', () => {
    expect(mentionsDebt('cho Minh vay 500')).toBe(true);
    expect(mentionsDebt('trả nợ Lan 200')).toBe(true);
    expect(mentionsDebt('mượn tiền anh Hùng 1tr')).toBe(true);
    expect(mentionsDebt('sáng phở 45, grab 60')).toBe(false);
  });

  it('vay nợ: dấu câu là ranh giới; không nhầm "váy", "muốn", "nó"; câu không dấu; tên người trong sổ nợ', () => {
    expect(mentionsDebt('phở 45, mượn, Nam 1tr')).toBe(true);
    expect(mentionsDebt('trả nợ.')).toBe(true);
    expect(mentionsDebt('cho minh vay 500')).toBe(true);
    expect(mentionsDebt('tra no lan 200')).toBe(true);
    expect(mentionsDebt('mua váy 350, giày 500')).toBe(false);
    expect(mentionsDebt('muốn mua quà cho nó 200')).toBe(false);
    expect(mentionsDebt('mua vay 350')).toBe(true); // gõ không dấu: không phân biệt được, chọn an toàn
    expect(mentionsDebt('ăn với Hùng 200', ['Hùng'])).toBe(true);
    expect(mentionsDebt('ăn với hung, 200', ['Hùng'])).toBe(true);
    expect(mentionsDebt('ăn với Hùng 200', [])).toBe(false);
    expect(mentionsDebt('phở 45', ['A'])).toBe(false);
  });
});

describe('A-04 đoán danh mục', () => {
  it('chỉ gửi ghi chú và tên danh mục của loại đó; khóa lưu đệm đổi khi danh mục đổi', () => {
    const r = categorizeRequest(' bún chả ', 'expense', cats);
    expect(r.user).toBe('Loại: chi\nDanh mục: Ăn uống; Cà phê/Đồ uống; Đi lại; Mua sắm; Hóa đơn & Nhà ở; Sức khỏe; Giải trí; Học tập; Hiếu hỉ/Quà; Khác\nGhi chú: bún chả');
    const renamed = cats.map((c) => (c.id === 'an-uong' ? { ...c, name: 'Ăn' } : c));
    expect(categorizeRequest('bún chả', 'expense', renamed).cacheKey).not.toBe(r.cacheKey);
    expect(categorizeRequest('Bún Chả', 'expense', cats).cacheKey).toBe(r.cacheKey);
  });

  it('"Khác" và tên lạ coi như không đoán được', () => {
    expect(acceptCategory({ category: 'Ăn uống' }, 'expense', cats)).toBe('an-uong');
    expect(acceptCategory({ category: 'Khác' }, 'expense', cats)).toBeNull();
    expect(acceptCategory({ category: 'Lương' }, 'expense', cats)).toBeNull();
    expect(acceptCategory({}, 'expense', cats)).toBeNull();
  });
});

describe('A-05 nhận xét tổng kết', () => {
  const month = monthReviewLines({
    label: 'Tháng 11/2026',
    finished: true,
    income: 15_000_000,
    expense: 9_000_000,
    prevExpense: 8_000_000,
    byCategory: [{ name: 'Ăn uống', amount: 4_000_000, prev: 3_000_000 }],
    plan: { expectedIncome: 15_000_000, flexMonth: 6_000_000, flexSpent: 6_500_000 },
  });

  it('chỉ gửi dòng số tổng hợp; "Vì sao?" hiện đúng các dòng này', () => {
    expect(month).toEqual([
      { label: 'Kỳ', value: 'Tháng 11/2026' },
      { label: 'Tổng thu', value: '15.000.000 ₫' },
      { label: 'Tổng chi', value: '9.000.000 ₫' },
      { label: 'Chi tháng trước', value: '8.000.000 ₫' },
      { label: 'Thay đổi chi', value: '+13%' },
      { label: 'Chi Ăn uống', value: '4.000.000 ₫ (tháng trước 3.000.000 ₫)' },
      { label: 'Thu dự kiến', value: '15.000.000 ₫' },
      { label: 'Tiền để tiêu theo kế hoạch', value: '6.000.000 ₫' },
      { label: 'Đã chi linh hoạt', value: '6.500.000 ₫' },
    ]);
    const r = reviewRequest('month', month);
    expect(r.user.split('\n')[2]).toBe('Tổng chi: 9.000.000 ₫');
    expect(r.cacheKey).toBe(reviewRequest('month', month).cacheKey);
    expect(r.cacheKey).not.toBe(reviewRequest('month', month.slice(0, 3)).cacheKey);
  });

  it('tuần', () => {
    const w = weekReviewLines({ label: 'Tuần 23/11–29/11', expense: 1_000_000, prevExpense: 0, topIncrease: { name: 'Đi lại', delta: 200_000 }, daysLogged: 5, planWeekly: null });
    expect(w.map((l) => `${l.label}: ${l.value}`)).toEqual([
      'Kỳ: Tuần 23/11–29/11',
      'Tổng chi: 1.000.000 ₫',
      'Chi tuần trước: 0 ₫',
      'Số ngày đã ghi: 5/7',
      'Tăng mạnh nhất: Đi lại +200.000 ₫',
    ]);
  });

  it('kiểm tra kết quả: tối đa 3 ý, cắt chữ quá dài, thiếu tiêu đề thì bỏ', () => {
    expect(acceptReview({ title: ' Tháng ổn ', points: ['a', '', 'b', 'c', 'd'], suggestion: 'x' })).toEqual({ title: 'Tháng ổn', points: ['a', 'b', 'c'], suggestion: 'x' });
    expect(acceptReview({ title: '', points: ['a'], suggestion: '' })).toBeNull();
    expect(acceptReview({ title: 't', points: [], suggestion: '' })).toBeNull();
    expect(acceptReview({ title: 'x'.repeat(200), points: ['a'], suggestion: '' })?.title).toHaveLength(90);
  });

  it('băm ổn định', () => {
    expect(hashText('abc')).toBe(hashText('abc'));
    expect(hashText('abc')).not.toBe(hashText('abd'));
  });
});
