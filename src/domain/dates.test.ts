import { describe, expect, it } from 'vitest';
import { addDays, addMonths, dateInMonth, dayHeadingParts, daysInMonth, daysLeftInMonth, diffDays, formatDayLabel, formatDue, isISODate, toISODate, weekday, weekStart } from './dates';

describe('dates', () => {
  it('toISODate dùng giờ máy', () => {
    expect(toISODate(new Date(2026, 11, 1, 23, 59))).toBe('2026-12-01');
  });

  it('số ngày của tháng, kể cả tháng 2 năm nhuận', () => {
    expect(daysInMonth('2026-11')).toBe(30);
    expect(daysInMonth('2026-12')).toBe(31);
    expect(daysInMonth('2027-02')).toBe(28);
    expect(daysInMonth('2028-02')).toBe(29);
  });

  it('cộng ngày qua tháng và năm', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(diffDays('2027-01-02', '2026-12-30')).toBe(3);
  });

  it('cộng tháng', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
  });

  it('ngày còn lại tính cả hôm nay', () => {
    expect(daysLeftInMonth('2026-12-01')).toBe(31);
    expect(daysLeftInMonth('2026-12-31')).toBe(1);
    expect(daysLeftInMonth('2027-02-28')).toBe(1);
  });

  it('ngày đến hạn quá số ngày của tháng lấy ngày cuối tháng', () => {
    expect(dateInMonth('2027-02', 31)).toBe('2027-02-28');
    expect(dateInMonth('2026-12', 5)).toBe('2026-12-05');
  });

  it('tuần bắt đầu thứ Hai', () => {
    expect(weekday('2026-11-29')).toBe(0); // Chủ nhật
    expect(weekStart('2026-11-29')).toBe('2026-11-23');
    expect(weekStart('2026-11-30')).toBe('2026-11-30');
  });

  it('nhãn ngày', () => {
    expect(formatDayLabel('2026-11-30', '2026-11-30')).toBe('Hôm nay');
    expect(formatDayLabel('2026-11-29', '2026-11-30')).toBe('Hôm qua');
    expect(formatDayLabel('2026-11-27', '2026-11-30')).toBe('Thứ Sáu, 27/11');
    expect(formatDayLabel('2025-11-27', '2026-11-30')).toBe('Thứ Năm, 27/11/2025');
  });

  it('nhãn hạn trả', () => {
    expect(formatDue('2026-12-04', '2026-12-01')).toBe('thứ Sáu');
    expect(formatDue('2026-12-02', '2026-12-01')).toBe('ngày mai');
    expect(formatDue('2026-11-28', '2026-12-01')).toBe('đã quá hạn 3 ngày');
    expect(formatDue('2026-12-20', '2026-12-01')).toBe('ngày 20/12');
  });

  it('kiểm tra chuỗi ngày hợp lệ', () => {
    expect(isISODate('2026-02-30')).toBe(false);
    expect(isISODate('2026-12-01')).toBe(true);
    expect(isISODate('2026-1-1')).toBe(false);
  });
});

describe('Tiêu đề ngày hai phần (D-64)', () => {
  it('hôm nay, hôm qua: phần đậm là tên gọi, phần phụ là thứ và ngày; ngày khác: phần đậm là thứ, phần phụ là ngày', () => {
    expect(dayHeadingParts('2026-12-12', '2026-12-12')).toEqual({ title: 'Hôm nay', detail: 'thứ Bảy 12/12' });
    expect(dayHeadingParts('2026-12-11', '2026-12-12')).toEqual({ title: 'Hôm qua', detail: 'thứ Sáu 11/12' });
    expect(dayHeadingParts('2026-11-30', '2026-12-12')).toEqual({ title: 'Thứ Hai', detail: '30/11' });
  });
});
