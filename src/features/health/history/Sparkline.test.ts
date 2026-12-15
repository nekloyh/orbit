/** Đường nhỏ ở tab Tiến bộ: chấm trải hết bề ngang, buổi mới nhất ở mép phải, một buổi nằm ở mép phải giữa hàng. */
import { describe, expect, it } from 'vitest';
import { SPARK_MAX, sparkPoints } from './Sparkline';

describe('sparkPoints', () => {
  it('không có buổi nào: không có chấm', () => {
    expect(sparkPoints([])).toEqual([]);
  });

  it('một buổi: chấm ở mép phải, giữa hàng', () => {
    expect(sparkPoints([30])).toEqual([{ x: 60, y: 14 }]);
  });

  it('hai buổi: buổi đầu ở mép trái, buổi sau ở mép phải; đi lên thì chấm sau cao hơn', () => {
    expect(sparkPoints([50, 55])).toEqual([
      { x: 4, y: 24 },
      { x: 60, y: 4 },
    ]);
  });

  it('mọi buổi bằng nhau: một hàng giữa, vẫn trải hết bề ngang', () => {
    const p = sparkPoints([20, 20, 20]);
    expect(p.map((q) => q.y)).toEqual([14, 14, 14]);
    expect(p.map((q) => q.x)).toEqual([4, 32, 60]);
  });

  it(`chỉ ${SPARK_MAX} buổi gần nhất`, () => {
    const p = sparkPoints(Array.from({ length: SPARK_MAX + 3 }, (_, i) => i));
    expect(p).toHaveLength(SPARK_MAX);
    expect(p[0].x).toBe(4);
    expect(p[SPARK_MAX - 1]).toEqual({ x: 60, y: 4 });
  });
});
