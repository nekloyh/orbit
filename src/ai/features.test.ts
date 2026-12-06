import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../domain/defaults';
import type { HabitWeekRow } from '../domain/habits';
import { runQuery } from '../domain/query';
import { tx } from '../domain/testing';
import {
  acceptAnswer,
  acceptCategory,
  acceptParse,
  acceptPhoto,
  acceptReview,
  acceptRoute,
  acceptTips,
  askAnswerRequest,
  askRouteRequest,
  categorizeRequest,
  habitTipLines,
  habitTipsRequest,
  hashText,
  mentionsDebt,
  mentionsPerson,
  monthReviewLines,
  numbersIn,
  parseRequest,
  photoRequest,
  reviewRequest,
  sentLines,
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
      // Ngày tới (dayOffset 3) thì về hôm nay và gắn chưa chắc, không lặng lẽ đổi ngày.
      { note: 'thưởng', amount: 2_000_000, kind: 'income', categoryId: 'thuong', date: TODAY, unsure: true },
    ]);
  });

  it('ngày AI đọc ra ngoài 31 ngày qua ("hôm 2/11…" thành −40): dùng hôm nay và gắn chưa chắc', () => {
    const items = acceptParse(
      {
        items: [
          { note: 'sửa xe', amount: 300000, kind: 'expense', category: 'Đi lại', dayOffset: -40 },
          { note: 'phở', amount: 45000, kind: 'expense', category: 'Ăn uống', dayOffset: -31 },
          { note: 'cơm', amount: 35000, kind: 'expense', category: 'Ăn uống', dayOffset: 1.5 },
        ],
      },
      cats,
      TODAY,
    )!;
    expect(items.map((i) => [i.date, i.unsure])).toEqual([
      [TODAY, true],
      ['2026-10-31', undefined],
      [TODAY, true],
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
    // Tên gọi của người trong sổ nợ (bỏ danh xưng) cũng tính; "Chị" không làm "chi" khớp.
    expect(mentionsDebt('Lan còn thiếu bao nhiêu?', ['Chị Lan'])).toBe(true);
    expect(mentionsDebt('Tháng này Hùng trả bao nhiêu rồi?', ['Nguyễn Văn Hùng'])).toBe(true);
    expect(mentionsDebt('thang nay hung tra bao nhieu', ['Nguyễn Văn Hùng'])).toBe(true);
    expect(mentionsDebt('Tháng này chi bao nhiêu?', ['Chị Lan'])).toBe(false);
  });

  it('v0.16.3: "có tên người" chỉ khi câu thật sự có tên người trong sổ, không phải chữ vay nợ hay "chia"', () => {
    expect(mentionsPerson('chia tiền lẩu bao nhiêu', ['Hùng', 'Nam'])).toBe(false);
    expect(mentionsPerson('trả nợ bao nhiêu', ['Hùng'])).toBe(false);
    expect(mentionsPerson('Hùng còn nợ bao nhiêu', ['Hùng'])).toBe(true);
    expect(mentionsPerson('lan con no bao nhieu', ['Chị Lan'])).toBe(true);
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

  it('v0.16.3: mọi số trong nhận xét phải có trong số liệu đã gửi; số viết gọn được làm tròn; số của lời khuyên bỏ qua', () => {
    const r = reviewRequest('month', month);
    const ok = { title: 'Chi tăng 13%', points: ['Tổng chi 9.000.000 ₫, tháng trước 8.000.000 ₫.', 'Ăn uống 4 triệu.'], suggestion: 'Đi bộ 15 phút thay vì đi Grab.' };
    expect(r.accept(ok)).toEqual(ok);
    expect(acceptReview(ok, month)).toEqual(ok);
    // Bịa số tiền gợi ý, đổi phần trăm: không dùng.
    expect(r.accept({ ...ok, suggestion: 'Đặt hạn mức 3.500.000 ₫ cho Ăn uống.' })).toBeNull();
    expect(r.accept({ ...ok, title: 'Chi tăng 20%' })).toBeNull();
    // Làm tròn đúng chữ số cuối thì được, lệch hơn thì không.
    const lines = [{ label: 'Tổng chi', value: '1.253.000 ₫' }];
    expect(acceptReview({ title: 'Tháng chi 1,25 triệu', points: ['a'], suggestion: '' }, lines)).not.toBeNull();
    expect(acceptReview({ title: 'Tháng chi 1,3 triệu', points: ['a'], suggestion: '' }, lines)).not.toBeNull();
    expect(acceptReview({ title: 'Tháng chi 1,5 triệu', points: ['a'], suggestion: '' }, lines)).toBeNull();
  });

  it('băm ổn định', () => {
    expect(hashText('abc')).toBe(hashText('abc'));
    expect(hashText('abc')).not.toBe(hashText('abd'));
  });
});

describe('Q-04 hỏi đáp: AI chọn hàm, app tính, AI diễn đạt', () => {
  const txs = [
    tx({ amount: 45_000, date: '2026-12-01', categoryId: 'an-uong', note: 'phở với Hùng' }),
    tx({ amount: 1_200_000, date: '2026-11-28', categoryId: 'mua-sam', note: 'áo khoác' }),
  ];

  it('bước chọn hàm chỉ gửi câu hỏi, ngày, tên danh mục; schema giới hạn hàm, kỳ, danh mục', () => {
    const r = askRouteRequest(' tháng này ăn uống bao nhiêu? ', cats, TODAY);
    expect(r.user).toBe(
      'Hôm nay: 2026-12-01\nDanh mục chi: Ăn uống; Cà phê/Đồ uống; Đi lại; Mua sắm; Hóa đơn & Nhà ở; Sức khỏe; Giải trí; Học tập; Hiếu hỉ/Quà; Khác\nDanh mục thu: Lương; Thưởng; Thu nhập phụ; Được cho/tặng; Khác\nCâu hỏi: tháng này ăn uống bao nhiêu?',
    );
    const props = r.schema.properties;
    expect(props.fn.enum).toContain('unknown');
    expect(props.period.enum).toEqual(['today', 'yesterday', 'this_week', 'last_week', 'this_month', 'last_month', 'month', 'this_year']);
    expect(props.category.enum).toContain('(không)');
    expect(r.system).toContain('compare: so sánh tổng chi kỳ này với kỳ liền trước');
  });

  it('kiểm tra lựa chọn của AI', () => {
    const base = { fn: 'total_expense', period: 'this_month', month: 0, category: '(không)', wallet: '(không)' };
    expect(acceptRoute(base, cats)).toEqual({ fn: 'total_expense', period: 'this_month' });
    expect(acceptRoute({ ...base, category: 'Ăn uống' }, cats)).toEqual({ fn: 'total_expense', period: 'this_month', categoryId: 'an-uong' });
    expect(acceptRoute({ ...base, fn: 'total_income', category: 'Lương', period: 'month', month: 11 }, cats)).toEqual({
      fn: 'total_income',
      period: 'month',
      month: 11,
      categoryId: 'luong',
    });
    expect(acceptRoute({ ...base, period: 'month', month: 13 }, cats)).toBeNull();
    expect(acceptRoute({ ...base, fn: 'xoa_du_lieu' }, cats)).toBeNull();
    expect(acceptRoute({ ...base, fn: 'unknown' }, cats)).toBe('unknown');
    expect(acceptRoute({ ...base, fn: 'wallet_balance', period: 'last_month', wallet: 'Ngân hàng' }, cats)).toEqual({ fn: 'wallet_balance', period: 'today', walletId: 'bank' });
    // Danh mục chi cho hàm tổng thu thì bỏ qua, không gán sai loại.
    expect(acceptRoute({ ...base, fn: 'total_income', category: 'Ăn uống' }, cats)).toEqual({ fn: 'total_income', period: 'this_month' });
    // Danh mục chỉ giữ cho hàm có lọc theo danh mục.
    expect(acceptRoute({ ...base, fn: 'compare', category: 'Ăn uống' }, cats)).toEqual({ fn: 'compare', period: 'this_month', categoryId: 'an-uong' });
    expect(acceptRoute({ ...base, fn: 'largest_expense', category: 'Ăn uống' }, cats)).toEqual({ fn: 'largest_expense', period: 'this_month', categoryId: 'an-uong' });
    expect(acceptRoute({ ...base, fn: 'top_category', category: 'Ăn uống' }, cats)).toEqual({ fn: 'top_category', period: 'this_month' });
    // Danh mục đã ẩn vẫn chọn được.
    const archived = cats.map((c) => (c.id === 'ca-phe' ? { ...c, archived: true } : c));
    expect(acceptRoute({ ...base, category: 'Cà phê/Đồ uống' }, archived)).toEqual({ fn: 'total_expense', period: 'this_month', categoryId: 'ca-phe' });
    expect(askRouteRequest('cà phê năm nay', archived, TODAY).user).toContain('Hiếu hỉ/Quà; Khác; Cà phê/Đồ uống\n');
  });

  it('bước diễn đạt chỉ gửi số tổng hợp: không có ghi chú, không có tên người', () => {
    const answer = runQuery({ fn: 'largest_expense', period: 'last_month' }, { txs, categories: cats, today: TODAY });
    const r = askAnswerRequest('khoản lớn nhất tháng trước', answer);
    expect(r.user).toBe(
      'Câu hỏi: khoản lớn nhất tháng trước\nKỳ: tháng trước (2026-11-01 đến 2026-11-30)\nSố liệu:\nKhoản chi lớn nhất tháng trước: 1.200.000 ₫\nSố chính: 1.200.000 ₫',
    );
    expect(r.user).not.toContain('áo khoác');
    const food = runQuery({ fn: 'total_expense', period: 'this_month', categoryId: 'an-uong' }, { txs, categories: cats, today: TODAY });
    expect(askAnswerRequest('ăn uống bao nhiêu', food).user).not.toContain('Hùng');
  });

  it('câu AI phải dùng đúng số app tính; làm tròn, đổi đơn vị, bịa số thì dùng câu trên máy', () => {
    const answer = runQuery({ fn: 'compare', period: 'this_month' }, { txs, categories: cats, today: TODAY });
    expect(numbersIn('Tháng này 1.405.000 ₫, giảm 71% so với 8/12')).toEqual(['1405000', '71', '8', '12']);
    const ok = acceptAnswer({ answer: `Tháng này bạn chi ${answer.rows[0]!.value}.` }, 'so với tháng trước', answer);
    expect(ok).toBe('Tháng này bạn chi 45.000 ₫.');
    expect(acceptAnswer({ answer: 'Tháng này bạn chi khoảng 50.000 ₫.' }, 'so với tháng trước', answer)).toBeNull();
    expect(acceptAnswer({ answer: 'Tháng này bạn chi 0,05 triệu.' }, 'so với tháng trước', answer)).toBeNull();
    expect(acceptAnswer({ answer: 'Bạn chi ít hơn tháng trước.' }, 'so với tháng trước', answer)).toBeNull(); // phải nêu số
    expect(acceptAnswer({ answer: '' }, 'x', answer)).toBeNull();
    expect(acceptAnswer(null, 'x', answer)).toBeNull();
  });

  it('câu AI phải nêu đúng số chính, đúng dấu, đúng chiều so sánh; số trong câu hỏi không tính', () => {
    const ctx = { categories: cats, today: '2026-12-10' };
    const food = runQuery({ fn: 'total_expense', period: 'this_month', categoryId: 'an-uong' }, { ...ctx, txs: [tx({ amount: 1_405_000, date: '2026-12-02', categoryId: 'an-uong' })] });
    const q = 'Tháng này ăn uống hết 2 triệu chưa?';
    expect(acceptAnswer({ answer: 'Rồi, tháng này bạn đã chi 2 triệu cho ăn uống.' }, q, food)).toBeNull();
    expect(acceptAnswer({ answer: 'Chưa, tháng này bạn chi cho Ăn uống 1.405.000 ₫.' }, q, food)).toBe('Chưa, tháng này bạn chi cho Ăn uống 1.405.000 ₫.');
    // Nêu tháng hoặc ngày đầu kỳ đã gửi thì được.
    expect(acceptAnswer({ answer: 'Từ 1/12 đến nay bạn chi cho Ăn uống 1.405.000 ₫.' }, q, food)).not.toBeNull();
    expect(acceptAnswer({ answer: 'Tháng 12 bạn chi cho Ăn uống 1.405.000 ₫.' }, q, food)).not.toBeNull();

    const avg = runQuery({ fn: 'daily_average', period: 'month', month: 11 }, { ...ctx, txs: [tx({ amount: 8_100_000, date: '2026-11-05' })] });
    expect(acceptAnswer({ answer: 'Tháng 11 bạn chi trung bình 30 nghìn mỗi ngày.' }, 'tháng 11 trung bình', avg)).toBeNull();
    expect(acceptAnswer({ answer: 'Tháng 11 bạn chi trung bình 270.000 ₫ mỗi ngày, trong 30 ngày.' }, 'tháng 11 trung bình', avg)).not.toBeNull();

    const cash = runQuery({ fn: 'wallet_balance', period: 'today', walletId: 'cash' }, { ...ctx, txs: [tx({ amount: 50_000, date: '2026-12-02' })] });
    expect(cash.big).toBe(-50_000);
    expect(acceptAnswer({ answer: 'Tiền mặt còn 50.000 ₫.' }, 'tiền mặt', cash)).toBeNull();
    expect(acceptAnswer({ answer: 'Tiền mặt đang âm 50.000 ₫.' }, 'tiền mặt', cash)).not.toBeNull();
    expect(acceptAnswer({ answer: 'Tiền mặt còn −50.000 ₫.' }, 'tiền mặt', cash)).not.toBeNull();

    const cmp = runQuery({ fn: 'compare', period: 'this_month' }, {
      ...ctx,
      txs: [tx({ amount: 1_405_000, date: '2026-12-02' }), tx({ amount: 400_000, date: '2026-11-02' })],
    });
    expect(acceptAnswer({ answer: 'Tháng này bạn chi 1.405.000 ₫, ít hơn cùng kỳ tháng trước (400.000 ₫).' }, 'so với tháng trước', cmp)).toBeNull();
    expect(acceptAnswer({ answer: 'Tháng này bạn chi 400.000 ₫, ít hơn cùng kỳ tháng trước (1.405.000 ₫).' }, 'so với tháng trước', cmp)).toBeNull();
    expect(acceptAnswer({ answer: 'Tháng này bạn chi 1.405.000 ₫, nhiều hơn cùng kỳ tháng trước 251%.' }, 'so với tháng trước', cmp)).not.toBeNull();
    const nov = runQuery({ fn: 'total_expense', period: 'month', month: 11 }, { ...ctx, txs: [tx({ amount: 400_000, date: '2026-11-02' })] });
    expect(acceptAnswer({ answer: 'Tháng 11 bạn chi tiêu ở mức vừa phải.' }, 'tháng 11 chi bao nhiêu', nov)).toBeNull();
  });

  it('v0.16.3: số chính phải đi với đúng danh mục; "bớt", "đỡ tốn" là chiều giảm; số của kỳ không dùng làm số đếm', () => {
    const ctx = { categories: cats, today: '2026-12-10' };
    const food = runQuery({ fn: 'total_expense', period: 'this_month', categoryId: 'an-uong' }, { ...ctx, txs: [tx({ amount: 1_405_000, date: '2026-12-02', categoryId: 'an-uong' })] });
    expect(acceptAnswer({ answer: 'Tháng này bạn chi cho Cà phê 1.405.000 ₫.' }, 'ăn uống', food, cats)).toBeNull();
    expect(acceptAnswer({ answer: 'Tháng này bạn chi cho ăn uống 1.405.000 ₫.' }, 'ăn uống', food, cats)).not.toBeNull();

    const top = runQuery({ fn: 'top_category', period: 'this_month' }, {
      ...ctx,
      txs: [tx({ amount: 900_000, date: '2026-12-02', categoryId: 'mua-sam' }), tx({ amount: 300_000, date: '2026-12-03', categoryId: 'an-uong' })],
    });
    expect(acceptAnswer({ answer: 'Tháng này bạn chi nhiều nhất cho Ăn uống: 900.000 ₫.' }, 'chi gì nhiều nhất', top, cats)).toBeNull();
    expect(acceptAnswer({ answer: 'Tháng này bạn chi nhiều nhất cho Mua sắm: 900.000 ₫.' }, 'chi gì nhiều nhất', top, cats)).not.toBeNull();

    const cmp = runQuery({ fn: 'compare', period: 'this_month' }, {
      ...ctx,
      txs: [tx({ amount: 1_405_000, date: '2026-12-02' }), tx({ amount: 400_000, date: '2026-11-02' })],
    });
    expect(acceptAnswer({ answer: 'Tháng này bạn chi 1.405.000 ₫, bớt so với tháng trước.' }, 'so với tháng trước', cmp)).toBeNull();
    expect(acceptAnswer({ answer: 'Tháng này bạn chi 1.405.000 ₫, đỡ tốn hơn tháng trước.' }, 'so với tháng trước', cmp)).toBeNull();

    // Kỳ là tháng 12: "tháng 12" được, "12 khoản" là bịa số đếm.
    expect(acceptAnswer({ answer: 'Tháng 12 bạn chi cho Ăn uống 1.405.000 ₫.' }, 'ăn uống', food, cats)).not.toBeNull();
    expect(acceptAnswer({ answer: 'Tháng này bạn chi cho Ăn uống 1.405.000 ₫ qua 12 khoản.' }, 'ăn uống', food, cats)).toBeNull();
  });
});

describe('H-07 gợi ý thói quen bằng AI', () => {
  const rows: HabitWeekRow[] = [
    { name: 'Đọc sách', perWeek: 7, last7: 2, prev7: 6, streak: { value: 0, unit: 'ngày' }, doneToday: false, young: false, need: 7, daysLeft: 6 },
    { name: 'Gym', perWeek: 3, last7: 3, prev7: null, streak: { value: 1, unit: 'tuần' }, doneToday: true, young: true, need: 2, daysLeft: 6 },
  ];

  it('chỉ gửi tên thói quen, mục tiêu, số lần 7 ngày qua và trước đó, chuỗi', () => {
    const r = habitTipsRequest(rows, '2026-11-30');
    expect(r.user).toBe(
      'Đọc sách: mục tiêu mỗi ngày, 7 ngày qua 2 lần, 7 ngày trước đó 6 lần, chuỗi hiện tại 0 ngày\nGym: mục tiêu 3 ngày/tuần, 7 ngày qua 3 lần, 7 ngày trước đó chưa bắt đầu, chuỗi hiện tại 1 tuần',
    );
    expect(r.lines).toEqual(habitTipLines(rows));
    expect(sentLines(r.user)).toEqual(habitTipLines(rows));
  });

  it('lưu đệm theo tuần: check-in, sang ngày mới trong tuần vẫn cùng khóa; tuần mới, thêm hay đổi mục tiêu thì khóa mới', () => {
    const key = habitTipsRequest(rows, '2026-11-30').cacheKey;
    const ticked = rows.map((r) => ({ ...r, last7: r.last7 + 1, streak: { ...r.streak, value: r.streak.value + 1 }, doneToday: true }));
    expect(habitTipsRequest(ticked, '2026-11-30').cacheKey).toBe(key);
    expect(habitTipsRequest(rows, '2026-12-07').cacheKey).not.toBe(key);
    expect(habitTipsRequest([...rows, { ...rows[0]!, name: 'Thiền' }], '2026-11-30').cacheKey).not.toBe(key);
    expect(habitTipsRequest([{ ...rows[0]!, perWeek: 5 }, rows[1]!], '2026-11-30').cacheKey).not.toBe(key);
  });

  it('kiểm tra kết quả: tối đa 3 gợi ý, bỏ dòng rỗng', () => {
    expect(acceptTips({ tips: [' Đọc 5 phút trước khi ngủ. ', '', 'b', 'c', 'd'] })).toEqual(['Đọc 5 phút trước khi ngủ.', 'b', 'c']);
    expect(acceptTips({ tips: [] })).toBeNull();
    expect(acceptTips({})).toBeNull();
  });

  it('v0.16.3: số lần, số ngày trong gợi ý phải đúng số liệu đã gửi', () => {
    const r = habitTipsRequest(rows, '2026-11-30');
    expect(r.accept({ tips: ['Đọc sách tụt từ 6 xuống 2 lần, thử đọc 5 trang trước khi ngủ.'] })).not.toBeNull();
    expect(r.accept({ tips: ['Bạn đã bỏ đọc sách 5 ngày liền.'] })).toBeNull();
    expect(acceptTips({ tips: ['Gym đã 4 tuần liên tục.'] }, habitTipLines(rows))).toBeNull();
  });
});

describe('D-77 đọc ảnh', () => {
  const today = '2026-12-04';
  const ok = { type: 'transfer', amount: 3_500_000, kind: 'expense', date: '2026-12-03', note: 'tiền nhà tháng 12', category: 'Hóa đơn & Nhà ở' };

  it('lời nhắc chỉ có ngày và tên danh mục; schema cố định', () => {
    const r = photoRequest(DEFAULT_CATEGORIES, today);
    expect(r.user).toContain('Hôm nay: 2026-12-04');
    expect(r.user).toContain('Hóa đơn & Nhà ở');
    expect(r.schema.required).toEqual(['type', 'amount', 'kind', 'date', 'note', 'category']);
  });

  it('nhận một khoản, đổi tên danh mục thành id', () => {
    expect(acceptPhoto(ok, DEFAULT_CATEGORIES, today)).toEqual({
      kind: 'item',
      item: { amount: 3_500_000, kind: 'expense', note: 'tiền nhà tháng 12', date: '2026-12-03', categoryId: 'hoa-don' },
    });
    const income = acceptPhoto({ ...ok, kind: 'income', category: 'Lương' }, DEFAULT_CATEGORIES, today);
    expect(income?.kind === 'item' && income.item.categoryId).toBe('luong');
  });

  it('ngày lạ về hôm nay; ghi chú bỏ dãy số dài', () => {
    for (const date of ['', '2026-12-05', '2026-09-01', '3/12/2026']) {
      const r = acceptPhoto({ ...ok, date }, DEFAULT_CATEGORIES, today);
      expect(r?.kind === 'item' && r.item.date).toBe(today);
    }
    const r = acceptPhoto({ ...ok, note: 'chuyển 0123 4567 8910 tiền nhà' }, DEFAULT_CATEGORIES, today);
    expect(r?.kind === 'item' && r.item.note).toBe('chuyển tiền nhà');
  });

  it('không phải hóa đơn hay không có số tiền: không đọc được; sai dạng: null', () => {
    expect(acceptPhoto({ ...ok, type: 'other' }, DEFAULT_CATEGORIES, today)).toEqual({ kind: 'unreadable' });
    expect(acceptPhoto({ ...ok, amount: 0 }, DEFAULT_CATEGORIES, today)).toEqual({ kind: 'unreadable' });
    expect(acceptPhoto({ ...ok, amount: 1.5 }, DEFAULT_CATEGORIES, today)).toBeNull();
    expect(acceptPhoto({ ...ok, kind: 'x' }, DEFAULT_CATEGORIES, today)).toBeNull();
    expect(acceptPhoto(null, DEFAULT_CATEGORIES, today)).toBeNull();
  });

  it('v0.16.3: loại thu/chi của model lệch với chữ trên ảnh thì gắn chưa chắc, không tự đổi', () => {
    const unsure = (over: Record<string, unknown>) => {
      const r = acceptPhoto({ ...ok, ...over }, DEFAULT_CATEGORIES, today);
      return r?.kind === 'item' ? [r.item.kind, r.item.unsure === true] : null;
    };
    expect(unsure({ type: 'receipt', kind: 'income', category: 'Khác' })).toEqual(['income', true]);
    expect(unsure({ kind: 'expense', note: 'hoàn tiền shopee' })).toEqual(['expense', true]);
    expect(unsure({ kind: 'income', note: 'thanh toán tiền điện', category: 'Khác' })).toEqual(['income', true]);
    expect(unsure({})).toEqual(['expense', false]);
    expect(unsure({ kind: 'income', note: 'nhận lương tháng 11', category: 'Lương' })).toEqual(['income', false]);
  });
});

describe('D-78 giọng của Orbit', () => {
  const lines = [
    { label: 'Tổng chi', value: '2.450.000 ₫' },
    { label: 'Ăn uống', value: '2.100.000 ₫' },
  ];

  it('chỉ đổi dòng giọng văn; số liệu gửi đi như nhau', () => {
    const diu = reviewRequest('week', lines);
    const khia = reviewRequest('week', lines, 'khia');
    expect(diu.system).toContain('nhẹ nhàng');
    expect(khia.system).toContain('cà khịa');
    expect(khia.system).toContain('Không dùng emoji');
    expect(khia.user).toBe(diu.user);
    expect(reviewRequest('week', lines, 'thang').system).toContain('thẳng tính');
  });

  it('khóa lưu đệm theo giọng; Dịu giữ khóa cũ', () => {
    const diu = reviewRequest('week', lines).cacheKey;
    expect(reviewRequest('week', lines, 'diu').cacheKey).toBe(diu);
    expect(diu).not.toMatch(/:diu$/);
    expect(reviewRequest('week', lines, 'khia').cacheKey).toBe(`${diu}:khia`);
    const answer = runQuery({ fn: 'total_expense', period: 'this_month' }, { txs: [tx({ amount: 45_000, date: '2026-12-02' })], categories: DEFAULT_CATEGORIES, today: '2026-12-04' });
    const a = askAnswerRequest('tháng này chi bao nhiêu', answer);
    const b = askAnswerRequest('tháng này chi bao nhiêu', answer, 'thang');
    expect(b.cacheKey).toBe(`${a.cacheKey}:thang`);
    expect(b.system).toContain('thẳng tính');
    expect(b.user).toBe(a.user);
  });
});
