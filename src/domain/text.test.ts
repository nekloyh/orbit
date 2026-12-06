import { describe, expect, it } from 'vitest';
import { median } from './text';

describe('median: một bản dùng chung (đợt 6, v0.16.3)', () => {
  it('số phần tử lẻ: phần tử giữa; chẵn: trung bình hai phần tử giữa', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([50_000])).toBe(50_000);
  });

  it('mảng rỗng là 0', () => {
    expect(median([])).toBe(0);
  });

  it('không sắp lại mảng truyền vào', () => {
    const values = [30, 10, 20];
    median(values);
    expect(values).toEqual([30, 10, 20]);
  });
});
