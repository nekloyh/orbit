import { describe, expect, it } from 'vitest';
import { cycleLine, cyclePace } from '../../../domain/health/cycle';
import { cycleHero, exerciseProgress, sessionLines, weekLine } from '../../../domain/health/progress';
import { demoData } from '../devSeed';

/** Dữ liệu mẫu của `?suckhoe-demo=1` là thứ e2e và người duyệt giao diện nhìn vào: giữ cho nó đủ để hai tab có gì mà hiện. */
describe('dữ liệu mẫu cho Lịch và Tiến bộ', () => {
  const data = demoData('2026-12-01');
  const plan = data.plans[0].plan;

  it('Lịch 4/18, tuần 2', () => {
    const hero = cycleHero(plan, data.sessions);
    expect(hero).toMatchObject({ done: 4, total: 18, week: 2, deload: false });
    expect(weekLine(hero)).toBe('Tuần 2/6');
  });

  it('dòng dưới vòng chu kỳ (D-131): buổi đầu CN 22/11, một tuần trọn đã qua, 4 buổi: đúng quỹ đạo', () => {
    const line = cycleLine(plan, cycleHero(plan, data.sessions), cyclePace(plan, data.sessions, '2026-12-01'));
    expect(line.text).toBe('Tuần 2/6 · Đúng quỹ đạo · tuần 6 tập nhẹ');
  });

  it('Tiến bộ có bài đi lên và mọi dòng nhật ký có hiệp', () => {
    const list = exerciseProgress(plan, data.sessions);
    expect(list.length).toBeGreaterThan(5);
    expect(list.some((p) => p.trend.includes('→'))).toBe(true);
    expect(data.sessions.every((s) => sessionLines(plan, s).every((l) => l.sets !== ''))).toBe(true);
  });
});
