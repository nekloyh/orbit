/** Các nhóm lỗi bộ tách câu sửa ở v0.14 (SPEC-v0.14 mục 6.1), kèm những câu phải giữ nguyên cách đọc. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from './defaults';
import { incomeCue, parseLine } from './parseLine';
import { parseSentence } from './parseSentence';
import { markUnsure } from './quick';
import { normalizeSpokenAmounts } from './spokenAmount';
import { tx } from './testing';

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
    for (const text of ['trà sữa băm lăm']) {
      const r = read(text);
      expect(r.items, text).toEqual([]);
      expect(r.skipped, text).toHaveLength(1);
    }
    // v0.16.3: "trăm rưởi" (gõ sai của "rưỡi") đã đọc được; "hai lít" ở cuối vế là 200 nghìn như "2 xị" (bo-7).
    expect(amounts('đổ xăng trăm rưởi')).toEqual([150_000]);
    expect(amounts('đi chợ hai lít')).toEqual([200_000]);
  });
});

/** Thứ Tư. */
const WED = '2026-12-02';
const readOn = (text: string, today: string) => parseSentence(normalizeSpokenAmounts(text), cats, [], today);
const rows = (text: string) => read(text).items.map((i) => [i.amount, i.note, i.unsure === true]);

describe('Bản soát v0.14: "mỗi" và "x" chỉ nhân với đúng số lượng', () => {
  it('số đứng trước không đi với danh từ sau "mỗi" thì không nhân', () => {
    expect(amounts('tiền nhà tháng 12 mỗi người 1tr5')).toEqual([1_500_000]);
    expect(amounts('học thêm lớp 10 mỗi buổi 200k')).toEqual([200_000]);
  });
  it('số lượng đi cùng danh từ sau "mỗi" thì nhân', () => {
    expect(amounts('5 người mỗi người 50k')).toEqual([250_000]);
    expect(amounts('2 tô phở mỗi tô 45k')).toEqual([90_000]);
  });
  it('"x": số lượng nằm trong 2 từ trước dấu nhân, hoặc đứng ngay trước từ đếm', () => {
    expect(amounts('bánh bao 3 cái x 12k')).toEqual([36_000]);
    expect(amounts('trứng 10 x 3k')).toEqual([30_000]);
    expect(amounts('mua 3 hộp sữa tươi x 30k')).toEqual([90_000]);
    expect(amounts('lớp 10 học thêm x 200k')).toEqual([200_000]);
  });
});

describe('Bản soát v0.14: "cành", "xị" chỉ là đơn vị ở cuối vế; bỏ dạng không dấu', () => {
  it('"canh" là món canh, không phải nghìn đồng', () => {
    expect(rows('cơm 35 canh 10')).toEqual([
      [35_000, 'cơm', true],
      [10_000, 'canh', true],
    ]);
  });
  it('"cành", "xị" có danh từ theo sau là từ đếm', () => {
    expect(amounts('mua 2 cành mai 1tr')).toEqual([1_000_000]);
    expect(amounts('mua 1 xị rượu 50k')).toEqual([50_000]);
    expect(rows('mua 10 xi măng 500')).toEqual([[500_000, 'mua 10 xi măng', false]]);
  });
  it('ở cuối vế vẫn là đơn vị', () => {
    expect(amounts('nhậu 2 xị')).toEqual([200_000]);
    expect(amounts('nhậu 2 xị, cơm 30')).toEqual([200_000, 30_000]);
    expect(amounts('bún bò 45 cành')).toEqual([45_000]);
  });
  it('"xi" không dấu sau số: không đoán thành 2.000 ₫', () => {
    expect(read('nhau 2 xi').items).toEqual([]);
  });
});

describe('Bản soát v0.14: dấu hiệu khoản thu', () => {
  it('những câu chi trông giống khoản thu', () => {
    for (const text of [
      'nhận hàng shopee 250k',
      'nhận hàng lazada 180k',
      'nhận phòng khách sạn 800k',
      'nhận đồ giặt ủi 60k',
      'lãi vay ngân hàng 2tr',
      'lãi suất 500k',
      'tiền lãi vay 1tr',
      'lãi thẻ tín dụng 300k',
      'lãi trả góp điện thoại 400k',
      'được giảm giá còn 150k',
      'được khuyến mãi trà sữa 60k',
      'được tặng voucher mua áo 300k',
      'được sale áo khoác 400k',
      'được miễn phí ship mua sách 150k',
      'được freeship đồ ăn 120k',
      'bán trú tháng 12 1tr2',
      'thu âm bài hát 500k',
      'hoàn tiền cho khách 200k',
      'phí nhận hàng 20k',
    ]) {
      expect(kinds(text), text).toEqual(['expense']);
    }
  });
  it('"nhận" là thu khi theo sau là tiền, lương, thưởng, cọc…', () => {
    for (const text of ['nhận tiền thưởng 2tr', 'nhận cọc thuê nhà 4tr', 'nhận chuyển khoản 500k', 'nhận lại tiền cọc 3tr', 'nhận hoa hồng 1tr', 'thu tiền nhà 3tr']) {
      expect(kinds(text), text).toEqual(['income']);
    }
    expect(kinds('lãi tiết kiệm 210k')).toEqual(['income']);
    expect(kinds('lãi cho vay 300k')).toEqual(['income']);
  });
  it('lịch sử của người dùng khớp thì không áp dấu hiệu thu', () => {
    const history = [tx({ amount: 200_000, date: '2026-12-01', note: 'nhận hàng shopee', categoryId: 'mua-sam' })];
    expect(parseLine('nhận hàng shopee 250k', cats, history)).toMatchObject({ kind: 'expense', categoryId: 'mua-sam' });
    const sold = [tx({ amount: 200_000, date: '2026-12-01', note: 'bán vé', categoryId: 'giai-tri' })];
    expect(parseLine('bán vé 300k', cats, sold)).toMatchObject({ kind: 'expense', categoryId: 'giai-tri' });
  });
});

describe('Bản soát v0.14: số lượng trước từ đếm không phải số tiền', () => {
  it('vế chỉ có số lượng gộp vào vế sau', () => {
    expect(rows('ăn 2 tô phở với 1 ly trà 100k')).toEqual([[100_000, 'ăn 2 tô phở với 1 ly trà', false]]);
    expect(amounts('mua 2 cái áo với giá 300k')).toEqual([300_000]);
    expect(parseLine('xem phim 2 vé', cats, [])).toBeNull();
    expect(read('cà phê 2 ly')).toEqual({ items: [], skipped: ['cà phê 2 ly'] });
  });
  it('"tháng 11", "lớp 10" không phải số tiền; số đứng trước "tháng 11" vẫn là số tiền', () => {
    expect(rows('điện 500 tháng 11')).toEqual([[500_000, 'điện tháng 11', false]]);
    expect(read('tiền nhà tháng 12').items).toEqual([]);
  });
  it('số ngay sau "mua" là số lượng, không phải chỗ cắt', () => {
    expect(rows('mua 10 trứng 35')).toEqual([[35_000, 'mua 10 trứng', false]]);
  });
});

describe('Bản soát v0.14: ngày', () => {
  it('thứ sau "sáng/trưa/chiều/tối"', () => {
    expect(readOn('tối chủ nhật nhậu 300k', WED).items[0]).toMatchObject({ date: '2026-11-29', note: 'nhậu' });
    expect(readOn('sáng thứ 7 cf 30k', WED).items[0]).toMatchObject({ date: '2026-11-28', note: 'cf' });
  });
  it('"1/2 kg" không phải ngày', () => {
    expect(read('1/2 kg thịt bò 150k').items[0]).toMatchObject({ date: TODAY, note: '1/2 kg thịt bò', amount: 150_000 });
    expect(dates('3/12 đóng tiền điện 540k')).toEqual(['2026-12-03']);
  });
  it('"tuần này" ra ngày tương lai thì dùng hôm nay và gắn chưa chắc, cả phần sau', () => {
    const r = readOn('thứ 6 tuần này ăn lẩu 350k, grab 50k', WED);
    expect(r.items.map((i) => [i.date, i.unsure])).toEqual([
      [WED, true],
      [WED, true],
    ]);
    expect(readOn('thứ 2 tuần này cf 30k', WED).items[0]).toMatchObject({ date: '2026-11-30' });
    expect(readOn('thứ 2 tuần này cf 30k', WED).items[0]!.unsure).toBeUndefined();
  });
  it('"ngày 31" lùi tới tháng có ngày 31', () => {
    expect(dates('ngày 31 tiền nhà 3tr')).toEqual(['2026-10-31']);
    expect(readOn('ngày 30 tiền nhà 3tr', '2026-03-05').items[0]!.date).toBe('2026-01-30');
  });
  it('"thu" không dấu trong câu có dấu không phải "thứ"', () => {
    expect(read('thu 2 triệu tiền nhà').items[0]).toMatchObject({ amount: 2_000_000, date: TODAY });
    expect(read('thu 2 trieu tien nha').items[0]).toMatchObject({ amount: 2_000_000, date: TODAY });
    expect(dates('thu 3 di an 200k')).toEqual(['2026-12-01']);
    expect(dates('thu 7 tuan truoc di an 400k')).toEqual(['2026-11-28']);
  });
});

describe('Vòng 2: đơn giá "một/mỗi/1 + từ đếm" đứng sau số tiền', () => {
  it('nhân với số lượng của đúng từ đếm đó', () => {
    expect(amounts('10 quả trứng gà 3 nghìn một quả')).toEqual([30_000]);
    expect(amounts('2 ly cà phê 25k 1 ly')).toEqual([50_000]);
    expect(amounts('3 vé xem phim 90k mỗi vé')).toEqual([270_000]);
    expect(amounts('4 tô bún một tô 40k')).toEqual([160_000]);
  });
  it('không có số lượng đi cùng thì không nhân', () => {
    expect(amounts('trứng gà 3 nghìn một quả')).toEqual([3_000]);
    expect(amounts('2 ly cà phê 50k một người')).toEqual([50_000]);
  });
});

describe('Vòng 2: chữ chỉ ngày ở giữa hoặc cuối vế', () => {
  it('cuối vế, sau buổi hoặc "vào"', () => {
    expect(read('ăn lẩu nướng 520k tối chủ nhật').items[0]).toMatchObject({ date: '2026-11-29', note: 'ăn lẩu nướng' });
    expect(dates('cf 30k sáng thứ 3')).toEqual(['2026-12-01']);
    expect(read('mua giày vào thứ 7 tuần trước 600k').items[0]).toMatchObject({ date: '2026-11-28', note: 'mua giày' });
    expect(dates('đi siêu thị chủ nhật tuần trước 800k')).toEqual(['2026-11-29']);
  });
  it('giữa vế sau "hôm", "ngày", "vào"', () => {
    expect(read('đóng tiền nước hôm 25/11 hết 102k').items[0]).toMatchObject({ date: '2026-11-25', note: 'đóng tiền nước hết' });
    expect(dates('đặt bánh ngày 1/12 300k')).toEqual(['2026-12-01']);
    expect(dates('trả góp ngày 20 2tr')).toEqual(['2026-11-20']);
    expect(dates('sửa xe vào 3/12 hết 250k')).toEqual(['2026-12-03']);
  });
  it('"ngày N tháng M", "ngày N tháng trước"', () => {
    expect(read('ăn phở ngày 3 tháng trước 50k').items[0]).toMatchObject({ date: '2026-11-03', note: 'ăn phở' });
    expect(dates('ngày 3 tháng 11 mua sách 120k')).toEqual(['2026-11-03']);
    expect(dates('ngày 9 tháng này đóng học 1tr')).toEqual([TODAY]);
    expect(read('ngày 9 tháng này đóng học 1tr').items[0]!.unsure).toBe(true);
  });
  it('câu không dấu: buổi chỉ đọc khi có "qua"/"nay"', () => {
    expect(read('toi qua an lau 250k').items[0]).toMatchObject({ date: '2026-12-04', note: 'an lau' });
    expect(read('sang nay pho 40k').items[0]).toMatchObject({ date: TODAY, note: 'pho' });
    expect(read('toi qua nha ban an 200k').items[0]).toMatchObject({ date: TODAY, note: 'toi qua nha ban an' });
  });
  it('những chữ trông giống ngày mà không phải', () => {
    expect(read('học phí con thứ 2 3tr').items[0]).toMatchObject({ date: TODAY, amount: 3_000_000 });
    expect(read('tiền điện tháng 11 650k').items[0]).toMatchObject({ date: TODAY, note: 'tiền điện tháng 11' });
    expect(read('mua 1/2 kg thịt 80k').items[0]).toMatchObject({ date: TODAY, note: 'mua 1/2 kg thịt' });
    expect(read('7h tối ăn phở 30k').items[0]).toMatchObject({ date: TODAY, amount: 30_000 });
    expect(read('19h30 xem phim 120k').items[0]).toMatchObject({ date: TODAY, amount: 120_000 });
    expect(read('tiền phòng 2 ngày 1 đêm 800k').items[0]).toMatchObject({ date: TODAY, amount: 800_000 });
    expect(read('giảm 1/2 giá áo 150k').items[0]).toMatchObject({ date: TODAY, amount: 150_000 });
  });
});

describe('Vòng 2: dấu phẩy, dấu chấm nhóm nghìn kèm đ, ₫, vnd, đồng', () => {
  it('số đồng viết đủ', () => {
    expect(amounts('cơm sườn 45,000đ')).toEqual([45_000]);
    expect(amounts('điện 1,250,000 đồng')).toEqual([1_250_000]);
    expect(amounts('nước 120,000 VND')).toEqual([120_000]);
    expect(amounts('trà 25.000₫')).toEqual([25_000]);
    expect(amounts('phở 45.000 ₫')).toEqual([45_000]);
    expect(amounts('cơm 45,000')).toEqual([45_000]);
  });
  it('dấu phẩy thập phân vẫn như cũ', () => {
    expect(amounts('xăng 2,5tr')).toEqual([2_500_000]);
    expect(amounts('sửa xe 1,2 triệu')).toEqual([1_200_000]);
  });
  it('số tiền dưới 1.000 ₫ luôn gắn chưa chắc', () => {
    expect(read('gửi xe 500đ').items[0]).toMatchObject({ amount: 500, unsure: true });
    expect(read('kẹo 2 đồng').items[0]).toMatchObject({ amount: 2, unsure: true });
    expect(parseLine('gửi xe 500đ', cats, [])?.unsure).toBe(true);
  });
});

describe('Vòng 2: khách trả tiền là khoản thu', () => {
  it('khách chuyển khoản, khách trả', () => {
    expect(kinds('khách chuyển khoản tiền hàng 2tr3')).toEqual(['income']);
    expect(kinds('khách trả tiền hàng 500k')).toEqual(['income']);
    expect(kinds('trả tiền hàng cho khách 500k')).toEqual(['expense']);
    expect(kinds('mời khách ăn trưa 300k')).toEqual(['expense']);
  });
});

describe('Vòng 2: số nói bằng chữ không dấu', () => {
  it('cụm số có chữ hàng nghìn trở lên thì đọc', () => {
    expect(amounts('sang nay do xang tam muoi nghin an pho bon muoi lam nghin')).toEqual([80_000, 45_000]);
    expect(amounts('tien nha bon trieu')).toEqual([4_000_000]);
    expect(amounts('cafe hai muoi nghin')).toEqual([20_000]);
    expect(amounts('sua xe mot trieu hai')).toEqual([1_200_000]);
  });
  it('chữ thường không dấu không thành số', () => {
    expect(normalizeSpokenAmounts('mua muoi 10k')).toBe('mua muoi 10k');
    expect(normalizeSpokenAmounts('tam biet ban 50k')).toBe('tam biet ban 50k');
    expect(normalizeSpokenAmounts('lam ba muoi phut 30k')).toBe('lam ba muoi phut 30k');
    expect(normalizeSpokenAmounts('ba tram nghin')).toBe('300.000');
    // Câu có dấu: chữ không dấu lẫn vào không đổi.
    expect(normalizeSpokenAmounts('đi tram xang hai nghin')).toBe('đi tram xang hai nghin');
  });
});

/** Một dòng đọc ra: [số tiền, loại, ngày (MM-DD), chưa chắc]. */
const items = (text: string, today = TODAY) =>
  parseSentence(normalizeSpokenAmounts(text), cats, [], today).items.map((i) => [i.amount, i.kind[0], i.date.slice(5), i.unsure === true]);

describe('v0.16.3: đọc đúng hoặc gắn chưa chắc, không đoán ngầm (bo-5)', () => {
  it('"N chục" trước món là số lượng, không phải 10 nghìn; "chục" ở chỗ số tiền vẫn là tiền', () => {
    expect(amounts('1 chục bánh bao 60k')).toEqual([60_000]);
    expect(amounts('1 chục trứng 35k')).toEqual([35_000]);
    expect(amounts('2 chục cam 100k')).toEqual([100_000]);
    expect(amounts('mua 1 chục bánh bao 60k')).toEqual([60_000]);
    expect(amounts('trứng 1 chục 35k')).toEqual([35_000]);
    expect(amounts('rau 2 chục thịt 5 chục')).toEqual([20_000, 50_000]);
    expect(amounts('mua 2 chục rau')).toEqual([20_000]);
    expect(amounts('cắt tóc 8 chục')).toEqual([80_000]);
  });

  it('nhân viết sau số tiền: "x 2", "x2", "nhân hai"; bỏ phép nhân khỏi ghi chú', () => {
    expect(rows('cafe 30k x 2')).toEqual([[60_000, 'cafe', false]]);
    expect(amounts('mua sách 100k x 3')).toEqual([300_000]);
    expect(amounts('trà sữa 45k x2')).toEqual([90_000]);
    expect(amounts('cà phê ba mươi nghìn nhân hai')).toEqual([60_000]);
    expect(rows('cafe 30k nhân viên')).toEqual([[30_000, 'cafe nhân viên', false]]);
  });

  it('đơn giá sau số tiền: "45k/tô", "1 cái", "1 chai … 3 chai"; nói đơn giá mà không có số lượng thì chưa chắc', () => {
    expect(rows('phở 2 tô 45k/tô')).toEqual([[90_000, 'phở 2 tô', false]]);
    expect(amounts('cafe 25k/ly 2 ly')).toEqual([50_000]);
    expect(amounts('nước 10k 1 chai mua 3 chai')).toEqual([30_000]);
    expect(amounts('mua 4 bánh 10k 1 cái')).toEqual([40_000]);
    expect(rows('cafe 25k mỗi ly')).toEqual([[25_000, 'cafe mỗi ly', true]]);
    expect(rows('cafe 25k/ly')).toEqual([[25_000, 'cafe', true]]);
    expect(rows('bánh 10k 1 cái')).toEqual([[10_000, 'bánh 1 cái', false]]);
  });

  it('số trơn hay số lượng đứng ngay sau số tiền: tổng hay đơn giá chưa rõ, gắn chưa chắc', () => {
    expect(rows('phở 45k 2')).toEqual([[45_000, 'phở 2', true]]);
    expect(rows('thẻ cào 100k 2 cái')).toEqual([[100_000, 'thẻ cào 2 cái', true]]);
    expect(rows('trà sữa 2 ly 60k')).toEqual([[60_000, 'trà sữa 2 ly', false]]);
  });

  it('"85 nghìn 500" là 85.500 ₫', () => {
    expect(rows('Mua thuốc 85 nghìn 500')).toEqual([[85_500, 'Mua thuốc', false]]);
    expect(amounts('mua thuốc 85 nghìn 500 đồng')).toEqual([85_500]);
    expect(amounts('cơm 35 nghìn 100 nghìn')).not.toContain(35_100);
  });

  it('chữ chỉ một khoảng ở đầu vế đổi ngày theo quy ước và gắn chưa chắc', () => {
    // Hôm nay thứ Bảy 05/12.
    expect(items('tuần trước mua giày 900k')).toEqual([[900_000, 'e', '11-28', true]]);
    expect(items('tuần trước nữa mua áo 500k')).toEqual([[500_000, 'e', '11-21', true]]);
    expect(items('tháng trước tiền điện 500k')).toEqual([[500_000, 'e', '11-05', true]]);
    expect(items('đầu tháng đóng học 2tr')).toEqual([[2_000_000, 'e', '12-01', true]]);
    expect(items('đầu tuần mua đồ 300k')).toEqual([[300_000, 'e', '11-30', true]]);
    expect(items('cuối tuần đi chơi 1tr')).toEqual([[1_000_000, 'e', '12-05', true]]);
    expect(items('cuối tháng trước đóng tiền nhà 5tr')).toEqual([[5_000_000, 'e', '11-30', true]]);
    expect(items('tuần này mua giày 900k')).toEqual([[900_000, 'e', '12-05', true]]);
    expect(items('tuan truoc mua giay 900k')).toEqual([[900_000, 'e', '11-28', true]]);
    // Thứ Tư 02/12: "cuối tuần" là Chủ nhật vừa qua; "cuối tháng" trước ngày 21 là ngày cuối tháng trước.
    expect(items('cuối tuần đi chơi 1tr', WED)).toEqual([[1_000_000, 'e', '11-29', true]]);
    expect(items('cuối tháng đóng tiền nhà 5tr', WED)).toEqual([[5_000_000, 'e', '11-30', true]]);
    // Giữa vế: khoảng theo tuần đổi ngày; "tiền điện tháng trước" là tên kỳ hóa đơn, giữ hôm nay.
    expect(items('mua giày tuần trước 900k')).toEqual([[900_000, 'e', '11-28', true]]);
    expect(items('tiền điện tháng trước 500k')).toEqual([[500_000, 'e', '12-05', false]]);
    expect(rows('tuần trước mua giày 900k')[0]![1]).toBe('mua giày');
    // Giữ nguyên: "tháng 11", "hai hôm trước", "tuần trước thứ 7".
    expect(items('tháng 11 tiền điện 500k')).toEqual([[500_000, 'e', '12-05', false]]);
    expect(items('hai hôm trước mua giày 1 triệu 5')).toEqual([[1_500_000, 'e', '12-03', false]]);
    expect(items('tuần trước thứ 7 ăn nhậu 500k')).toEqual([[500_000, 'e', '11-28', false]]);
  });

  it('chiều thu: nơi bán hoàn tiền, người khác trả mình, trúng số, thu hồi, tăng ca', () => {
    expect(kinds('lazada hoàn 89k')).toEqual(['income']);
    expect(kinds('shopee hoàn lại 50k')).toEqual(['income']);
    expect(items('bạn trả tiền ăn hôm trước 200k')).toEqual([[200_000, 'i', '12-05', true]]);
    expect(kinds('chị Lan trả lại tiền 200k')).toEqual(['income']);
    expect(kinds('mua vé số trúng 500k')).toEqual(['income']);
    expect(kinds('trúng số 200k')).toEqual(['income']);
    expect(kinds('thu hồi tiền cọc 5tr')).toEqual(['income']);
    expect(kinds('tiền tăng ca 1tr2')).toEqual(['income']);
    expect(kinds('cashback momo 15k')).toEqual(['income']);
    // Giữ là khoản chi.
    expect(kinds('mẹ trả hộ tiền điện 500k')).toEqual(['expense']);
    expect(kinds('trả bạn 200k')).toEqual(['expense']);
    expect(kinds('hoàn tiền cho khách 200k')).toEqual(['expense']);
    expect(kinds('đi khám trúng thực 300k')).toEqual(['expense']);
    expect(kinds('mua vé số 10k')).toEqual(['expense']);
    // Thu mà chưa biết danh mục: không gán danh mục, để rơi vào Khác (có viền cam).
    expect(incomeCue('mua vé số trúng')).toBe('khac');
    expect(parseLine('bạn trả tiền ăn 200k', cats, [])?.categoryId).toBeNull();
  });

  it('số nói bằng chữ: "nửa triệu", "trăm rưỡi", "trăm hai"; "trăm năm" không phải số tiền', () => {
    expect(amounts('nửa triệu tiền quà')).toEqual([500_000]);
    expect(amounts('trăm rưỡi tiền ăn')).toEqual([150_000]);
    expect(amounts('áo sơ mi trăm hai')).toEqual([120_000]);
    expect(amounts('sạc dự phòng 3 trăm rưỡi')).toEqual([350_000]);
    expect(normalizeSpokenAmounts('kỷ niệm trăm năm')).toBe('kỷ niệm trăm năm');
  });
});

describe('v0.16.3 (bo-6): chiều thu/chi theo ai đưa tiền cho ai', () => {
  const flagged = (text: string) => markUnsure(read(text).items, null, cats).map((i) => [i.kind, i.unsure]);

  it('mình đưa tiền cho người khác là khoản chi, kể cả khi ghi chú có chữ của danh mục thu', () => {
    for (const text of [
      'mua thuốc bổ cho mẹ 480k',
      'thuốc bổ cho bà 350k',
      'trả lương giúp việc 4tr',
      'trả lương thợ sửa nhà 3tr',
      'phát lương bảo mẫu 5tr',
      'thưởng cho con 200k vì được điểm 10',
      'thưởng cho nhân viên 1tr',
      'thuong cho be 100k',
      'mua ban do cho con 60k',
      'biếu bố mẹ 3 triệu',
      'lì xì cháu 200k',
      'li xi cho may dua chau 500k',
      'mừng tân gia anh Nam 1 triệu',
      'chuyển cho em gái 500k',
      'gửi tiền cho mẹ 2tr',
      'mua quà cho bố 300k',
    ]) {
      expect(kinds(text), text).toEqual(['expense']);
    }
  });

  it('khoản chi vừa đổi chiều lấy danh mục chi theo từ khóa, không giữ danh mục thu', () => {
    expect(read('mua thuốc bổ cho mẹ 480k').items[0]).toMatchObject({ kind: 'expense', categoryId: 'suc-khoe' });
    expect(read('trả lương thợ sửa nhà 3tr').items[0]).toMatchObject({ kind: 'expense', categoryId: 'hoa-don' });
  });

  it('người khác đưa tiền cho mình, hoặc "được …", vẫn là khoản thu', () => {
    for (const text of [
      'mẹ cho 500k',
      'anh trai cho em 1 triệu',
      'mẹ cho con 200k',
      'bố mẹ cho tiền mua xe 5 triệu',
      'được bà ngoại cho 500k',
      'sếp thưởng nóng 2tr',
      'được thưởng tết 8 triệu',
      'lì xì được 1tr2',
      'chị gái tặng 300k',
      'nhận lương tháng 11 15tr',
      'được thưởng cho thành tích 1tr',
    ]) {
      expect(kinds(text), text).toEqual(['income']);
    }
  });

  it('câu gõ không dấu "ban … duoc" là bán được tiền: khoản thu, có viền cam', () => {
    expect(flagged('ban xe dap cu duoc 1tr2')).toEqual([['income', true]]);
    // "ra chợ" gõ không dấu không phải "cho" + người nhận.
    expect(kinds('ra cho ban do cu duoc 300k')).toEqual(['income']);
  });

  it('câu có vay, mượn, nợ: khoản có viền cam (Nhập nhanh không ghi vay nợ theo cách thường, D-48)', () => {
    expect(flagged('Tuấn trả nợ 500k')[0]![1]).toBe(true);
    expect(flagged('Lan trả nợ 1tr')[0]![1]).toBe(true);
    expect(flagged('tuan tra no 500k')[0]![1]).toBe(true);
    expect(flagged('trả nợ thẻ tín dụng 2tr')).toEqual([['expense', true]]);
    // Chữ trông giống mà không phải vay nợ ("váy") thì không gắn cờ.
    expect(flagged('mua váy 300k')).toEqual([['expense', false]]);
  });
});

describe('v0.16.3 (bo-7): tiếng lóng "lít", số nói không dấu, đơn giá, chiều thu/chi', () => {
  const flagged = (text: string) => markUnsure(read(text).items, null, cats).map((i) => [i.amount, i.kind, i.unsure]);

  it('"lít" ở cuối vế là 100 nghìn, như "xị"; có danh từ hay số tiền theo sau thì là thể tích', () => {
    expect(amounts('karaoke 1 lít')).toEqual([100_000]);
    expect(amounts('thuê sân bóng 2 lít')).toEqual([200_000]);
    expect(amounts('an lau 2 lit')).toEqual([200_000]);
    expect(amounts('nhậu 3 lít, taxi 80k')).toEqual([300_000, 80_000]);
    expect(amounts('sữa 1 lít 35k')).toEqual([35_000]);
    expect(amounts('mua 2 lít dầu ăn 90k')).toEqual([90_000]);
    // "xăng 2 lít" không có số tiền: đọc theo tiếng lóng nhưng chất lỏng thì có thể là thể tích, nên gắn chưa chắc.
    expect(flagged('đổ xăng 2 lít')).toEqual([[200_000, 'expense', true]]);
    expect(flagged('karaoke 1 lít')).toEqual([[100_000, 'expense', false]]);
  });

  it('chữ số đứng ngay trước "lít", "xị" được đọc: "hai lít", "ba xị"', () => {
    expect(amounts('đi chợ hai lít')).toEqual([200_000]);
    expect(amounts('nhậu ba xị')).toEqual([300_000]);
    expect(amounts('mua hai lít sữa 70k')).toEqual([70_000]);
  });

  it('câu không dấu: cụm số kết bằng "chuc", "tram", "tram ruoi" ở cuối vế được đọc', () => {
    expect(amounts('mi cay hai chuc')).toEqual([20_000]);
    expect(amounts('son moi hai tram ruoi')).toEqual([250_000]);
    expect(amounts('cat toc tam chuc, gui xe nam nghin')).toEqual([80_000, 5_000]);
    expect(amounts('ao khoac ba tram')).toEqual([300_000]);
    // Không ở cuối vế ("hai chuc trung" là hai chục quả trứng) hay không có chữ số đứng đầu ("tram xang") thì không đọc.
    expect(amounts('mua hai chuc trung 35k')).toEqual([35_000]);
    expect(amounts('do xang o tram xang 50k')).toEqual([50_000]);
  });

  it('"mỗi cái", "mỗi chiếc" sau số tiền: nhân với số lượng của món đứng trước', () => {
    expect(amounts('mua 2 áo thun mỗi cái 120k và 1 quần short 150k')).toEqual([240_000, 150_000]);
    expect(amounts('lấy 4 ổ bánh mì mỗi cái 15k')).toEqual([60_000]);
    expect(amounts('mua 3 áo mỗi chiếc 100k')).toEqual([300_000]);
    // Không có số lượng thì không nhân.
    expect(amounts('áo thun mỗi cái 120k')).toEqual([120_000]);
  });

  it('vế "mỗi …" sau dấu phẩy là đơn giá của vế trước', () => {
    expect(amounts('mua 5 cái bánh bao, mỗi cái 12k')).toEqual([60_000]);
    expect(amounts('mua 3 ly trà sữa, mỗi ly 30k')).toEqual([90_000]);
    expect(amounts('đặt 4 suất cơm, mỗi suất 35k, ship 15k')).toEqual([140_000, 15_000]);
    expect(read('mua 5 cái bánh bao, mỗi cái 12k').skipped).toEqual([]);
  });

  it('số lượng viết liền đơn vị trước dấu nhân: "3kg x 60k"', () => {
    expect(amounts('táo 3kg x 60k')).toEqual([180_000]);
    expect(amounts('thịt bò 2kg x 250k')).toEqual([500_000]);
  });

  it('người cho đứng đầu + "gửi tiền", "chuyển tiền" là khoản thu', () => {
    expect(kinds('bố gửi tiền 2 triệu')).toEqual(['income']);
    expect(kinds('mẹ chuyển tiền 1tr')).toEqual(['income']);
    expect(kinds('ông bà gửi tiền cho con 500k')).toEqual(['income']);
    expect(kinds('gửi tiền cho mẹ 2tr')).toEqual(['expense']);
  });

  it('chữ của danh mục thu phải đúng dấu khi ghi chú có dấu; "lương khô", "mua …" là khoản chi', () => {
    for (const text of [
      'ship hàng tới 25 Lý Thường Kiệt 30k',
      'bánh mì cô Thường 20k',
      'nước tăng lực năng lượng 20k',
      'mua lương khô 40k',
      'lương khô 40k',
      'mua quà thưởng cho lớp 200k',
    ]) {
      expect(kinds(text), text).toEqual(['expense']);
    }
    expect(kinds('lương tháng 11 15tr')).toEqual(['income']);
    expect(kinds('thưởng tết 5tr')).toEqual(['income']);
    expect(kinds('luong thang 11 15tr')).toEqual(['income']);
    expect(kinds('tien thuong 2tr')).toEqual(['income']);
  });

  it('khoản chi ghi "ban …" không dấu ở đầu (bán, bàn hay bạn) luôn có viền cam, kể cả khi đoán được danh mục chi', () => {
    expect(flagged('ban xe dap cu 1tr5')).toEqual([[1_500_000, 'expense', true]]);
    expect(flagged('ban dien thoai cu 2tr')).toEqual([[2_000_000, 'expense', true]]);
    expect(flagged('ban an 2tr')).toEqual([[2_000_000, 'expense', true]]);
    // Đã rõ là bán: "ban hang" là từ khóa thu; câu có dấu thì không lẫn.
    expect(flagged('ban hang online 500k')).toEqual([[500_000, 'income', false]]);
    expect(flagged('bàn ăn 2tr')[0]![2]).toBe(false);
  });
});
