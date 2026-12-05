import { describe, expect, it } from 'vitest';
import { extendLedgerWindow, hasOlder, ledgerQuery, ledgerQueryKey, ledgerWindowStart } from './ledgerWindow';

describe('ledgerWindow', () => {
  it('khoảng ban đầu là 3 tháng tính cả tháng này, qua cả đầu năm', () => {
    expect(ledgerWindowStart('2026-12-01')).toBe('2026-10-01');
    expect(ledgerWindowStart('2026-12-31')).toBe('2026-10-01');
    expect(ledgerWindowStart('2027-02-14')).toBe('2026-12-01');
  });

  it('mỗi lần nạp thêm lùi 3 tháng', () => {
    expect(extendLedgerWindow('2026-10-01')).toBe('2026-07-01');
    expect(extendLedgerWindow('2026-02-01')).toBe('2025-11-01');
  });

  it('không lọc gì hay lọc Chi tiêu: đọc từ đầu khoảng', () => {
    for (const filter of ['all', 'expense']) {
      expect(ledgerQuery({ filter, month: null, searching: false, from: '2026-10-01' })).toEqual({ kind: 'since', from: '2026-10-01' });
    }
  });

  it('đã chọn tháng thì chỉ đọc tháng đó, kể cả khi lọc danh mục hay đang tìm', () => {
    const month = { kind: 'month', from: '2026-02-01', to: '2026-02-28' };
    expect(ledgerQuery({ filter: 'all', month: '2026-02', searching: false, from: '2026-10-01' })).toEqual(month);
    expect(ledgerQuery({ filter: 'an-uong', month: '2026-02', searching: true, from: '2026-10-01' })).toEqual(month);
  });

  it('lọc danh mục đọc theo chỉ mục danh mục, không phụ thuộc khoảng ngày', () => {
    expect(ledgerQuery({ filter: 'an-uong', month: null, searching: false, from: '2026-10-01' })).toEqual({ kind: 'category', categoryId: 'an-uong' });
    expect(ledgerQuery({ filter: 'an-uong', month: null, searching: true, from: '2026-10-01' })).toEqual({ kind: 'category', categoryId: 'an-uong' });
  });

  it('lọc Thu nhập đọc theo chỉ mục loại, kể cả khi đang tìm; tháng vẫn được ưu tiên', () => {
    expect(ledgerQuery({ filter: 'income', month: null, searching: false, from: '2026-10-01' })).toEqual({ kind: 'income' });
    expect(ledgerQuery({ filter: 'income', month: null, searching: true, from: '2026-10-01' })).toEqual({ kind: 'income' });
    expect(ledgerQuery({ filter: 'income', month: '2026-02', searching: false, from: '2026-10-01' }).kind).toBe('month');
    expect(hasOlder({ kind: 'income' }, '2020-01-01')).toBe(false);
  });

  it('đang tìm thì đọc cả bảng, khóa không đổi theo đầu khoảng', () => {
    const a = ledgerQuery({ filter: 'expense', month: null, searching: true, from: '2026-10-01' });
    const b = ledgerQuery({ filter: 'all', month: null, searching: true, from: '2026-07-01' });
    expect(a).toEqual({ kind: 'all' });
    expect(ledgerQueryKey(a)).toBe(ledgerQueryKey(b));
  });

  it('khóa khác nhau khi đầu khoảng khác nhau', () => {
    expect(ledgerQueryKey({ kind: 'since', from: '2026-10-01' })).not.toBe(ledgerQueryKey({ kind: 'since', from: '2026-07-01' }));
  });

  it('còn phần cũ chỉ khi khoảng chưa phủ ngày sớm nhất', () => {
    const q = { kind: 'since', from: '2026-10-01' } as const;
    expect(hasOlder(q, '2026-09-30')).toBe(true);
    expect(hasOlder(q, '2026-10-01')).toBe(false);
    expect(hasOlder(q, '2026-11-15')).toBe(false);
    expect(hasOlder(q, null)).toBe(false);
    expect(hasOlder(q, undefined)).toBe(false);
    expect(hasOlder({ kind: 'all' }, '2020-01-01')).toBe(false);
    expect(hasOlder({ kind: 'category', categoryId: 'x' }, '2020-01-01')).toBe(false);
  });
});
