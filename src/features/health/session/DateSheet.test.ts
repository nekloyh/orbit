import { describe, expect, it } from 'vitest';
import { dateRangeText } from './DateSheet';

const TODAY = '2026-12-16';

describe('dateRangeText: dòng khoảng ngày của bảng Đổi ngày tập', () => {
  it('giữa hai buổi: từ ngày nào tới ngày nào, giữa buổi mấy và buổi mấy', () => {
    expect(dateRangeText({ min: '2026-12-05', max: '2026-12-10', prev: { index: 2 }, next: { index: 4 } }, TODAY)).toBe(
      'Từ thứ Bảy 5/12 tới thứ Năm 10/12, giữa buổi 3 và buổi 5, để thứ tự buổi giữ nguyên.',
    );
  });

  it('buổi mới nhất: ngày muộn nhất là hôm nay', () => {
    expect(dateRangeText({ min: '2026-12-12', max: TODAY, prev: { index: 4 }, next: null }, TODAY)).toBe('Từ thứ Bảy 12/12 tới hôm nay, sau buổi 5, để thứ tự buổi giữ nguyên.');
  });

  it('buổi đầu tiên: chỉ có ngày muộn nhất', () => {
    expect(dateRangeText({ min: null, max: '2026-12-09', prev: null, next: { index: 1 } }, TODAY)).toBe('Tới thứ Tư 9/12, trước buổi 2, để thứ tự buổi giữ nguyên.');
  });

  it('buổi duy nhất của lịch: chỉ không sau hôm nay', () => {
    expect(dateRangeText({ min: null, max: TODAY, prev: null, next: null }, TODAY)).toBe('Ngày nào cũng được, miễn không sau hôm nay.');
  });

  it('khoảng chỉ còn một ngày: nói thẳng là chỉ ngày đó', () => {
    expect(dateRangeText({ min: '2026-12-08', max: '2026-12-08', prev: { index: 2 }, next: { index: 4 } }, TODAY)).toBe(
      'Chỉ được thứ Ba 8/12: buổi này nằm giữa buổi 3 và buổi 5, để thứ tự buổi giữ nguyên.',
    );
  });
});
