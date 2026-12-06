import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from './defaults';
import { debtNetTotals } from './ledgers';
import {
  type Query,
  debtsByPerson,
  isLocalQuery,
  mentionsOwnWallet,
  askOnDevice,
  parseQuestion,
  previousPeriod,
  queryNeeds,
  resolvePeriod,
  runQuery,
  understandQuestion,
  unsupportedReason,
} from './query';
import { setWalletRegistry } from './wallets';
import { plan, tx } from './testing';
import type { Transaction } from './types';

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
    expect(r.headline).toBe('Tháng này chi 1.405.000 ₫, cùng kỳ tháng trước 400.000 ₫: nhiều hơn 1.005.000 ₫ (251%).');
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
    expect(cmp.headline).toBe('Tháng này chi cho Ăn uống 345.000 ₫, cùng kỳ tháng trước 400.000 ₫: ít hơn 55.000 ₫ (14%).');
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
    // Danh mục chỉ đoán theo từ khóa: hỏi theo ghi chú, kèm danh mục đoán được.
    ['hôm qua cafe hết bao nhiêu', { fn: 'note_total', period: 'yesterday', kind: 'expense', categoryId: 'ca-phe', notes: [{ key: 'cafe', label: 'cafe', accented: true }] }],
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
    // Gói H: hai kỳ cùng loại không liền nhau nay so được.
    ['tháng 11 so với tháng 9', { fn: 'compare', period: 'month', month: 11, against: { period: 'month', month: 9 } }],
    // Danh mục áp dụng cho trung bình, khoản lớn nhất, so sánh.
    ['Trung bình mỗi ngày ăn uống bao nhiêu?', { fn: 'daily_average', period: 'this_month', categoryId: 'an-uong' }],
    ['Khoản ăn uống lớn nhất tháng này', { fn: 'largest_expense', period: 'this_month', categoryId: 'an-uong' }],
    ['Ăn uống tháng này so với tháng trước', { fn: 'compare', period: 'this_month', categoryId: 'an-uong' }],
    ['Danh mục nào lớn nhất tháng này?', { fn: 'top_category', period: 'this_month' }],
    // "thứ", "thú" không phải "thu"; danh mục chi thắng từ khóa thu. Thứ trong tuần là kỳ chưa hỗ trợ (bản soát v0.16, H3):
    // trước đây câu này trả tổng cả tuần trước.
    ['Thứ 7 tuần trước ăn uống hết bao nhiêu', null],
    ['Tuần trước thú y hết bao nhiêu', { fn: 'note_total', period: 'last_week', notes: [{ key: 'thu y', label: 'thú y' }] }],
    [
      'tháng này tiền nước bao nhiêu',
      { fn: 'note_total', period: 'this_month', kind: 'expense', categoryId: 'hoa-don', notes: [{ key: 'tien nuoc', label: 'tiền nước' }, { key: 'nuoc', label: 'nước', head: true }] },
    ],
    [
      'tháng này đi chợ hết bao nhiêu',
      { fn: 'note_total', period: 'this_month', kind: 'expense', categoryId: 'an-uong', notes: [{ key: 'di cho', label: 'đi chợ' }, { key: 'cho', label: 'chợ', head: true }] },
    ],
    // Không hiểu thì nói chưa hiểu, không trả lời bằng tổng chi.
    ['mấy giờ rồi', null],
    ['tôi bao nhiêu tuổi', null],
    // Gói H: đối tượng không phải danh mục thì tìm trong ghi chú (không thấy thì nói không thấy).
    ['Tháng này nuôi mèo hết bao nhiêu', { fn: 'note_total', period: 'this_month', notes: [{ key: 'nuoi meo', label: 'nuôi mèo' }] }],
    ['tháng này tiết kiệm được bao nhiêu', null],
    ['tháng này trả nợ bao nhiêu', null],
    ['Hùng nợ tôi bao nhiêu', null],
    ['tháng này cho Minh vay bao nhiêu', null],
    ['Tháng 12/2025 chi bao nhiêu', null],
    ['tháng 12 năm ngoái chi bao nhiêu', null],
    ['Năm ngoái chi bao nhiêu', { fn: 'total_expense', period: 'last_year' }],
    ['Hôm kia chi bao nhiêu', { fn: 'total_expense', period: 'day_before_yesterday' }],
    ['Thu nhập tháng này so với tháng trước', null],
    ['Khoản thu lớn nhất tháng này', null],
    // Ví.
    ['Còn bao nhiêu tiền?', { fn: 'wallet_balance', period: 'today' }],
    ['Tiền mặt bao nhiêu?', { fn: 'wallet_balance', period: 'today', walletId: 'cash' }],
    ['Tháng này còn dư bao nhiêu', { fn: 'budget_left', period: 'this_month' }],
  ])('"%s"', (q, expected) => {
    expect(parseQuestion(q, cats)).toEqual(expected);
  });

  it('có ngày hôm nay thì "tháng này so với tháng 11" (đang tháng 12) là so liền kề; "so với tháng 10" là so hai kỳ bất kỳ', () => {
    expect(parseQuestion('tháng này so với tháng 11', cats, TODAY)).toEqual({ fn: 'compare', period: 'this_month' });
    expect(parseQuestion('tháng này so với tháng 10', cats, TODAY)).toEqual({ fn: 'compare', period: 'this_month', against: { period: 'month', month: 10 } });
  });

  it('danh mục đã ẩn vẫn hỏi được', () => {
    const archived = cats.map((c) => (c.id === 'ca-phe' ? { ...c, archived: true } : c));
    expect(parseQuestion('năm nay cà phê hết bao nhiêu', archived)).toEqual({ fn: 'total_expense', period: 'this_year', categoryId: 'ca-phe' });
    expect(parseQuestion('năm nay trà sữa hết bao nhiêu', archived)).toMatchObject({ fn: 'note_total', period: 'this_year', categoryId: 'ca-phe' });
  });

  it('câu Orbit không trả lời được thì nói rõ vì sao', () => {
    expect(unsupportedReason('tháng này cho Minh vay bao nhiêu', cats)).toContain('vay nợ');
    expect(unsupportedReason('Năm 2025 chi bao nhiêu', cats)).toContain('các kỳ');
    expect(unsupportedReason('tuần này so với tháng trước', cats)).toContain('cùng loại');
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

// ---------- v0.16 gói H: loại câu hỏi mới, trả lời trên máy ----------

const GOALS = [
  { id: 'g-tet', name: 'Quỹ Tết', archived: false },
  { id: 'g-kc', name: 'Quỹ khẩn cấp', archived: false },
  { id: 'g-dl', name: 'Du lịch Đà Lạt', archived: false },
];
const pq = (q: string) => parseQuestion(q, cats, TODAY, GOALS);

describe('Gói H: hiểu câu hỏi loại mới', () => {
  it.each<[string, Query | null]>([
    // Kỳ mới: hôm kia, N ngày qua, năm ngoái.
    ['Hôm kia chi bao nhiêu', { fn: 'total_expense', period: 'day_before_yesterday' }],
    ['hom kia an uong het bao nhieu', { fn: 'total_expense', period: 'day_before_yesterday', categoryId: 'an-uong' }],
    ['7 ngày qua chi bao nhiêu', { fn: 'total_expense', period: 'last_days', days: 7 }],
    ['30 ngay gan day tieu bao nhieu', { fn: 'total_expense', period: 'last_days', days: 30 }],
    ['Chi nhiều nhất vào đâu trong 14 ngày gần đây', { fn: 'top_category', period: 'last_days', days: 14 }],
    ['trung bình mỗi ngày 10 ngày qua', { fn: 'daily_average', period: 'last_days', days: 10 }],
    ['Năm ngoái chi bao nhiêu', { fn: 'total_expense', period: 'last_year' }],
    ['nam truoc cafe het bao nhieu', { fn: 'note_total', period: 'last_year', kind: 'expense', categoryId: 'ca-phe', notes: [{ key: 'cafe', label: 'cafe' }] }],
    ['Khoản lớn nhất năm ngoái', { fn: 'largest_expense', period: 'last_year' }],
    ['năm ngoái lương bao nhiêu', { fn: 'total_income', period: 'last_year', categoryId: 'luong' }],
    // Kỳ vẫn chưa hỗ trợ, hoặc mơ hồ ("3 ngày trước" là một ngày hay ba ngày?).
    ['100 ngày qua chi bao nhiêu', null],
    ['1 ngày qua chi bao nhiêu', null],
    ['3 ngày trước chi bao nhiêu', null],
    ['mấy ngày nay chi bao nhiêu', null],
    ['năm kia chi bao nhiêu', null],
    ['tháng 12 năm ngoái chi bao nhiêu', null],
    // So sánh hai kỳ cùng loại bất kỳ; kỳ liền trước thì giữ câu hỏi cũ (không có against).
    ['tháng 11 so với tháng 9', { fn: 'compare', period: 'month', month: 11, against: { period: 'month', month: 9 } }],
    ['thang 11 so voi thang 9 the nao', { fn: 'compare', period: 'month', month: 11, against: { period: 'month', month: 9 } }],
    ['So với tháng 9', { fn: 'compare', period: 'this_month', against: { period: 'month', month: 9 } }],
    ['Ăn uống tháng này so với tháng 8', { fn: 'compare', period: 'this_month', categoryId: 'an-uong', against: { period: 'month', month: 8 } }],
    ['hôm nay so với hôm kia', { fn: 'compare', period: 'today', against: { period: 'day_before_yesterday' } }],
    ['năm nay so với năm ngoái', { fn: 'compare', period: 'this_year' }],
    ['so với năm ngoái', { fn: 'compare', period: 'this_year' }],
    ['7 ngày qua so với trước đó', { fn: 'compare', period: 'last_days', days: 7 }],
    ['tuần này so với tháng trước', null],
    ['tháng trước so với tháng này', null],
    ['Thu nhập tháng 11 so với tháng 9', null],
    // Hỏi theo ghi chú: đối tượng không phải danh mục.
    ['tháng này nuôi mèo hết bao nhiêu', { fn: 'note_total', period: 'this_month', notes: [{ key: 'nuoi meo', label: 'nuôi mèo' }] }],
    ['Tuần trước cắt tóc hết bao nhiêu tiền', { fn: 'note_total', period: 'last_week', notes: [{ key: 'cat toc', label: 'cắt tóc' }] }],
    ['thang nay ve so het bao nhieu', { fn: 'note_total', period: 'this_month', notes: [{ key: 've so', label: 've so' }] }],
    [
      'năm nay đóng bảo hiểm bao nhiêu',
      { fn: 'note_total', period: 'this_year', notes: [{ key: 'dong bao hiem', label: 'đóng bảo hiểm' }, { key: 'bao hiem', label: 'bảo hiểm', head: true }] },
    ],
    ['Tháng này chi mấy lần', { fn: 'note_total', period: 'this_month', count: true }],
    ['tháng này ăn uống mấy lần', { fn: 'note_total', period: 'this_month', categoryId: 'an-uong', count: true }],
    // Trông giống mà không phải: không hỏi chuyện tiền thì vẫn chưa hiểu.
    ['thời tiết hôm nay', null],
    ['hôm nay trời đẹp không', null],
    ['tôi bao nhiêu tuổi', null],
    ['mấy giờ rồi', null],
    // Ngân sách.
    ['tháng này còn tiêu được bao nhiêu', { fn: 'budget_left', period: 'this_month' }],
    ['con tieu duoc bao nhieu', { fn: 'budget_left', period: 'this_month' }],
    ['Hôm nay còn tiêu được bao nhiêu?', { fn: 'budget_left', period: 'today' }],
    ['hom nay con xai duoc bao nhieu', { fn: 'budget_left', period: 'today' }],
    ['Tháng này còn dư bao nhiêu', { fn: 'budget_left', period: 'this_month' }],
    ['ngân sách tháng này còn bao nhiêu', { fn: 'budget_left', period: 'this_month' }],
    ['ăn uống còn bao nhiêu', { fn: 'budget_left', period: 'this_month', categoryId: 'an-uong' }],
    ['tháng 12 còn tiêu được bao nhiêu', { fn: 'budget_left', period: 'this_month' }],
    ['tuần này còn tiêu được bao nhiêu', null],
    ['tháng trước còn dư bao nhiêu', null],
    // "tiêu được bao nhiêu" không có "còn": hỏi đã tiêu, như trước.
    ['tháng này tiêu được bao nhiêu', { fn: 'total_expense', period: 'this_month' }],
    ['Còn bao nhiêu tiền?', { fn: 'wallet_balance', period: 'today' }],
    // Quỹ.
    ['Quỹ Tết có bao nhiêu', { fn: 'fund_balance', period: 'today', goalId: 'g-tet' }],
    ['quy tet con bao nhieu', { fn: 'fund_balance', period: 'today', goalId: 'g-tet' }],
    ['quỹ du lịch đà lạt được bao nhiêu rồi', { fn: 'fund_balance', period: 'today', goalId: 'g-dl' }],
    ['Tổng các quỹ', { fn: 'fund_balance', period: 'today' }],
    ['các quỹ còn bao nhiêu tiền', { fn: 'fund_balance', period: 'today' }],
    ['quỹ mua xe có bao nhiêu', { fn: 'fund_balance', period: 'today', goalName: 'mua xe' }],
    ['tháng này góp quỹ bao nhiêu', null],
    ['quý này chi bao nhiêu', null],
    ['quy nay chi bao nhieu', null],
    // Vay nợ: số còn lại hiện tại, không theo kỳ, không theo một người.
    ['Ai đang nợ tôi?', { fn: 'debt_balance', period: 'today', direction: 'lent' }],
    ['ai no minh', { fn: 'debt_balance', period: 'today', direction: 'lent' }],
    ['Ai chưa trả tiền mình', { fn: 'debt_balance', period: 'today', direction: 'lent' }],
    ['Tôi đang nợ ai', { fn: 'debt_balance', period: 'today', direction: 'borrowed' }],
    ['toi con no bao nhieu', { fn: 'debt_balance', period: 'today', direction: 'borrowed' }],
    ['Còn nợ bao nhiêu?', { fn: 'debt_balance', period: 'today', direction: 'borrowed' }],
    ['mình đang vay bao nhiêu', { fn: 'debt_balance', period: 'today', direction: 'borrowed' }],
    ['tình hình vay nợ', { fn: 'debt_balance', period: 'today', direction: 'both' }],
    ['Hùng nợ tôi bao nhiêu', null],
    ['nó nợ tôi bao nhiêu', null],
    ['trả nợ ngân hàng tháng này bao nhiêu', null],
    ['tháng này trả nợ bao nhiêu', null],
  ])('"%s"', (q, expected) => {
    expect(pq(q)).toEqual(expected);
  });

  it('danh mục chỉ đoán theo từ khóa: hỏi theo ghi chú (kèm danh mục đoán được để nêu ở bảng số liệu khi không thấy)', () => {
    const u = understandQuestion('tháng này uống trà sữa hết bao nhiêu', cats, TODAY, GOALS);
    expect(u.query).toEqual({
      fn: 'note_total',
      period: 'this_month',
      kind: 'expense',
      categoryId: 'ca-phe',
      notes: [
        { key: 'uong tra sua', label: 'uống trà sữa' },
        { key: 'tra sua', label: 'trà sữa', head: true },
      ],
    });
    expect(pq('Tuần trước sửa xe hết bao nhiêu tiền')).toMatchObject({ fn: 'note_total', notes: [{ key: 'sua xe', label: 'sửa xe' }] });
    expect(pq('tháng này tiền nước bao nhiêu')).toMatchObject({
      fn: 'note_total',
      notes: [
        { key: 'tien nuoc', label: 'tiền nước' },
        { key: 'nuoc', label: 'nước', head: true },
      ],
    });
    // Tên danh mục nói thẳng: không thử ghi chú.
    expect(pq('tháng này ăn uống bao nhiêu')).toEqual({ fn: 'total_expense', period: 'this_month', categoryId: 'an-uong' });
    // Hỏi số lần: luôn trả lời theo ghi chú, không khớp thì đếm theo danh mục đoán được.
    expect(pq('tháng trước đi grab mấy lần')).toEqual({
      fn: 'note_total',
      period: 'last_month',
      count: true,
      categoryId: 'di-lai',
      notes: [
        { key: 'di grab', label: 'đi grab' },
        // Câu có dấu: "grab" được coi là viết đúng dấu khi so ghi chú; bỏ động từ thì phải đứng đầu ghi chú.
        { key: 'grab', label: 'grab', accented: true, head: true },
      ],
    });
    expect(pq('thang truoc di grab may lan')).toMatchObject({ fn: 'note_total', period: 'last_month', count: true, notes: [{ key: 'di grab' }, { key: 'grab' }] });
  });

  it('câu loại mới không gửi AI; câu loại cũ vẫn có thể gửi', () => {
    expect(isLocalQuery(pq('7 ngày qua chi bao nhiêu')!)).toBe(true);
    expect(isLocalQuery(pq('tháng 11 so với tháng 9')!)).toBe(true);
    expect(isLocalQuery(pq('Ai đang nợ tôi?')!)).toBe(true);
    expect(isLocalQuery(pq('tháng này nuôi mèo hết bao nhiêu')!)).toBe(true);
    expect(isLocalQuery(pq('tháng này ăn uống bao nhiêu')!)).toBe(false);
    expect(isLocalQuery(pq('so với tháng trước')!)).toBe(false);
  });

  it('câu chưa trả lời được thì nói rõ vì sao', () => {
    expect(unsupportedReason('tuần này so với tháng trước', cats, TODAY)).toContain('cùng loại');
    expect(unsupportedReason('tháng trước so với tháng này', cats, TODAY)).toContain('cùng loại');
    expect(unsupportedReason('100 ngày qua chi bao nhiêu', cats, TODAY)).toContain('2 đến 90');
    expect(unsupportedReason('3 ngày trước chi bao nhiêu', cats, TODAY)).toContain('các kỳ');
    expect(unsupportedReason('quý này chi bao nhiêu', cats, TODAY)).toContain('các kỳ');
    expect(unsupportedReason('quy nay chi bao nhieu', cats, TODAY)).toContain('các kỳ');
    expect(unsupportedReason('tuần này còn tiêu được bao nhiêu', cats, TODAY)).toContain('tháng này và hôm nay');
    expect(unsupportedReason('tháng trước còn dư bao nhiêu', cats, TODAY)).toContain('tháng này và hôm nay');
    expect(unsupportedReason('trả nợ ngân hàng tháng này bao nhiêu', cats, TODAY)).toContain('Ai đang nợ tôi');
    expect(unsupportedReason('Hùng nợ tôi bao nhiêu', cats, TODAY)).toContain('vay nợ');
    expect(unsupportedReason('tháng này góp quỹ bao nhiêu', cats, TODAY)).toContain('góp quỹ');
    expect(unsupportedReason('7 ngày qua chi bao nhiêu', cats, TODAY)).toBeNull();
  });
});

describe('Gói H: hàm chạy trên máy, câu trả lời có số', () => {
  const H = [
    tx({ amount: 45_000, date: '2026-12-10', categoryId: 'an-uong', note: 'phở' }),
    tx({ amount: 120_000, date: '2026-12-08', categoryId: 'an-uong', note: 'đi chợ' }),
    tx({ amount: 35_000, date: '2026-12-03', categoryId: 'ca-phe', note: 'trà sữa' }),
    tx({ amount: 45_000, date: '2026-12-07', categoryId: 'ca-phe', note: 'Trà sữa Phúc Long' }),
    tx({ amount: 30_000, date: '2026-12-09', categoryId: 'ca-phe', note: 'cà phê' }),
    tx({ amount: 10_000, date: '2026-12-09', kind: 'refund', categoryId: 'ca-phe', note: 'trà sữa' }),
    tx({ amount: 15_000_000, date: '2026-12-05', kind: 'income', categoryId: 'luong' }),
    tx({ amount: 500_000, date: '2026-12-04', kind: 'income', categoryId: 'thu-nhap-phu', note: 'bán đồ cũ' }),
    tx({ amount: 52_000, date: '2026-11-12', categoryId: 'di-lai', note: 'grab đi làm' }),
    tx({ amount: 48_000, date: '2026-11-20', categoryId: 'di-lai', note: 'GrabBike' }),
    tx({ amount: 60_000, date: '2026-11-25', categoryId: 'di-lai', note: 'xăng' }),
    tx({ amount: 400_000, date: '2026-11-03', categoryId: 'an-uong' }),
    tx({ amount: 700_000, date: '2026-09-15', categoryId: 'an-uong' }),
    tx({ amount: 200_000, date: '2026-09-05', categoryId: 'mua-sam' }),
    tx({ amount: 250_000, date: '2025-12-15', categoryId: 'an-uong' }),
    tx({ amount: 1_000_000, date: '2025-03-02', categoryId: 'hoa-don' }),
  ];
  const ctx = { txs: H, categories: cats, today: TODAY };
  const ask = (q: string, extra: Partial<Parameters<typeof runQuery>[1]> = {}) => runQuery(pq(q)!, { ...ctx, ...extra });

  it('kỳ mới: hôm kia, 7 ngày qua (gồm hôm nay), năm ngoái', () => {
    expect(ask('Hôm kia chi bao nhiêu').headline).toBe('Hôm kia chi 120.000 ₫.');
    // 4–10/12: 45 + 120 + 45 + 30 − 10 hoàn tiền
    expect(ask('7 ngày qua chi bao nhiêu')).toMatchObject({ headline: '7 ngày qua chi 230.000 ₫.', period: { from: '2026-12-04', to: '2026-12-10' } });
    expect(ask('Năm ngoái chi bao nhiêu').headline).toBe('Năm 2025 chi 1.250.000 ₫.');
    expect(ask('7 ngày qua so với trước đó').headline).toBe('7 ngày qua chi 230.000 ₫, 7 ngày trước đó 35.000 ₫: nhiều hơn 195.000 ₫ (557%).');
  });

  it('so hai kỳ bất kỳ; kỳ đang chạy so cùng số ngày của kỳ kia', () => {
    expect(ask('tháng 11 so với tháng 9').headline).toBe('Tháng 11 chi 560.000 ₫, tháng 9 900.000 ₫: ít hơn 340.000 ₫ (38%).');
    const r = ask('So với tháng 9');
    expect(r.headline).toBe('Tháng này chi 265.000 ₫, cùng kỳ tháng 9 200.000 ₫: nhiều hơn 65.000 ₫ (33%).');
    expect(r.rows).toContainEqual({ label: 'Cả tháng 9', value: '900.000 ₫' });
  });

  it('theo ghi chú: tổng và số khoản, nêu cụm đã khớp; hoàn tiền chỉ nêu', () => {
    const q = understandQuestion('tháng này uống trà sữa hết bao nhiêu', cats, TODAY).query!;
    expect(q).toMatchObject({ fn: 'note_total', period: 'this_month', kind: 'expense' });
    const r = runQuery(q, ctx);
    expect(r.headline).toBe('Tháng này chi 80.000 ₫ cho 2 khoản có ghi chú "trà sữa" (tính đến hôm nay).');
    expect(r.big).toBe(80_000);
    expect(r.rows).toContainEqual({ label: 'Hoàn tiền (chưa trừ ở trên)', value: '10.000 ₫' });
    // Không có ghi chú nào khớp: nói không thấy, không trả lời bằng tổng của danh mục đoán được (tổng đó chỉ ở bảng số liệu).
    const water = runQuery(understandQuestion('tháng này tiền nước bao nhiêu', cats, TODAY).query!, ctx);
    expect(water.headline).toBe('Tháng này không thấy khoản chi nào có ghi chú "nước".');
    expect(water.big).toBeNull();
    expect(water.rows.map((r) => r.label)).toContain('Chi cho Hóa đơn & Nhà ở tháng này');
  });

  it('hỏi số lần: theo ghi chú ("grab" khớp cả "GrabBike"), không thấy thì nói rõ rồi đếm theo danh mục', () => {
    expect(ask('tháng trước đi grab mấy lần').headline).toBe('Tháng trước có 2 khoản chi có ghi chú "grab", tổng 100.000 ₫.');
    const r = runQuery({ fn: 'note_total', period: 'last_month', count: true, categoryId: 'di-lai', notes: [{ key: 'xe om', label: 'xe ôm' }] }, ctx);
    // Không thấy ghi chú: nói không thấy, không đếm cả danh mục; danh mục chỉ nêu ở bảng số liệu.
    expect(r.headline).toBe('Tháng trước không thấy khoản nào có ghi chú "xe ôm".');
    expect(r.big).toBeNull();
    expect(r.rows).toContainEqual({ label: 'Chi cho Đi lại tháng trước', value: '160.000 ₫' });
    expect(ask('Tháng này chi mấy lần').headline).toBe('Tháng này có 5 khoản chi, tổng 275.000 ₫ (tính đến hôm nay).');
    expect(ask('tháng này ăn uống mấy lần').headline).toBe('Tháng này có 2 khoản chi cho Ăn uống, tổng 165.000 ₫ (tính đến hôm nay).');
  });

  it('không khoản nào khớp: nói không thấy, không có số lớn, nêu đã xem bao nhiêu khoản', () => {
    const r = ask('tháng này nuôi mèo hết bao nhiêu');
    expect(r.headline).toBe('Tháng này không thấy khoản nào có ghi chú "nuôi mèo".');
    expect(r.big).toBeNull();
    expect(r.rows).toEqual([{ label: 'Đã xem các khoản thu, chi tháng này', value: '7 khoản' }]);
  });

  it('không nói chi hay thu: không có khoản chi khớp thì tìm khoản thu', () => {
    expect(ask('tháng này bán đồ cũ được bao nhiêu').headline).toBe('Tháng này thu 500.000 ₫ từ 1 khoản có ghi chú "bán đồ cũ" (tính đến hôm nay).');
  });

  it('ngân sách: còn để tiêu của tháng, của hôm nay, hạn mức danh mục; chưa có kế hoạch thì nói vậy', () => {
    const p = plan({ month: '2026-12', expectedIncome: 10_000_000, savingTarget: 2_000_000, categoryLimits: { 'ca-phe': 150_000 } });
    // Tiền để tiêu 8.000.000; đã chi 275.000 − 10.000 hoàn tiền
    expect(ask('tháng này còn tiêu được bao nhiêu', { plan: p })).toMatchObject({ headline: 'Tháng này còn 7.735.000 ₫ để tiêu theo kế hoạch.', big: 7_735_000 });
    // Hạn mức hôm nay theo số dư đầu ngày: (8.000.000 − 220.000) ÷ 22 ngày → 310k–350k, hôm nay đã tiêu 45k.
    expect(ask('Hôm nay còn tiêu được bao nhiêu?', { plan: p }).headline).toBe('Hôm nay còn tiêu được 260k–300k.');
    expect(ask('cà phê còn bao nhiêu', { plan: p }).headline).toBe('Cà phê/Đồ uống tháng này còn 50.000 ₫ trong hạn mức 150.000 ₫.');
    expect(ask('ăn uống còn bao nhiêu', { plan: p }).headline).toBe('Ăn uống chưa có hạn mức tháng này.');
    const none = ask('tháng này còn tiêu được bao nhiêu', { plan: null });
    expect(none.headline).toBe('Tháng này chưa có kế hoạch chi tiêu, nên chưa tính được còn tiêu được bao nhiêu.');
    expect(none.big).toBeNull();
    const over = ask('tháng này còn tiêu được bao nhiêu', { plan: plan({ month: '2026-12', expectedIncome: 200_000 }) });
    expect(over.headline).toBe('Tháng này đã chi vượt kế hoạch 65.000 ₫.');
  });

  const goals = [
    { id: 'g-tet', name: 'Quỹ Tết', target: 5_000_000, archived: false, createdAt: 1 },
    { id: 'g-kc', name: 'Quỹ khẩn cấp', target: 0, archived: false, createdAt: 2 },
    { id: 'g-dl', name: 'Du lịch Đà Lạt', target: 3_000_000, archived: true, createdAt: 3 },
  ];
  const linked = [
    tx({ amount: 2_000_000, date: '2026-10-01', kind: 'save', goalId: 'g-tet' }),
    tx({ amount: 500_000, date: '2026-11-01', kind: 'save', goalId: 'g-tet' }),
    tx({ amount: 300_000, date: '2026-11-15', kind: 'expense', goalId: 'g-tet' }),
    tx({ amount: 1_000_000, date: '2026-11-01', kind: 'save', goalId: 'g-kc' }),
  ];

  it('quỹ: số dư một quỹ, tổng các quỹ đang dùng; tên quỹ không có thì nói không thấy', () => {
    const fctx = { txs: linked, goals };
    expect(ask('Quỹ Tết có bao nhiêu', fctx).headline).toBe('Quỹ Tết có 2.200.000 ₫, 44% mục tiêu 5.000.000 ₫.');
    expect(ask('Tổng các quỹ', fctx)).toMatchObject({ headline: '2 quỹ có tổng 3.200.000 ₫.', big: 3_200_000 });
    const miss = ask('quỹ mua xe có bao nhiêu', fctx);
    expect(miss.headline).toBe('Không thấy quỹ nào tên "mua xe".');
    expect(miss.big).toBeNull();
    expect(runQuery({ fn: 'fund_balance', period: 'today' }, { ...ctx, goals: [] }).headline).toBe('Chưa có quỹ nào.');
  });

  const debts = [
    { id: 'd1', person: 'Hùng', direction: 'lent' as const, note: '', createdAt: 1 },
    { id: 'd2', person: 'Lan', direction: 'borrowed' as const, note: '', createdAt: 2 },
    { id: 'd3', person: 'Minh', direction: 'lent' as const, note: '', createdAt: 3, split: true },
    { id: 'd4', person: 'minh', direction: 'borrowed' as const, note: '', createdAt: 4, split: true },
  ];
  const debtTxs = [
    tx({ amount: 500_000, date: '2026-10-01', kind: 'lend', debtId: 'd1' }),
    tx({ amount: 200_000, date: '2026-11-01', kind: 'collect', debtId: 'd1' }),
    tx({ amount: 1_000_000, date: '2026-10-05', kind: 'borrow', debtId: 'd2' }),
    tx({ amount: 400_000, date: '2026-11-05', kind: 'repay', debtId: 'd2' }),
    tx({ amount: 150_000, date: '2026-12-01', kind: 'lend', debtId: 'd3' }),
    tx({ amount: 50_000, date: '2026-12-02', kind: 'borrow', debtId: 'd4' }),
  ];

  it('vay nợ: theo từng người, chia tiền bù trừ theo người; tổng khớp trang Vay nợ; tên người không vào facts', () => {
    const dctx = { txs: debtTxs, debts };
    const lent = ask('Ai đang nợ tôi?', dctx);
    expect(lent.headline).toBe('2 người đang nợ bạn, tổng 400.000 ₫.');
    expect(lent.rows).toEqual([
      { label: 'Hùng', value: '300.000 ₫' },
      { label: 'Minh', value: '100.000 ₫' },
    ]);
    expect(lent.facts).toEqual([]);
    expect(ask('Tôi đang nợ ai', dctx).headline).toBe('Bạn đang nợ 1 người, tổng 600.000 ₫.');
    expect(ask('tình hình vay nợ', dctx).headline).toBe('Người khác đang nợ bạn 400.000 ₫; bạn đang nợ người khác 600.000 ₫.');
    const people = debtsByPerson(debts, debtTxs, TODAY);
    const sum = (f: 'lent' | 'borrowed') => people.reduce((s, p) => s + p[f], 0);
    expect({ lent: sum('lent'), borrowed: sum('borrowed') }).toEqual(debtNetTotals(debts, debtTxs, TODAY));
    expect(ask('Ai đang nợ tôi?', { txs: [], debts: [] }).headline).toBe('Hiện không ai nợ bạn.');
  });

  it('số dư ví đọc sẵn (ledgerSums) được dùng thay cho tính lại từ giao dịch', () => {
    const r = runQuery({ fn: 'wallet_balance', period: 'today', walletId: 'cash' }, { ...ctx, txs: [], walletBalances: { cash: 1_234_000 } });
    expect(r.headline).toBe('Tiền mặt còn 1.234.000 ₫.');
  });

  it('chỉ đọc các khoảng ngày câu hỏi cần', () => {
    expect(queryNeeds(pq('tháng 11 so với tháng 9')!, TODAY).ranges).toEqual([
      ['2026-11-01', '2026-11-30'],
      ['2026-09-01', '2026-09-30'],
    ]);
    expect(queryNeeds(pq('so với tháng trước')!, TODAY).ranges).toEqual([
      ['2026-12-01', '2026-12-31'],
      ['2026-11-01', '2026-11-30'],
    ]);
    expect(queryNeeds(pq('7 ngày qua chi bao nhiêu')!, TODAY).ranges).toEqual([['2026-12-04', '2026-12-10']]);
    expect(queryNeeds(pq('hôm nay còn tiêu được bao nhiêu')!, TODAY)).toMatchObject({ ranges: [['2026-12-01', '2026-12-31']], plan: '2026-12' });
    expect(queryNeeds(pq('tiền mặt còn bao nhiêu')!, TODAY)).toMatchObject({ ranges: [], wallets: true });
    expect(queryNeeds(pq('Tổng các quỹ')!, TODAY)).toMatchObject({ ranges: [], goals: true });
    expect(queryNeeds(pq('Ai đang nợ tôi?')!, TODAY)).toMatchObject({ ranges: [], debts: true });
  });
});

// ---------- v0.16 sửa theo bản soát mã (H1–H4) ----------

describe('Gói H sửa lỗi: so ghi chú, "thiếu", kỳ viết bằng chữ, "bữa"', () => {
  const D = '2026-12-06';
  const L = [
    tx({ amount: 1_200_000, date: '2026-12-01', categoryId: 'hoa-don', note: 'Hóa đơn điện' }),
    tx({ amount: 300_000, date: '2026-12-02', categoryId: 'hoa-don', note: 'hóa đơn nước' }),
    tx({ amount: 250_000, date: '2026-12-02', categoryId: 'hoa-don', note: 'tiền điện thoại' }),
    tx({ amount: 900_000, date: '2026-12-03', categoryId: 'hoa-don', note: 'tiền điện' }),
    tx({ amount: 80_000, date: '2026-12-03', categoryId: 'an-uong', note: 'ăn sáng lần 2' }),
    tx({ amount: 2_000_000, date: '2026-12-03', categoryId: 'hoa-don', note: 'trả góp lần 3' }),
    tx({ amount: 120_000, date: '2026-12-04', categoryId: 'ca-phe', note: 'cafe với Sơn' }),
    tx({ amount: 450_000, date: '2026-12-04', categoryId: 'an-uong', note: 'hải sản' }),
    tx({ amount: 60_000, date: '2026-12-04', categoryId: 'suc-khoe', note: 'thuốc cảm' }),
    tx({ amount: 50_000, date: '2026-12-05', categoryId: 'ca-phe', note: 'tra sua với Lan' }),
    tx({ amount: 45_000, date: '2026-12-05', categoryId: 'ca-phe', note: 'trà sữa' }),
    tx({ amount: 70_000, date: '2026-12-05', categoryId: 'an-uong', note: 'đi chợ' }),
    tx({ amount: 500_000, date: '2026-12-05', categoryId: 'hieu-hi', note: 'quà cho mẹ' }),
    tx({ amount: 200_000, date: '2026-12-05', categoryId: 'an-uong', note: 'ship nhanh' }),
    tx({ amount: 35_000, date: '2026-12-06', categoryId: 'di-lai', note: 'GrabBike' }),
    tx({ amount: 99_000, date: '2026-12-06', categoryId: 'an-uong', note: 'grabfood' }),
    tx({ amount: 99_000, date: '2026-11-25', categoryId: 'an-uong', note: 'ăn với chị Hai' }),
    tx({ amount: 150_000, date: '2026-12-02', categoryId: 'an-uong', note: 'kèm rau' }),
    tx({ amount: 310_000, date: '2026-12-02', categoryId: 'mua-sam', note: 'sơn móng' }),
  ];
  const goals = [
    { id: 'g1', name: 'Quỹ Tết', target: 10_000_000, archived: false, createdAt: 0 },
    { id: 'g2', name: 'Quỹ khẩn cấp', target: 0, archived: false, createdAt: 1 },
  ];
  const debts = [{ id: 'd1', person: 'Lan', direction: 'borrowed' as const, note: '', createdAt: 0 }];
  const all = [
    ...L,
    tx({ amount: 3_000_000, date: '2026-11-01', kind: 'borrow', debtId: 'd1' }),
    tx({ amount: 4_000_000, date: '2026-11-01', kind: 'save', goalId: 'g1' }),
    tx({ amount: 1_000_000, date: '2026-11-01', kind: 'save', goalId: 'g2' }),
  ];
  const u = (q: string) => understandQuestion(q, cats, D, goals);
  /** Như trang Hỏi Orbit (không có AI). */
  const answer = (q: string, txs: typeof all = all) => {
    const x = u(q);
    if (!x.query) return null;
    return askOnDevice(x, { txs, categories: cats, today: D, goals, debts }).answer ?? null;
  };
  const line = (q: string, txs?: typeof all) => answer(q, txs)?.headline ?? null;

  describe('H1 so ghi chú theo từng từ', () => {
    it('câu có dấu: từ ghi chú có dấu phải trùng cả dấu', () => {
      // Không thấy "hoa" (chỉ có "hóa đơn"): nói không thấy, không trả lời bằng tổng của Mua sắm.
      expect(line('Tháng này mua hoa hết bao nhiêu?')).toBe('Tháng này không thấy khoản chi nào có ghi chú "hoa".');
      expect(line('Tháng này chi cho Lan bao nhiêu')).toBe('Tháng này chi 50.000 ₫ cho 1 khoản có ghi chú "lan" (tính đến hôm nay).');
      expect(line('Tháng này mua son hết bao nhiêu?')).toBe('Tháng này không thấy khoản chi nào có ghi chú "son".');
      expect(line('Tháng này kem hết bao nhiêu')).toBe('Tháng này không thấy khoản nào có ghi chú "kem".');
      expect(line('Tháng này cam hết bao nhiêu')).toBe('Tháng này không thấy khoản nào có ghi chú "cam".');
      expect(line('Tháng này Sơn bao nhiêu')).toBe('Tháng này chi 430.000 ₫ cho 2 khoản có ghi chú "sơn" (tính đến hôm nay).');
    });

    it('bỏ luật tiền tố, chỉ giữ chỗ nối kiểu "GrabBike"', () => {
      expect(line('Tháng này mua nhẫn hết bao nhiêu')).toBe('Tháng này không thấy khoản chi nào có ghi chú "nhẫn".');
      expect(line('Tháng này đi grab mấy lần?')).toBe('Tháng này có 1 khoản chi có ghi chú "grab", tổng 35.000 ₫ (tính đến hôm nay).');
    });

    it('ghi chú gõ không dấu vẫn khớp câu có dấu; câu không dấu so bỏ dấu', () => {
      expect(line('Tháng này trà sữa hết bao nhiêu?')).toBe('Tháng này chi 95.000 ₫ cho 2 khoản có ghi chú "trà sữa" (tính đến hôm nay).');
      expect(line('thang nay tra sua het bao nhieu')).toBe('Tháng này chi 95.000 ₫ cho 2 khoản có ghi chú "tra sua" (tính đến hôm nay).');
    });

    it('ghi chú gõ không dấu là cùng chữ: câu có dấu vẫn cộng, không đổi sang tổng của danh mục', () => {
      const onlyPlain = all.filter((t) => t.note !== 'trà sữa');
      expect(u('Tháng này trà sữa hết bao nhiêu?').query).toMatchObject({ fn: 'note_total', categoryId: 'ca-phe' });
      expect(line('Tháng này trà sữa hết bao nhiêu?', onlyPlain)).toMatch(/^Tháng này chi [\d.]+ ₫ cho 1 khoản có ghi chú "trà sữa"/);
    });
  });

  describe('H2 "thiếu" không phải lúc nào cũng là nợ', () => {
    it('câu có "quỹ" xét quỹ trước; còn thiếu so với mục tiêu', () => {
      expect(u('Quỹ Tết mình còn thiếu bao nhiêu?').query).toEqual({ fn: 'fund_balance', period: 'today', goalId: 'g1', shortfall: true });
      expect(line('Quỹ Tết mình còn thiếu bao nhiêu?')).toBe('Quỹ Tết còn thiếu 6.000.000 ₫ để đạt mục tiêu 10.000.000 ₫.');
      expect(line('Quỹ Tết còn thiếu bao nhiêu?')).toBe('Quỹ Tết còn thiếu 6.000.000 ₫ để đạt mục tiêu 10.000.000 ₫.');
      expect(line('Quỹ khẩn cấp còn thiếu bao nhiêu')).toBe('Quỹ khẩn cấp chưa đặt mục tiêu; hiện có 1.000.000 ₫.');
      expect(line('quỹ mua xe còn thiếu bao nhiêu')).toBe('Không thấy quỹ nào tên "mua xe".');
    });

    it('"thiếu … bao nhiêu" không nêu quỹ thì chưa hiểu; "thiếu ai" vẫn là nợ', () => {
      expect(u('Mình thiếu bao nhiêu tiền nữa để mua xe?')).toEqual({ query: null, unsupported: null });
      expect(u('Tôi còn thiếu ai tiền không').query).toEqual({ fn: 'debt_balance', period: 'today', direction: 'borrowed' });
      expect(u('mình thiếu ai không').query).toEqual({ fn: 'debt_balance', period: 'today', direction: 'borrowed' });
      expect(u('Tôi còn nợ bao nhiêu?').query).toEqual({ fn: 'debt_balance', period: 'today', direction: 'borrowed' });
    });
  });

  describe('H3 kỳ viết bằng chữ', () => {
    it.each<[string, Query]>([
      ['Hai ngày nay chi bao nhiêu', { fn: 'total_expense', period: 'last_days', days: 2 }],
      ['ba ngay qua an uong het bao nhieu', { fn: 'total_expense', period: 'last_days', days: 3, categoryId: 'an-uong' }],
      ['Mười ngày qua chi bao nhiêu', { fn: 'total_expense', period: 'last_days', days: 10 }],
      ['Bảy ngày gần đây chi bao nhiêu', { fn: 'total_expense', period: 'last_days', days: 7 }],
    ])('"%s"', (q, expected) => {
      expect(u(q).query).toEqual(expected);
    });

    it.each([
      'Hai tuần qua chi bao nhiêu',
      'Một tuần qua chi bao nhiêu',
      'Nửa tháng qua chi bao nhiêu',
      'Thứ 7 tuần trước chi bao nhiêu',
      'Mấy tuần qua chi bao nhiêu',
      'Vài ngày qua chi bao nhiêu',
      'Một ngày qua chi bao nhiêu',
      'thu 7 tuan truoc chi bao nhieu',
      'Chủ nhật tuần này ăn uống hết bao nhiêu',
      'Hai ngày trước chi bao nhiêu',
    ])('"%s": kỳ chưa hỗ trợ, nói rõ các kỳ dùng được', (q) => {
      const x = u(q);
      expect(x.query).toBeNull();
      expect(x.unsupported).toContain('các kỳ');
    });

    it('còn chữ chỉ thời gian hay số đếm thì không tìm ghi chú', () => {
      // "chị Hai" là tên, không phải số đếm: vẫn tìm ghi chú.
      expect(line('Tháng trước ăn với chị Hai hết bao nhiêu')).toBe('Tháng trước chi 99.000 ₫ cho 1 khoản có ghi chú "ăn với chị hai".');
      expect(u('Tháng này đồ Tết hết bao nhiêu').query).toBeNull();
      expect(u('Tháng này chi mấy lần trong tuần').query).toBeNull();
      expect(u('Thứ bảy chi bao nhiêu').query).toBeNull();
      expect(u('Tháng này mua 2 cái áo hết bao nhiêu').query?.fn).not.toBe('note_total');
    });
  });

  it('H4 "mấy bữa" như "mấy lần"', () => {
    expect(u('Tháng này ăn hải sản mấy bữa').query).toMatchObject({ fn: 'note_total', count: true, notes: [{ key: 'an hai san' }, { key: 'hai san' }] });
    expect(line('Tháng này ăn hải sản mấy bữa')).toBe('Tháng này có 1 khoản chi có ghi chú "hải sản", tổng 450.000 ₫ (tính đến hôm nay).');
  });
});

// ---------- H5: sinh câu hỏi từ khuôn, kiểm câu trả lời theo ghi chú bằng một cách tính riêng ----------

describe('H5 câu hỏi sinh từ khuôn: câu trả lời theo ghi chú cộng đúng các khoản có cụm đó', () => {
  const D = '2026-12-06'; // Chủ nhật; tuần này 30/11–6/12
  const notes: [string, number, string, string?, Transaction['kind']?][] = [
    ['2026-12-01', 1_200_000, 'hoa-don', 'Hóa đơn điện'],
    ['2026-12-02', 300_000, 'hoa-don', 'hóa đơn nước'],
    ['2026-12-03', 900_000, 'hoa-don', 'tiền điện'],
    ['2026-11-04', 850_000, 'hoa-don', 'tien dien thang 10'],
    ['2026-12-04', 120_000, 'ca-phe', 'cafe với Sơn'],
    ['2026-12-02', 310_000, 'mua-sam', 'sơn móng'],
    ['2026-12-05', 90_000, 'mua-sam', 'son môi'],
    ['2026-12-04', 450_000, 'an-uong', 'hải sản'],
    ['2026-11-27', 380_000, 'an-uong', 'hai san Vung Tau'],
    ['2026-12-05', 50_000, 'ca-phe', 'tra sua với Lan'],
    ['2026-12-06', 45_000, 'ca-phe', 'trà sữa'],
    ['2026-11-24', 55_000, 'ca-phe', 'Trà Sữa Phúc Long'],
    ['2026-12-06', 35_000, 'di-lai', 'GrabBike'],
    ['2026-12-06', 99_000, 'an-uong', 'grabfood'],
    ['2026-11-30', 60_000, 'di-lai', 'Grab đi làm'],
    ['2026-12-02', 150_000, 'an-uong', 'kèm rau'],
    ['2026-12-03', 30_000, 'an-uong', 'kem Tràng Tiền'],
    ['2026-12-04', 60_000, 'suc-khoe', 'thuốc cảm'],
    ['2026-12-05', 40_000, 'an-uong', 'cam vắt'],
    ['2026-12-05', 200_000, 'an-uong', 'ship nhanh'],
    ['2026-10-10', 5_000_000, 'mua-sam', 'nhẫn cưới'],
    ['2026-12-01', 250_000, 'hieu-hi', 'hoa tặng mẹ'],
    ['2026-12-06', 20_000, 'ca-phe', 'trà sữa', 'refund'],
    ['2026-12-03', 2_000_000, 'thu-nhap-phu', 'bán hải sản', 'income'],
    ['2026-11-25', 99_000, 'an-uong', 'ăn với chị Hai'],
    ['2026-12-05', 70_000, 'an-uong', 'cá kho'],
    ['2026-12-01', 65_000, 'an-uong', 'dau an'],
    ['2026-11-29', 120_000, 'mua-sam', 'ô dù'],
    ['2026-12-05', 300_000, 'thu-nhap-phu', 'Lan trả tiền ship', 'income'],
  ];
  const T = notes.map(([date, amount, categoryId, note, kind]) => tx({ date, amount, categoryId, note: note ?? '', kind: kind ?? 'expense' }));
  const goals = [{ id: 'g1', name: 'Quỹ Tết', target: 10_000_000, archived: false, createdAt: 0 }];
  const debts = [{ id: 'd1', person: 'Lan', direction: 'borrowed' as const, note: '', createdAt: 0 }];
  const all = [...T, tx({ amount: 3_000_000, date: '2026-11-01', kind: 'borrow', debtId: 'd1' }), tx({ amount: 4_000_000, date: '2026-11-01', kind: 'save', goalId: 'g1' })];

  // Cách so riêng của test, viết thẳng từ quyết định H1.
  const strip = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase();
  const marked = (s: string) => strip(s) !== s.normalize('NFC').toLowerCase();
  const sameWord = (t: string, q: string, accented: boolean): 'exact' | 'plain' | null =>
    t === q ? 'exact' : (!accented || !marked(t)) && strip(t) === strip(q) ? 'plain' : null;
  const oracle = (note: string, phrase: string, accented: boolean) => {
    const raw = note.normalize('NFC').match(/[\p{L}\p{N}]+/gu) ?? [];
    const ph = phrase.normalize('NFC').toLowerCase().split(' ');
    let best: 'exact' | 'plain' | null = null;
    for (let i = 0; i + ph.length <= raw.length; i++) {
      let all: 'exact' | 'plain' | null = 'exact';
      ph.forEach((q, j) => {
        const w = raw[i + j]!;
        let m = sameWord(w.toLowerCase(), q, accented);
        if (!m && j === ph.length - 1 && q.length >= 3 && w.length > q.length && w[q.length] === w[q.length]!.toUpperCase() && w[q.length] !== w[q.length]!.toLowerCase()) {
          m = sameWord(w.slice(0, q.length).toLowerCase(), q, accented);
        }
        all = !m || !all ? null : m === 'plain' ? 'plain' : all;
      });
      if (all === 'exact') return 'exact';
      best ??= all;
    }
    return best;
  };
  const money = (v: string) => Number(v.replace(/[^\d]/g, ''));
  const row = (a: { rows: { label: string; value: string }[] }, label: string) => a.rows.find((r) => r.label === label)?.value;

  const periods: [string, string, string][] = [
    ['tháng này', 'thang nay', 'this_month'],
    ['tuần trước', 'tuan truoc', 'last_week'],
    ['tuần này', 'tuan nay', 'this_week'],
    ['hôm qua', 'hom qua', 'yesterday'],
    ['hôm nay', 'hom nay', 'today'],
    ['7 ngày qua', '7 ngay qua', 'last_days'],
    ['hai ngày nay', 'hai ngay nay', 'last_days'],
    ['tháng trước', 'thang truoc', 'last_month'],
    ['năm nay', 'nam nay', 'this_year'],
  ];
  const objects: [string, string][] = [
    ['ăn uống', 'an uong'],
    ['cà phê', 'ca phe'],
    ['trà sữa', 'tra sua'],
    ['grab', 'grab'],
    ['hải sản', 'hai san'],
    ['tiền điện', 'tien dien'],
    ['Sơn', 'Son'],
    ['hoa', 'hoa'],
    ['kem', 'kem'],
    ['nhẫn', 'nhan'],
    ['son', 'son'],
    ['cam', 'cam'],
    ['cá', 'ca'],
    ['dầu ăn', 'dau an'],
    ['ô', 'o'],
    ['ship', 'ship'],
    ['quỹ Tết', 'quy Tet'],
    ['Lan', 'Lan'],
  ];
  const forms = [
    (p: string, o: string) => `${p} ${o} hết bao nhiêu`,
    (p: string, o: string) => `${p} ${o} mấy lần`,
    (p: string, o: string) => `${o} ${p} bao nhiêu tiền`,
    (p: string, o: string) => `${p} chi cho ${o} bao nhiêu`,
    (p: string, o: string) => `${p} ${o} được bao nhiêu`,
    (p: string, o: string) => `${p} có bao nhiêu khoản ${o}`,
  ];
  const plainForms = [
    (p: string, o: string) => `${p} ${o} het bao nhieu`,
    (p: string, o: string) => `${p} ${o} may lan`,
    (p: string, o: string) => `${o} ${p} bao nhieu tien`,
    (p: string, o: string) => `${p} chi cho ${o} bao nhieu`,
    (p: string, o: string) => `${p} ${o} duoc bao nhieu`,
    (p: string, o: string) => `${p} co bao nhieu khoan ${o}`,
  ];
  const cases: { q: string; period: string }[] = [];
  for (const [pm, pp, key] of periods)
    for (const [om, op] of objects) {
      for (const f of forms) cases.push({ q: f(pm, om), period: key });
      for (const f of plainForms) cases.push({ q: f(pp, op), period: key });
    }

  it(`${cases.length} câu: kỳ đúng, theo ghi chú thì nêu cụm và số khoản, cộng đúng các khoản có cụm`, () => {
    expect(cases.length).toBeGreaterThanOrEqual(150);
    const problems: string[] = [];
    let byNote = 0;
    for (const { q, period } of cases) {
      const x = understandQuestion(q, cats, D, goals);
      if (!x.query) continue;
      const query = x.query;
      const a = runQuery(query, { txs: all, categories: cats, today: D, goals, debts });
      const bad = (why: string) => problems.push(`${q} → ${a.headline} (${why})`);
      const totals = ['total_expense', 'total_income', 'note_total'].includes(query.fn);
      if (totals && a.period.key !== period) bad(`kỳ ${a.period.key}`);
      // Mọi câu đều nêu một đối tượng: trả lời bằng tổng hay số khoản của mọi khoản là bỏ qua đối tượng.
      // Trừ hai câu không dấu đọc được theo nghĩa khác: "nhan duoc" là "nhận được", "ca tháng này" là "cả tháng này".
      const otherReading = / nhan duoc /.test(` ${q} `) || /^ca /.test(q);
      if (totals && !query.categoryId && !query.notes?.length && !otherReading) bad('bỏ qua đối tượng');
      const inPeriod = all.filter((t) => t.date >= a.period.from && t.date <= a.period.to);
      if (query.fn === 'total_expense' && query.categoryId) {
        const v = inPeriod.reduce((s, t) => s + (t.categoryId !== query.categoryId ? 0 : t.kind === 'expense' ? t.amount : t.kind === 'refund' ? -t.amount : 0), 0);
        if (a.big !== Math.max(0, v)) bad(`tổng danh mục phải là ${v}`);
      }
      if (query.fn !== 'note_total') continue;
      const phrase = row(a, 'Ghi chú có')?.replace(/"/g, '');
      if (phrase !== undefined) {
        byNote++;
        const income = !!row(a, 'Tổng thu');
        const accented = marked(q);
        if (!strip(q).includes(strip(phrase))) bad('cụm không có trong câu hỏi');
        if (!a.headline.includes(`"${phrase}"`) || !/\d+ khoản/.test(a.headline)) bad('không nêu cụm hay số khoản');
        // Cụm có được sau khi bỏ động từ chỉ được đứng sau số, từ đếm, động từ, buổi ("2 ly trà sữa", "đi grab").
        const head = query.notes?.find((n) => n.label === phrase)?.head;
        const lead = new Set(['ly', 'coc', 'to', 'bat', 'dia', 'chai', 'lon', 'hop', 'goi', 'phan', 'suat', 'cai', 'chiec', 've', 'kg', 'tui', 'bich', 'qua', 'trai', 'bo', 'doi', 'uong', 'an', 'di', 'mua', 'nap', 'dong', 'goi', 'dat', 'do', 'tien', 'sang', 'trua', 'chieu', 'toi', 'dem']);
        const atHead = (note: string) => {
          const words = note.normalize('NFC').match(/[\p{L}\p{N}]+/gu) ?? [];
          const first = strip(phrase).split(' ')[0]!;
          const i = words.findIndex((w, k) => strip(w) === first && words.slice(0, k).every((p) => lead.has(strip(p)) || /^\d+$/.test(p)));
          return i >= 0 && oracle(words.slice(i).join(' '), phrase, accented) !== null;
        };
        const hits = inPeriod
          .filter((t) => t.kind === (income ? 'income' : 'expense'))
          .map((t) => [t, head && !atHead(t.note) ? null : oracle(t.note, phrase, accented)] as const);
        const items = hits.filter(([, m]) => m).map(([t]) => t);
        const sum = items.reduce((s, t) => s + t.amount, 0);
        if (money(row(a, income ? 'Tổng thu' : 'Tổng chi')!) !== sum) bad(`tổng phải là ${sum}`);
        if (row(a, 'Số khoản') !== `${items.length} khoản`) bad(`số khoản phải là ${items.length}`);
      } else if (a.big !== null) {
        // Đếm theo danh mục (hoặc mọi khoản chi).
        const items = inPeriod.filter((t) => t.kind === 'expense' && (!query.categoryId || t.categoryId === query.categoryId));
        if (money(row(a, 'Tổng chi')!) !== items.reduce((s, t) => s + t.amount, 0) || row(a, 'Số khoản') !== `${items.length} khoản`) bad('đếm theo danh mục sai');
        if (query.notes?.length) bad('đã tìm ghi chú mà không thấy thì không được trả lời bằng số');
      }
    }
    expect(problems).toEqual([]);
    expect(byNote).toBeGreaterThan(50);
  });
});

describe('v0.16.3: không trả lời một câu khác câu đã hỏi', () => {
  const D = '2026-12-05';
  const L = [
    tx({ amount: 400_000, date: '2026-12-03', categoryId: 'mua-sam', note: 'sữa cho con' }),
    tx({ amount: 1_500_000, date: '2026-12-03', categoryId: 'mua-sam', note: 'áo khoác' }),
    tx({ amount: 2_000_000, date: '2026-12-02', categoryId: 'hoc-tap', note: 'học phí con' }),
    tx({ amount: 120_000, date: '2026-12-04', categoryId: 'hoa-don', note: 'hóa đơn nước' }),
    tx({ amount: 45_000, date: '2026-12-04', categoryId: 'ca-phe', note: 'trà sữa' }),
    tx({ amount: 29_000, date: '2026-12-04', categoryId: 'ca-phe', note: 'cafe' }),
    tx({ amount: 25_000, date: '2026-12-05', categoryId: 'ca-phe', note: 'cafe sữa đá' }),
    tx({ amount: 35_000, date: '2026-12-05', categoryId: 'an-uong', note: 'cơm trưa' }),
    tx({ amount: 900_000, date: '2026-11-08', categoryId: 'an-uong', note: 'lẩu' }),
    tx({ amount: 300_000, date: '2026-10-08', categoryId: 'an-uong', note: 'lẩu' }),
  ];
  const limits = plan({ month: '2026-12', expectedIncome: 20_000_000, categoryLimits: { 'mua-sam': 3_000_000, 'hoc-tap': 2_500_000, 'ca-phe': 80_000 } });
  const u = (q: string) => understandQuestion(q, cats, D);
  const say = (q: string) => askOnDevice(u(q), { txs: L, categories: cats, today: D, plan: limits });

  it('"con" (đứa con) không phải "còn": không trả lời bằng hạn mức hay kế hoạch', () => {
    expect(say('tháng này mua sữa cho con bao nhiêu').text).toBe('Tháng này chi 400.000 ₫ cho 1 khoản có ghi chú "sữa cho con" (tính đến hôm nay).');
    expect(u('tiền học của con bao nhiêu').query).toEqual({ fn: 'total_expense', period: 'this_month', categoryId: 'hoc-tap' });
    expect(u('tháng này chi cho con bao nhiêu').query).toMatchObject({ fn: 'note_total', notes: [{ key: 'con' }] });
    expect(say('tháng này chi cho con bao nhiêu').text).toBe('Tháng này chi 2.400.000 ₫ cho 2 khoản có ghi chú "con" (tính đến hôm nay).');
    expect(u('thang nay mua sua cho con bao nhieu').query?.fn).toBe('note_total');
    expect(u('tien hoc cua con bao nhieu').query?.fn).not.toBe('budget_left');
    // "còn" thật vẫn là câu hỏi hạn mức.
    expect(u('mua sắm còn bao nhiêu').query).toEqual({ fn: 'budget_left', period: 'this_month', categoryId: 'mua-sam' });
    expect(u('mua sam con bao nhieu').query).toEqual({ fn: 'budget_left', period: 'this_month', categoryId: 'mua-sam' });
    expect(u('giải trí còn được bao nhiêu').query).toEqual({ fn: 'budget_left', period: 'this_month', categoryId: 'giai-tri' });
  });

  it('danh mục đoán theo từ khóa mà không thấy ghi chú: nói không thấy, không đưa tổng của cả danh mục', () => {
    const r = say('tháng này mua hoa bao nhiêu');
    expect(r.text).toBe('Tháng này không thấy khoản chi nào có ghi chú "hoa".');
    expect(r.answer?.big).toBeNull();
    expect(r.answer?.rows).toContainEqual({ label: 'Chi cho Mua sắm tháng này', value: '1.900.000 ₫' });
    // Câu không dấu: "hoa" một mình có nhiều cách đọc và khớp "hóa đơn": không đoán, xin gõ có dấu.
    const plain = say('thang nay mua hoa bao nhieu');
    expect(plain.answer).toBeNull();
    expect(plain.text).toContain('chưa biết "hoa" là chữ nào');
    const tea = say('thang nay uong tra bao nhieu');
    expect(tea.answer).toBeNull();
    expect(tea.text).toContain('chưa biết "tra" là chữ nào');
  });

  it('cụm bỏ động từ chỉ khớp ở đầu ghi chú; khớp ở chỗ khác thì xin hỏi đúng chữ, không nói "không thấy"', () => {
    expect(say('tháng này mua sữa bao nhiêu').text).toBe('Tháng này chi 400.000 ₫ cho 1 khoản có ghi chú "sữa" (tính đến hôm nay).');
    expect(say('tháng này tốn bao nhiêu tiền cafe').text).toBe('Tháng này chi 54.000 ₫ cho 2 khoản có ghi chú "cafe" (tính đến hôm nay).');
    const lunch = say('tháng này ăn trưa mấy bữa');
    expect(lunch.answer).toBeNull();
    expect(lunch.text).toContain('có 1 khoản có chữ "trưa", như "cơm trưa"');
  });

  it('ngày, tháng chi nhiều nhất; hai danh mục; có vượt hạn mức không; đếm theo "mấy ly"', () => {
    expect(say('tháng này tiêu nhiều nhất vào ngày nào').text).toBe('Tháng này chi nhiều nhất vào ngày 2/12: 2.000.000 ₫ (tính đến hôm nay).');
    expect(u('ngày nào chi ít nhất')).toEqual({ query: null, unsupported: null });
    expect(say('tháng nào tiêu nhiều nhất').text).toBe('Năm 2026, tháng 12 chi nhiều nhất: 4.154.000 ₫ (tính đến hôm nay).');
    expect(say('tháng này chi bao nhiêu cho mua sắm và học tập').text).toBe(
      'Tháng này chi cho Mua sắm 1.900.000 ₫ và Học tập 2.000.000 ₫; cộng 3.900.000 ₫ (tính đến hôm nay).',
    );
    expect(isLocalQuery(u('mua sắm và học tập tháng này hết bao nhiêu').query!)).toBe(true);
    expect(say('mua sắm có vượt ngân sách không').text).toBe('Mua sắm tháng này chưa vượt hạn mức: đã chi 1.900.000 ₫ trong 3.000.000 ₫, còn 1.100.000 ₫.');
    expect(say('cà phê có vượt hạn mức không').text).toBe('Cà phê/Đồ uống tháng này đã vượt hạn mức 19.000 ₫ (đã chi 99.000 ₫, hạn mức 80.000 ₫).');
    expect(say('tháng này cafe mấy ly').text).toBe('Tháng này có 2 khoản chi có ghi chú "cafe", tổng 54.000 ₫ (tính đến hôm nay).');
  });

  it('câu xin lời khuyên, hỏi giá cả, chữ chỉ kỳ chưa đọc được: chưa hiểu, không đoán là tháng này', () => {
    expect(u('tháng này có nên mua xe không').query).toBeNull();
    expect(u('giá vàng hôm nay bao nhiêu').query).toBeNull();
    expect(u('tuầm trước tiêu bao nhiêu').query).toBeNull();
    expect(u('hôm trước tiêu bao nhiêu').query).toBeNull();
    expect(u('ngày 5 tiêu bao nhiêu').query).toBeNull();
    // Chữ viết tắt hay gặp được mở ra.
    expect(u('tuần trc tiêu bao nhiêu').query).toEqual({ fn: 'total_expense', period: 'last_week' });
    expect(u('hnay chi bn').query).toEqual({ fn: 'total_expense', period: 'today' });
    expect(u('thang trc tieu bn').query).toEqual({ fn: 'total_expense', period: 'last_month' });
  });
});
