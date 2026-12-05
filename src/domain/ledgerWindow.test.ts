import { describe, expect, it } from 'vitest';
import { ledgerQuery, ledgerQueryKey, ledgerWindowStart, nextLedgerWindow } from './ledgerWindow';

describe('ledgerWindow', () => {
  it('khoảng ban đầu là 3 tháng tính cả tháng này, qua cả đầu năm', () => {
    expect(ledgerWindowStart('2026-12-01')).toBe('2026-10-01');
    expect(ledgerWindowStart('2026-12-31')).toBe('2026-10-01');
    expect(ledgerWindowStart('2027-02-14')).toBe('2026-12-01');
  });

  it('nạp thêm: mục cũ kế tiếp nằm ngay khối 3 tháng trước thì lùi đúng 3 tháng', () => {
    expect(nextLedgerWindow('2026-10-01', '2026-09-30')).toBe('2026-07-01');
    expect(nextLedgerWindow('2026-10-01', '2026-07-01')).toBe('2026-07-01');
    expect(nextLedgerWindow('2026-02-01', '2025-12-15')).toBe('2025-11-01');
  });

  it('nạp thêm: nhảy qua các tháng trống tới khối chứa mục cũ, giữ lưới 3 tháng', () => {
    expect(nextLedgerWindow('2026-10-01', '2026-06-30')).toBe('2026-04-01');
    expect(nextLedgerWindow('2026-10-01', '2026-05-15')).toBe('2026-04-01');
    expect(nextLedgerWindow('2026-10-01', '2025-01-10')).toBe('2025-01-01');
    // Khoản năm 2015 chỉ tốn một bước, khối chứa nó bắt đầu không muộn hơn ngày của nó.
    const f = nextLedgerWindow('2026-10-01', '2015-03-20')!;
    expect(f <= '2015-03-20').toBe(true);
    expect(f).toBe('2015-01-01');
  });

  it('nạp thêm: không còn mục cũ hơn thì đã hết', () => {
    expect(nextLedgerWindow('2026-10-01', null)).toBeNull();
    expect(nextLedgerWindow('2026-10-01', '2026-10-01')).toBeNull();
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

});
