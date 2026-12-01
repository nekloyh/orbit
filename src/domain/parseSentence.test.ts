import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from './defaults';
import { otherCategoryId, parseSentence, splitSentence } from './parseSentence';

const cats = DEFAULT_CATEGORIES;
const TODAY = '2026-12-01';
const brief = (text: string) => parseSentence(text, cats, [], TODAY).items.map((i) => [i.amount, i.note, i.categoryId, i.date]);

describe('A-03 tách câu trên máy', () => {
  it('câu mẫu của SPEC ra đúng 3 khoản', () => {
    expect(brief('sáng phở 45, grab 60, tối siêu thị 320')).toEqual([
      [45_000, 'phở', 'an-uong', TODAY],
      [60_000, 'grab', 'di-lai', TODAY],
      [320_000, 'siêu thị', 'an-uong', TODAY],
    ]);
  });

  it('chấm phẩy, xuống dòng, "và", "rồi", dấu chấm cuối câu', () => {
    expect(brief('cà phê 29; gửi xe 5\ntrà sữa 45 và bánh mì 20 rồi grab 35.')).toEqual([
      [29_000, 'cà phê', 'ca-phe', TODAY],
      [5_000, 'gửi xe', 'di-lai', TODAY],
      [45_000, 'trà sữa', 'ca-phe', TODAY],
      [20_000, 'bánh mì', 'an-uong', TODAY],
      [35_000, 'grab', 'di-lai', TODAY],
    ]);
  });

  it('không tách ở dấu chấm phân nghìn; câu kết thúc bằng dấu chấm', () => {
    expect(brief('cơm 45.000. Điện 600')).toEqual([
      [45_000, 'cơm', 'an-uong', TODAY],
      [600_000, 'Điện', 'hoa-don', TODAY],
    ]);
  });

  it('"cơm và canh 50" là một khoản', () => {
    expect(brief('cơm và canh 50, nước 10')).toEqual([
      [50_000, 'cơm và canh', 'an-uong', TODAY],
      [10_000, 'nước', 'ca-phe', TODAY],
    ]);
  });

  it('"hôm qua", "hôm kia" đổi ngày cho phần đó và các phần sau', () => {
    expect(brief('phở 45, hôm qua grab 60, tối bia 120, hôm nay cà phê 30, hôm kia sách 150')).toEqual([
      [45_000, 'phở', 'an-uong', TODAY],
      [60_000, 'grab', 'di-lai', '2026-11-30'],
      [120_000, 'bia', 'ca-phe', '2026-11-30'],
      [30_000, 'cà phê', 'ca-phe', TODAY],
      [150_000, 'sách', 'hoc-tap', '2026-11-29'],
    ]);
  });

  it('khoản thu đọc đúng loại; phần không có số được báo lại', () => {
    const r = parseSentence('lương 15tr, mua gì đó, thưởng 2tr', cats, [], TODAY);
    expect(r.items.map((i) => [i.amount, i.kind, i.categoryId])).toEqual([
      [15_000_000, 'income', 'luong'],
      [2_000_000, 'income', 'thuong'],
    ]);
    expect(r.skipped).toEqual(['mua gì đó']);
  });

  it('chữ nối cuối câu không có số phía sau vẫn được báo lại', () => {
    expect(parseSentence('phở 45 và cơm', cats, [], TODAY).skipped).toEqual(['cơm']);
  });

  it('câu rỗng, chỉ có dấu câu', () => {
    expect(parseSentence('', cats, [], TODAY)).toEqual({ items: [], skipped: [] });
    expect(parseSentence(' , ; ', cats, [], TODAY)).toEqual({ items: [], skipped: [] });
    expect(splitSentence('a, b').map((p) => p.text)).toEqual(['a', 'b']);
  });

  it('dấu phẩy thập phân không bị tách: "2,5tr", "1,2 triệu", "25,5k"', () => {
    expect(brief('mua áo 2,5tr, cơm 45')).toEqual([
      [2_500_000, 'mua áo', 'mua-sam', TODAY],
      [45_000, 'cơm', 'an-uong', TODAY],
    ]);
    expect(brief('lương 1,2 triệu, bánh 25,5k').map((i) => i[0])).toEqual([1_200_000, 25_500]);
    expect(brief('phở 45,grab 60').map((i) => i[0])).toEqual([45_000, 60_000]);
  });

  it('"tối qua", "sáng nay", "hôm qua" giữa phần đổi ngày và không còn trong ghi chú', () => {
    expect(brief('tối qua lẩu 300, sáng nay phở 45, cơm hôm qua 50, bia hôm kia 100')).toEqual([
      [300_000, 'lẩu', 'an-uong', '2026-11-30'],
      [45_000, 'phở', 'an-uong', TODAY],
      [50_000, 'cơm', 'an-uong', '2026-11-30'],
      [100_000, 'bia', 'ca-phe', '2026-11-29'],
    ]);
  });

  it('"1tr200" là 1,2 triệu; kiểu nói "1 triệu 2", "1 triệu 200 nghìn"', () => {
    expect(brief('nhà 1tr200, điện 1 triệu 2, học phí 3 củ 250, sửa xe 1 triệu 200 nghìn')).toEqual([
      [1_200_000, 'nhà', 'hoa-don', TODAY],
      [1_200_000, 'điện', 'hoa-don', TODAY],
      [3_250_000, 'học phí', 'hoc-tap', TODAY],
      [1_200_000, 'sửa xe', 'di-lai', TODAY],
    ]);
  });

  it('danh mục Khác của từng loại', () => {
    expect(otherCategoryId(cats, 'expense')).toBe('khac-chi');
    expect(otherCategoryId(cats, 'income')).toBe('khac-thu');
  });
});
