import { describe, expect, it } from 'vitest';
import { calendarDayLabel, calendarDayLine, dayRing, evenT, intersect, litDuring, minus, normalize, sameSpans } from './habitRing';
import { orbitPoint } from './orbit';

/** Elip của khối đầu (HERO_RING ở src/ui/HeroOrbit.tsx). */
const E = { cx: 187.5, cy: 88, rx: 164, ry: 66, tilt: -8 };

describe('vòng ngày', () => {
  it('chưa có thói quen: không chấm, không cung', () => {
    expect(dayRing([])).toEqual({ n: 0, done: 0, mode: 'points', head: null, full: false, lit: [], next: null });
  });

  it('1/3: điểm ở 0, 1/3, 2/3; khúc của thói quen đã xong sáng; chấm ở thói quen kế tiếp', () => {
    const r = dayRing([true, false, false]);
    expect(r).toMatchObject({ n: 3, done: 1, mode: 'points', full: false, next: 1 });
    expect(r.head).toBeCloseTo(1 / 3);
    expect(r.lit).toHaveLength(1);
    expect(r.lit[0][0]).toBe(0);
    expect(r.lit[0][1]).toBeCloseTo(1 / 3);
  });

  it('làm không theo thứ tự: mỗi khúc liền một đoạn, chấm ở thói quen chưa xong đầu tiên', () => {
    const r = dayRing([false, true, true, false, true]);
    expect(r.next).toBe(0);
    expect(r.head).toBe(0);
    expect(r.lit.map(([a, b]) => [a, b].map((x) => Math.round(x * 5)))).toEqual([
      [1, 3],
      [4, 5],
    ]);
  });

  it('đủ hết: cung khép kín, chấm ở chỗ khép vòng (1), không còn thói quen kế tiếp', () => {
    const r = dayRing([true, true, true]);
    expect(r).toMatchObject({ full: true, head: 1, next: null, lit: [[0, 1]] });
  });

  it('tới 8 thói quen vẫn là điểm; 9 thì thành một cung và một chấm ở đầu cung', () => {
    expect(dayRing(Array(8).fill(false)).mode).toBe('points');
    const r = dayRing([true, false, true, false, false, false, false, false, false]);
    expect(r).toMatchObject({ n: 9, done: 2, mode: 'arc', next: 1, full: false });
    expect(r.head).toBeCloseTo(2 / 9);
    expect(r.lit[0][1]).toBeCloseTo(2 / 9);
    expect(dayRing(Array(9).fill(true))).toMatchObject({ mode: 'arc', full: true, head: 1, lit: [[0, 1]] });
    expect(dayRing(Array(9).fill(false))).toMatchObject({ head: 0, lit: [] });
  });
});

describe('đoạn trên vòng', () => {
  it('gộp, giao, trừ', () => {
    expect(
      normalize([
        [0.5, 0.6],
        [0, 0.2],
        [0.2, 0.3],
        [0.4, 0.4],
      ]),
    ).toEqual([
      [0, 0.3],
      [0.5, 0.6],
    ]);
    expect(intersect([[0, 0.5]], [[0.25, 1]])).toEqual([[0.25, 0.5]]);
    expect(minus([[0, 1]], [[0.25, 0.5]])).toEqual([
      [0, 0.25],
      [0.5, 1],
    ]);
    expect(sameSpans([[0, 0.5]], [[0, 0.25], [0.25, 0.5]])).toBe(true);
  });

  it('tích thói quen kế tiếp: khúc mới dài ra sau chấm, khúc cũ giữ nguyên', () => {
    const from = dayRing([false, false, true, false]).lit; // [0.5, 0.75]
    const to = dayRing([true, false, true, false]).lit; // [0, 0.25], [0.5, 0.75]
    expect(litDuring(from, to, 0)).toEqual([[0.5, 0.75]]);
    expect(litDuring(from, to, 0.1)).toEqual([
      [0, 0.1],
      [0.5, 0.75],
    ]);
    expect(litDuring(from, to, 0.25)).toEqual(to);
  });

  it('bỏ tích (Hoàn tác): khúc bị bỏ thu lại sau chấm đang lùi', () => {
    const from = dayRing([true, true, false]).lit;
    const to = dayRing([true, false, false]).lit;
    const mid = litDuring(from, to, 0.5);
    expect(mid[0][0]).toBe(0);
    expect(mid[0][1]).toBeCloseTo(0.5);
    expect(sameSpans(litDuring(from, to, 1 / 3), to)).toBe(true);
  });

  it('từ đủ vòng lùi về: phần cuối vòng thu lại theo chấm', () => {
    const from = dayRing([true, true, true]).lit;
    const to = dayRing([true, true, false]).lit;
    expect(litDuring(from, to, 0.9)[0][1]).toBeCloseTo(0.9);
  });
});

describe('điểm cách đều theo độ dài cung', () => {
  it('trùng tham số thường ở 0, ¼, ½, ¾ và giữ phần nguyên (vòng thứ hai)', () => {
    for (const t of [0, 0.25, 0.5, 0.75, 1]) expect(evenT(t, E)).toBeCloseTo(t, 3);
    expect(evenT(1.25, E)).toBeCloseTo(1.25, 3);
  });

  it('đi lên đều, và ba điểm của vòng 3 thói quen cách nhau gần bằng nhau trên hình', () => {
    let prev = -1;
    for (let i = 0; i <= 100; i++) {
      const u = evenT(i / 100, E);
      expect(u).toBeGreaterThan(prev);
      prev = u;
    }
    // Độ dài ba khúc đo bằng đường gấp khúc trên elip thật: lệch nhau dưới 1%.
    const len = (a: number, b: number) => {
      let s = 0;
      for (let i = 0; i < 200; i++) {
        const [x0, y0] = orbitPoint(evenT(a + ((b - a) * i) / 200, E), E);
        const [x1, y1] = orbitPoint(evenT(a + ((b - a) * (i + 1)) / 200, E), E);
        s += Math.hypot(x1 - x0, y1 - y0);
      }
      return s;
    };
    const parts = [len(0, 1 / 3), len(1 / 3, 2 / 3), len(2 / 3, 1)];
    const max = Math.max(...parts);
    const min = Math.min(...parts);
    expect((max - min) / max).toBeLessThan(0.01);
  });
});

describe('nhãn trên số của Lịch Thói quen', () => {
  it('hôm nay, hôm qua, ngày khác', () => {
    expect(calendarDayLabel('2026-12-01', '2026-12-01')).toBe('Hôm nay đã xong');
    expect(calendarDayLabel('2026-11-30', '2026-12-01')).toBe('Hôm qua đã xong');
    expect(calendarDayLabel('2026-11-27', '2026-12-01')).toBe('Ngày 27/11 đã xong');
  });
});

describe('câu dưới số của Lịch Thói quen', () => {
  it('hôm nay, ngày đã qua, đủ, ngày chưa có thói quen', () => {
    expect(calendarDayLine(1, 3, true)).toBe('Còn 2 thói quen');
    expect(calendarDayLine(1, 3, false)).toBe('Thiếu 2 thói quen');
    expect(calendarDayLine(3, 3, false)).toBe('Đủ hết');
    expect(calendarDayLine(0, 0, true)).toBe('Ngày này chưa có thói quen nào');
  });
});
