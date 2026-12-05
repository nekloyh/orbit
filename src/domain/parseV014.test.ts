/** Các nhóm lỗi bộ tách câu sửa ở v0.14 (SPEC-v0.14 mục 6.1), kèm những câu phải giữ nguyên cách đọc. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from './defaults';
import { incomeCue, parseLine } from './parseLine';
import { parseSentence } from './parseSentence';
import { markUnsure } from './quick';
import { normalizeSpokenAmounts } from './spokenAmount';

const cats = DEFAULT_CATEGORIES;
/** Thứ Bảy. */
const TODAY = '2026-12-05';
const read = (text: string) => parseSentence(normalizeSpokenAmounts(text), cats, [], TODAY);
const amounts = (text: string) => read(text).items.map((i) => i.amount);
const dates = (text: string) => read(text).items.map((i) => i.date);
const kinds = (text: string) => read(text).items.map((i) => i.kind);

describe('Số có dấu chấm nhóm nghìn là số đồng viết đủ', () => {
  it('số nói dưới 10 nghìn không bị nhân 1.000', () => {
    expect(amounts('gửi xe năm nghìn')).toEqual([5_000]);
    expect(amounts('trưa nay ăn bún chả năm mươi nghìn trà đá năm nghìn')).toEqual([50_000, 5_000]);
  });
  it('gõ "3.300" là 3.300 ₫ và được gắn chưa chắc; "45.000" không gắn', () => {
    expect(read('phí chuyển khoản 3.300').items[0]).toMatchObject({ amount: 3_300, unsure: true });
    expect(read('phở 45.000').items[0]!.unsure).toBeUndefined();
  });
  it('số trơn vẫn là nghìn đồng', () => {
    expect(amounts('phở 45')).toEqual([45_000]);
    expect(amounts('tiền nhà 3500')).toEqual([3_500_000]);
  });
});

describe('Hai khoản viết liền không dấu ngắt', () => {
  it('đường giọng nói: số nói đổi thành số có dấu chấm thì cắt được', () => {
    expect(amounts('ăn sáng hai mươi nghìn uống cà phê mười tám nghìn')).toEqual([20_000, 18_000]);
    expect(amounts('tiền nhà bốn triệu tiền điện năm trăm nghìn')).toEqual([4_000_000, 500_000]);
  });
  it('số trơn: cắt và gắn chưa chắc', () => {
    const r = read('phở 40 cf 20 grab 35');
    expect(r.items.map((i) => [i.amount, i.note, i.unsure])).toEqual([
      [40_000, 'phở', true],
      [20_000, 'cf', true],
      [35_000, 'grab', true],
    ]);
    expect(amounts('sáng phở bốn lăm trưa cơm ba lăm tối bún năm mươi')).toEqual([45_000, 35_000, 50_000]);
  });
  it('số lượng không phải chỗ cắt', () => {
    expect(amounts('xem phim 2 vé 180')).toEqual([180_000]);
    expect(amounts('2 ly trà sữa 60')).toEqual([60_000]);
    expect(amounts('mua 3 áo 500')).toEqual([500_000]);
    expect(amounts('mua 12 quả trứng 40')).toEqual([40_000]);
  });
  it('"với", "còn" tách khoản; "cơm với canh 50" vẫn là một khoản; câu chia tiền không bị cắt', () => {
    expect(amounts('cơm 35 với canh 10 còn nước 8')).toEqual([35_000, 10_000, 8_000]);
    expect(read('cơm với canh 50').items.map((i) => i.note)).toEqual(['cơm với canh']);
    expect(read('đi ăn với bạn 200k').items.map((i) => i.note)).toEqual(['đi ăn với bạn']);
    expect(read('trà sữa 120 chia với Minh').items).toHaveLength(1);
  });
  it('markUnsure giữ cờ của bộ tách', () => {
    const items = read('phở 40 cf 20').items;
    expect(markUnsure(items, null, cats).every((i) => i.unsure)).toBe(true);
    expect(markUnsure(read('phở 40, cf 20').items, null, cats).some((i) => i.unsure)).toBe(false);
  });
});

describe('Ngày theo thứ và ngày viết số', () => {
  it('thứ trong tuần: lần gần nhất đã qua', () => {
    expect(dates('thứ 2 đổ xăng 60k')).toEqual(['2026-11-30']);
    expect(dates('thứ 5 khám bệnh 200k')).toEqual(['2026-12-03']);
    expect(dates('chủ nhật đi bơi 50k')).toEqual(['2026-11-29']);
    expect(dates('thứ bảy ăn lẩu 300k')).toEqual([TODAY]);
  });
  it('"tuần trước", "tuần này", gõ không dấu', () => {
    expect(dates('thứ 7 tuần trước đi karaoke 250k')).toEqual(['2026-11-28']);
    expect(dates('tuần trước thứ 4 mua sách 150k')).toEqual(['2026-11-25']);
    expect(dates('thứ 6 tuần này ăn lẩu 350k')).toEqual(['2026-12-04']);
    expect(dates('thu 7 tuan truoc di an 400k')).toEqual(['2026-11-28']);
  });
  it('ngày/tháng và "ngày N"; ngày chưa tới thì lùi về năm hoặc tháng trước', () => {
    expect(dates('3/12 đóng tiền điện 540k')).toEqual(['2026-12-03']);
    expect(dates('ngày 30/11 tiền mạng 220k')).toEqual(['2026-11-30']);
    expect(dates('25/12 mua quà 300k')).toEqual(['2025-12-25']);
    expect(dates('ngày 2 đóng học phí 1tr8')).toEqual(['2026-12-02']);
    expect(dates('ngày 20 trả góp 2tr')).toEqual(['2026-11-20']);
    expect(dates('31/2 mua áo 200k')).toEqual([TODAY]);
  });
  it('ngày áp cho các phần sau; "nay" đưa về hôm nay; ghi chú không còn chữ chỉ ngày', () => {
    expect(dates('thứ 7 tuần trước xem phim 200k, ăn tối 300k')).toEqual(['2026-11-28', '2026-11-28']);
    expect(dates('hôm qua cơm 35k, nay cà phê 20k')).toEqual(['2026-12-04', TODAY]);
    expect(read('ngày 2 đóng học phí 1tr8').items[0]).toMatchObject({ amount: 1_800_000, note: 'đóng học phí' });
  });
});

describe('Đơn vị đứng rời phải đúng dấu', () => {
  it('"đóng" không phải "đồng", "cũ" không phải "củ"', () => {
    expect(parseLine('ngày 2 đóng học phí 1tr8', cats, [])?.amount).toBe(1_800_000);
    expect(parseLine('mua 2 cũ 300k', cats, [])?.amount).toBe(300_000);
    expect(parseLine('ăn 2 củ', cats, [])?.amount).toBe(2_000_000);
    expect(parseLine('an 45 nghin', cats, [])?.amount).toBe(45_000);
  });
});

describe('Khoản thu', () => {
  it('người thân cho, bán đồ, "… được", tiền lãi', () => {
    for (const text of ['mẹ cho 500k', 'chị gái cho 1 củ', 'bố gửi 2tr', 'vợ chuyển cho 3tr', 'ông bà mừng tuổi 500 nghìn', 'anh trai cho 500k']) {
      expect(read(text).items[0], text).toMatchObject({ kind: 'income', categoryId: 'duoc-cho' });
    }
    for (const text of ['bán xe đạp cũ 1tr', 'chạy grab được 420k', 'lãi tiết kiệm 210k', 'nhận cọc thuê nhà 4tr', 'được hoàn tiền shopee 45k', 'cashback thẻ 32k']) {
      expect(read(text).items[0], text).toMatchObject({ kind: 'income', categoryId: 'thu-nhap-phu' });
    }
  });
  it('những câu trông giống mà là khoản chi', () => {
    for (const text of ['đi chợ 200k', 'di cho 200k', 'bàn ghế 2tr', 'thử đồ 200k', 'mừng tuổi cháu 200k', 'trả lãi ngân hàng 500k', 'gửi mẹ 2tr', 'cho mẹ 500k', 'ban ghe 2tr', 'nhẫn cưới 5tr']) {
      expect(kinds(text), text).toEqual(['expense']);
    }
  });
  it('danh mục thu đã lưu trữ thì để trống', () => {
    const archived = cats.map((c) => (c.id === 'duoc-cho' ? { ...c, archived: true } : c));
    expect(parseLine('mẹ cho 500k', archived, [])).toMatchObject({ kind: 'income', categoryId: null });
    expect(incomeCue('phở bò')).toBeNull();
  });
});

describe('Tiếng lóng và số lượng nhân đơn giá', () => {
  it('chục, rưỡi, cành, xị, kk', () => {
    expect(amounts('cafe 2 chục')).toEqual([20_000]);
    expect(amounts('cơm gà 4 chục rưỡi')).toEqual([45_000]);
    expect(amounts('sửa xe 1 triệu rưỡi')).toEqual([1_500_000]);
    expect(amounts('bún bò 45 cành')).toEqual([45_000]);
    expect(amounts('nhậu 2 xị')).toEqual([200_000]);
    expect(amounts('xăng 50kk')).toEqual([50_000]);
    expect(amounts('thưởng cuối năm mười triệu')).toEqual([10_000_000]);
  });
  it('"mỗi …" và "x" ngay trước số tiền thì nhân với số lượng', () => {
    expect(amounts('3 ly trà sữa mỗi ly 30k')).toEqual([90_000]);
    expect(amounts('bánh bao 3 cái x 12k')).toEqual([36_000]);
    expect(amounts('bút bi 10 cái x 5k')).toEqual([50_000]);
  });
  it('chưa đọc được thì báo lại, không đoán', () => {
    for (const text of ['trà sữa băm lăm', 'đi chợ hai lít', 'đổ xăng trăm rưởi']) {
      const r = read(text);
      expect(r.items, text).toEqual([]);
      expect(r.skipped, text).toHaveLength(1);
    }
  });
});
