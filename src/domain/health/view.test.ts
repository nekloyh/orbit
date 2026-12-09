import { describe, expect, it } from 'vitest';
import { catalogEntry } from './catalog';
import { bigDayName, cycleEndLine, estimateMinutes, exerciseSvg, formatDayLabel, formatKg, initialOf, kgError, painChipLabel, parseKg, sessionSummary, setupText } from './view';

describe('ước lượng buổi', () => {
  it('Σ hiệp × (40 giây + nghỉ), làm tròn tới 5 phút, ít nhất 5 phút', () => {
    // 3 × (40 + 90) × 4 bài = 1.560 giây = 26 phút → 25.
    const t = { sets: 3, restSec: 90 };
    expect(estimateMinutes([t, t, t, t])).toBe(25);
    expect(estimateMinutes([{ sets: 1, restSec: 0 }])).toBe(5);
    expect(estimateMinutes([])).toBe(0);
    expect(sessionSummary([t, t, t, t])).toBe('4 bài · khoảng 25 phút');
    expect(sessionSummary([])).toBe('Không còn bài nào hôm nay');
  });
});

describe('chữ của màn Hôm nay', () => {
  it('chip đau theo thứ tự vùng cố định', () => {
    expect(painChipLabel({ kind: 'khỏe' })).toBe('Đau…');
    expect(painChipLabel({ kind: 'đau', regions: [] })).toBe('Đau…');
    expect(painChipLabel({ kind: 'đau', regions: ['vai', 'gối'] })).toBe('Đau vai, gối');
    expect(painChipLabel({ kind: 'đau', regions: ['gối', 'vai'] })).toBe('Đau vai, gối');
  });

  it('báo sắp hết chu kỳ khi còn 1–2 buổi', () => {
    expect(cycleEndLine(15, 18)).toBeNull();
    expect(cycleEndLine(16, 18)).toBe('Còn 2 buổi là hết chu kỳ');
    expect(cycleEndLine(17, 18)).toBe('Còn 1 buổi là hết chu kỳ');
    expect(cycleEndLine(18, 18)).toBeNull();
  });

  it('số chỉnh máy theo thứ tự chỗ chỉnh của bài, bỏ chỗ chưa có số', () => {
    const setups = [{ exercise: 'dap-dui', values: { 'tựa lưng': '3', ghế: '5', lạ: '1' } }];
    expect(setupText({ id: 'dap-dui', setup: ['ghế', 'tựa lưng', 'đệm'] }, setups)).toBe('ghế 5, tựa lưng 3');
    expect(setupText({ id: 'khac', setup: ['ghế'] }, setups)).toBeNull();
    expect(setupText({ id: 'dap-dui', setup: ['đệm'] }, setups)).toBeNull();
  });

  it('chữ cái đầu viết hoa, kể cả chữ có dấu', () => {
    expect(initialOf('đạp đùi')).toBe('Đ');
    expect(initialOf('  ')).toBe('?');
  });
});

describe('cân nặng gõ tay', () => {
  it('nhận dấu phẩy hoặc chấm thập phân', () => {
    expect(parseKg('72,5')).toBe(72.5);
    expect(parseKg(' 72.25 ')).toBe(72.25);
    expect(parseKg('72')).toBe(72);
    expect(parseKg('7,2,5')).toBeNull();
    expect(parseKg('72kg')).toBeNull();
    expect(parseKg('1.000')).toBeNull();
  });

  it('lời báo lỗi', () => {
    expect(kgError('')).toBe('Nhập cân nặng.');
    expect(kgError('abc')).toBe('Chỉ gõ số, ví dụ 72,5.');
    expect(kgError('19,9')).toBe('Cân nặng từ 20 đến 300 kg.');
    expect(kgError('300')).toBeNull();
    expect(formatKg(72.5)).toBe('72,5 kg');
    expect(formatKg(72)).toBe('72 kg');
  });
});

describe('hình của bài', () => {
  it('kho theo id, SVG riêng, mã trùng kho; "same" chưa thay thì không có hình', () => {
    const kho = catalogEntry('plank')!;
    expect(exerciseSvg({ id: 'x', image: { kind: 'catalog', id: 'plank' } })).toBe(kho.svg);
    expect(exerciseSvg({ id: 'x', image: { kind: 'svg', svg: '<svg/>' } })).toBe('<svg/>');
    expect(exerciseSvg({ id: 'plank' })).toBe(kho.svg);
    expect(exerciseSvg({ id: 'plank', image: { kind: 'same' } })).toBeNull();
    expect(exerciseSvg({ id: 'khong-co' })).toBeNull();
    expect(exerciseSvg({ id: 'x', image: { kind: 'catalog', id: 'khong-co' } })).toBeNull();
  });
});

describe('nhãn ngày của lần cân', () => {
  it('hôm nay, hôm qua, thứ và ngày; khác năm thì thêm năm', () => {
    expect(formatDayLabel('2026-11-30', '2026-11-30')).toBe('Hôm nay');
    expect(formatDayLabel('2026-11-29', '2026-11-30')).toBe('Hôm qua');
    expect(formatDayLabel('2026-11-27', '2026-11-30')).toBe('Thứ Sáu, 27/11');
    expect(formatDayLabel('2025-11-27', '2026-11-30')).toBe('Thứ Năm, 27/11/2025');
  });
});

describe('cỡ tên buổi ở Hôm nay', () => {
  it('tên ngắn dùng số chính, tên dài dùng cỡ tên màn', () => {
    expect(bigDayName('Buổi B')).toBe(true);
    expect(bigDayName('Thân dưới A')).toBe(true);
    expect(bigDayName('Thứ Hai: ngực, vai giữa, tay sau')).toBe(false);
  });
});
