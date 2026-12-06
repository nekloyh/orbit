import { describe, expect, it } from 'vitest';
import { diffDays } from './dates';
import { DEFAULT_CATEGORIES } from './defaults';
import { parseSentence } from './parseSentence';
import { groupByDay, markUnsure, quickTotals } from './quick';
import { normalizeSpokenAmounts } from './spokenAmount';

const cats = DEFAULT_CATEGORIES;
const TODAY = '2026-12-04';

/**
 * 30 câu có đáp án dùng để đo chất lượng ngày 04/12/2026 (D-81): gpt-5.4-mini đúng tiền, loại, ngày 30/30;
 * bộ tách trên máy 26/30 trước khi sửa. Mỗi khoản: [số tiền, loại, danh mục chấp nhận, lệch ngày].
 * Danh mục: bộ tách trên máy được phép không đoán (rơi vào Khác, có viền cam), không được đoán sai.
 */
type Want = [number, 'e' | 'i', string, number];
const CASES: [string, Want[]][] = [
  ['Sáng ăn phở 45 nghìn, đi Grab 60, tối đi siêu thị 320.', [[45000, 'e', 'an-uong', 0], [60000, 'e', 'di-lai', 0], [320000, 'e', 'mua-sam|an-uong', 0]]],
  ['cà phê 35 nghìn', [[35000, 'e', 'ca-phe', 0]]],
  ['trà sữa ba mươi lăm nghìn', [[35000, 'e', 'ca-phe', 0]]],
  ['đổ xăng năm mươi nghìn', [[50000, 'e', 'di-lai', 0]]],
  ['tiền điện tháng này một triệu hai', [[1200000, 'e', 'hoa-don', 0]]],
  ['hôm qua ăn bún chả 50 nghìn', [[50000, 'e', 'an-uong', -1]]],
  ['hôm qua đi taxi 120 nghìn, hôm nay mua thuốc 85 nghìn', [[120000, 'e', 'di-lai', -1], [85000, 'e', 'suc-khoe', 0]]],
  ['nhận lương 15 triệu', [[15000000, 'i', 'luong', 0]]],
  ['được thưởng hai triệu', [[2000000, 'i', 'thuong', 0]]],
  ['mua áo 350k, quần 420k', [[350000, 'e', 'mua-sam', 0], [420000, 'e', 'mua-sam', 0]]],
  ['ăn trưa 40 nghìn cà phê 25 nghìn', [[40000, 'e', 'an-uong', 0], [25000, 'e', 'ca-phe', 0]]],
  ['đóng tiền nhà ba triệu rưỡi', [[3500000, 'e', 'hoa-don', 0]]],
  ['mừng cưới bạn 500 nghìn', [[500000, 'e', 'hieu-hi', 0]]],
  ['xem phim 2 vé 180 nghìn', [[180000, 'e', 'giai-tri', 0]]],
  ['mua sách 95 nghìn', [[95000, 'e', 'hoc-tap|mua-sam', 0]]],
  ['gửi xe 5 nghìn', [[5000, 'e', 'di-lai', 0]]],
  ['bánh mì 20, nước 10', [[20000, 'e', 'an-uong', 0], [10000, 'e', 'ca-phe|an-uong', 0]]],
  ['đi chợ hết 230 nghìn', [[230000, 'e', 'an-uong|mua-sam', 0]]],
  ['nạp điện thoại 100 nghìn', [[100000, 'e', 'hoa-don', 0]]],
  ['khám răng 600 nghìn', [[600000, 'e', 'suc-khoe', 0]]],
  ['tối qua nhậu với bạn 450 nghìn', [[450000, 'e', 'an-uong|giai-tri', -1]]],
  ['ăn sáng 30 nghìn rồi đi grab 45 nghìn rồi ăn trưa 55 nghìn', [[30000, 'e', 'an-uong', 0], [45000, 'e', 'di-lai', 0], [55000, 'e', 'an-uong', 0]]],
  ['bán đồ cũ được 300 nghìn', [[300000, 'i', 'thu-nhap-phu', 0]]],
  ['mẹ cho 1 triệu', [[1000000, 'i', 'duoc-cho', 0]]],
  ['phí ship 15 nghìn', [[15000, 'e', 'mua-sam|di-lai', 0]]],
  ['Highlands 59 nghìn', [[59000, 'e', 'ca-phe', 0]]],
  ['mua rau với thịt 1 trăm 2', [[120000, 'e', 'an-uong|mua-sam', 0]]],
  ['tiền internet 220 nghìn và tiền nước 150 nghìn', [[220000, 'e', 'hoa-don', 0], [150000, 'e', 'hoa-don', 0]]],
  ['cắt tóc tám chục', [[80000, 'e', 'khac-chi|mua-sam|suc-khoe', 0]]],
  ['hai hôm trước mua giày 1 triệu 5', [[1500000, 'e', 'mua-sam', -2]]],
];

describe('D-81 bộ 30 câu có đáp án, tách trên máy', () => {
  it.each(CASES)('%s', (text, want) => {
    const { items, skipped } = parseSentence(normalizeSpokenAmounts(text), cats, [], TODAY);
    expect(skipped).toEqual([]);
    expect(items.map((i) => [i.amount, i.kind === 'income' ? 'i' : 'e', diffDays(i.date, TODAY)])).toEqual(want.map((w) => [w[0], w[1], w[3]]));
    items.forEach((i, j) => {
      if (i.categoryId !== null) expect(want[j]![2].split('|')).toContain(i.categoryId);
    });
  });

  it('đoán được danh mục cho ít nhất 36 trên 39 khoản', () => {
    const hits = CASES.flatMap(([text, want]) =>
      parseSentence(normalizeSpokenAmounts(text), cats, [], TODAY).items.filter((i, j) => i.categoryId && want[j]![2].split('|').includes(i.categoryId)),
    );
    expect(hits.length).toBeGreaterThanOrEqual(36);
  });

  it('số trơn không phải chỗ cắt; "1 triệu 200 nghìn" vẫn là một số', () => {
    expect(parseSentence('xem phim 2 vé 180 nghìn', cats, [], TODAY).items).toHaveLength(1);
    expect(parseSentence('laptop 1 triệu 200 nghìn', cats, [], TODAY).items.map((i) => i.amount)).toEqual([1_200_000]);
    expect(parseSentence('áo 350k quần 420k giày 1tr5', cats, [], TODAY).items.map((i) => i.amount)).toEqual([350_000, 420_000, 1_500_000]);
  });

  it('"N trăm M": hàng chục, rưỡi, hai chữ số, có đơn vị', () => {
    const amt = (t: string) => parseSentence(t, cats, [], TODAY).items.map((i) => i.amount);
    expect(amt('thịt 3 trăm')).toEqual([300_000]);
    expect(amt('thịt 3 trăm rưỡi')).toEqual([350_000]);
    expect(amt('thịt 2 trăm 50')).toEqual([250_000]);
    expect(amt('thịt 1 trăm 2 nghìn')).toEqual([120_000]);
  });

  it('"N hôm trước", "N ngày trước" đổi ngày; không lùi quá 31 ngày', () => {
    const day = (t: string) => parseSentence(t, cats, [], TODAY).items.map((i) => [diffDays(i.date, TODAY), i.note]);
    expect(day('3 ngày trước đổ xăng 50k')).toEqual([[-3, 'đổ xăng']]);
    expect(day('ba hôm trước tối ăn lẩu 300k')).toEqual([[-3, 'ăn lẩu']]);
    expect(day('mua vé 40 ngày trước 200k')).toEqual([[0, 'mua vé 40 ngày trước']]);
  });
});

describe('D-81 khoản chưa chắc', () => {
  const ai = (amount: number, categoryId: string | null, kind: 'expense' | 'income' = 'expense') => ({ amount, categoryId, kind, note: '', date: TODAY });
  it('rơi vào Khác hoặc chưa có danh mục là chưa chắc', () => {
    expect(markUnsure([ai(15000, 'khac-chi'), ai(45000, 'an-uong'), ai(1, null)], null, cats).map((i) => i.unsure)).toEqual([true, false, true]);
  });
  it('số tiền AI đọc mà máy không thấy là chưa chắc; mỗi số trên máy khớp một lần', () => {
    const local = [ai(40000, 'an-uong')];
    expect(markUnsure([ai(40000, 'an-uong'), ai(25000, 'ca-phe')], local, cats).map((i) => i.unsure)).toEqual([false, true]);
    expect(markUnsure([ai(40000, 'an-uong'), ai(40000, 'ca-phe')], local, cats).map((i) => i.unsure)).toEqual([false, true]);
  });
  it('v0.16.3: khoản trên máy chưa chắc thì AI đọc cùng số vẫn chưa chắc ("phí 3.300", D-97)', () => {
    const local = [{ ...ai(3300, 'mua-sam'), unsure: true }];
    expect(markUnsure([ai(3300, 'mua-sam')], local, cats)[0]!.unsure).toBe(true);
  });
  it('v0.16.3: AI đọc khác loại thu/chi hoặc khác ngày với máy là chưa chắc', () => {
    expect(markUnsure([ai(89000, 'mua-sam', 'income')], [ai(89000, 'mua-sam')], cats)[0]!.unsure).toBe(true);
    expect(markUnsure([{ ...ai(900000, 'mua-sam'), date: '2026-11-27' }], [ai(900000, 'mua-sam')], cats)[0]!.unsure).toBe(true);
    expect(markUnsure([ai(900000, 'mua-sam')], [ai(900000, 'mua-sam')], cats)[0]!.unsure).toBe(false);
  });
  it('tổng chi, tổng thu; nhóm theo ngày mới trước, giữ thứ tự và vị trí gốc', () => {
    const xs = [{ ...ai(45000, 'an-uong'), date: '2026-12-04' }, { ...ai(425000, 'an-uong'), date: '2026-12-03' }, { ...ai(60000, 'di-lai'), date: '2026-12-04' }, ai(1_000_000, 'luong', 'income')];
    expect(quickTotals(xs)).toEqual({ expense: 530000, income: 1_000_000 });
    expect(groupByDay(xs).map((g) => [g.date, g.rows.map((r) => r.index)])).toEqual([['2026-12-04', [0, 2, 3]], ['2026-12-03', [1]]]);
  });
});
