import { describe, expect, it } from 'vitest';
import type { Category, Debt, Goal, Transaction } from '../../domain/types';
import { glyphOf, txGlyph, txHiddenLabel, txSub, type TxLookup } from './txDisplay';

const cat = (id: string, name: string, icon: string, type: Category['type'] = 'expense'): Category => ({ id, name, icon, type, order: 0, archived: false });
const goal: Goal = { id: 'g1', name: 'Quỹ Tết', target: 6_000_000, archived: false, createdAt: 0 };
const lookup: TxLookup = {
  categories: new Map([
    ['an-uong', cat('an-uong', 'Ăn uống', '🍜')],
    ['luong', cat('luong', 'Lương', '💼', 'income')],
    ['tu-tao', cat('tu-tao', 'ăn vặt', '')],
  ]),
  goals: new Map([['g1', goal]]),
  debts: new Map([['d1', { id: 'd1', person: 'Minh', direction: 'borrowed' } as unknown as Debt]]),
};
const tx = (p: Partial<Transaction>): Transaction => ({
  id: 't',
  kind: 'expense',
  amount: 55_000,
  categoryId: 'an-uong',
  walletId: 'cash',
  note: '',
  date: '2026-12-12',
  createdAt: 0,
  updatedAt: 0,
  ...p,
});

describe('glyphOf: hình đầu dòng của danh mục (D-62)', () => {
  it('dùng emoji của danh mục', () => expect(glyphOf('🍜', 'Ăn uống')).toBe('🍜'));
  it('danh mục không có emoji: chữ cái đầu viết hoa, giữ dấu tiếng Việt', () => expect(glyphOf('  ', 'ăn vặt')).toBe('Ă'));
  it('không có gì thì là chấm', () => expect(glyphOf('', '  ')).toBe('•'));
});

describe('txGlyph', () => {
  it('khoản chi: emoji danh mục, vòng thường', () => expect(txGlyph(tx({}), lookup)).toEqual({ char: '🍜', tone: 'plain' }));
  it('thu nhập và hoàn tiền: vòng xanh (chỉ tiền kiếm được, D-60)', () => {
    expect(txGlyph(tx({ kind: 'income', categoryId: 'luong' }), lookup)).toEqual({ char: '💼', tone: 'in' });
    expect(txGlyph(tx({ kind: 'refund' }), lookup).tone).toBe('in');
  });
  it('đi vay cộng vào ví nhưng không tô xanh', () => expect(txGlyph(tx({ kind: 'borrow', categoryId: null }), lookup)).toEqual({ char: '🤝', tone: 'plain' }));
  it('danh mục tự tạo không có emoji, danh mục đã xóa', () => {
    expect(txGlyph(tx({ categoryId: 'tu-tao' }), lookup).char).toBe('Ă');
    expect(txGlyph(tx({ categoryId: 'da-xoa' }), lookup).char).toBe('•');
  });
  it('loại không có danh mục có hình cố định', () => {
    expect(txGlyph(tx({ kind: 'transfer', categoryId: null, toWalletId: 'bank' }), lookup).char).toBe('⇄');
    expect(txGlyph(tx({ kind: 'save', categoryId: null, goalId: 'g1' }), lookup).char).toBe('🎯');
  });
});

describe('txHiddenLabel: tên danh mục cho VoiceOver khi hình thay cho chữ', () => {
  it('chi/thu có ghi chú: đọc tên danh mục', () => {
    expect(txHiddenLabel(tx({ note: 'Ăn trưa' }), lookup)).toBe('Ăn uống');
    expect(txHiddenLabel(tx({ kind: 'income', categoryId: 'luong', note: 'Công ty A' }), lookup)).toBe('Lương');
  });
  it('không ghi chú (tên danh mục đã là dòng chính) hoặc loại khác (dòng phụ đã nói): không thêm', () => {
    expect(txHiddenLabel(tx({}), lookup)).toBeUndefined();
    expect(txHiddenLabel(tx({ kind: 'refund', note: 'Shopee' }), lookup)).toBeUndefined();
  });
});

describe('txSub: dòng phụ khi đầu dòng đã có hình', () => {
  it('chi có ghi chú: không lặp tên danh mục (hình đã nói)', () => expect(txSub(tx({ note: 'Ăn trưa' }), lookup)).toBe(''));
  it('chi không ghi chú: tên danh mục đã là dòng chính', () => expect(txSub(tx({}), lookup)).toBe(''));
  it('vẫn giữ nhãn liên kết', () => {
    expect(txSub(tx({ note: 'Tiền nhà', fixedItemId: 'f1' }), lookup)).toBe('khoản cố định');
    expect(txSub(tx({ note: 'Quà', goalId: 'g1' }), lookup)).toBe('từ Quỹ Tết');
  });
  it('hoàn tiền có ghi chú: chỉ nói loại, không lặp danh mục', () => expect(txSub(tx({ kind: 'refund', note: 'Shopee' }), lookup)).toBe('Hoàn tiền'));
  it('loại không có danh mục: nói loại khi dòng chính là ghi chú', () => {
    expect(txSub(tx({ kind: 'transfer', categoryId: null, toWalletId: 'bank', note: 'Nạp' }), lookup)).toBe('Tiền mặt → Ngân hàng');
    expect(txSub(tx({ kind: 'save', categoryId: null, goalId: 'g1', note: 'Tháng 12' }), lookup)).toBe('Góp quỹ · Quỹ Tết');
  });
  it('vay nợ: ghi chú trùng tên người thì chỉ nói loại; ghi chú khác thì nói loại và người', () => {
    expect(txSub(tx({ kind: 'borrow', categoryId: null, debtId: 'd1', note: 'minh ' }), lookup)).toBe('Đi vay');
    expect(txSub(tx({ kind: 'borrow', categoryId: null, debtId: 'd1', note: 'Mua xe' }), lookup)).toBe('Đi vay · Minh');
  });
});
