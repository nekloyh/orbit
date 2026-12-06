import { describe, expect, it } from 'vitest';
import { NEW_GOAL, type SaveInput, missingForSave } from './addSave';

const base: SaveInput = { amount: 50_000, kind: 'expense', categoryId: 'an', fromGoal: false, target: null, newGoal: null, wallet: 'cash', goals: 1, wallets: 2 };
const check = (patch: Partial<SaveInput>) => missingForSave({ ...base, ...patch });

describe('v0.16.3 màn Ghi: nút Lưu xám nói vì sao', () => {
  it('chưa có số tiền: không lưu được, không cần nói (bàn phím ở ngay đó)', () => {
    expect(check({ amount: 0 })).toBe('');
    expect(check({ amount: 0, kind: 'transfer', wallets: 1 })).toBe('');
  });

  it('chi, thu, hoàn tiền: cần danh mục', () => {
    expect(check({})).toBeNull();
    expect(check({ categoryId: null })).toBe('Chọn danh mục');
    expect(check({ kind: 'income', categoryId: null })).toBe('Chọn danh mục');
    expect(check({ kind: 'refund' })).toBeNull();
  });

  it('chi từ quỹ: chưa có quỹ nào thì chỉ chỗ tạo quỹ; có quỹ thì chọn quỹ', () => {
    expect(check({ fromGoal: true, goals: 0 })).toBe('Chưa có quỹ nào. Tạo quỹ ở Ngân sách → Quỹ');
    expect(check({ fromGoal: true, goals: 2 })).toBe('Chọn quỹ');
    expect(check({ fromGoal: true, target: NEW_GOAL, goals: 2 })).toBe('Chọn quỹ');
    expect(check({ fromGoal: true, target: 'quy-tet' })).toBeNull();
  });

  it('chuyển ví: cần ví nhận khác ví đi; chỉ có một ví thì chỉ chỗ thêm ví', () => {
    expect(check({ kind: 'transfer', target: 'bank' })).toBeNull();
    expect(check({ kind: 'transfer', target: null })).toBe('Chọn ví nhận');
    expect(check({ kind: 'transfer', target: 'cash' })).toBe('Chọn ví nhận');
    expect(check({ kind: 'transfer', target: 'cash', wallets: 1 })).toBe('Chỉ có một ví. Thêm ví ở Ngân sách → Ví');
  });

  it('góp quỹ: cần quỹ, hoặc tên quỹ mới', () => {
    expect(check({ kind: 'save', target: 'quy-tet' })).toBeNull();
    expect(check({ kind: 'save', target: NEW_GOAL, newGoal: 'Mua xe' })).toBeNull();
    expect(check({ kind: 'save', target: null })).toBe('Chọn quỹ');
    expect(check({ kind: 'save', target: NEW_GOAL, newGoal: null })).toBe('Chọn quỹ');
    expect(check({ kind: 'save', target: null, goals: 0 })).toBe('Tạo quỹ mới');
  });

  it('vay nợ: cần người (hoặc khoản đang mở)', () => {
    for (const kind of ['lend', 'borrow', 'repay', 'collect'] as const) {
      expect(check({ kind, target: null })).toBe('Chọn người');
      expect(check({ kind, target: 'Minh' })).toBeNull();
    }
  });
});
