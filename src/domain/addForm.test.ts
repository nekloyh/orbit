import { describe, expect, it } from 'vitest';
import { type AddAction, type AddForm, addFormReducer, amountOf, defaultWallet, editTabs, formMissing, initialForm, tabOf } from './addForm';
import { NEW_GOAL } from './addSave';
import type { DebtStatus } from './ledgers';
import type { KeypadKey } from './money';
import type { QuickItem } from './quick';
import { tx } from './testing';
import type { FixedItem } from './types';
import { DEFAULT_WALLETS } from './wallets';

const TODAY = '2026-12-06';
const fresh = (o: Partial<Parameters<typeof initialForm>[0]> = {}): AddForm =>
  initialForm({ tab: 'chi', kind: 'expense', date: TODAY, walletId: null, edit: false, ...o });
const run = (s: AddForm, ...actions: AddAction[]) => actions.reduce(addFormReducer, s);
const keys = (...ks: KeypadKey[]): AddAction[] => ks.map((key) => ({ type: 'key', key }));

const BILL: FixedItem = { id: 'dien', name: 'Tiền điện', amount: 600_000, dueDay: 10, categoryId: 'hoa-don' };
const debt = (direction: 'lent' | 'borrowed', remaining: number): DebtStatus => ({
  debt: { id: 'no-minh', person: 'Minh', direction, note: '', createdAt: 1 },
  principal: 500_000,
  paid: 500_000 - remaining,
  remaining,
  overdueDays: null,
});

describe('đợt 6 màn Ghi: nhập số', () => {
  it('gõ số theo quy tắc của bàn phím (35 → 35.000)', () => {
    expect(amountOf(run(fresh(), ...keys('3', '5')))).toBe(35_000);
    expect(amountOf(run(fresh(), ...keys('1', '2', '0', '0', '0')))).toBe(12_000);
  });

  it('số điền sẵn đang được chọn: gõ là thay, không gõ nối (D-54)', () => {
    const s = run(fresh(), { type: 'bill', item: BILL, month: '2026-12' });
    expect(amountOf(s)).toBe(600_000);
    expect(s.entry.fresh).toBe(true);
    const typed = run(s, ...keys('4', '5'));
    expect(amountOf(typed)).toBe(45_000);
    expect(typed.entry.fresh).toBe(false);
  });

  it('"Hay là 2.500 ₫?": đổi cách hiểu rồi đổi lại được', () => {
    const s = run(fresh(), ...keys('2', '5', '0', '0'));
    expect(amountOf(s)).toBe(2_500_000);
    const alt = run(s, { type: 'alt' });
    expect(amountOf(alt)).toBe(2_500);
    expect(amountOf(run(alt, { type: 'alt' }))).toBe(2_500_000);
  });

  it('xóa hết số thì bỏ nhãn "AI điền"', () => {
    const item: QuickItem = { amount: 45_000, note: 'phở', kind: 'expense', categoryId: 'an-uong', date: TODAY, unsure: false };
    const s = run(fresh(), { type: 'fill', item, filled: { heard: null, unsure: false, ai: true }, aiNote: null, today: TODAY });
    expect(s.filled).not.toBeNull();
    expect(run(s, ...keys('back')).filled).toBeNull();
  });
});

describe('đợt 6 màn Ghi: đổi loại khoản', () => {
  it('Chi ↔ Chi từ quỹ giữ danh mục đã chọn; sang Thu thì bỏ danh mục tự chọn và nhãn AI', () => {
    const picked = run(fresh(), { type: 'category', id: 'an-uong' });
    const goal = run(picked, { type: 'tab', tab: 'quy', goal: 'quy-tet' }, { type: 'goalMode', mode: 'expense', goal: 'quy-tet' });
    expect(goal).toMatchObject({ kind: 'expense', picked: true, categoryId: 'an-uong', target: 'quy-tet' });
    const income = run(run(fresh(), { type: 'guess', id: 'an-uong', ai: true }), { type: 'tab', tab: 'thu' });
    expect(income).toMatchObject({ kind: 'income', picked: false, aiGuess: null });
  });

  it('mỗi tab chọn sẵn đúng thứ: quỹ đầu tiên, ví đến khác ví đi, chiều vay đang chọn', () => {
    expect(run(fresh(), { type: 'tab', tab: 'quy', goal: 'quy-tet' })).toMatchObject({ kind: 'save', target: 'quy-tet' });
    expect(run(fresh(), { type: 'tab', tab: 'chuyen', to: 'bank' })).toMatchObject({ kind: 'transfer', target: 'bank' });
    const borrow = run(fresh(), { type: 'tab', tab: 'no' }, { type: 'loanDir', dir: 'borrow' }, { type: 'tab', tab: 'chi' }, { type: 'tab', tab: 'no' });
    expect(borrow).toMatchObject({ kind: 'borrow', target: null });
  });

  it('chọn lại tab đang mở không đổi gì; rời Chi bỏ hóa đơn đang trả, rời Thu bỏ thu nhập dự kiến', () => {
    const s = run(fresh(), { type: 'bill', item: BILL, month: '2026-12' });
    expect(run(s, { type: 'tab', tab: 'chi' })).toBe(s);
    expect(run(s, { type: 'tab', tab: 'thu' }).bill).toBeNull();
    const inc = run(fresh({ tab: 'thu', kind: 'income' }), { type: 'income', month: '2026-12', expected: 15_000_000, salary: 'luong' });
    expect(inc).toMatchObject({ incomeFor: '2026-12', categoryId: 'luong', picked: true });
    expect(amountOf(inc)).toBe(15_000_000);
    expect(run(inc, { type: 'kind', kind: 'refund' }).incomeFor).toBeNull();
  });

  it('sửa một khoản chi: tab Quỹ là chi từ quỹ, không thành khoản góp', () => {
    expect(run(fresh({ edit: true }), { type: 'tab', tab: 'quy', goal: 'quy-tet', editKind: 'expense' }).kind).toBe('expense');
    expect(editTabs(tx({ amount: 1, date: TODAY }))).toEqual(['chi', 'thu', 'quy']);
    expect(editTabs(tx({ amount: 1, date: TODAY, kind: 'transfer', toWalletId: 'bank' }))).toEqual(['chuyen']);
    expect(editTabs(tx({ amount: 1, date: TODAY, splitId: 's1' }))).toEqual(['chi']);
    expect(tabOf('refund')).toBe('thu');
    expect(tabOf('collect')).toBe('no');
  });

  it('khoản nợ đang mở: thu hay trả theo chiều, điền số còn lại', () => {
    const s = run(fresh({ tab: 'no', kind: 'lend' }), { type: 'openDebt', debt: debt('lent', 200_000) });
    expect(s).toMatchObject({ kind: 'collect', target: 'no-minh' });
    expect(amountOf(s)).toBe(200_000);
    // Chọn lại "Cho vay" thì bỏ khoản đang mở.
    expect(run(s, { type: 'loanDir', dir: 'lend' })).toMatchObject({ kind: 'lend', target: null });
  });
});

describe('đợt 6 màn Ghi: chọn danh mục', () => {
  it('chưa tự chọn: chọn sẵn danh mục dùng nhiều nhất mỗi khi bộ (loại, danh sách) đổi', () => {
    const s = run(fresh(), { type: 'auto', key: 'k1', first: 'an-uong' });
    expect(s).toMatchObject({ categoryId: 'an-uong', picked: false, autoKey: 'k1' });
    expect(run(s, { type: 'auto', key: 'k2', first: 'ca-phe' }).categoryId).toBe('ca-phe');
  });

  it('đã tự chọn thì không chọn đè; loại không có danh mục cũng không', () => {
    const picked = run(fresh(), { type: 'category', id: 'di-lai' }, { type: 'auto', key: 'k3', first: 'an-uong' });
    expect(picked.categoryId).toBe('di-lai');
    expect(run(fresh({ tab: 'chuyen', kind: 'transfer' }), { type: 'auto', key: 'k', first: 'an-uong' }).categoryId).toBeNull();
  });

  it('đoán từ ghi chú không tính là tự chọn; AI đoán thì có nhãn và bỏ lời giải thích cũ', () => {
    const local = run(fresh(), { type: 'guess', id: 'an-uong', ai: false });
    expect(local).toMatchObject({ categoryId: 'an-uong', picked: false, aiGuess: null });
    const ai = run(fresh(), { type: 'aiNote', note: 'AI lỗi' }, { type: 'guess', id: 'ca-phe', ai: true });
    expect(ai).toMatchObject({ categoryId: 'ca-phe', aiGuess: 'ca-phe', aiNote: null });
    // Sửa ghi chú: nhãn "AI đoán" không còn đúng.
    expect(run(ai, { type: 'note', note: 'trà' }).aiGuess).toBeNull();
  });

  it('gợi ý ghi chú thay số app điền sẵn, giữ số người dùng đã gõ', () => {
    const typed = run(fresh(), ...keys('5', '0'), { type: 'suggest', amount: 45_000, note: 'phở', categoryId: 'an-uong' });
    expect(amountOf(typed)).toBe(50_000);
    expect(typed).toMatchObject({ note: 'phở', categoryId: 'an-uong', picked: true });
    const empty = run(fresh(), { type: 'suggest', amount: 45_000, note: 'phở', categoryId: 'an-uong' });
    expect(amountOf(empty)).toBe(45_000);
  });

  it('hóa đơn: chọn là gắn khoản cố định, danh mục của nó và số còn phải trả; chạm lại là bỏ', () => {
    const s = run(fresh(), { type: 'bill', item: BILL, month: '2026-12', due: 250_000 });
    expect(s).toMatchObject({ bill: { month: '2026-12', fixedItemId: 'dien' }, categoryId: 'hoa-don', picked: true });
    expect(amountOf(s)).toBe(250_000);
    expect(run(s, { type: 'bill', item: BILL, month: '2026-12' }).bill).toBeNull();
    // Đã gõ số: chọn hóa đơn không thay số.
    expect(amountOf(run(fresh(), ...keys('9', '0'), { type: 'bill', item: BILL, month: '2026-12' }))).toBe(90_000);
  });
});

describe('đợt 6 màn Ghi: chọn ví và quỹ', () => {
  it('chọn ví đóng thẻ chọn ví', () => {
    expect(run(fresh(), { type: 'walletMenu' }, { type: 'wallet', id: 'bank' })).toMatchObject({ walletId: 'bank', walletMenu: false });
  });

  it('Chuyển ví: chọn trùng ví ở đầu kia thì đổi chỗ hai ví', () => {
    const s = run(fresh(), { type: 'tab', tab: 'chuyen', to: 'bank' });
    expect(run(s, { type: 'from', id: 'bank', wallet: 'cash' })).toMatchObject({ walletId: 'bank', target: 'cash' });
    expect(run(s, { type: 'to', id: 'cash', wallet: 'cash', other: 'bank' })).toMatchObject({ walletId: 'bank', target: 'cash' });
  });

  it('quỹ mới chỉ cho khoản góp; đổi sang Chi từ quỹ thì về quỹ đầu tiên', () => {
    const s = run(fresh(), { type: 'tab', tab: 'quy', goal: null }, { type: 'newGoal', name: 'Mua xe' });
    expect(s).toMatchObject({ target: NEW_GOAL, newGoal: 'Mua xe' });
    expect(run(s, { type: 'goalMode', mode: 'expense', goal: 'quy-tet' })).toMatchObject({ kind: 'expense', target: 'quy-tet' });
  });

  it('ví mặc định (D-55): ví của khoản gần nhất cùng danh mục, bỏ ví đã ẩn; thu nhập dự kiến vào ví nhận', () => {
    const wallets = [...DEFAULT_WALLETS, { id: 'cu', name: 'Ví cũ', archived: true }];
    const recent = [
      tx({ amount: 1, date: '2026-12-01', categoryId: 'an-uong', walletId: 'ewallet' }),
      tx({ amount: 1, date: '2026-12-03', categoryId: 'an-uong', walletId: 'cu' }),
      tx({ amount: 1, date: '2026-12-02', categoryId: 'an-uong', walletId: 'bank' }),
    ];
    const c = { incomeFor: null, recent, wallets, incomeWallet: undefined, last: 'cash' };
    expect(defaultWallet('an-uong', 'expense', c)).toBe('bank');
    expect(defaultWallet('di-lai', 'expense', c)).toBe('cash');
    expect(defaultWallet('luong', 'income', c)).toBe('bank');
    expect(defaultWallet('luong', 'income', { ...c, incomeFor: '2026-12', incomeWallet: 'ewallet' })).toBe('ewallet');
  });
});

describe('đợt 6 màn Ghi: ngày, Nhập nhanh, mở màn', () => {
  it('ngày sau hôm nay không nhận; sang tháng khác bỏ hóa đơn; hạn trả không trước ngày cho vay', () => {
    const s = run(fresh(), { type: 'bill', item: BILL, month: '2026-12' });
    expect(run(s, { type: 'date', date: '2026-12-07', today: TODAY }).date).toBe(TODAY);
    expect(run(s, { type: 'date', date: '2026-11-30', today: TODAY })).toMatchObject({ date: '2026-11-30', bill: null });
    const loan = run(fresh({ tab: 'no', kind: 'lend' }), { type: 'due', due: '2026-12-20' }, { type: 'date', date: '2026-12-01', today: TODAY });
    expect(loan.due).toBe('2026-12-20');
    expect(run(loan, { type: 'due', due: '2026-11-20' }).due).toBe('');
  });

  it('một khoản từ ảnh chuyển khoản tiền vào: sang tab Thu, điền số, ghi chú, ngày, nhãn', () => {
    const item: QuickItem = { amount: 2_000_000, note: 'Lan chuyển', kind: 'income', categoryId: 'duoc-cho', date: '2026-12-05', unsure: true };
    const s = run(fresh(), { type: 'fill', item, filled: { heard: null, unsure: true, ai: true }, aiNote: 'Chỉ đọc ảnh đầu.', today: TODAY });
    expect(s).toMatchObject({ tab: 'thu', kind: 'income', note: 'Lan chuyển', categoryId: 'duoc-cho', date: '2026-12-05', aiNote: 'Chỉ đọc ảnh đầu.' });
    expect(amountOf(s)).toBe(2_000_000);
    expect(s.entry.fresh).toBe(true);
  });

  it('mở để sửa: điền mọi trường của giao dịch một lần', () => {
    const s = run(fresh({ edit: true }), {
      type: 'start',
      amount: 120_000,
      set: { tab: 'quy', kind: 'expense', categoryId: 'an-uong', picked: true, note: 'lẩu', date: '2026-12-01', walletId: 'bank', target: 'quy-tet' },
    });
    expect(s).toMatchObject({ started: true, tab: 'quy', categoryId: 'an-uong', target: 'quy-tet', walletId: 'bank' });
    expect(amountOf(s)).toBe(120_000);
  });

  it('mở từ "Cần làm" với hóa đơn: việc kèm theo chạy sau các trường', () => {
    const s = run(fresh(), { type: 'start', then: [{ type: 'bill', item: BILL, month: '2026-12' }] });
    expect(s).toMatchObject({ started: true, bill: { fixedItemId: 'dien' }, categoryId: 'hoa-don' });
    expect(amountOf(s)).toBe(600_000);
  });
});

describe('đợt 6 màn Ghi: lưu được hay còn thiếu gì', () => {
  const ctx = { wallet: 'cash', goals: 1, wallets: 3 };
  it('chưa có số: chưa lưu được, không cần nói', () => {
    expect(formMissing(fresh(), ctx)).toBe('');
  });

  it('có số mà thiếu danh mục, thiếu quỹ, thiếu người: nói rõ', () => {
    const typed = run(fresh(), ...keys('5', '0'));
    expect(formMissing(typed, ctx)).toBe('Chọn danh mục');
    expect(formMissing(run(typed, { type: 'category', id: 'an-uong' }), ctx)).toBeNull();
    const fromGoal = run(typed, { type: 'tab', tab: 'quy', goal: null }, { type: 'goalMode', mode: 'expense', goal: null }, { type: 'category', id: 'an-uong' });
    expect(formMissing(fromGoal, ctx)).toBe('Chọn quỹ');
    expect(formMissing(run(typed, { type: 'tab', tab: 'no' }), ctx)).toBe('Chọn người');
    expect(formMissing(run(typed, { type: 'tab', tab: 'no' }, { type: 'person', name: 'Minh' }), ctx)).toBeNull();
  });

  it('Chuyển ví: ví nhận phải khác ví đi', () => {
    const s = run(fresh(), ...keys('5', '0'), { type: 'tab', tab: 'chuyen', to: 'cash' });
    expect(formMissing(s, ctx)).toBe('Chọn ví nhận');
    expect(formMissing(run(s, { type: 'target', target: 'bank' }), ctx)).toBeNull();
  });
});
