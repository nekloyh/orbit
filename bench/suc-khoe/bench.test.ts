/**
 * Bộ đo nhập lịch tập (D-120): sáu câu trả lời do model đóng vai Claude web viết từ lời nhắc mẫu ngày 09/12/2026,
 * ba hồ sơ người tập × hai lượt; lượt 3b tách làm hai tin nhắn theo thủ tục "còn tiếp".
 * Cổng: ít nhất 5 trên 6 nhập được ngay. Sửa bộ đọc mà làm tụt số này là hồi quy.
 * Đây là dữ liệu do model viết, không phải Claude web thật: số đo lạc quan.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { nextSession } from '../../src/domain/health/engine';
import { parsePlan } from '../../src/domain/health/plan';

const read = (name: string) => readFileSync(new URL(`./mau/${name}.txt`, import.meta.url), 'utf8');
const RUNS: [string, string][] = [
  ['1a', read('1a')],
  ['1b', read('1b')],
  ['2a', read('2a')],
  ['2b', read('2b')],
  ['3a', read('3a')],
  ['3b', `${read('3b-phan-1')}\n${read('3b-phan-2')}`],
];

describe('nhập lịch do Claude soạn', () => {
  const results = RUNS.map(([name, text]) => [name, parsePlan(text)] as const);

  it('ít nhất 5 trên 6 nhập được ngay', () => {
    const ok = results.filter(([, r]) => r.ok).map(([n]) => n);
    expect(ok.length, `nhập được: ${ok.join(', ')}`).toBeGreaterThanOrEqual(5);
  });

  it('lịch nhập được thì bộ luật ra được buổi đầu, bài nào cũng có hình', () => {
    for (const [name, r] of results) {
      if (!r.ok) continue;
      const first = nextSession(r.plan, [], { kind: 'khỏe' }, r.plan.startDate);
      expect(first.finished, name).toBe(false);
      expect(first.targets.length, name).toBe(first.day.items.length);
      expect(r.plan.exercises.filter((e) => !e.image).map((e) => e.id), name).toEqual([]);
    }
  });

  it('phần đầu của lượt hai tin nhắn được báo là bị cắt', () => {
    const r = parsePlan(read('3b-phan-1'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.truncated).toBe(true);
  });
});
