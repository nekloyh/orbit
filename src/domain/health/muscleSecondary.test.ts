import { describe, expect, it } from 'vitest';
import { CATALOG } from './catalog';
import { SECONDARY, secondaryOf } from './muscleSecondary';
import { MUSCLES } from './types';

describe('bảng nhóm phụ (D-130)', () => {
  it('có đúng một dòng cho mỗi bài của kho, không dòng lạ', () => {
    expect(Object.keys(SECONDARY).sort()).toEqual(CATALOG.map((c) => c.id).sort());
  });

  it('nhóm phụ là nhóm có thật, không trùng nhóm chính, không lặp, tối đa hai nhóm', () => {
    for (const c of CATALOG) {
      const list = SECONDARY[c.id];
      for (const m of list) expect(MUSCLES, `${c.id}: ${m}`).toContain(m);
      expect(list, c.id).not.toContain(c.group);
      expect(new Set(list).size, c.id).toBe(list.length);
      expect(list.length, c.id).toBeLessThanOrEqual(2);
    }
  });

  it('bài lạ và tên trùng thuộc tính của Object thì rỗng', () => {
    expect(secondaryOf('khong-co')).toEqual([]);
    expect(secondaryOf('constructor')).toEqual([]);
    expect(secondaryOf('day-nguc-may')).toEqual(['vai', 'tay sau']);
  });
});
