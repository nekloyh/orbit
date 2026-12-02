import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from './defaults';
import { type Query, mentionsOwnWallet, parseQuestion, previousPeriod, resolvePeriod, runQuery, unsupportedReason } from './query';
import { setWalletRegistry } from './wallets';
import { tx } from './testing';

const cats = DEFAULT_CATEGORIES;
const TODAY = '2026-12-10'; // thứ Năm

const txs = [
  tx({ amount: 45_000, date: '2026-12-10', categoryId: 'an-uong', note: 'phở' }),
  tx({ amount: 60_000, date: '2026-12-09', categoryId: 'di-lai' }),
  tx({ amount: 1_200_000, date: '2026-12-08', categoryId: 'mua-sam', note: 'áo khoác' }),
  tx({ amount: 200_000, date: '2026-12-08', kind: 'refund', categoryId: 'mua-sam' }),
  tx({ amount: 300_000, date: '2026-12-02', categoryId: 'an-uong' }),
  tx({ amount: 15_000_000, date: '2026-12-05', kind: 'income', categoryId: 'luong' }),
  tx({ amount: 500_000, date: '2026-12-06', kind: 'lend', categoryId: null }),
  tx({ amount: 1_000_000, date: '2026-12-06', kind: 'transfer', categoryId: null, toWalletId: 'bank' }),
  tx({ amount: 400_000, date: '2026-11-03', categoryId: 'an-uong' }),
  tx({ amount: 900_000, date: '2026-11-20', categoryId: 'hoa-don' }),
  tx({ amount: 14_000_000, date: '2026-11-05', kind: 'income', categoryId: 'luong' }),
  tx({ amount: 250_000, date: '2025-12-15', categoryId: 'an-uong' }),
];
const run = (q: Query) => runQuery(q, { txs, categories: cats, today: TODAY, walletOpening: { cash: 2_000_000 } });

describe('Q-01 kỳ', () => {
  it.each([
    ['today', undefined, '2026-12-10', '2026-12-10', 'hôm nay'],
    ['yesterday', undefined, '2026-12-09', '2026-12-09', 'hôm qua'],
    ['this_week', undefined, '2026-12-07', '2026-12-13', 'tuần này'],
    ['last_week', undefined, '2026-11-30', '2026-12-06', 'tuần trước'],
    ['this_month', undefined, '2026-12-01', '2026-12-31', 'tháng này'],
    ['last_month', undefined, '2026-11-01', '2026-11-30', 'tháng trước'],
    ['month', 11, '2026-11-01', '2026-11-30', 'tháng 11'],
    ['month', 2, '2026-02-01', '2026-02-28', 'tháng 2'],
    ['this_year', undefined, '2026-01-01', '2026-12-31', 'năm 2026'],
  ] as const)('%s %s', (key, month, from, to, label) => {
    expect(resolvePeriod(key, TODAY, month)).toEqual({ key, from, to, label });
  });

  it('tháng N lớn hơn tháng hiện tại là của năm trước; tháng sai thì về tháng này', () => {
    expect(resolvePeriod('month', '2027-01-15', 12)).toMatchObject({ from: '2026-12-01', label: 'tháng 12/2026' });
    expect(resolvePeriod('month', TODAY, 13).from).toBe('2026-12-01');
  });

  it('kỳ liền trước', () => {
    expect(previousPeriod(resolvePeriod('today', TODAY), TODAY)).toMatchObject({ from: '2026-12-09', label: 'hôm qua' });
    expect(previousPeriod(resolvePeriod('this_week', TODAY), TODAY)).toMatchObject({ from: '2026-11-30', to: '2026-12-06', label: 'tuần trước' });
    expect(previousPeriod(resolvePeriod('this_month', TODAY), TODAY)).toMatchObject({ from: '2026-11-01', label: 'tháng trước' });
    expect(previousPeriod(resolvePeriod('month', TODAY, 3), TODAY)).toMatchObject({ from: '2026-02-01', label: 'tháng 2' });
    expect(previousPeriod(resolvePeriod('month', TODAY, 1), TODAY)).toMatchObject({ from: '2025-12-01', label: 'tháng 12/2025' });
    expect(previousPeriod(resolvePeriod('this_year', TODAY), TODAY)).toMatchObject({ from: '2025-01-01', label: 'năm 2025' });
  });
});

describe('Q-01 hàm truy vấn', () => {
  it('tổng chi: chi − hoàn tiền, không tính cho vay và chuyển ví; theo danh mục', () => {
    expect(run({ fn: 'total_expense', period: 'this_month' }).big).toBe(45_000 + 60_000 + 1_200_000 - 200_000 + 300_000);
    const food = run({ fn: 'total_expense', period: 'this_month', categoryId: 'an-uong' });
    expect(food.big).toBe(345_000);
    expect(food.headline).toBe('Tháng này chi cho Ăn uống 345.000 ₫ (tính đến hôm nay).');
    expect(food.rows[1]).toEqual({ label: 'Tổng chi mọi danh mục', value: '1.405.000 ₫' });
    expect(run({ fn: 'total_expense', period: 'today' }).big).toBe(45_000);
    expect(run({ fn: 'total_expense', period: 'last_week' }).big).toBe(300_000);
    expect(run({ fn: 'total_expense', period: 'this_year' }).big).toBe(1_405_000 + 1_300_000);
    expect(run({ fn: 'total_expense', period: 'month', month: 11 }).headline).toBe('Tháng 11 chi 1.300.000 ₫.');
  });

  it('tổng thu theo kỳ và nguồn', () => {
    expect(run({ fn: 'total_income', period: 'month', month: 11 }).big).toBe(14_000_000);
    expect(run({ fn: 'total_income', period: 'this_month', categoryId: 'luong' }).headline).toBe('Tháng này thu từ Lương 15.000.000 ₫ (tính đến hôm nay).');
    expect(run({ fn: 'total_income', period: 'yesterday' }).big).toBe(0);
  });

  it('danh mục chi nhiều nhất, có tỷ trọng; kỳ trống', () => {
    const r = run({ fn: 'top_category', period: 'this_month' });
    expect(r.big).toBe(1_000_000);
    expect(r.headline).toBe('Tháng này chi nhiều nhất cho Mua sắm: 1.000.000 ₫, 71% tổng chi (tính đến hôm nay).');
    expect(r.rows.map((x) => x.label)).toEqual(['Mua sắm', 'Ăn uống', 'Đi lại']);
    expect(run({ fn: 'top_category', period: 'month', month: 6 }).big).toBeNull();
  });

  it('khoản chi lớn nhất: ghi chú chỉ hiện trên máy, không nằm trong dữ liệu gửi AI', () => {
    const r = run({ fn: 'largest_expense', period: 'this_month' });
    expect(r.big).toBe(1_200_000);
    expect(r.headline).toBe('Khoản chi lớn nhất tháng này là 1.200.000 ₫ cho Mua sắm, ngày 8/12 (áo khoác).');
    expect(JSON.stringify(r.facts)).not.toContain('áo khoác');
  });

  it('chi trung bình mỗi ngày: kỳ đang chạy chia số ngày đã qua; kỳ đã qua chia đủ', () => {
    expect(run({ fn: 'daily_average', period: 'this_month' })).toMatchObject({ big: Math.round(1_405_000 / 10) });
    expect(run({ fn: 'daily_average', period: 'month', month: 11 }).big).toBe(Math.round(1_300_000 / 30));
    expect(run({ fn: 'daily_average', period: 'this_week' }).rows[1]!.value).toBe('4 ngày, tính đến hôm nay');
  });

  it('so sánh: kỳ đang chạy so với cùng số ngày của kỳ trước', () => {
    const r = run({ fn: 'compare', period: 'this_month' });
    // 1–10/12: 1.405.000; 1–10/11: 400.000; cả tháng 11: 1.300.000
    expect(r.headline).toBe('Tháng này chi 1.405.000 ₫, nhiều hơn cùng kỳ tháng trước 251% (400.000 ₫).');
    expect(r.rows).toEqual([
      { label: 'Tháng này (đến hôm nay)', value: '1.405.000 ₫' },
      { label: 'Cùng kỳ tháng trước', value: '400.000 ₫' },
      { label: 'Cả tháng trước', value: '1.300.000 ₫' },
    ]);
    expect(run({ fn: 'compare', period: 'month', month: 11 }).headline).toBe('Tháng 11 chi 1.300.000 ₫; tháng 10 chưa có khoản chi để so.');
  });

  it('danh mục được áp dụng và nêu tên ở khoản lớn nhất, trung bình, so sánh', () => {
    const big = run({ fn: 'largest_expense', period: 'this_month', categoryId: 'an-uong' });
    expect(big.big).toBe(300_000);
    expect(big.headline).toBe('Khoản chi cho Ăn uống lớn nhất tháng này là 300.000 ₫, ngày 2/12.');
    expect(big.facts).toEqual([{ label: 'Khoản chi cho Ăn uống lớn nhất tháng này', value: '300.000 ₫' }]);
    const avg = run({ fn: 'daily_average', period: 'this_month', categoryId: 'an-uong' });
    expect(avg.headline).toBe('Tháng này chi cho Ăn uống trung bình 34.500 ₫ mỗi ngày (345.000 ₫ trong 10 ngày).');
    expect(avg.facts[1]).toEqual({ label: 'Tổng chi cho Ăn uống', value: '345.000 ₫' });
    const cmp = run({ fn: 'compare', period: 'this_month', categoryId: 'an-uong' });
    // Ăn uống 1–10/12: 345.000; 1–10/11: 400.000
    expect(cmp.headline).toBe('Tháng này chi cho Ăn uống 345.000 ₫, ít hơn cùng kỳ tháng trước 14% (400.000 ₫).');
    expect(cmp.facts[0]).toEqual({ label: 'Danh mục', value: 'Ăn uống' });
    expect(run({ fn: 'largest_expense', period: 'this_month', categoryId: 'suc-khoe' }).headline).toBe('Tháng này chưa có khoản chi cho Sức khỏe nào.');
  });

  it('khoản lớn nhất chỉ gửi số tiền; danh mục, ngày, ghi chú chỉ hiện trên máy', () => {
    const r = run({ fn: 'largest_expense', period: 'this_month' });
    expect(r.facts).toEqual([{ label: 'Khoản chi lớn nhất tháng này', value: '1.200.000 ₫' }]);
    expect(r.rows.map((x) => x.label)).toEqual(['Danh mục', 'Ngày', 'Ghi chú']);
  });

  it('so sánh kỳ đang chạy khi cùng kỳ trước trống: nói "cùng kỳ" và nêu tổng cả kỳ trước', () => {
    const data = [tx({ amount: 500_000, date: '2026-12-03', categoryId: 'an-uong' }), tx({ amount: 2_000_000, date: '2026-11-20', categoryId: 'hoa-don' })];
    const r = runQuery({ fn: 'compare', period: 'this_month' }, { txs: data, categories: cats, today: TODAY });
    expect(r.headline).toBe('Tháng này chi 500.000 ₫ (tính đến hôm nay); cùng kỳ tháng trước chưa có khoản chi để so (cả tháng trước 2.000.000 ₫).');
  });

  it('so sánh năm đang chạy tới cùng ngày, cùng tháng năm trước (năm nhuận)', () => {
    const data = [tx({ amount: 700_000, date: '2028-03-01', categoryId: 'an-uong' }), tx({ amount: 100_000, date: '2029-02-10', categoryId: 'an-uong' })];
    const r = runQuery({ fn: 'compare', period: 'this_year' }, { txs: data, categories: cats, today: '2029-03-01' });
    expect(r.rows[1]).toEqual({ label: 'Cùng kỳ năm 2028', value: '700.000 ₫' });
    const r2 = runQuery({ fn: 'compare', period: 'this_year' }, { txs: [tx({ amount: 50_000, date: '2027-03-02' })], categories: cats, today: '2028-03-01' });
    expect(r2.rows[1]!.value).toBe('0 ₫');
  });

  it('danh mục nhiều nhất: "Tổng chi" giống tổng chi (chi − hoàn tiền), tỷ trọng theo các danh mục có chi', () => {
    const data = [
      tx({ amount: 1_000_000, date: '2026-12-04', kind: 'refund', categoryId: 'mua-sam' }),
      tx({ amount: 300_000, date: '2026-12-05', categoryId: 'an-uong' }),
      tx({ amount: 100_000, date: '2026-12-06', categoryId: 'di-lai' }),
    ];
    const ctx = { txs: data, categories: cats, today: TODAY };
    const top = runQuery({ fn: 'top_category', period: 'this_month' }, ctx);
    const total = runQuery({ fn: 'total_expense', period: 'this_month' }, ctx);
    expect(top.facts[0]).toEqual({ label: 'Tổng chi tháng này', value: total.rows[0]!.value });
    expect(top.rows[0]).toEqual({ label: 'Ăn uống', value: '300.000 ₫ · 75%' });
  });

  it('số dư ví: số dư đầu + vào − ra, chuyển ví', () => {
    // Tiền mặt: 2.000.000 − chi 2.905.000 + hoàn 200.000 + thu 29.000.000 − cho vay 500.000 − chuyển 1.000.000 (tx 2025 cũng tính)
    const cash = 2_000_000 - (45_000 + 60_000 + 1_200_000 + 300_000 + 400_000 + 900_000 + 250_000) + 200_000 + 29_000_000 - 500_000 - 1_000_000;
    expect(run({ fn: 'wallet_balance', period: 'today', walletId: 'cash' })).toMatchObject({ big: cash, headline: `Tiền mặt còn ${cash.toLocaleString('de-DE')} ₫.` });
    const all = run({ fn: 'wallet_balance', period: 'today' });
    expect(all.rows).toEqual([
      { label: 'Tiền mặt', value: `${cash.toLocaleString('de-DE')} ₫` },
      { label: 'Ngân hàng', value: '1.000.000 ₫' },
      { label: 'Ví điện tử', value: '0 ₫' },
    ]);
    expect(all.big).toBe(cash + 1_000_000);
  });
});

describe('Q-02 hiểu câu hỏi trên máy', () => {
  it.each<[string, Query | null]>([
    ['tháng này ăn uống bao nhiêu?', { fn: 'total_expense', period: 'this_month', categoryId: 'an-uong' }],
    ['Tuần trước chi bao nhiêu', { fn: 'total_expense', period: 'last_week' }],
    ['tháng 11 thu bao nhiêu', { fn: 'total_income', period: 'month', month: 11 }],
    ['khoản lớn nhất tháng này', { fn: 'largest_expense', period: 'this_month' }],
    ['chi nhiều nhất vào đâu', { fn: 'top_category', period: 'this_month' }],
    ['so với tháng trước', { fn: 'compare', period: 'this_month' }],
    ['tháng 11 so với tháng 10 thế nào', { fn: 'compare', period: 'month', month: 11 }],
    ['trung bình mỗi ngày', { fn: 'daily_average', period: 'this_month' }],
    ['tiền mặt còn bao nhiêu', { fn: 'wallet_balance', period: 'today', walletId: 'cash' }],
    ['số dư các ví', { fn: 'wallet_balance', period: 'today' }],
    ['hôm qua cafe hết bao nhiêu', { fn: 'total_expense', period: 'yesterday', categoryId: 'ca-phe' }],
    ['năm nay đi lại tốn bao nhiêu', { fn: 'total_expense', period: 'this_year', categoryId: 'di-lai' }],
    ['hôm nay chi gì nhiều nhất', { fn: 'top_category', period: 'today' }],
    ['lương tháng trước bao nhiêu', { fn: 'total_income', period: 'last_month', categoryId: 'luong' }],
    ['thời tiết hôm nay', null],
    ['', null],
    // "qua" của "tuần qua", "quá" không phải danh mục Quà; "quà" thì đúng.
    ['Tuần qua chi bao nhiêu?', { fn: 'total_expense', period: 'last_week' }],
    ['Tháng vừa qua chi bao nhiêu', { fn: 'total_expense', period: 'last_month' }],
    ['Sao tháng này tiêu nhiều quá vậy?', { fn: 'total_expense', period: 'this_month' }],
    ['Tháng này mua quà hết bao nhiêu?', { fn: 'total_expense', period: 'this_month', categoryId: 'hieu-hi' }],
    // So sánh: kỳ chính là kỳ nói trước, kỳ để so phải là kỳ liền trước.
    ['So sánh tháng này với tháng trước', { fn: 'compare', period: 'this_month' }],
    ['Tháng này chi nhiều hơn tháng trước không?', { fn: 'compare', period: 'this_month' }],
    ['Tuần này tiêu ít hơn tuần trước không', { fn: 'compare', period: 'this_week' }],
    ['Chi tiêu so với tuần trước thế nào', { fn: 'compare', period: 'this_week' }],
    ['So với hôm qua', { fn: 'compare', period: 'today' }],
    ['tháng 11 so với tháng 9', null],
    // Danh mục áp dụng cho trung bình, khoản lớn nhất, so sánh.
    ['Trung bình mỗi ngày ăn uống bao nhiêu?', { fn: 'daily_average', period: 'this_month', categoryId: 'an-uong' }],
    ['Khoản ăn uống lớn nhất tháng này', { fn: 'largest_expense', period: 'this_month', categoryId: 'an-uong' }],
    ['Ăn uống tháng này so với tháng trước', { fn: 'compare', period: 'this_month', categoryId: 'an-uong' }],
    ['Danh mục nào lớn nhất tháng này?', { fn: 'top_category', period: 'this_month' }],
    // "thứ", "thú" không phải "thu"; danh mục chi thắng từ khóa thu.
    ['Thứ 7 tuần trước ăn uống hết bao nhiêu', { fn: 'total_expense', period: 'last_week', categoryId: 'an-uong' }],
    ['tháng này tiền nước bao nhiêu', { fn: 'total_expense', period: 'this_month', categoryId: 'hoa-don' }],
    ['tháng này đi chợ hết bao nhiêu', { fn: 'total_expense', period: 'this_month', categoryId: 'an-uong' }],
    // Không hiểu thì nói chưa hiểu, không trả lời bằng tổng chi.
    ['mấy giờ rồi', null],
    ['tôi bao nhiêu tuổi', null],
    ['Tháng này nuôi mèo hết bao nhiêu', null],
    ['tháng này tiết kiệm được bao nhiêu', null],
    ['tháng này trả nợ bao nhiêu', null],
    ['Hùng nợ tôi bao nhiêu', null],
    ['tháng này cho Minh vay bao nhiêu', null],
    ['Tháng 12/2025 chi bao nhiêu', null],
    ['tháng 12 năm ngoái chi bao nhiêu', null],
    ['Năm ngoái chi bao nhiêu', null],
    ['Hôm kia chi bao nhiêu', null],
    ['Thu nhập tháng này so với tháng trước', null],
    ['Khoản thu lớn nhất tháng này', null],
    // Ví.
    ['Còn bao nhiêu tiền?', { fn: 'wallet_balance', period: 'today' }],
    ['Tiền mặt bao nhiêu?', { fn: 'wallet_balance', period: 'today', walletId: 'cash' }],
    ['Tháng này còn dư bao nhiêu', null],
  ])('"%s"', (q, expected) => {
    expect(parseQuestion(q, cats)).toEqual(expected);
  });

  it('có ngày hôm nay thì "tháng này so với tháng 11" (đang tháng 12) là so liền kề; "so với tháng 10" thì không', () => {
    expect(parseQuestion('tháng này so với tháng 11', cats, TODAY)).toEqual({ fn: 'compare', period: 'this_month' });
    expect(parseQuestion('tháng này so với tháng 10', cats, TODAY)).toBeNull();
  });

  it('danh mục đã ẩn vẫn hỏi được', () => {
    const archived = cats.map((c) => (c.id === 'ca-phe' ? { ...c, archived: true } : c));
    expect(parseQuestion('năm nay cà phê hết bao nhiêu', archived)).toEqual({ fn: 'total_expense', period: 'this_year', categoryId: 'ca-phe' });
    expect(parseQuestion('năm nay trà sữa hết bao nhiêu', archived)).toEqual({ fn: 'total_expense', period: 'this_year', categoryId: 'ca-phe' });
  });

  it('câu Orbit không trả lời được thì nói rõ vì sao', () => {
    expect(unsupportedReason('tháng này cho Minh vay bao nhiêu', cats)).toContain('vay nợ');
    expect(unsupportedReason('Năm 2025 chi bao nhiêu', cats)).toContain('các kỳ');
    expect(unsupportedReason('tháng 11 so với tháng 9', cats)).toContain('kỳ liền trước');
    expect(unsupportedReason('Lương tháng này so với tháng trước thế nào', cats)).toContain('khoản thu');
    expect(unsupportedReason('tháng này ăn uống bao nhiêu', cats)).toBeNull();
    expect(unsupportedReason('thời tiết hôm nay', cats)).toBeNull();
  });
});

describe('D-60 tên ví người dùng đặt', () => {
  const list = [
    { id: 'cash', name: 'Tiền mặt' },
    { id: 'bank', name: 'Techcombank' },
    { id: 'ewallet', name: 'Ví điện tử' },
    { id: 'w-1', name: 'MoMo' },
  ];

  it('số liệu gửi AI dùng tên gốc của ví có sẵn và "Ví n" cho ví tự thêm, không có tên tự đặt', () => {
    setWalletRegistry(list);
    try {
      const one = run({ fn: 'wallet_balance', period: 'today', walletId: 'bank' });
      expect(one.headline).toMatch(/^Techcombank còn/); // trên máy vẫn hiện tên thật
      expect(JSON.stringify(one.facts)).not.toMatch(/Techcombank/);
      expect(one.facts[0]!.label).toBe('Số dư Ngân hàng');
      const all = JSON.stringify(run({ fn: 'wallet_balance', period: 'today' }).facts);
      expect(all).not.toMatch(/Techcombank|MoMo/);
    } finally {
      setWalletRegistry(undefined);
    }
  });

  it('câu hỏi nêu tên ví tự thêm khớp đúng ví đó và chỉ trả lời trên máy; tên gọi chung vẫn như cũ', () => {
    expect(parseQuestion('MoMo còn bao nhiêu', cats, TODAY)).toMatchObject({ walletId: 'ewallet' });
    expect(mentionsOwnWallet('MoMo còn bao nhiêu')).toBe(false);
    setWalletRegistry(list);
    try {
      expect(parseQuestion('MoMo còn bao nhiêu', cats, TODAY)).toMatchObject({ fn: 'wallet_balance', walletId: 'w-1' });
      expect(parseQuestion('techcombank còn bao nhiêu tiền', cats, TODAY)).toMatchObject({ walletId: 'bank' });
      expect(mentionsOwnWallet('MoMo còn bao nhiêu')).toBe(true);
      expect(mentionsOwnWallet('Techcombank còn bao nhiêu')).toBe(true);
      expect(mentionsOwnWallet('Tiền mặt còn bao nhiêu')).toBe(false);
      expect(mentionsOwnWallet('Tháng này ăn uống bao nhiêu')).toBe(false);
    } finally {
      setWalletRegistry(undefined);
    }
  });
});
