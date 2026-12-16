import { describe, expect, it } from 'vitest';
import { foldSummary, reasonHead } from './foldText';

const none = { reasons: [], hasSetup: false, setupLine: null, warmup: null, note: false, cues: false };

describe('reasonHead: phần đầu của lý do cho dòng gập', () => {
  it('lấy phần trước dấu hai chấm', () => {
    expect(reasonHead('Giữ 30 kg: bước 5 kg là bước lớn, cần đủ đỉnh hai buổi liền')).toBe('Giữ 30 kg');
    expect(reasonHead('Tăng 2,5 kg: buổi trước đủ 3 × 12')).toBe('Tăng 2,5 kg');
    expect(reasonHead('Đổi từ "Đá đùi máy": máy bận')).toBe('Đổi từ "Đá đùi máy"');
  });

  it('không có dấu hai chấm thì cả câu', () => {
    expect(reasonHead('Mức từ chu kỳ trước')).toBe('Mức từ chu kỳ trước');
  });
});

describe('foldSummary: dòng gập trên bảng hiệp', () => {
  it('đủ bốn tầng của trang phác: mức hôm nay, máy, khởi động; cách làm ở cuối', () => {
    expect(
      foldSummary({
        reasons: [{ text: 'Giữ 30 kg: bước 5 kg là bước lớn, cần đủ đỉnh hai buổi liền' }],
        hasSetup: true,
        setupLine: 'tựa lưng 4 · đệm đùi 2',
        warmup: 'Khởi động: 1 hiệp 15 kg × 10',
        note: false,
        cues: true,
      }),
    ).toEqual({ head: 'Giữ 30 kg', rest: ['Máy tựa lưng 4 · đệm đùi 2', 'Khởi động', 'Cách làm'] });
  });

  it('chỉ lấy đầu của lý do thứ nhất; máy chưa ghi số; có ghi chú ghim', () => {
    expect(
      foldSummary({ ...none, reasons: [{ text: 'Đổi từ "Đá đùi máy": máy bận' }, { text: 'Tăng 5 kg: buổi trước đủ 3 × 12' }], hasSetup: true, note: true }),
    ).toEqual({ head: 'Đổi từ "Đá đùi máy"', rest: ['Máy chưa ghi số', 'Ghi chú'] });
  });

  it('không lý do: dòng bắt đầu bằng phần sau', () => {
    expect(foldSummary({ ...none, cues: true })).toEqual({ head: null, rest: ['Cách làm'] });
  });

  it('không có gì để gập thì không có dòng', () => {
    expect(foldSummary(none)).toBeNull();
  });
});
